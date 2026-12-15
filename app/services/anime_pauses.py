"""A change of intention can follow an audible pause. Never pretend spelling is a recording."""
from __future__ import annotations

import re
import unicodedata
from itertools import pairwise


def _recorded(voice):
    # The speech recognizer supplies X. Energy analysis and authored visemes use rest.
    active = [cue for cue in voice["cues"] if cue.get("value") != "X" and cue.get("viseme") != "rest"]
    if len(active) < 2:
        return None
    first, last = active[0]["start"], active[-1]["end"]
    pauses = []
    for before, after in pairwise(active):
        # Ignore leading/trailing room tone, consonant closures and a breath before a tiny final sound.
        gap = after["start"] - before["end"]
        if gap >= .2 - 1e-8 and before["end"] - first >= .24 and last - after["start"] >= .46:
            pauses.append((gap, after["start"]))
    if not pauses:
        return None
    return max(pauses, key=lambda pair: pair[0])[1]


def _estimated(text, length):
    """Use the same unaccented character clock as the silent rehearsal."""
    chars = "".join(c for c in unicodedata.normalize("NFD", text) if not unicodedata.combining(c))
    for stop in re.finditer(r"(?:[.?!;…]+(?:\s+|$)|[。！？；]+\s*)", chars):
        if not any(c.isalnum() for c in chars[:stop.start()]):
            continue
        if not any(c.isalnum() for c in chars[stop.end():]):
            continue
        at = length * stop.end() / len(chars)
        if .24 <= at <= length - .46:
            return at
    return None


def cue(text, length, voice, fps):
    """Store an offset from the line, so a change of location cannot shift it twice."""
    at = _recorded(voice) if voice else _estimated(text, length)
    if at is None:
        return {"source": "noPause"}
    return {"source": "voice" if voice else "estimate", "offsetFrames": round(at * fps)}


def on_board(row, fps):
    timing = row.get("gestureCue")
    if timing is None:
        return {}
    mark = {"source": timing["source"]}
    if "offsetFrames" in timing:
        mark["frame"] = round(row["start"] * fps) + timing["offsetFrames"]
    return {"gestureCue": mark}
