"""Early checks and a read-only job and binding report for production.run with dry_run."""
from __future__ import annotations

from pathlib import Path

from fastapi import HTTPException

from services import production_rooms as rooms
from services import production_splat as splat
from services.production_assets import ModelError
from services.production_assets.files import glb_file
from services.production_assets.models import cast_ids, check_model_entries, requested_clips, rig_of
from services.production_assets.pictures import PICTURE_SIZE, effective_choice, validate_seed
from services.production_assets.sets import check_sets, picture_parts, set_kind
from services.production_template_fit import model_bindings, scene_uses, template_id
from services.set_skins import source_files


def _check_sources(spec: dict, root: Path | None) -> None:
    cast = cast_ids(spec)
    stills = spec.get("stills") if isinstance(spec.get("stills"), dict) else {}
    for name, entry in (spec.get("models") or {}).items():
        if root is not None and entry.get("glb"):
            glb_file(root, entry["glb"], name)
        origin = entry.get("from")
        if origin and origin not in cast and origin not in stills and not origin.startswith("/api/"):
            raise ModelError(f"models.{name}.from must refer to a cast member, still or local picture URL")


def _check_set(name: str, entry: dict, root: Path | None, workspace: str) -> None:
    kind = set_kind(entry)
    if kind and kind.name == "splat":
        if "file" not in entry:
            raise ModelError(f"sets.{name}: {splat.LICENCE}")
        if root is not None and not splat.workspace_splat(root, entry["file"]):
            raise ModelError(f"sets.{name}.file must be a .ply or .spz inside the workspace")
    if kind and kind.name == "room" and root is not None:
        try:
            source_files(entry.get("skin", {}), None, {}, root, workspace)
            if entry.get("props"):
                rooms.prop_objects(entry, root)
        except (HTTPException, OSError, ValueError, TypeError, KeyError) as error:
            raise ModelError(f"sets.{name}: {error}") from error
    if "seed" in entry:
        count = len(picture_parts(kind, entry, ""))
        validate_seed(entry["seed"] + max(0, count - 1), f"sets.{name}.seed")


def asset_problems(spec: dict, root=None, workspace: str | None = None) -> list[dict]:
    """The new-production gate can check declarations and local paths before song and cast generation."""
    if not spec.get("sets") and not spec.get("models"):
        return []
    folder = Path(root) if root is not None else None
    try:
        check_sets(spec)
        check_model_entries(spec)
        _check_sources(spec, folder)
        for name, entry in (spec.get("sets") or {}).items():
            _check_set(name, entry, folder, workspace or "default")
    except ModelError as error:
        return [{"code": "invalid_asset", "message": str(error)}]
    return []


def _choice(entry: dict, style: dict) -> dict:
    if not isinstance(entry.get("image_model") or style.get("image_model"), str):
        return {"image_model": "auto"}
    model, steps = effective_choice(entry, style)
    return {"image_model": model, "image_steps": steps}


def _set_row(entry: dict, style: dict) -> dict:
    kind = set_kind(entry)
    name = kind.name if kind else "painted"
    parts = picture_parts(kind, entry, style.get("image", ""))
    row = {"kind": name, "images": {part or "background": size for part, (_, size) in parts.items()}, "uses": []}
    if parts:
        row.update({"image_model": "room_default"} if name == "room" else _choice(entry, style))
    return row


def _model_row(entry: dict, style: dict, cast: set) -> dict:
    rig = rig_of(entry, cast)
    source = "glb" if entry.get("glb") else "reference" if entry.get("from") else "prompt"
    row = {"source": source, "rig": rig, "uses": []}
    if source != "glb":
        row.update(resolution=PICTURE_SIZE, **_choice(entry, style))
    if rig != "none":
        row["animations"] = requested_clips(entry, rig)
    return row


def _bind(spec: dict, shots: list[dict], models: dict, sets: dict) -> None:
    for key, config in scene_uses(spec, shots):
        location = {"shot": key, "template": template_id(config)}
        background = config.get("background")
        name = background.get("source") if isinstance(background, dict) else background
        if isinstance(name, str) and name in sets:
            sets[name]["uses"].append({**location, "slot": "background"})
        for role, entry in model_bindings(config):
            source = entry.get("source")
            if isinstance(source, str) and source in models:
                models[source]["uses"].append({**location, "slot": role})


def asset_report(spec: dict, shots: list[dict], blocking: list[dict]) -> dict:
    """Count first-pass requests only. No prompts, media URLs, workspace paths, hardware probes or cache reads."""
    if not spec.get("models") and not spec.get("sets"):
        return {}
    if any(issue["code"] == "invalid_asset" for issue in blocking):
        return {"procedural_assets": {"blocked": True}}
    style = spec.get("style") if isinstance(spec.get("style"), dict) else {}
    cast = cast_ids(spec)
    models = {name: _model_row(entry, style, cast) for name, entry in (spec.get("models") or {}).items()}
    sets = {name: _set_row(entry, style) for name, entry in (spec.get("sets") or {}).items()}
    _bind(spec, shots, models, sets)
    meshes = sum(row["source"] != "glb" for row in models.values())
    first_pass = {
        "images": meshes + sum(len(row["images"]) for row in sets.values()),
        "meshes": meshes,
        "rigs": sum(row["rig"] != "none" for row in models.values()),
    }
    return {"procedural_assets": {"first_pass": first_pass, "sets": sets, "models": models}}
