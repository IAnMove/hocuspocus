"""Catch spoken copies of a stage direction in a generated, labelled storyboard."""
from __future__ import annotations

import re
import unicodedata

from scripts.anime import pickup
from scripts.anime.phrases import contains

# Restrict this to whole instructions copied from the speaker's own turn. An imperative in
# dialogue can be intentional. Never match a quoted line, a short phrase or unlabelled prose.
_ACTION = re.compile(
    r"^(?:sonríe|suspira|asiente|se ríe|se encoge|le pide|pregunta si|pregunta por|responde que|"
    r"recuerda que|saluda a|se despide|niega con|se gira|señala (?:el|la|al)|le parece|descubre|se sorprende|"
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


def revise(client, base, title, rows, brief):
    notes = re.findall(r"(?m)^[ \t]*[AB]:[ \t]+(.+)$", brief.idea)
    if len(notes) != len(rows):
        notes = [""] * len(rows)
    language = base["language"]
    for n, instruction in enumerate(notes, 1):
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
