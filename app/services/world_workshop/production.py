"""Create portable workspace models, gallery provenance and a new scene without changing existing edits."""
from __future__ import annotations

import hashlib
import math
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory

from services.asset_manifest import publish_generation_sidecar, sidecar_path
from services.mcp_intent import intent_digest
from services.world3d_scenes import World3DSceneError, inspect_scene, store_working_scene
from services.world_workshop import recipes, staging
from services.world_workshop.catalog import HEIGHTS, PUPPET_SCALE
from services.world_workshop.commands import COMPOSE, MAKE
from services.world_workshop.convert import Product
from services.world_workshop.landscape import PALETTES, landscape

MAX_SCENE_BYTES = 96 * 1024 * 1024


@dataclass(frozen=True)
class Asset:
    filename: str
    model: Product
    source: str
    recipe: dict
    height: float


def _asset(source: str, payload: dict, model: Product, label: str) -> Asset:
    if model.size[1] <= 1e-5 or not all(math.isfinite(n) for n in model.size):
        raise World3DSceneError("workshop_geometry", "The model has no measurable height")
    digest = hashlib.sha256(model.data + intent_digest(payload).encode()).hexdigest()[:20]
    name = f"workshop-{source}-{label}-{digest}.glb"
    preset = payload.get("design", {}).get("template", "")
    height = model.size[1] * PUPPET_SCALE if "puppet" in payload else HEIGHTS.get(preset, model.size[1])
    return Asset(name, model, source, payload, height)


def _description(item: dict, asset: Asset, workspace: str) -> dict:
    model = asset.model
    height = item.get("height", asset.height)
    ratio = height / model.size[1]
    result = {"source": asset.source, "file": asset.filename, "url": f"/api/v1/file/{asset.filename}?workspace={workspace}",
              "height": height, "size": [round(n * ratio, 5) for n in model.size], "triangles": model.triangles,
              **{k: item[k] for k in ("id", "preset", "position", "to", "yaw") if k in item}}
    if model.style:
        result["style"] = model.style
    if model.clip:
        # LowPoly64 names a clip after its moving part. It is always the object's own cycle.
        action = "motion" if asset.source == "lowpoly64" else model.clip.lower()
        result.update(clip={"index": 0, "name": model.clip}, action=action, seconds=model.seconds)
    if model.speed:
        result["pace"] = round(model.speed * ratio, 5)
    return result


def _collect(items: list[dict], workspace: str) -> tuple[list[dict], list[Asset]]:
    requests = []
    for item in items:
        if item.get("to") and item["source"] == "skell":
            item.setdefault("action", "walk")
        tool, payload = recipes.request(item)
        requests.append((item, tool, payload))
    models = {}
    placed = []
    for item, tool, payload in requests:
        key = (tool.source, intent_digest(payload))
        if key not in models:
            label = item.get("preset") or "custom"
            asset = _asset(tool.source, payload, recipes.generate(tool, payload, label), label)
            models[key] = asset
            _check_budget(models.values())
        placed.append(_description(item, models[key], workspace))
    return placed, list(models.values())


def _check_budget(assets) -> None:
    if sum(len(asset.model.data) for asset in assets) > MAX_SCENE_BYTES:
        raise World3DSceneError("workshop_budget", "The shot exceeds 96 MiB of unique models. Use fewer moving actors.")


def _stage_assets(directory: Path, assets: list[Asset], workspace: str, intent: str, operation: str) -> None:
    for asset in assets:
        path = directory / asset.filename
        path.write_bytes(asset.model.data)
        params = {"heightM": asset.height, "source": asset.source, "workshop": asset.recipe,
                  "triangles": asset.model.triangles, "clip": asset.model.clip}
        publish_generation_sidecar(path, {"generation_mode": "model3d", "model_type": f"workshop-{asset.source}",
                                         "command_id": intent, "params": params},
                                   output_folder=workspace, tool="model3d", actor="user", capability=operation)


def _publish(folder: Path, root: Path, assets: list[Asset]) -> None:
    created = []
    try:
        for asset in assets:
            target = root / asset.filename
            if target.is_symlink() or sidecar_path(target).is_symlink():
                raise World3DSceneError("workshop_conflict", "A workspace model path is not a regular file", 409)
            if target.exists():
                if target.stat().st_size != len(asset.model.data) or target.read_bytes() != asset.model.data:
                    raise World3DSceneError("workshop_conflict", "A different workspace file already uses the model name", 409)
                continue
            if sidecar_path(target).exists():
                raise World3DSceneError("workshop_conflict", "A workspace manifest already uses this model name", 409)
            for dest in (target, sidecar_path(target)):
                (folder / dest.name).replace(dest)
                created.append(dest)
    except (OSError, World3DSceneError):
        for path in created:
            path.unlink(missing_ok=True)
        raise


def _add_landscape(data: dict, placed: list[dict], assets: list[Asset]) -> None:
    setting = data["setting"]
    if setting not in PALETTES:
        return
    recipe = {"setting": setting, "seed": data["seed"]}
    asset = _asset("scenery", recipe, landscape(setting, data["seed"]), setting)
    assets.append(asset)
    placed.append(_description({"id": "landscape", "position": [0, 0, 0]}, asset, data["workspace"]))


def produce(data: dict, workspace_dir, intent: str, *, compose: bool) -> dict:
    try:
        return _make(data, workspace_dir, intent, compose)
    except OSError as exc:
        raise World3DSceneError("workshop_storage", "Check the workspace storage and permissions", 503) from exc


def _make(data: dict, workspace_dir, intent: str, compose: bool) -> dict:
    workspace = data["workspace"]
    root = Path(workspace_dir(workspace))
    placed, assets = _collect(data["items"] if compose else [data], workspace)
    if compose:
        _add_landscape(data, placed, assets)
        _check_budget(assets)
    root.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory(prefix=".workshop-", dir=root) as tmp:
        folder = Path(tmp)
        _stage_assets(folder, assets, workspace, intent, COMPOSE if compose else MAKE)
        if compose:
            document, warnings = staging.build(data, placed, lambda _: str(folder))
        else:
            result = staging.single(placed[0], workspace, lambda _: str(folder))
        _publish(folder, root, assets)
    if not compose:
        return result
    scene = store_working_scene(workspace, document, workspace_dir, template_id="blank")
    return {"scene": inspect_scene(workspace, scene["sceneId"], workspace_dir), "models": placed, "warnings": warnings}
