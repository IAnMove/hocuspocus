"""Small, media-free shot list accepted by MCP and the Video 2D TypeScript compiler."""
from __future__ import annotations

import hashlib
import json
import subprocess
from functools import cache

from fastapi import HTTPException

from services.scene_cels import CEL_SCHEMA
from services.video2d_catalogs import CEL_CATALOG

OPERATION = "scenes.cels.compose"
PRESETS = {e["id"]: e["layer"]["cel"] for e in CEL_CATALOG["entries"] if "layer" in e}
MOVES = ("wide", "medium", "close", "push", "pull", "follow", "accent", "pan", "two")
_ID = {"type": "string", "minLength": 1, "maxLength": 80, "pattern": r"^\S(.*\S)?$"}
_TIME = {"type": "number", "minimum": 0, "maximum": 600}
_SIZE = {"type": "integer", "minimum": 64, "maximum": 7680}
_COORD = {"type": "number", "minimum": -150, "maximum": 250}
_ACTOR, _PLATE = [variant["properties"] for variant in CEL_SCHEMA["oneOf"]]
_OPTIONS = {k: v for k, v in {**_ACTOR, **_PLATE}.items() if k not in ("kind", "speech")}


def _row(fields: dict, *required: str) -> dict:
    return {"type": "object", "properties": fields, "required": list(required), "additionalProperties": False}


def _items(item: dict, maximum: int, minimum: int = 0) -> dict:
    return {"type": "array", "items": item, "minItems": minimum, "maxItems": maximum}


_LAYER = _row({
    "preset": {"enum": list(PRESETS)}, "id": _ID, "name": _ID,
    "x": _COORD, "y": _COORD, "scale": {"type": "number", "minimum": .01, "maximum": 20},
    "parallax": {"type": "number", "minimum": 0, "maximum": 2},
    "showFrom": _TIME, "hideAt": _TIME, "cel": _row(_OPTIONS),
}, "preset")
_SHOT = _row({"move": {"enum": list(MOVES)}, "start": _TIME, "target": _ID, "partner": _ID}, "move", "start")
_SOUND = _row({"start": _TIME, "end": _TIME, "value": {"enum": list("XABCDEFGH")}}, "start", "end", "value")
_LINE = _row({
    "actor": _ID, "id": _ID, "startTime": _TIME, "duration": _TIME,
    "filename": {"type": "string", "minLength": 1, "maxLength": 300, "pattern": r"^[^/\\:\x00-\x1f]+\.[a-zA-Z0-9]+$"},
    "text": {"type": "string", "maxLength": 4000}, "volume": {"type": "number", "minimum": 0, "maximum": 2},
    "driver": _ACTOR["speech"]["items"]["properties"]["driver"],
    "cues": _items({"oneOf": [_SOUND, _ACTOR["cues"]["items"]]}, 10000, 1),
    "language": {"type": "string", "maxLength": 16}, "engine": {"enum": ["auto", "rhubarb", "phoneme"]},
}, "actor", "filename")
PROPERTIES = {
    "workspace": {"type": "string", "pattern": "^[A-Za-z0-9_-]{1,120}$"},
    "name": _ID, "width": _SIZE, "height": _SIZE, "duration": {"type": "number", "minimum": .5, "maximum": 600},
    "fps": {"type": "integer", "enum": [24, 30, 60]}, "direction": {"const": "dialogue", "type": "string"},
    "overShoulder": {"type": "boolean"},
    "layers": _items(_LAYER, 64, 1), "shots": _items(_SHOT, 64, 1), "lines": _items(_LINE, 64),
}
DESCRIPTION = (
    "Compose an editable anime scene from scenes.catalog kind cels, with zero images or video. "
    "Order layers back to front. Give repeated presets unique ids. Override artwork in cel, including actor beats. "
    "shots start at zero and use a visible target layer id except for wide. Use partner with two. "
    "Set direction:'dialogue' with ordered voice lines for automatic timing, reactions, gaze and camera cuts. "
    "In that mode omit startTime and scene duration to fit recordings, or supply explicit beats, shots and times. "
    "Set overShoulder true for editable reverse angles with the listener in the foreground. "
    "For dialogue set workspace and lines[{actor,filename,startTime,text,language}] for automatic local lip-sync "
    "of existing voice files up to 90 s. Supply cues (audio.mouth_cues result.mouthCues, or visemes) to skip analysis. "
    "Default returns a summary. Set full true for result.document to preview, edit or export. Read-only CPU operation."
)


@cache
def _validator():
    # Other production commands use the compiler's catalog and warning helpers
    # in a CPU-only environment that does not validate any scene documents.
    from jsonschema import Draft202012Validator

    return Draft202012Validator(_row(PROPERTIES, "layers"))


def validated_input(data: dict) -> dict:
    """Reject bad drawings before starting the bridge. A layer cannot change its preset's kind."""
    from services.scene2d_validate import AUDIO_EXTENSIONS

    if len(json.dumps(data, allow_nan=False)) > 1024 * 1024:
        raise ValueError("Cel composition exceeds 1 MB")
    error = next(_validator().iter_errors(data), None)
    if error:
        raise ValueError(f"{error.json_path}: {error.message[:180]}")
    for index, layer in enumerate(data["layers"]):
        base = PRESETS[layer["preset"]]
        allowed = _ACTOR if base["kind"] == "actor" else _PLATE
        fields = layer.get("cel", {}).keys()
        if fields - allowed.keys() or ("stroke" in fields and base["kind"] != "brush"):
            raise ValueError(f"layers[{index}]: fields do not match the preset")
    for index, line in enumerate(data.get("lines", [])):
        if "." + line["filename"].rsplit(".", 1)[-1].lower() not in AUDIO_EXTENSIONS:
            raise ValueError(f"lines[{index}]: expected a workspace audio filename")
    return data


def _spoken(line, workspace, workspace_dir, analyzer):
    from services.speech_file_commands import analyze_source, freeze_window, SpeechAnalysisError, SpeechAnalysisUnavailable

    if not workspace or workspace_dir is None:
        raise ValueError("Supply workspace for local voice analysis or include measured cues")
    payload = {"workspace": workspace, "file": line["filename"], "duration": 90, "dialogue": line.get("text", ""),
               "language": line.get("language", ""), "engine": line.get("engine", "auto")}
    try:
        window, source, _ = freeze_window({"version": 1, "input": payload}, workspace_dir)
        analysis = analyze_source(window, source, whole_clip=True, **({"analyzer": analyzer} if analyzer else {}))
    except HTTPException as error:
        raise ValueError("Use a local voice file in the specified workspace, up to 32 MB") from error
    except (SpeechAnalysisError, SpeechAnalysisUnavailable, subprocess.SubprocessError, OSError) as error:
        raise ValueError(f"Voice analysis failed: {error}") from error
    if not analysis.get("mouthCues"):
        raise ValueError("No mouth cues found for this voice")
    return analysis["recognizer"], analysis["mouthCues"], analysis.get("duration"), analysis.get("fallbackReason")


def _check_lines(data: dict) -> None:
    actors = {l.get("id", l["preset"]) for l in data["layers"] if PRESETS[l["preset"]]["kind"] == "actor"}
    dialogue = data.get("direction") == "dialogue"
    if dialogue and not data.get("lines"):
        raise ValueError("Dialogue direction needs at least one line")
    limit = data.get("duration", 600 if dialogue else 8)
    for i, line in enumerate(data.get("lines", [])):
        if not dialogue and "startTime" not in line:
            raise ValueError(f"lines[{i}]: specify startTime or use dialogue direction")
        if line["actor"] not in actors or line.get("startTime", 0) >= limit:
            raise ValueError(f"lines[{i}]: check the actor id and start time")


def prepare(data: dict, workspace_dir, *, analyzer=None) -> tuple[dict, list[dict]]:
    """Precomputed cues keep manual edits and never trigger a file lookup."""
    valid = validated_input(data)
    _check_lines(valid)
    lines, warnings, measured = [], [], {}
    for i, line in enumerate(valid.get("lines", [])):
        if "cues" not in line:
            key = tuple(line.get(k) for k in ("filename", "text", "language", "engine"))
            if key not in measured:
                measured[key] = _spoken(line, valid.get("workspace"), workspace_dir, analyzer)
            driver, cues, duration, reason = measured[key]
            line = {**line, "driver": driver, "cues": cues}
            if duration:
                line["duration"] = duration
            if reason:
                warnings.append({"code": reason, "line": i, "recognizer": line["driver"]})
        lines.append(line)
    if not measured:
        return valid, warnings
    return validated_input({**valid, "lines": lines}), warnings


def prepared(document: dict) -> dict:
    """Same recoverable handoff as effects and speech preparation. Do not write to the user's workspace."""
    digest = hashlib.sha256(json.dumps(document, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    return {"state": "prepared", "sha256": digest}
