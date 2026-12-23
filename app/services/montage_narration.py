"""Shot lengths and voice cues from recorded lines (``montages.narration.plan``).

The narration decides how long each shot is. This does the arithmetic once: it reads the length of every recording,
places the lines one after another inside their shot, rounds each shot up to whole frames so nothing drifts, and gives
back the ``duration`` to build each scene with and the ``audioCues`` to paste into ``montages.save``. Read-only.
"""
from __future__ import annotations

import math
from pathlib import Path
from typing import Any, Callable

from services.montage_documents import MontageError
from services.montage_shots import media_duration
from services.video_editor_layers import MAX_AUDIO_CUES

MAX_LINES = MAX_AUDIO_CUES
WORDS_PER_SECOND = 2.5
_SECONDS = {"type": "number", "minimum": 0, "maximum": 60}
LINES_SCHEMA = {"type": "array", "minItems": 1, "maxItems": MAX_LINES, "items": {
    "type": "object", "additionalProperties": False, "required": ["id", "shot"], "properties": {
        "id": {"type": "string", "minLength": 1, "maxLength": 80},
        "shot": {"type": "string", "minLength": 1, "maxLength": 80, "description": "The shot that shows while this line is spoken."},
        "file": {"type": "string", "minLength": 1, "maxLength": 300, "description": "The recording, a file of the workspace. Its real length is used."},
        "text": {"type": "string", "maxLength": 2000, "description": "Used only to estimate a line that is not recorded yet."},
        "pause": {**_SECONDS, "description": "Seconds of silence before this line (default: gap; for the first line of a shot, lead)."},
    }}}
SHOTS_SCHEMA = {"type": "array", "maxItems": 100, "description": "Optional. The shots in order, silent ones included; omitted, the order in which the lines name them.",
                "items": {"type": "object", "additionalProperties": False, "required": ["id"], "properties": {
                    "id": {"type": "string", "minLength": 1, "maxLength": 80},
                    "min_duration": {**_SECONDS, "description": "Never shorter than this. A shot with no lines needs it."}}}}
OPERATION = "montages.narration.plan"


def specification(workspace: dict) -> tuple[dict, list[str], bool, str]:
    return ({"workspace": workspace, "lines": LINES_SCHEMA, "shots": SHOTS_SCHEMA,
             "fps": {"type": "integer", "enum": [24, 25, 30, 50, 60]}, "lead": _SECONDS, "gap": _SECONDS, "tail": _SECONDS,
             "volume": {"type": "number", "minimum": 0, "maximum": 2}},
            ["workspace", "lines"], False,
            "How long each shot must be and when each voice line starts, from the recordings. Lines go in speaking order, each with "
            "the shot it belongs to. Returns shots [{id, start, duration, frames, lines}] (build and export each scene with exactly that "
            "duration), audioCues (paste into montages.save) and total. Defaults: 30 fps, lead 0.3 s before the first line of a shot, gap "
            "0.25 s between lines, tail 0.5 s after the last. A line with no file is estimated from text and marked estimated: call again "
            "with the recordings before rendering.")


def plan(workspace_dir: Callable[[str], str], data: dict) -> dict[str, Any]:
    fps = int(data.get("fps") or 30)
    lead, gap, tail = (_seconds(data, key, default) for key, default in (("lead", .3), ("gap", .25), ("tail", .5)))
    lines = _lines(Path(workspace_dir(data["workspace"])).resolve(), data["lines"])
    order = _order(lines, _listed(data.get("shots") or [], "shots", 100))
    shots, cues, frames_before = [], [], 0
    for shot, minimum in order:
        spoken = [line for line in lines if line["shot"] == shot]
        placed, end = _placed(spoken, lead, gap)
        length = max(minimum, end + tail if spoken else 0.0)
        if length <= 0:
            raise MontageError(f"Shot {shot} has no lines: give it min_duration", code="invalid_narration")
        frames = max(1, math.ceil(length * fps - 1e-6))
        start = frames_before / fps
        shots.append({"id": shot, "start": round(start, 4), "duration": round(frames / fps, 4), "frames": frames, "lines": placed})
        cues += _cues(spoken, placed, start, float(data.get("volume", 1)))
        frames_before += frames
    return {"fps": fps, "total": round(frames_before / fps, 4), "shots": shots, "audioCues": cues,
            "estimated": [line["id"] for line in lines if not line["file"]]}


def _lines(root: Path, value: Any) -> list[dict]:
    lines = [_line(root, raw, index) for index, raw in enumerate(_listed(value, "lines", MAX_LINES))]
    if not lines:
        raise MontageError("Give at least one line", code="invalid_narration")
    if len({line["id"] for line in lines}) != len(lines):
        raise MontageError("Each line needs its own id", code="invalid_narration")
    return lines


def _cues(spoken: list[dict], placed: list[dict], start: float, volume: float) -> list[dict]:
    """The recorded lines of one shot as montage audio cues."""
    return [{"id": line["id"], "name": line["text"][:80] or line["id"], "source": line["file"], "start": round(start + at["start"], 3),
             "volume": volume, "trimStart": 0, "trimEnd": 0} for line, at in zip(spoken, placed) if line["file"]]


def _listed(value: Any, label: str, limit: int) -> list[dict]:
    if not isinstance(value, list) or len(value) > limit or not all(isinstance(item, dict) for item in value):
        raise MontageError(f"{label} is a list of at most {limit} objects", code="invalid_narration")
    return value


def _seconds(raw: dict, key: str, default: float, label: str = "") -> float:
    value = raw.get(key)
    if value is None:
        return default
    if type(value) not in (int, float) or not math.isfinite(value) or not 0 <= value <= 60:
        raise MontageError(f"{label or key} must be from 0 to 60 seconds", code="invalid_narration")
    return float(value)


def _line(root: Path, raw: dict, index: int) -> dict:
    label = f"lines[{index}]"
    if not all(isinstance(raw.get(key), str) and raw[key].strip() for key in ("id", "shot")):
        raise MontageError(f"{label} needs id and shot", code="invalid_narration")
    text = raw.get("text") if isinstance(raw.get("text"), str) else ""
    line = {"id": raw["id"], "shot": raw["shot"], "text": text, "file": raw.get("file"),
            "pause": None if raw.get("pause") is None else _seconds(raw, "pause", 0, f"{label}.pause")}
    if not line["file"]:
        if not text.strip():
            raise MontageError(f"{label} needs its recording in file, or text to estimate it", code="invalid_narration")
        return {**line, "file": None, "seconds": max(.4, len(text.split()) / WORDS_PER_SECOND)}
    path = (root / str(line["file"])).resolve()
    if root not in path.parents or not path.is_file():
        raise MontageError(f"{label}: {line['file']} is not a file of this workspace", status=404, code="media_not_found")
    seconds = media_duration(path)
    if seconds <= 0:
        raise MontageError(f"{label}: the length of {line['file']} cannot be read", code="invalid_narration")
    return {**line, "seconds": seconds}


def _order(lines: list[dict], shots: list[dict]) -> list[tuple[str, float]]:
    """``(shot id, minimum seconds)`` in screen order. The voice is one track, so lines must follow the shots."""
    if any(not isinstance(shot.get("id"), str) or not shot["id"].strip() for shot in shots):
        raise MontageError("Each shot needs an id", code="invalid_narration")
    named = list(dict.fromkeys(line["shot"] for line in lines))
    order = [(shot["id"], _seconds(shot, "min_duration", 0, f"{shot['id']}.min_duration")) for shot in shots] or [(shot, 0.0) for shot in named]
    places = {shot: index for index, (shot, _) in enumerate(order)}
    if len(places) != len(order):
        raise MontageError("Each shot needs its own id", code="invalid_narration")
    missing = [shot for shot in named if shot not in places]
    if missing:
        raise MontageError(f"Lines name shots that are not in shots: {', '.join(missing)}", code="invalid_narration")
    _check_speaking_order(lines, places)
    return order


def _check_speaking_order(lines: list[dict], places: dict[str, int]) -> None:
    for before, line in zip(lines, lines[1:]):
        if places[line["shot"]] < places[before["shot"]]:
            raise MontageError(f"Line {line['id']} goes back to shot {line['shot']}: give lines in speaking order, or split the shot in two",
                               code="invalid_narration")


def _placed(spoken: list[dict], lead: float, gap: float) -> tuple[list[dict], float]:
    placed, clock = [], 0.0
    for index, line in enumerate(spoken):
        clock += line["pause"] if line["pause"] is not None else (gap if index else lead)
        placed.append({"id": line["id"], "start": round(clock, 4), "duration": round(line["seconds"], 4),
                       **({} if line["file"] else {"estimated": True})})
        clock += line["seconds"]
    return placed, clock
