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
    r"recuerda que|saluda a|se despide|niega con|se gira|señala (?:el|la|al)|"
    r"smiles|sighs|nods|laughs|shrugs|asks (?:if|about)|replies|recalls|turns (?:to|away)|points (?:to|at))\b"
)


def _sentences(text):
    text = unicodedata.normalize("NFC", text).casefold()
    return {" ".join(part.split()) for part in re.split(r"[.?!…]+(?:\s+|$)", text) if part.strip()}


def _copied(line, instruction, required):
    overlap = _sentences(line) & _sentences(instruction)
    return any(len(part.split()) >= 4 and _ACTION.match(part) and not contains(required, part)
               for part in overlap)


def _check_line(instruction, required):
    def check(text):
        if _copied(text, instruction, required):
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
        if _copied(text, instruction, phrase):
            note = ("Has leído una acotación en voz alta. Expresa solo lo que dice el personaje, sin narrar su gesto."
                    if language == "es" else "You read out a stage direction. Only give the character's spoken words.")
        elif phrase and not contains(text, phrase):
            note = ("Reformula la frase para incluir las palabras obligatorias. Sé breve." if language == "es"
                    else "Keep it short and include the required words.")
        else:
            continue
        spec = {"language": language, "cast": base["cast"], "story": {"title": title, "lines": rows}}
        revised = pickup.edit(client, spec, f"voice-{n:02}", note, brief.required,
                              check_text=_check_line(instruction, phrase))
        rows = revised["story"]["lines"]
    return rows
