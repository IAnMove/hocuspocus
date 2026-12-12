"""The local mesh catalog is shared with the recipe editor. Loading it never starts a worker."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

_FILE = Path(__file__).resolve().parents[1] / "shared" / "local_models_3d.json"
_CATALOG = json.loads(_FILE.read_text(encoding="utf-8"))

PRESETS: dict[str, dict[str, Any]] = _CATALOG["presets"]
DEFAULT_PRESETS = {model["id"]: model["default_preset"] for model in _CATALOG["hunyuan"]}
EXTERNAL_MODELS: list[dict[str, Any]] = _CATALOG["external"]
EXTERNAL_IDS = frozenset(model["id"] for model in EXTERNAL_MODELS)
# Preserve the public capability and worker payloads.
MODELS = [{key: value for key, value in model.items() if key != "default_preset"} for model in _CATALOG["hunyuan"]]
MODELS.extend(EXTERNAL_MODELS)
MODEL_BY_ID = {model["id"]: model for model in MODELS}
