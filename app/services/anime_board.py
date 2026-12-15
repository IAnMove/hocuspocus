"""A small edit decision list for Studio, local writers and MCP.

Shots have one-based IDs, but intervals are zero-based and half open. A line
that crosses an edit belongs to both pictures. Only its own shot takes a note
addressed to that line. Timing, camera targets and file names are never supplied
by a writer's camera note.
"""
from __future__ import annotations

from services import anime_pauses
from services.anime_acting import FPS
from services.cel_composition import prepared

STYLES = ("auto", "calm", "dramatic", "still")
SCENERY = ("auto", "none", "chime", "wisteria", "reeds", "straps")
MOTIONS = ("hold", "left", "right", "push", "pull")


def _selector(key, maximum):
    return {"type": "object", "additionalProperties": False, "required": [key, "motion"],
            "properties": {key: {"type": "integer", "minimum": 1, "maximum": maximum},
                           "motion": {"enum": list(MOTIONS)}}}


DIRECTOR = {
    "type": "object", "additionalProperties": False,
    "properties": {
        "style": {"enum": list(STYLES)},
        "scenery": {"enum": list(SCENERY)},
        "revision": {"type": "string", "pattern": r"^[a-f0-9]{64}(?![\s\S])"},
        "overrides": {"type": "array", "maxItems": 32, "items": {
            "oneOf": [_selector("line", 20), _selector("shot", 32)],
        }},
    },
}


def _overrides(notes, shots, revision):
    """Frame-specific notes must not migrate across a pickup or a new edit."""
    if notes.get("revision", revision) != revision:
        raise ValueError("Stale director.revision. Read the new shot list before applying notes.")
    by_line = {s["line"]: s["shot"] for s in shots if "line" in s}
    choices = {}
    for note in notes.get("overrides", []):
        if "shot" in note and "revision" not in notes:
            raise ValueError("Use director.revision from the shot list to address a shot, or choose a line")
        number = note.get("shot", by_line.get(note.get("line")))
        if not number or number > len(shots):
            raise ValueError("No matching shot for this director note")
        if number in choices:
            raise ValueError(f"Only one director note per shot. Check shot {number}.")
        choices[int(number)] = note["motion"]
    return choices


def _intent(cut, row, shot, style):
    if style == "still":
        return "hold", "still"
    if cut.get("insert"):
        return "hold", "insert"
    if cut.get("sky"):
        return ("hold" if style != "dramatic" else "pull"), "reveal"
    if not row:
        if cut["start"] and cut.get("move") == "two":
            return "pull", "ending"
        return ("left" if shot % 2 else "right"), "arrival"
    return _dialogue_intent(cut, row, style)


def _dialogue_intent(cut, row, style):
    if row["who"] != cut.get("target", row["who"]).rsplit("-", 1)[-1]:
        return "hold", "listen"
    if row["shot"] == "push" or row["beat"] in ("resolve", "fear", "anger", "sad"):
        return "push", "emphasis"
    if row["beat"] == "wonder":
        return "pull", "reveal"
    if style == "calm" or row["beat"] in ("quiet", "ask"):
        return "hold", "listen"
    return ("right" if row["who"] == "A" else "left"), "lead"


def _in_frame(row, start, end):
    return row["end"] * FPS > start + 1e-6 and row["start"] * FPS < end - 1e-6


def _view(cut):
    angle = "detail" if cut.get("insert") else "sky" if cut.get("sky") else cut["move"]
    actors = [cut[k] for k in ("target", "partner") if k in cut and (k == "target" or angle == "two")]
    return {"angle": angle, "view": cut["view"], "set": cut["set"], "stage": cut["stage"], "actors": actors}


def _line_mark(rows, line):
    if not line:
        return {}
    row = rows[line - 1]
    return {"line": line, "beat": row["beat"], **anime_pauses.on_board(row, FPS)}


def _pictures(rows, cuts, duration):
    points = [round(c["start"] * FPS) for c in cuts] + [round(duration * FPS)]
    for i, cut in enumerate(cuts):
        a, b = points[i:i + 2]
        if a >= b or (not i and a != 0):
            raise ValueError("The camera needs contiguous shots on whole frames")
        yield {"shot": i + 1, "startFrame": a, "endFrame": b, **_view(cut),
               "lines": [j + 1 for j, r in enumerate(rows) if _in_frame(r, a, b)],
               **_line_mark(rows, cut.get("line"))}


def _revision(result, shots):
    # Include the words and view, even when two edits happen to have identical timings.
    return prepared({"document": result["document"], "timeline": result["timeline"], "shots": shots})["sha256"]


def _automatic(result, shot, style):
    row = result["timeline"][shot["line"] - 1] if "line" in shot else None
    return _intent(result["cuts"][shot["shot"] - 1], row, shot["shot"], style)


def player_defaults(result):
    """The offline editor can switch styles without duplicating dialogue rules in JavaScript."""
    shots = result["director"]["shots"]
    return {style: [_automatic(result, shot, style)[0] for shot in shots] for style in STYLES}


def plan_board(result, notes):
    rows, cuts = result["timeline"], result["cuts"]
    doc = result["document"]
    shots = list(_pictures(rows, cuts, doc["duration"]))
    revision = _revision(result, shots)
    choices = _overrides(notes, shots, revision)
    style = notes.get("style", "auto")
    crossing = set()
    for i, shot in enumerate(shots):
        motion, reason = _automatic(result, shot, style)
        if i + 1 in choices:
            motion, reason = choices[i + 1], "note"
        if shot["angle"] == "detail" and motion != "hold":
            raise ValueError("A detail insert has its own lens. Choose hold or another shot.")
        shot.update(motion=motion, reason=reason)
        if i:
            crossing.update(set(shot["lines"]).intersection(shots[i - 1]["lines"]))
    return {"fps": FPS, "frames": round(doc["duration"] * FPS), "revision": revision,
            "style": style, "scenery": notes.get("scenery", "auto"),
            "crossingLines": sorted(crossing), "shots": shots}


def apply(result, notes, compose):
    """Only trusted, compiled geometry is handed to the TypeScript evaluator."""
    board = plan_board(result, notes)
    edited = compose({"document": result["document"], "board": board})
    reviews = edited.get("reviews", [])
    if not isinstance(edited.get("document"), dict) or len(reviews) != len(board["shots"]):
        raise ValueError("Incomplete director review")
    for shot, review in zip(board["shots"], reviews):
        shot["review"] = review
        for issue in review["issues"]:
            result["warnings"].append({"code": issue["code"], "shot": shot["shot"], "frame": issue["frame"]})
    result.update(document=edited["document"], director=board)


def compact(board):
    """No transcript, generation commands, file names or drawing data in the short response."""
    rows = []
    for shot in board["shots"]:
        row = {k: shot[k] for k in ("shot", "startFrame", "endFrame", "line", "lines", "angle", "motion", "gestureCue") if k in shot}
        review = shot["review"]
        if review["issues"]:
            row["issues"] = review["issues"]
        for field in ("reframed", "shoulder", "linked"):
            if review.get(field):
                row[field] = review[field]
        rows.append(row)
    return {**board, "shots": rows}
