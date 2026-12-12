"""Named looks expanded from productions that already rendered (app/shared/style_presets.json).

``anime`` is the promo musical style. ``riso-zine`` is the Love the Machine
look without its DHH-specific footer and lip-sync line (those go in the spec).
``omarchy-desktop`` is keyboard-first (native desktop, no on-screen singer).
``neo-noir-realista`` is City of Windows.
``ps1-backplates`` uses Qwen flat backgrounds and authored native 3D actors.
"""
from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any

from services.production_image_defaults import image_style_defaults
from services.production_backplates import PRESET as BACKPLATE_PRESET, ERROR as BACKPLATE_ERROR, validate_backplate_shots

UNKNOWN_PRESET = "unknown_style_preset"
PRESET_IDS = ("anime", "riso-zine", "omarchy-desktop", "neo-noir-realista", BACKPLATE_PRESET)
PRESETS: dict[str, dict] = json.loads((Path(__file__).resolve().parents[1] / "shared" / "style_presets.json").read_text(encoding="utf-8"))["entries"]


def expand_style_preset(spec: Any, *, preview: bool = False) -> Any:
    """Fill style from a preset. Keys set beside the preset replace those fields."""
    if not isinstance(spec, dict):
        return spec
    style = spec.get("style")
    if not isinstance(style, dict):
        return spec
    base = _preset_fields(style.get("preset")) if "preset" in style else {}
    overlay = {key: value for key, value in style.items() if key != "preset"}
    merged = {**base, **overlay}
    if preview and "image_model" not in overlay:
        # The actual default depends on capacity. A preview needs the look but never a hardware probe.
        merged.pop("image_model", None)
        if "image_steps" not in overlay:
            merged.pop("image_steps", None)
    else:
        merged = image_style_defaults(merged, overlay)
    expanded = {**spec, "style": merged}
    if style.get("preset") == BACKPLATE_PRESET:
        # Keep the id so saved/expanded specs are checked again on resume.
        expanded["style"]["preset"] = BACKPLATE_PRESET
        try:
            validate_backplate_shots(expanded)
        except ValueError as error:
            from services.production_spec import ProductionError
            raise ProductionError(BACKPLATE_ERROR, str(error)) from error
    return expanded


def _preset_fields(name: Any) -> dict:
    if isinstance(name, str) and name in PRESETS:
        return copy.deepcopy(PRESETS[name])
    from services.production_spec import ProductionError
    raise ProductionError(UNKNOWN_PRESET, f"unknown style preset {name}")
