"""Adapt an annotated outline one location at a time, keeping the operator's cast and staging."""
from __future__ import annotations

from copy import deepcopy
import json
import re

from scripts.anime.writer import _Client, dialogue
from services.anime_locations import locations
from services.anime_script import plan

WRITER_ES = """Escribes los diálogos de doblaje de una película de anime original.
Transforma cada indicación en las palabras que el actor le dice al otro personaje, de tú a tú.
Nunca se oye al narrador. No copies las acciones. No escribas "le digo", "pregunto", "sonrío", "jaja" ni acotaciones.
Habla como en Madrid, con frases breves y vivas de doce palabras como máximo. Respeta las palabras entre comillas.
Escribe una frase completa por intervención, con signos de puntuación. Incorpora las palabras obligatorias dentro de la frase.
Contesta solo JSON con una lista de frases sin nombres ni etiquetas. Una frase por turno y en el orden indicado.
Ejemplo
1. A pide a su hermano que le espere. Debe decir "espera".
2. B se extraña porque creía que ella venía en bici.
Respuesta {"lines":["¡Espera, que voy contigo!","¿No venías en bici?"]}"""
WRITER_EN = """Turn each note into a line of natural spoken dialogue for an original animated film.
Preserve the quoted phrases. No narration, stage directions or invented turns. Up to 12 words per line.
Return JSON with one line per turn, in order, without speaker labels. Example {"lines":["Who was that?","Nobody."]}"""


def _phrases(story):
    rows = story.get("lines")
    if not isinstance(rows, list) or not all(isinstance(row, dict) for row in rows):
        raise ValueError("An outline needs line objects")
    phrases = [row.pop("include", "") for row in rows]
    if not all(isinstance(s, str) and len(s) <= 56 and s == s.strip() for s in phrases):
        raise ValueError("Use include for a short phrase of at most 56 characters")
    return phrases


def _instructions(story, config, model):
    if not model or not isinstance(story, dict) or config.get("assets", {}).get("takes"):
        raise ValueError("An outline needs --llm, --model and no pre-attached voice takes")
    story = deepcopy(story)
    context = story.pop("context", "")
    if not isinstance(context, str) or len(context) > 1600:
        raise ValueError("Keep the outline context under 1600 characters")
    phrases = _phrases(story)
    return context, phrases, plan({**config, "story": story})


def _spoken(who, value):
    if not isinstance(value, str):
        raise ValueError("Spoken text must be a string")
    if value[:2] in ("A:", "B:"):
        return value
    return {"who": who, "text": value.strip()}


def _checked(obj, rows):
    values = obj.get("lines")
    if set(obj) != {"lines"} or not isinstance(values, list) or len(values) != len(rows):
        raise ValueError(f'Return only {{"lines":[...]}} with exactly {len(rows)} strings.')
    adapted = [_spoken(row["who"], value) for row, value in zip(rows, values)]
    return dialogue({"title": "Scene", "lines": adapted}, [row["who"] for row in rows])


def _problem(text, note, phrase, name, previous):
    words = text.casefold()
    if phrase and not re.search(r"(?<!\w)" + re.escape(phrase.casefold()) + r"(?!\w)", words):
        return f'Include the exact words "{phrase}".'
    if words.strip("¿?¡!.,… ") == phrase.casefold():
        return "Write a full spoken sentence with punctuation."
    if len(words.split()) > 18 or (words == note["text"].casefold() and len(words.split()) > 4):
        return "Write short spoken words only. Do not copy the direction."
    old = previous.casefold().strip("¿?¡!.,… ")
    if len(old.split()) >= 4 and words.lstrip("¿¡").startswith(old) and old not in phrase.casefold():
        return "Reply to the previous line without repeating it."
    own = re.escape(name.casefold())
    if name.casefold() not in phrase.casefold() and re.search(r"(?:^[¿¡]?|,\s*)" + own + r"(?:[,.!?…]|$)", words):
        return f"You are {name}. Do not call yourself by name."
    return ""


def _spoken_spanish(text):
    """Only restore the opening punctuation of a final standalone sentence."""
    opening = {"?": "¿", "!": "¡"}.get(text[-1])
    start = max(text.rfind(mark) for mark in (". ", "! ", "? "))
    start = start + 2 if start >= 0 else 0
    if opening and opening not in text[start:] and text[start] not in "¿¡":
        return text[:start] + opening + text[start:]
    return text


def _repair(client, stage, language, intro, note, phrase, previous, name):
    if language == "es":
        role = ("Eres actor de doblaje. Tu compañero de escena ya ha dicho su frase. Respóndele directamente, "
                "de tú a tú en castellano coloquial de España. Usa las palabras obligatorias dentro de una "
                "frase de tres a catorce palabras. Respeta la intención del guionista. Sin acotaciones ni etiquetas.")
    else:
        role = "Speak one line of English dialogue to the other character. Use the required words. No narration."
    role += ' JSON {"text":"..."}'
    if language == "es":
        role += ' Ejemplo. Palabra obligatoria "espera". Respuesta {"text":"¡Espera, que voy contigo!"}'
    prompt = {"scene": intro, "previous": previous, "speaker": name, "required": phrase, "intent": note["text"]}
    if language == "es":
        prompt = {"situación": intro, "frase que acabas de escuchar": previous, "tu papel": name,
                  "qué quieres decirle": note["text"], "palabras obligatorias": phrase}

    def check(obj):
        if set(obj) != {"text"}:
            raise ValueError("Return just the text field")
        line = _checked({"lines": [obj["text"]]}, [note])["lines"][0]
        if problem := _problem(line["text"], note, phrase, name, previous):
            raise ValueError(problem)
        return line["text"]

    return client.complete(stage, role, json.dumps(prompt, ensure_ascii=False), check, temperature=.4)


def _draft(client, stage, language, introduction, history, rows, phrases):
    turns = [line["who"] for line in rows]
    required = "Debe decir" if language == "es" else "Include"
    instructions = "\n".join(f"{i}. {line['who']}: {line['text']}" + (f' {required} "{phrase}".' if phrase else "")
                             for i, (line, phrase) in enumerate(zip(rows, phrases), 1))
    recent = "\n".join(f"{line['who']}: {line['text']}" for line in history[-5:])
    if language == "es":
        system = WRITER_ES
        guide = f"Últimas réplicas ya grabadas (no las repitas)\n{recent}\nEscaleta de esta escena"
    else:
        system = WRITER_EN
        guide = f"Previously recorded (do not repeat)\n{recent}\nOutline for the current scene"
    prompt = f"{introduction}\n{guide} ({len(turns)})\n{instructions}"
    return client.complete(stage, system, prompt, lambda obj: _checked(obj, rows))["lines"]


def _dialogue(client, language, number, introduction, history, rows, phrases, polish, names):
    stage = "scene-" + str(number)
    draft = rows if polish and all(phrases) else _draft(client, stage, language, introduction, history, rows, phrases)
    previous = history[-1]["text"] if history else ""
    result = []
    for i, (row, line, phrase) in enumerate(zip(rows, draft, phrases), start=1):
        text = line["text"]
        name = names[row["who"]]
        if (polish and phrase) or _problem(text, row, phrase, name, previous):
            text = _repair(client, stage + f"-line-{i}", language, introduction, row, phrase, previous, name)
        if language == "es":
            text = _spoken_spanish(text)
        result.append({**row, "text": text})
        previous = text
    return result


def adapt(story, config, api, model, folder, *, thinking="auto", mode="json", polish=False):
    context, phrases, source = _instructions(story, config, model)
    names = {k: v["name"] for k, v in source["cast"].items()}
    intro = json.dumps(names, ensure_ascii=False) + "\n" + source["story"]["title"] + "\n" + context
    client = _Client(api, model, folder, source["seed"], thinking, mode)
    written = []
    for i, (_, _, part) in enumerate(locations(source), start=1):
        rows = part["story"]["lines"]
        required = phrases[len(written):len(written) + len(rows)]
        written.extend(_dialogue(client, source["language"], i, intro, written, rows, required, polish, names))
    return {**source["story"], "lines": written}
