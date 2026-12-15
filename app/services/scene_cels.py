"""Closed, bounded drawing instructions for Video 2D cels. No executable scene code."""
from __future__ import annotations

import json
from functools import cache
from pathlib import Path

CEL_SCHEMA = json.loads((Path(__file__).resolve().parents[1] / "shared" / "cel_schema.json").read_text(encoding="utf-8"))
CEL_LAYER = {"type": "object", "required": ["cel", "source"], "properties": {
    "cel": CEL_SCHEMA, "source": {"const": ""}, "sequence": False,
}}


@cache
def _validator():
    # Lightweight production clients also import the document schema, without
    # loading the 2D validation stack. Only actual cel layers need this dependency.
    from jsonschema import Draft202012Validator

    return Draft202012Validator(CEL_LAYER)


def _cue_error(cues: list) -> str:
    end = 0.0
    for cue in cues:
        if cue["start"] >= cue["end"] or cue["start"] < end - 1e-6:
            return "Mouth cues need positive durations and chronological, non-overlapping times"
        end = cue["end"]
    return ""


def _timing_error(cel: dict) -> str:
    beats = cel.get("beats", [])
    if any(a["time"] >= b["time"] for a, b in zip(beats, beats[1:])):
        return "Acting beats need strictly increasing local times"
    speech = cel.get("speech", [])
    if len({s["trackId"] for s in speech}) != len(speech):
        return "Bind a speech track only once per actor"
    for part in [cel, *speech]:
        message = _cue_error(part.get("cues", []))
        if message:
            return message
    return ""


def cel_errors(layers):
    """Also used before rendering directly without a prior validate command."""
    if not isinstance(layers, list):
        return
    for index, layer in enumerate(layers):
        if not isinstance(layer, dict) or layer.get("type") != "cel":
            continue
        error = next(_validator().iter_errors(layer), None)
        message = "Use a catalog cel, empty source and no sequence" if error else _timing_error(layer["cel"])
        if message:
            yield f"layers[{index}].cel", message


def validate_cels(layers) -> None:
    for path, message in cel_errors(layers):
        raise ValueError(f"{path}: {message}")
