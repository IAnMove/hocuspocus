"""Shared procedural rig profiles and animation IDs, independent of engine installation and job state."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

_FILE = Path(__file__).resolve().parents[2] / "shared" / "rig_profiles.json"
_CATALOG = json.loads(_FILE.read_text(encoding="utf-8"))
ANIMATIONS: list[dict[str, str]] = [{"id": name, **row} for name, row in _CATALOG["animations"].items()]
ANIMATION_IDS = set(_CATALOG["animations"])

# These profiles tune the procedural chain and its clip selection.
# Semantic humanoid retargeting has a separate catalog below.
RIG_PROFILES: list[dict[str, Any]] = [{"id": name, **row} for name, row in _CATALOG["profiles"].items()]
RIG_PROFILES_BY_ID = {profile["id"]: profile for profile in RIG_PROFILES}
DEFAULT_RIG_PROFILE = "prop"


def rig_catalog(engine: str, profile: str) -> tuple[set[str], dict[str, str]]:
    """Clip ids the engine accepts for ``profile``, and the glTF animation name of each id."""
    if engine == "humanoid":
        from services.humanoid_rig.names import CLIP_IDS, CLIP_LABELS

        return set(CLIP_IDS), dict(CLIP_LABELS)

    allowed = (RIG_PROFILES_BY_ID.get(profile) or {}).get("allowed_animations") or ()
    return set(allowed), {item["id"]: item["label"] for item in ANIMATIONS}
