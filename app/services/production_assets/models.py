"""Validate the entire cast and decide which production stages can be reused before submitting jobs."""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

from services.glb_cleanup import CLEANUP as GLB_CLEANUP
from services.media_publication import file_sha256
from services.production_assets import ModelError
from services.production_assets.files import glb_file, glb_name, workspace_file
from services.production_assets.pictures import (
    PICTURE_SIZE, RECIPE, Picture, effective_choice, fingerprint, legacy_fingerprint, model_prompt, validate_seed,
)
from services.production_seeds import default_seed
from services.rigging.catalog import rig_catalog

RIGS = ("humanoid", "prop", "vehicle", "quadruped", "flying", "serpentine", "none")
FIELDS = {"from", "prompt", "glb", "rig", "fallback", "animations", "seed", "height"}
HUMANOID_CLIPS = ["idle", "walk", "dance_bounce", "wave"]
PROFILE_CLIPS = {"prop": ["hover", "bounce", "spin", "wobble"], "vehicle": ["bounce", "wobble"], "quadruped": ["idle", "walk", "run"],
                 "flying": ["hover", "strafe"], "serpentine": ["idle", "wobble"]}
MESH_PRESET = "balanced"        # Hunyuan3D 2 Turbo geometry with Paint 2.0 Turbo texture
NAME = re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")


def check_model_entries(spec: dict) -> None:
    models = spec.get("models")
    if models is None:
        return
    made = [entry for entry in models.values() if not (isinstance(entry, dict) and entry.get("glb"))] if isinstance(models, dict) else []
    if not isinstance(models, dict) or len(made) > 12 or len(models) > 40:
        raise ModelError("spec.models maps up to 40 names to {from, prompt or glb, rig, animations}, at most 12 of them "
                         "made from a picture or a prompt")
    cast = cast_ids(spec)
    for name, entry in models.items():
        _check_model(name, entry, cast)


def _check_model(name: Any, entry: Any, cast: set) -> None:
    if not (isinstance(name, str) and NAME.fullmatch(name)) or not isinstance(entry, dict) or set(entry) - FIELDS:
        raise ModelError(f"models.{name}: a lower-case name and only {', '.join(sorted(FIELDS))}")
    _check_origin_and_rig(name, entry, cast)
    if "seed" in entry:
        validate_seed(entry["seed"], f"models.{name}.seed")
    height = entry.get("height")
    if height is not None and not (isinstance(height, (int, float)) and not isinstance(height, bool) and 0.05 <= height <= 60):
        raise ModelError(f"models.{name}.height is the model's size in metres (0.05-60)")
    _check_clips(name, entry.get("animations"), rig_of(entry, cast))


def _check_clips(name: str, clips: list | None, rig: str) -> None:
    if clips is not None and (not isinstance(clips, list) or not 0 < len(clips) <= 8 or not all(text(c) for c in clips)):
        raise ModelError(f"models.{name}.animations is a list of 1-8 clip names")
    if clips and rig != "none":
        allowed, _ = rig_catalog("humanoid" if rig == "humanoid" else "procedural", rig)
        invalid = [clip for clip in clips if clip not in allowed]
        if invalid:
            raise ModelError(f"models.{name}.animations: {', '.join(invalid)} unavailable for {rig}")


def _check_origin_and_rig(name: str, entry: dict, cast: set) -> None:
    origins = [field for field in ("from", "prompt", "glb") if field in entry]
    if any(not text(entry[field]) for field in origins):
        raise ModelError(f"models.{name}: from, prompt and glb must be non-empty text when supplied")
    if not origins or ("glb" in origins and len(origins) > 1):
        raise ModelError(f"models.{name}: give from (a cast id, stills name or picture URL), a prompt, or a glb in the workspace")
    if "glb" in origins:
        glb_name(entry["glb"], name)
    rig = rig_of(entry, cast)
    if rig not in RIGS:
        raise ModelError(f"models.{name}.rig must be one of {', '.join(RIGS)}")
    if entry.get("fallback") is not None and (rig != "humanoid" or entry["fallback"] not in tuple(PROFILE_CLIPS)):
        raise ModelError(f"models.{name}.fallback is a procedural profile ({', '.join(PROFILE_CLIPS)}) for a humanoid rig")


def rig_of(entry: dict, cast: set) -> str:
    origin = entry.get("from")
    return entry.get("rig") or ("humanoid" if isinstance(origin, str) and origin in cast else "none")


def text(value: Any) -> bool:
    return isinstance(value, str) and 0 < len(value.strip()) <= 2000


def cast_ids(spec: dict) -> set:
    cast = spec.get("cast") if isinstance(spec.get("cast"), list) else []
    return {entry["id"] for entry in cast if isinstance(entry, dict) and isinstance(entry.get("id"), str)}


def _source(production: Any, spec: dict, name: str, entry: dict) -> str | None:
    """The picture a model starts from: a cast portrait (or sheet), a stills entry or a URL."""
    wanted = entry.get("from")
    if not wanted:
        return None
    for table in (production.state.get("cast_single") or {}, production.state.get("cast") or {}, spec.get("stills") or {}):
        if isinstance(table, dict) and wanted in table:
            if not isinstance(table[wanted], str) or not table[wanted]:
                raise ModelError(f"models.{name}.from: no usable picture for {wanted!r}")
            return table[wanted]
    if wanted.startswith(("/api/", "http://", "https://")):
        return wanted
    raise ModelError(f"models.{name}.from: {wanted!r} is not a cast id, a stills name or a picture URL")


def requested_clips(entry: dict, rig: str) -> list[str]:
    return list(entry.get("animations") or (HUMANOID_CLIPS if rig == "humanoid" else PROFILE_CLIPS.get(rig, [])))


def tempo(spec: dict) -> int:
    try:
        return min(180, max(60, int((spec.get("song") or {}).get("bpm") or 120)))
    except (ValueError, TypeError, OverflowError) as error:
        raise ModelError("song.bpm must be a number") from error


@dataclass(frozen=True)
class ModelPlan:
    rig: str
    clips: tuple[str, ...]
    fallback: str | None
    mesh_key: str
    rig_key: str
    picture: Picture | None = None
    glb: str | None = None
    glb_digest: str | None = None

    def rig_request(self, mesh: str, bpm: int, *, fallback: bool = False) -> dict:
        profile = self.fallback if fallback else self.rig
        engine = "humanoid" if profile == "humanoid" else "procedural"
        clips = requested_clips({}, profile) if fallback else list(self.clips)
        return {"source": mesh, "engine": engine, "animations": clips, "animation_bpm": bpm,
                **({} if engine == "humanoid" else {"rig_profile": profile})}


def _plan(production, spec: dict, name: str, entry: dict, rig: str, bpm: int, rig_version: int) -> ModelPlan:
    clips = tuple(requested_clips(entry, rig)) if rig != "none" else ()
    fallback = entry.get("fallback")
    rig_key = fingerprint(rig, clips, fallback, bpm if clips else None, rig_version if rig == "humanoid" else None)
    if entry.get("glb"):
        relative, path = glb_file(production.root, entry["glb"], name)
        digest = file_sha256(path)
        key = fingerprint("glb", relative, digest, GLB_CLEANUP, rig == "humanoid")
        return ModelPlan(rig, clips, fallback, key, rig_key, glb=relative, glb_digest=digest)
    style = spec.get("style") or {}
    source = _source(production, spec, name, entry)
    prompt = model_prompt(entry, source, rig, style.get("image", ""))
    picture = Picture(prompt, PICTURE_SIZE, entry.get("seed", default_seed(production, 7)),
                      *effective_choice(entry, style), source)
    picture.validate(production.ws, f"models.{name}")
    key = fingerprint("generated", RECIPE, picture.params(), MESH_PRESET)
    return ModelPlan(rig, clips, fallback, key, rig_key, picture=picture)


def _legacy_match(kept: dict, entry: dict, plan: ModelPlan, spec: dict) -> bool:
    """Old GLB keys measured only size. The old text-only T-pose also lost its subject."""
    if not kept or "rig_fingerprint" in kept or not plan.picture:
        return False
    source = plan.picture.source
    if not source and plan.rig == "humanoid":
        return False
    restaged = {**entry, "staging": "isolated-2"} if source and plan.rig != "humanoid" else entry
    return kept.get("fingerprint") == legacy_fingerprint(restaged, source, spec)


def _resume(root, kept: dict, plan: ModelPlan, legacy: bool) -> tuple[dict, bool]:
    """Only a landed rig has a list of clips. An empty list is valid for a rigid model."""
    keys = {"fingerprint": plan.mesh_key, "rig_fingerprint": plan.rig_key}
    if not legacy and kept.get("fingerprint") != plan.mesh_key:
        return keys, False
    finished = isinstance(kept.get("clips"), list)
    if (legacy or kept.get("rig_fingerprint") == plan.rig_key) and finished and not kept.get("rig_error") \
            and not kept.get("error") and workspace_file(root, kept.get("file")):
        return {**kept, **keys}, True
    # Keep a reusable mesh, but drop the previous rig's output, error, fallback and clips.
    if workspace_file(root, kept.get("mesh")):
        carry = {field: kept[field] for field in ("mesh", "picture", "mesh_attempt") if field in kept}
        retry = bool(kept.get("rig_error") or (finished and not workspace_file(root, kept.get("file"))))
        return {**keys, **carry, "file": kept["mesh"], "rig_attempt": kept.get("rig_attempt", 0) + retry}, False
    return {**keys, "mesh_attempt": kept.get("mesh_attempt", 0) + 1}, False


def plan_models(production, spec: dict, bpm: int, rig_version: int) -> tuple[dict, dict[str, ModelPlan]]:
    """Build new records on a copy. Invalid later entries cannot overwrite finished work."""
    made = dict(production.state.get("models") or {})
    cast = cast_ids(spec)
    todo = {}
    for name, entry in (spec.get("models") or {}).items():
        plan = _plan(production, spec, name, entry, rig_of(entry, cast), bpm, rig_version)
        kept = made.get(name) or {}
        made[name], ready = _resume(production.root, kept, plan, _legacy_match(kept, entry, plan, spec))
        made[name]["height"] = entry.get("height")
        if not ready:
            todo[name] = plan
    return made, todo
