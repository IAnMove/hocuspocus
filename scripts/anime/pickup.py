"""An edit from the language model is restricted to the requested image or spoken line."""
from __future__ import annotations

import json
import re
from copy import deepcopy

from services.anime_locations import IMAGE_KEYS
from services.anime_script import plan

from scripts.anime.phrases import contains
from scripts.anime.writer import _Client


def _target(spec, name):
    if name in IMAGE_KEYS:
        field = "place" if name.startswith("background") else "detail"
        index = int(name[-1]) - 2 if name[-1].isdigit() else None
        if index is not None and index >= len(spec["story"].get("changes", [])):
            raise ValueError("There is no such location in the script")
        return name, field, index
    if not re.fullmatch(r"voice-[0-9]{2}", name):
        raise ValueError("Choose background, detail or a line such as voice-02")
    i = int(name[-2:]) - 1
    if not 0 <= i < len(spec["story"]["lines"]):
        raise ValueError("There is no such line in the script")
    return "takes", "text", i


def _replace(source, key, index, reply, phrase):
    if set(reply) != {key} or not isinstance(reply[key], str):
        raise ValueError(f"Return just one JSON string field named {key}")
    if phrase and not contains(reply[key], phrase):
        raise ValueError(f'The actor must say the exact words "{phrase}".')
    spec = deepcopy(source)
    collection = "lines" if key == "text" else "changes"
    entry = spec["story"] if index is None else spec["story"][collection][index]
    if reply[key].strip().casefold() == entry.get(key, "").casefold():
        raise ValueError(f"Your new {key} must differ from the original. Follow the editorial note.")
    entry[key] = reply[key]
    plan(spec)
    return spec


def revise(spec, name, note, api, model, folder, *, thinking="auto", mode="json", required=None):
    if not model or not note or not 1 <= len(note.strip()) <= 1200:
        raise ValueError("Use --model and a short --note for this pickup")
    client = _Client(api, model, folder, plan(spec)["seed"], thinking, mode)
    return edit(client, spec, name, note, required)


def edit(client, spec, name, note, required, *, check_text=None):
    prepared = plan(spec)
    asset, key, index = _target(spec, name)
    if prepared["assets"].get(asset):
        raise ValueError("This asset is already assigned. Revise the original story.json before attaching files.")
    phrase = (required or {}).get(index + 1) if key == "text" else None
    if key != "text":
        role = ("You are the art director of a hand-painted anime. Revise just one English painting description. "
                "Describe precisely what IS visible, composition, materials and light. No explanations. Under 36 words.")
    else:
        language = "Spanish from Spain" if prepared["language"] == "es" else "English"
        role = (f"Rewrite only line {index + 1} of the script, spoken in conversational {language}. "
                "Keep continuity. No narration or character names as labels. At most 16 words.")
    if phrase:
        role += f' The spoken line must contain the exact words {json.dumps(phrase, ensure_ascii=False)}.'
    prompt = role + ' Return only a JSON object with one field: {"' + key + '":"..."}'
    if key == "text":
        rows = spec["story"]["lines"]
        details = {"speaker": rows[index]["who"], "original": rows[index]["text"],
                   "before": rows[max(0, index - 2):index], "after": rows[index + 1:index + 3]}
    else:
        details = {"story": spec["story"]}
    request = json.dumps({**details, "revise": name, "note": note}, ensure_ascii=False)

    def check(obj):
        result = _replace(spec, key, index, obj, phrase)
        if check_text and key == "text":
            check_text(obj[key])
        return result

    return client.complete(name, prompt, request, check)
