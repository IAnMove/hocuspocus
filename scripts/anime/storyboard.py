"""An opt-in, single-location short from a paragraph. Keep each decision small for local writers."""
from __future__ import annotations

import json
from dataclasses import dataclass

from services.anime_moment import KINDS
from services.anime_script import BEATS, plan

from scripts.anime import continuity, readthrough, writer

STAGE = """Identify only what is in the brief, in JSON. Give the film a short title in the requested language.
Choose one exact value per field:
set is "coast" (sea, pier, lighthouse), "platform" (station), "carriage" (inside a train), or "roof" (rooftop).
light is "night" for night, "dawn" for morning or "dusk" for sunset.
weather is "still", unless explicitly asked for "snow", "petals" or "rain".
arrival is "A" or "B" only if that actor runs into the scene, otherwise "none".
event is the main visible phenomenon, one of "aurora", "comet" (shooting star), "whale", "fireflies",
"signal" (distant flash), "radio" or "none". Do not add a phenomenon of your own.
Return exactly the six requested fields: title, set, light, weather, arrival, event."""

STAGE_ES = """Lee el encargo de una película de animación. Extrae solo los hechos que aparecen en él.
Contesta solo JSON con estas seis claves. No pongas explicaciones.
"title" es un título ingenioso de hasta cinco palabras.
"set" sitio. Si se ve el mar o un faro usa "coast", azotea "roof", andén "platform", vagón "carriage".
"light" de noche "night", amanecer "dawn", atardecer "dusk".
"weather" usa "still" salvo que pida explícitamente nieve "snow", lluvia "rain" o pétalos "petals".
"arrival" nombre exacto de quien entra en escena corriendo. Si nadie corre, escribe "none".
"event" fenómeno principal. Elige uno entre "aurora", "comet", "whale", "fireflies", "signal", "radio" o
"none" si no hay. No inventes un evento."""

SPANISH = """Escribe únicamente el diálogo de la escena, desde el comienzo de la historia hasta el remate exacto del encargo.
Hablan dos personas de tú a tú. Transforma los apuntes en palabras dichas en primera y segunda persona. Al hablar
de los dos, usa nosotros o nos. Cuenta solo lo que está en el encargo. Nunca describas las acciones de quien habla.
Respeta los hechos, quién dice cada cosa y el orden. Español coloquial de España que dirías en voz alta. Réplicas
breves de dos a doce palabras. No añadas un final distinto ni una frase más. Sin metáforas, nombres como
vocativos, muletillas ni moraleja. Cuando vean la sorpresa, que se note en lo que dicen. Evita las repeticiones.
No incluyas narrador ni acotaciones. La respuesta debe ser un
objeto JSON con la lista de frases y el prefijo del hablante en cada una. Formato {"lines":["A: una frase",
"B: respuesta", "..."]}."""

ENGLISH = """Write just the dialogue of an original animated short. Use conversational English.
Respect the order of events and number of lines in the brief. Each speaker responds to the last.
Name the phenomenon when it is revealed, never before. Stop on the punchline. No filler, repeated dialogue,
narrator or directions. Return JSON with an array of lines, each prefixed with A: or B: to mark the role.
Format {"lines":["A: one line","B: the answer", "..."]}."""

ACTING = """Direct the existing lines of a hand-drawn anime. Return JSON with exactly these three keys.
beats: one emotion per line, in order. Valid values: quiet, ask, wonder, fear, anger, joy, sad, resolve.
reveal: the number of the first line where the characters SEE the event in front of them. Count from 1.
Choose a reaction line if there is no event. Do not select an earlier promise or question.
place: one English description for a painter of the EMPTY location BEFORE the action. Maximum 36 words.
Include the landmark, materials and light. Leave room for the actors in the foreground. Never describe
the event, people, words, weather or objects in motion. For a carriage show only the view beyond the glass.
Format {"beats":["ask","quiet"],"reveal":2,"place":"A deserted pier with a lighthouse, warm lights at night"}"""


def _setting(obj, fixed, names=None):
    if set(obj) != {"title", "set", "light", "weather", "arrival", "event"}:
        raise ValueError("Only title, set, light, weather, arrival and event")
    arrival = obj["arrival"]
    if arrival not in ("A", "B", "none"):
        matches = [actor for actor, name in (names or {}).items() if arrival == name]
        if len(matches) == 1:
            obj = {**obj, "arrival": matches[0]}
    if obj["arrival"] not in ("A", "B", "none") or obj["event"] not in [*KINDS, "none"]:
        raise ValueError("Unknown arrival or event")
    story = {k: obj[k] for k in ("title", "light", "weather")}
    plan({"story": {**story, "lines": [{"who": "A", "text": "OK"}]}, "set": obj["set"]})
    if fixed and obj["set"] != fixed:
        raise ValueError(f'Keep set "{fixed}"')
    if obj["set"] == "carriage":
        obj = {**obj, "arrival": "none", "weather": "still"}
    return obj


def _labelled(line, names):
    """Some writers use the cast's exact names as their speaker labels."""
    if not isinstance(line, str) or line.startswith(("A:", "B:")):
        return line
    label, separator, text = line.partition(":")
    matches = [who for who, name in names.items() if name == label.strip()]
    if separator and len(matches) == 1:
        return {"who": matches[0], "text": text.strip()}
    return line


def _dialogue(obj, setting, turns, names=None):
    if set(obj) != {"lines"} or not isinstance(obj["lines"], list):
        raise ValueError('Return only {"lines":["A: ...","B: ..."]}')
    lines = [_labelled(line, names or {}) for line in obj["lines"]]
    rows = writer.dialogue({"title": setting["title"], "lines": lines}, turns, names)["lines"]
    if len(rows) < (len(turns) or 4) or {row["who"] for row in rows} != {"A", "B"}:
        raise ValueError("Write a complete scene for both speakers, A and B")
    texts = [row["text"].strip("¿?¡!.,… ").casefold() for row in rows]
    long_lines = [s for s in texts if len(s.split()) > 4]
    if len(set(long_lines)) != len(long_lines):
        raise ValueError("Do not repeat a previous sentence")
    return rows


def _perform(story, rows, marks, cue, event):
    if not isinstance(marks, list) or len(marks) != len(rows) or any(b not in BEATS for b in marks):
        raise ValueError(f"Choose exactly {len(rows)} beats from {BEATS}")
    if type(cue) is not int or not 1 <= cue <= len(rows):
        raise ValueError(f"reveal is an integer from 1 to {len(rows)}")
    story["lines"] = [{**row, "beat": beat} for row, beat in zip(rows, marks)]
    _place_cue(story, event, cue)


def _place_cue(story, event, cue):
    if event != "none":
        story["moment"] = {"kind": event, "line": cue}
    else:
        story["lines"][cue - 1]["shot"] = "reaction"


def _moment(reveal, turns):
    if not reveal:
        return None
    number, kind = reveal
    limit = len(turns) or 20
    events = [*KINDS, "none"]
    if number not in {str(n) for n in range(1, limit + 1)} or kind not in events:
        raise ValueError(f"--reveal expects a turn from 1 to {limit} and one of {', '.join(events)}")
    return {"line": int(number), "kind": kind}


def _initial(setting):
    story = {key: setting[key] for key in ("title", "light", "weather")}
    if setting["arrival"] != "none":
        story["entrance"] = {setting["arrival"]: "run"}
    return story


def _draft(folder, config, stage, rows, moment):
    """Leave a playable version if the writer cannot finish the acting pass."""
    story = {**stage, "lines": [row.copy() for row in rows]}
    if moment:
        _place_cue(story, moment["kind"], moment["line"])
    spec = {**config, "story": story}
    plan(spec)
    writer._save(folder / "draft.json", spec)


def _direct(obj, setting, rows):
    if set(obj) != {"place", "reveal", "beats"}:
        raise ValueError("Only place, reveal and beats")
    story = _initial(setting)
    story["place"] = obj["place"]
    _perform(story, rows, obj["beats"], obj["reveal"], setting["event"])
    plan({"story": story, "set": setting["set"]})
    return story


def _instructions(language, turns, continuing, required):
    prompt = SPANISH if language == "es" else ENGLISH
    if turns:
        order = " ".join(turns)
        prompt += (f"\nEscribe exactamente {len(turns)} réplicas en este orden: {order}. Omite la lista de personajes."
                   if language == "es" else
                   f"\nWrite exactly {len(turns)} lines in this order: {order}. Do not repeat the cast list.")
    else:
        prompt += ("\nRespeta la cantidad de réplicas del encargo. Si no se indica, escribe ocho."
                   if language == "es" else "\nUse eight lines if the brief does not specify a count.")
    if continuing:
        prompt += ("\nLo que figura en previous ya ocurrió. Continúa a partir de ahí sin repetir esas frases."
                   if language == "es" else "\nStart after the previous lines. Do not reproduce them.")
    if required:
        if language == "es":
            prompt += "\nLas frases numeradas desde 1 deben incluir literalmente las palabras de mustSay."
        else:
            prompt += "\nThe lines numbered from 1 must contain the exact phrases given in mustSay."
    return prompt


@dataclass(frozen=True)
class _Brief:
    idea: str
    names: dict[str, str]
    turns: list[str]
    required: dict[int, str]
    moment: dict | None
    directions: dict[int, str]
    literal: dict[int, str]

    def dialogue_context(self, previous):
        context = {"A": self.names["A"], "B": self.names["B"],
                   **readthrough.writing_notes(self.idea, self.turns, self.literal)}
        if self.turns:
            context["turns"] = self.turns
        if previous:
            context.update(previous=previous.recent, location=previous.config["set"])
        if self.required:
            context["mustSay"] = self.required
        return context


def _spoken(client, base, setting, brief, previous=None):
    if brief.literal and len(brief.literal) == len(brief.turns):
        return [{"who": who, "text": brief.literal[i]} for i, who in enumerate(brief.turns, 1)]
    language = base["language"]
    prompt = _instructions(language, brief.turns, previous is not None, brief.required)
    minimum = max(max(brief.required, default=0), brief.moment["line"] if brief.moment else 0)
    context = brief.dialogue_context(previous)
    if "outline" in context:
        prompt += ("\nConvierte cada intent en diálogo directo. Por ejemplo, de «Pregunta si aún le esperan» sale "
                   "«¿Aún me esperáis?». Solo copia los textos de verbatim."
                   if language == "es" else
                   "\nTurn intent into direct speech. For example, 'Asks if they are waiting' becomes "
                   "'Are you waiting for me?'. Only copy verbatim entries.")

    def check(obj):
        rows = _dialogue(obj, setting, brief.turns, brief.names)
        if len(rows) < minimum:
            raise ValueError(f"Write at least {minimum} lines to include all requested cues")
        return rows

    rows = client.complete("dialogue", prompt, json.dumps(context, ensure_ascii=False), check, temperature=.5)
    return readthrough.revise(client, base, setting["title"], rows, brief)


def _continue(client, previous, brief, folder):
    config = previous.config
    moment = brief.moment
    rows = _spoken(client, config, {"title": previous.title}, brief, previous)
    stage = previous.initial(previous.title, moment["kind"] if moment else None)
    _draft(folder, config, stage, rows, moment)
    shot = {"location": config["set"], "lineCount": len(rows),
            "lines": [f"{i}. {r['who']}: {r['text']}" for i, r in enumerate(rows, 1)], "brief": brief.idea}
    prompt = continuity.DIRECT_ES if config["language"] == "es" else continuity.DIRECT

    def check(obj):
        if moment:
            obj = {**obj, "event": moment["kind"], "reveal": moment["line"]}
        story = previous.new_story(obj)
        _perform(story, rows, obj["beats"], obj["reveal"], obj["event"])
        plan({**config, "story": story})
        return story

    request = readthrough.acting_request(shot, brief.directions)
    story = client.complete("acting", prompt, json.dumps(request, ensure_ascii=False), check, temperature=.33)
    writer._save(folder / "dialogue.json", {"title": story["title"], "lines": rows})
    return {**config, "story": readthrough.apply_beats(story, brief.directions, BEATS)}


def write(idea, config, api, model, folder, *, thinking="auto", mode="json", required=None, previous=None,
          reveal=None):
    if not isinstance(idea, str) or not 1 <= len(idea.strip()) <= 4000 or not model or config.get("assets"):
        raise ValueError("A storyboard needs --model, an idea of 1–4000 characters and no attached files")
    turns = writer.turn_order(idea)
    if turns and (len(turns) > 20 or set(turns) != {"A", "B"}):
        raise ValueError("Use both speakers in at most 20 turns")
    if turns and max(required or {}, default=0) > len(turns):
        raise ValueError("--must-say refers to a line outside the supplied turns")
    if previous is not None and config:
        raise ValueError("For --continue-from, supply just a new idea. The previous script defines the cast and set.")
    resume = continuity.Continuation(previous) if previous is not None else None
    if resume:
        config = resume.config
    base = plan({**config, "story": {"title": "Cast", "lines": [{"who": "A", "text": "OK"}]}})
    names = {k: role["name"] for k, role in base["cast"].items()}
    client = writer._Client(api, model, folder, base["seed"], thinking, mode)
    spoken, directions = readthrough.separate(idea)
    literal = readthrough.literal_lines(spoken, turns, required or {})
    brief = _Brief(spoken, names, turns, required or {}, _moment(reveal, turns), directions, literal)
    if resume:
        return _continue(client, resume, brief, folder)
    return _new_scene(client, base, config, brief, folder)


def _new_scene(client, base, config, brief, folder):
    moment = brief.moment
    note = {"cast": brief.names, "language": base["language"], "brief": brief.idea}
    if "set" in config:
        note["set"] = config["set"]
    setup = STAGE_ES if base["language"] == "es" else STAGE
    setting = client.complete("setting", setup, json.dumps(note, ensure_ascii=False),
                              lambda obj: _setting(obj, config.get("set"), brief.names), temperature=.32)
    if moment:
        setting = {**setting, "event": moment["kind"]}
    writer._save(folder / "setting.json", setting)
    rows = _spoken(client, base, setting, brief)
    _draft(folder, {**config, "set": setting["set"]}, _initial(setting), rows, moment)
    writer._save(folder / "dialogue.json", {"title": setting["title"], "lines": rows})
    shot = {"setting": setting, "lineCount": len(rows),
            "lines": [f"{i}. {r['who']}: {r['text']}" for i, r in enumerate(rows, 1)]}

    def check(obj):
        if moment:
            obj = {**obj, "reveal": moment["line"]}
        return _direct(obj, setting, rows)

    request = readthrough.acting_request(shot, brief.directions)
    story = client.complete("acting", ACTING, json.dumps(request, ensure_ascii=False), check, temperature=.33)
    return {**config, "set": setting["set"], "story": readthrough.apply_beats(story, brief.directions, BEATS)}
