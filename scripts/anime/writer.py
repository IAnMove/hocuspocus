"""Two small turns. Dialogue belongs to the writer. Direction can only annotate it."""
from __future__ import annotations

from copy import deepcopy
import json
from pathlib import Path
import re

from services.anime_script import BEATS, DEFAULTS, plan
from scripts.anime.transport import LocalAPI

WRITER = """Eres guionista para doblaje en España. Convierte la idea en diálogos de anime original que se puedan interpretar. Español coloquial de España. Hablan personas que se conocen bien, con frases sencillas, espontáneas y precisas, sin poesía forzada. Transmite el contexto con palabras que dirían en voz alta. Imagina la escena y asegúrate de contar la historia completa. Sin narrador ni acotaciones. Sigue el orden de los turnos de la escaleta. Una frase puede contener dos oraciones, de 2 a 18 palabras en total. Devuelve únicamente JSON con title y lines. Usa las letras A y B para los personajes.
Ejemplo de formato para una escena distinta:
{"title":"El silbato","lines":["A: ¿Cerramos ya? No queda nadie.","B: Espera. Viene uno más.","A: ¿Y ese silbato? Si el tren dejó de pasar hace años.","B: Ya. Pero tú sigues viniendo a esperarlo."]}
Si no hay escaleta, elige de 6 a 10 intervenciones. Máximo 20. No copies el argumento del ejemplo."""
WRITER_EN = """Write a small original anime scene in conversational English. Let the listener follow it without
narration. Follow the outline in order. Show one visual clue and finish on an unexpected response to it.
Keep lines short and playable. Use 6 to 10 turns unless the outline calls for a different length. Maximum 20.
Return only JSON in this format {"title":"Title","lines":["A: Ready?","B: Yes."]}."""
DIRECTOR = """You direct a hand-drawn animated feature. Return only JSON for a painter and two actors.
place describes the empty set in English, indoors or outdoors, and the precise location of one landmark
and the main light source (max 55 words). Keep the centre clear for the two actors. detail names a single
important object from the dialogue in English in its actual surroundings (max 28 words). No people or text.
Choose light from night, dusk, dawn. Choose weather from still, snow, rain, petals. Always use still indoors.
beats is an ordered list. Pick exactly one emotion for EACH line from quiet, ask, wonder, fear, anger, joy, sad, resolve.
insert is the 1-based number of one line where we should see the object close up. Leave the ending to the actors.
Example for a scene of two lines:
{"place":"An empty seaside platform, rusty iron pillars on the left, orange lights","detail":"Blue ticket on a wooden bench","light":"dusk","weather":"snow","beats":["ask","quiet"],"insert":1}"""


def object_from(response):
    try:
        choice = response["choices"][0]
        if choice.get("finish_reason") == "length":
            raise ValueError("LLM reached its length limit. Reduce the reasoning budget or use --thinking off.")
        data = choice["message"]["content"]
    except (TypeError, KeyError, IndexError) as exc:
        raise ValueError("Expected a chat completion") from exc
    if not isinstance(data, str):
        raise ValueError("Missing completion text")
    body = data.rsplit("</think>", 1)[-1].strip()
    if body.startswith("```"):
        body = re.sub(r"^```(?:json)?\s*|\s*```$", "", body, flags=re.I)
    obj = json.loads(body)
    if not isinstance(obj, dict):
        raise ValueError("Expected a JSON object")
    return obj


def turn_order(idea):
    """Recognise explicit A/B directions only. A speaker's name in ordinary prose is not a cue."""
    labels = re.findall(r"^\s*([AB])[:.]\s+", idea, flags=re.MULTILINE)
    orders = re.findall(
        r"\b(?i:en orden|orden de turnos|in order|turn order)\b[ \t:]*"
        r"([AB](?:[ \t,]+[AB])+)[ \t]*(?=[.!?;:]|\r?$|,(?![ \t,]*[A-Z]\b))", idea, flags=re.MULTILINE,
    )
    for order in orders:
        requested = re.findall("[AB]", order)
        if labels and labels != requested:
            raise ValueError("Conflicting A/B turn orders in the brief")
        labels = requested
    return labels


def _spoken_only(lines, turns, names):
    # A small writer may echo the cast before the dialogue. Only drop the two exact
    # entries when they are extra. The spoken lines still have to match the supplied order.
    if not turns or not names or len(lines) != len(turns) + 2:
        return lines
    for role, line in zip("AB", lines):
        name = names.get(role)
        if not name or line not in (f"{role}: {name}", {"who": role, "text": name}):
            return lines
    return lines[2:]


def dialogue(obj, turns=(), names=None):
    if set(obj) != {"title", "lines"} or not isinstance(obj["lines"], list):
        raise ValueError("Expected a title and a list of lines")
    spoken = _spoken_only(obj["lines"], turns, names)
    if not 1 <= len(spoken) <= 20:
        raise ValueError("Expected title and 1 to 20 lines only")
    lines = []
    for item in spoken:
        if isinstance(item, str) and item[:2] in ("A:", "B:"):
            lines.append({"who": item[0], "text": item[2:].strip()})
        elif isinstance(item, dict) and set(item) == {"who", "text"}:
            lines.append(item.copy())
        else:
            raise ValueError("Use A: or B: before each spoken line")
    result = {"title": obj["title"], "lines": lines}
    plan({"story": result})
    if turns and [line["who"] for line in lines] != list(turns):
        raise ValueError(f"Keep all {len(turns)} turns, in this order: {', '.join(turns)}")
    return result


def staging(obj, draft):
    if set(obj) != {"place", "detail", "light", "weather", "beats", "insert"}:
        raise ValueError("Expected place, detail, light, weather, beats and insert only")
    lines = deepcopy(draft["lines"])
    beats, insert = obj["beats"], obj["insert"]
    if (not isinstance(beats, list) or len(beats) != len(lines)
            or any(beat not in BEATS for beat in beats)):
        raise ValueError(f"Choose exactly {len(lines)} beats from {BEATS}")
    if type(insert) is not int or not 1 <= insert <= len(lines):
        raise ValueError(f"insert is an integer from 1 to {len(lines)}")
    for line, beat in zip(lines, beats):
        line["beat"] = beat
    lines[insert - 1]["shot"] = "detail"
    result = {"title": draft["title"], "lines": lines, **{k: obj[k] for k in ("place", "detail", "light", "weather")}}
    plan({"story": result})
    return result


def _usage(response):
    usage = response.get("usage") if isinstance(response, dict) else None
    return {k: v for k, v in (usage or {}).items() if k in {"prompt_tokens", "completion_tokens", "total_tokens"}
            and type(v) is int and v >= 0} if isinstance(usage, dict) else {}


def _save(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")


class _Client:
    def __init__(self, api, model, folder, seed, thinking, mode):
        self.api = api
        self.folder = folder
        self.calls = []
        self.params = {"model": model, "seed": seed, "temperature": .62, "max_tokens": 4096}
        if thinking != "auto":
            self.params["chat_template_kwargs"] = {"enable_thinking": thinking == "on"}
        if mode == "json":
            self.params["response_format"] = {"type": "json_object"}

    def complete(self, stage, prompt, idea, check, *, temperature=None):
        params = dict(self.params)
        if temperature is not None:
            params["temperature"] = temperature
        error = None
        for attempt in range(2):
            content = idea if not error else f"{idea}\nReturn fresh JSON. Correct this format problem: {error}"
            messages = [{"role": "system", "content": prompt}, {"role": "user", "content": content}]
            reply = self.api.post("chat/completions", {**params, "messages": messages})
            self.calls.append({"stage": stage, "attempt": attempt + 1, "temperature": params["temperature"],
                               **_usage(reply)})
            _save(self.folder / "writer.json", {"parameters": self.params, "calls": self.calls})
            try:
                return check(object_from(reply))
            except ValueError as exc:
                error = str(exc)[:240]
                if "length limit" in error:
                    break
        raise ValueError(f"Invalid {stage} from the language model. {error}")


def write(idea: str, config: dict, api: LocalAPI, model: str, folder: Path, *, thinking="auto", mode="json"):
    if not isinstance(idea, str) or not 1 <= len(idea.strip()) <= 4000 or not model:
        raise ValueError("Use --model and an idea of 1–4000 characters")
    defaults = plan({**config, "story": {"title": "Cast", "lines": [{"who": "A", "text": "OK"}]}})
    names = {k: defaults["cast"][k]["name"] for k in DEFAULTS if config.get("cast", {}).get(k, {}).get("name")}
    premise = (json.dumps(names, ensure_ascii=False) + "\n" if names else "") + idea
    client = _Client(api, model, folder, defaults["seed"], thinking, mode)
    first = WRITER_EN if defaults["language"] == "en" else WRITER
    turns = turn_order(idea)
    if len(turns) > 20:
        raise ValueError("Split outlines longer than twenty turns into scenes")
    if turns:
        premise += f"\nExactly {len(turns)} turns: {', '.join(turns)}."
    draft = client.complete("dialogue", first, premise, lambda obj: dialogue(obj, turns, names))
    _save(folder / "dialogue.json", draft)
    context = f"{premise}\n{len(draft['lines'])} lines:\n{json.dumps(draft, ensure_ascii=False)}"
    instructions = DIRECTOR
    if defaults["set"] == "carriage":
        instructions += ("\nThe train interior and seats are drawn separately. For place describe ONLY "
                         "the landscape outside the window. No train, rails, interior or window frame. Use still.")
    return client.complete("direction", instructions, context, lambda obj: staging(obj, draft))
