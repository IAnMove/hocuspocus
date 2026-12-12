"""Validate the entire cast and decide which production stages can be reused before submitting jobs."""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

from services.glb_cleanup import CLEANUP as GLB_CLEANUP
from services.media_publication import file_sha256
from services.model3d_catalog import DEFAULT_PRESETS, MODEL_BY_ID
from services.production_assets import ModelError, saved_records
from services.production_assets.files import glb_file, glb_name, model_file, picture_file, workspace_file
from services.production_assets.pictures import (
    PICTURE_SIZE, RECIPE, Picture, effective_choice, fingerprint, legacy_fingerprint, model_prompt, validate_seed,
)
from services.production_seeds import default_seed
from services.rigging.catalog import rig_catalog

RIGS = ("humanoid", "prop", "vehicle", "quadruped", "flying", "serpentine", "none")
GENERATION_FIELDS = {"model_id", "image_model", "image_steps"}
HUMANOID_CLIPS = ["idle", "walk", "dance_bounce", "wave"]
PROFILE_CLIPS = {"prop": ["hover", "bounce", "spin", "wobble"], "vehicle": ["bounce", "wobble"], "quadruped": ["idle", "walk", "run"],
                 "flying": ["hover", "strafe"], "serpentine": ["idle", "wobble"]}
MESH_PRESET = "balanced"        # Hunyuan3D 2 Turbo geometry with Paint 2.0 Turbo texture
NAME = re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")


MODEL_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "properties": {
        "from": {"type": "string", "description": "Cast id, stills key or local picture URL to stage before meshing"},
        "prompt": {"type": "string", "description": "Subject to draw when no reference is supplied"},
        "glb": {"type": "string", "description": "Existing workspace GLB, skips image and mesh generation"},
        "model_id": {"enum": list(MODEL_BY_ID), "description": "Optional local mesh engine. Omit to use the active provider."},
        "image_model": {"type": "string", "minLength": 1, "maxLength": 120},
        "image_steps": {"type": "integer"},
        "seed": {"type": "integer"},
        "rig": {"enum": list(RIGS)},
        "fallback": {"enum": list(PROFILE_CLIPS)},
        "animations": {"type": "array", "items": {"type": "string"}, "minItems": 1, "maxItems": 8},
        "height": {"type": "number", "minimum": 0.05, "maximum": 60},
    },
}
FIELDS = frozenset(MODEL_SCHEMA["properties"])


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
    _check_generation(name, entry)
    if "seed" in entry:
        validate_seed(entry["seed"], f"models.{name}.seed")
    height = entry.get("height")
    if height is not None and not (isinstance(height, (int, float)) and not isinstance(height, bool) and 0.05 <= height <= 60):
        raise ModelError(f"models.{name}.height is the model's size in metres (0.05-60)")
    _check_clips(name, entry.get("animations"), rig_of(entry, cast))


def _check_generation(name: str, entry: dict) -> None:
    if entry.get("glb") and GENERATION_FIELDS.intersection(entry):
        raise ModelError(f"models.{name}: a supplied GLB takes no image or mesh generation settings")
    model_id = entry.get("model_id")
    if "model_id" in entry and (not isinstance(model_id, str) or model_id not in MODEL_BY_ID):
        raise ModelError(f"models.{name}.model_id must name a supported local 3D model")
    model = entry.get("image_model")
    if "image_model" in entry and (not isinstance(model, str) or not model.strip() or len(model) > 120):
        raise ModelError(f"models.{name}.image_model must be a model selector")
    if "image_steps" in entry and type(entry["image_steps"]) is not int:
        raise ModelError(f"models.{name}.image_steps must be an integer")


def mesh_options(model_id: str | None) -> dict:
    """An explicit local model never inherits a cloud provider or another engine's preset."""
    if not model_id:
        return {"preset": MESH_PRESET}
    result = {"provider": "local", "model_id": model_id}
    if model_id in DEFAULT_PRESETS:
        result["preset"] = DEFAULT_PRESETS[model_id]
    return result


def _check_clips(name: str, clips: list | None, rig: str) -> None:
    if clips is not None and (not isinstance(clips, list) or not 0 < len(clips) <= 8 or not all(text(c) for c in clips)):
        raise ModelError(f"models.{name}.animations is a list of 1-8 clip names")
    if clips and rig == "none":
        raise ModelError(f"models.{name}.animations needs a rig. Play an existing GLB clip on the scene slot instead")
    if clips:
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
    if "rig" in entry and entry["rig"] not in RIGS:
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


def model_source(spec: dict, name: str, entry: dict, state: dict | None = None) -> str | None:
    """The picture a model starts from: a cast portrait (or sheet), a stills entry or a URL."""
    wanted = entry.get("from")
    if not wanted:
        return None
    if state is None and wanted in cast_ids(spec):
        return None  # The portrait is a future output when checking a new production.
    state = state or {}
    for table in (state.get("cast_single"), state.get("cast"), spec.get("stills")):
        if isinstance(table, dict) and wanted in table:
            if not isinstance(table[wanted], str) or not table[wanted]:
                raise ModelError(f"models.{name}.from: no usable picture")
            return table[wanted]
    if wanted.startswith("/api/"):
        return wanted
    raise ModelError(f"models.{name}.from must refer to a cast member, still or local picture URL")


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
    picture_key: str | None = None
    model_id: str | None = None
    glb: str | None = None
    glb_digest: str | None = None

    def mesh_request(self, picture_url: str) -> dict:
        body = {"image_path": picture_url, **mesh_options(self.model_id)}
        if self.model_id and self.picture:
            # Every local mesh engine accepts an unsigned 32-bit seed, or -1 for a fresh draw.
            body["seed"] = -1 if self.picture.seed < 0 else self.picture.seed % 2**32
        return body

    def rig_request(self, mesh: str, bpm: int, *, fallback: bool = False) -> dict:
        profile = self.fallback if fallback else self.rig
        engine = "humanoid" if profile == "humanoid" else "procedural"
        clips = requested_clips({}, profile) if fallback else list(self.clips)
        return {"source": mesh, "engine": engine, "animations": clips, "animation_bpm": bpm,
                **({} if engine == "humanoid" else {"rig_profile": profile})}


def _picture_key(production, name: str, picture: Picture) -> str:
    """A local reference can be repainted under the same name between runs."""
    params = picture.params()
    if picture.source:
        path = picture_file(picture.source, name, root=production.root, workspace=production.ws,
                            uploads=getattr(production, "uploads", None))
        if path is not None:
            from services.studio_image_resources import file_identity
            try:
                return fingerprint("picture", RECIPE, params, file_identity(path))
            except (OSError, ValueError) as error:
                raise ModelError(f"models.{name}.from: the reference changed or is unavailable") from error
    return fingerprint("picture", RECIPE, params)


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
    source = model_source(spec, name, entry, production.state)
    prompt = model_prompt(entry, source, rig, style.get("image", ""))
    picture = Picture(prompt, PICTURE_SIZE, entry.get("seed", default_seed(production, 7)),
                      *effective_choice(entry, style), source)
    picture.validate(production.ws, f"models.{name}")
    model_id = entry.get("model_id")
    picture_key = _picture_key(production, name, picture)
    key = fingerprint("mesh", picture_key, mesh_options(model_id))
    return ModelPlan(rig, clips, fallback, key, rig_key, picture=picture, picture_key=picture_key, model_id=model_id)


def _legacy_match(kept: dict, entry: dict, plan: ModelPlan, spec: dict) -> bool:
    """Old GLB keys measured only size. The old text-only T-pose also lost its subject."""
    if not kept or "rig_fingerprint" in kept or not plan.picture:
        return False
    source = plan.picture.source
    if not source and plan.rig == "humanoid":
        return False
    restaged = {**entry, "staging": "isolated-2"} if source and plan.rig != "humanoid" else entry
    return kept.get("fingerprint") == legacy_fingerprint(restaged, source, spec)


def _picture_for_mesh(root, kept: dict, plan: ModelPlan) -> dict:
    """A changed engine or a missing mesh can reuse a staged picture. A failed generation may need a new draw."""
    if not plan.picture or kept.get("error") or kept.get("picture_fingerprint") != plan.picture_key:
        return {}
    if not workspace_file(root, kept.get("picture_file")):
        return {}
    return {"picture_file": kept["picture_file"], "picture": kept.get("picture")}


def _resume(root, kept: dict, plan: ModelPlan, legacy: bool) -> tuple[dict, bool]:
    """Only a landed rig has a list of clips. An empty list is valid for a rigid model."""
    keys = {"fingerprint": plan.mesh_key, "rig_fingerprint": plan.rig_key}
    if plan.picture:
        keys["picture_fingerprint"] = plan.picture_key
    if plan.model_id:
        keys["mesh_model"] = plan.model_id
    if not legacy and kept.get("fingerprint") != plan.mesh_key:
        if kept.get("mesh_model") != plan.model_id:
            keys.update(_picture_for_mesh(root, kept, plan))
        return keys, False
    finished = isinstance(kept.get("clips"), list) and all(isinstance(clip, str) for clip in kept["clips"])
    output = model_file(root, kept.get("file"))
    rig_matches = legacy or kept.get("rig_fingerprint") == plan.rig_key
    if output and finished and rig_matches and not kept.get("rig_error") and not kept.get("error"):
        return {**kept, **keys}, True
    return _pending(root, kept, plan, keys, lost_file=finished and not output), False


def _pending(root, kept: dict, plan: ModelPlan, keys: dict, *, lost_file: bool) -> dict:
    # Keep a reusable mesh, but drop the previous rig's output, error, fallback and clips.
    if model_file(root, kept.get("mesh")):
        carry = {field: kept[field] for field in ("mesh", "picture", "picture_file", "mesh_attempt") if field in kept}
        retry = bool(kept.get("rig_error") or lost_file)
        return {**keys, **carry, "file": kept["mesh"], "rig_attempt": kept.get("rig_attempt", 0) + retry}
    keys.update(_picture_for_mesh(root, kept, plan))
    retry = bool(kept.get("error") or kept.get("mesh"))
    return {**keys, "mesh_attempt": kept.get("mesh_attempt", 0) + retry}


def plan_models(production, spec: dict, bpm: int, rig_version: int) -> tuple[dict, dict[str, ModelPlan]]:
    """Build new records on a copy. Invalid later entries cannot overwrite finished work."""
    entries = spec.get("models") or {}
    made = saved_records(production.state, "models", entries)
    cast = cast_ids(spec)
    todo = {}
    for name, entry in entries.items():
        plan = _plan(production, spec, name, entry, rig_of(entry, cast), bpm, rig_version)
        kept = made.get(name) or {}
        made[name], ready = _resume(production.root, kept, plan, _legacy_match(kept, entry, plan, spec))
        made[name]["height"] = entry.get("height")
        if not ready:
            todo[name] = plan
    return made, todo
