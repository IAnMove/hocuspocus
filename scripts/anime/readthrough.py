"""Separate stage directions, literal dialogue and prose in a labelled storyboard."""
from __future__ import annotations

import re
import unicodedata

from services.anime_script import plan

from scripts.anime import pickup
from scripts.anime.phrases import contains

# Restrict this to whole instructions copied from the speaker's own turn. An imperative in
# dialogue can be intentional. Never match a quoted line, a short phrase or unlabelled prose.
_ACTION = re.compile(
    r"^(?:sonríe|suspira|asiente|se ríe|se encoge|le pide|pregunta si|pregunta por|responde que|"
    r"recuerda que|saluda a|se despide|niega con|se gira|señala (?:el|la|al)|le parece|descubre|se sorprende|"
    r"quiere saber|pide a|reconoce (?:el|la)|se pregunta|se asombra|wants to know|recognizes|recognises|"
    r"smiles|sighs|nods|laughs|shrugs|asks (?:if|about)|replies|recalls|turns (?:to|away)|points (?:to|at))\b"
)


def _sentences(text):
    text = unicodedata.normalize("NFC", text).casefold()
    return {" ".join(part.split()) for part in re.split(r"[.?!…]+(?:\s+|$)", text) if part.strip()}


def _copied(line, instruction, required, speaker=""):
    # A narrator sometimes adds the character's name before repeating the instruction.
    prefix = unicodedata.normalize("NFC", speaker).casefold() + " "
    spoken = {part.removeprefix(prefix) for part in _sentences(line)}
    overlap = spoken & _sentences(instruction)
    return any(len(part.split()) >= 4 and _ACTION.match(part) and not contains(required, part)
               for part in overlap)


def _check_line(instruction, required, speaker):
    def check(text):
        if _copied(text, instruction, required, speaker):
            raise ValueError("The character is still reading a stage direction. Give just their spoken words.")
    return check


_LABEL = re.compile(r"(?m)^[ \t]*([AB])[:.][ \t]+([^\r\n]*)")


def writing_notes(idea, turns, literal):
    """Sending raw A: / B: lines invites a small model to treat the notes as finished speech."""
    labelled = _LABEL.findall(idea)
    if not labelled or [who for who, _ in labelled] != turns:
        return {"brief": idea}
    script = []
    for n, (who, text) in enumerate(labelled, 1):
        content = {"verbatim": literal[n]} if n in literal else {"intent": text.strip()}
        script.append({"who": who, **content})
    return {"brief": _LABEL.sub("", idea).strip(), "outline": script}


def literal_lines(idea, turns, required):
    """Only a whole quoted turn is fixed. Quoted fragments in the brief can still be stage directions."""
    labelled = _LABEL.findall(idea)
    if not labelled or [who for who, _ in labelled] != turns:
        return {}
    literal = {}
    for n, (_, text) in enumerate(labelled, 1):
        match = re.fullmatch(r'«([^«»]*)»|“([^“”]*)”|"([^"]*)"', text.strip())
        if not match:
            continue
        spoken = next(group for group in match.groups() if group is not None).strip()
        if n in required and not contains(spoken, required[n]):
            raise ValueError(f"--must-say conflicts with the quoted dialogue on turn {n}")
        literal[n] = spoken
    if literal:
        # Validate what the TTS will receive before the first call to a local writer.
        rows = [{"who": turns[n - 1], "text": text} for n, text in literal.items()]
        plan({"story": {"title": "Dialogue", "lines": rows}})
    return literal


def revise(client, base, title, rows, brief):
    notes = re.findall(r"(?m)^[ \t]*[AB]:[ \t]+(.+)$", brief.idea)
    if len(notes) != len(rows):
        notes = [""] * len(rows)
    language = base["language"]
    for n, text in brief.literal.items():
        rows[n - 1]["text"] = text
    for n, instruction in enumerate(notes, 1):
        if n in brief.literal:
            continue
        phrase = brief.required.get(n, "")
        text = rows[n - 1]["text"]
        speaker = base["cast"][rows[n - 1]["who"]]["name"]
        if _copied(text, instruction, phrase, speaker):
            note = ("Has leído una acotación en voz alta. Expresa solo lo que dice el personaje, sin narrar su gesto."
                    if language == "es" else "You read out a stage direction. Only give the character's spoken words.")
        elif phrase and not contains(text, phrase):
            note = ("Reformula la frase para incluir las palabras obligatorias. Sé breve." if language == "es"
                    else "Keep it short and include the required words.")
        else:
            continue
        spec = {"language": language, "cast": base["cast"], "story": {"title": title, "lines": rows}}
        revised = pickup.edit(client, spec, f"voice-{n:02}", note, brief.required,
                              check_text=_check_line(instruction, phrase, speaker))
        rows = revised["story"]["lines"]
    return rows


def separate(idea):
    """Keep [stage business] at the start of a labelled turn out of the dialogue prompt."""
    notes = {}
    turn = 0

    def strip_note(match):
        nonlocal turn
        turn += 1
        cue = re.fullmatch(r"\[([^\[\]]+)\][ \t]*(.*)", match[2])
        if not cue:
            return match[0]
        if not cue[2].strip() or not cue[1].strip():
            raise ValueError(f"Use [acting note] followed by spoken intent on turn {turn}")
        notes[turn] = cue[1].strip()
        return match[1] + cue[2]

    return re.sub(r"(?m)^([ \t]*[AB]:[ \t]+)([^\r\n]*)", strip_note, idea), notes


def acting_request(shot, directions):
    if not directions:
        return shot
    return {**shot, "actingNotesByLine": directions}


def apply_beats(story, directions, beats):
    for line, note in directions.items():
        if note in beats:
            story["lines"][line - 1]["beat"] = note
    return story
