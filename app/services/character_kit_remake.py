"""Making a character again keeps everything of its kit that the new make did not draw.

A 3D make (``model3d.real.make``, ``model3d.anime.make``) and the drawn face write a whole kit under a fixed id. When that
kit already exists the person may have added voices, photos, notes, models, animations or poses to it since. The new face
replaces the old face and nothing else: any field this module does not name is carried over, so a field added to the kit
later is kept too.
"""
from __future__ import annotations

from typing import Any

# They describe the old face (its mouth drawings, its placement, the fingerprint of its base), so they go with it.
_OF_THE_FACE = frozenset({"mouth", "eyes", "mouthMapping", "mouthCandidates", "mouthPrompts", "mouthGenerationMode", "restPose"})
_MAX_PROVENANCE = 500


def _history(existing: dict[str, Any], made: dict[str, Any]) -> list[dict[str, Any]]:
    # The rig and make entries say how the replaced face was made: a reader would take them for the new one.
    entries = made.get("provenance") or []
    replaced = {entry.get("method") for entry in entries} | {"flat-rig"}
    return [*entries, *(entry for entry in existing.get("provenance") or [] if entry.get("method") not in replaced)][:_MAX_PROVENANCE]


def _anchors(existing: dict[str, Any], made: dict[str, Any], kept_poses: list[str]) -> dict[str, Any]:
    old = existing.get("anchors") or {}
    return {**{pose: old[pose] for pose in kept_poses if pose in old and pose != "base"}, **(made.get("anchors") or {})}


def remade_kit(existing: dict[str, Any] | None, made: dict[str, Any], *, name_given: bool = True) -> dict[str, Any]:
    """``made`` on top of the kit that has its id. Poses the make did not draw stay, with their own placement.
    ``name_given`` False keeps the name the kit has now."""
    if not existing:
        return made
    kept = {key: value for key, value in existing.items() if key not in _OF_THE_FACE}
    poses = {**(existing.get("poses") or {}), **(made.get("poses") or {})}
    kit = {**kept, **made, "poses": poses, "anchors": _anchors(existing, made, carried_poses(existing, made)),
           "provenance": _history(existing, made)}
    if not name_given and existing.get("name"):
        kit["name"] = existing["name"]
    return kit


def carried_poses(existing: dict[str, Any] | None, made: dict[str, Any]) -> list[str]:
    """The poses ``remade_kit`` keeps: their drawings are not the new face, so its rig leaves them alone."""
    return sorted(set((existing or {}).get("poses") or {}) - set(made.get("poses") or {}))
