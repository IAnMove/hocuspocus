"""Remote 3D plus independently installed workers. The API process never loads Torch."""
from __future__ import annotations

from functools import lru_cache
from typing import Any

from services import core_remote_3d as remote
from services.model3d_catalog import EXTERNAL_IDS, MODELS
from services.runtime_profiles import APP_DIR


@lru_cache(maxsize=1)
def local_engines() -> frozenset[str]:
    """Take a snapshot on startup. Both sidecars require a restart after installation."""
    ready = set()
    if (APP_DIR / ".runtime/hunyuan3d.managed").is_file():
        from services import model3d_service
        if model3d_service.installation_status()["installed"]:
            ready.add("hunyuan3d")
    if (APP_DIR / ".runtime/trellis2.managed").is_file():
        from services import model3d_external
        status = model3d_external.installation_status("trellis2")
        if status["installed"] and status["compatible"]:
            ready.add("trellis2")
    return frozenset(ready)


def enabled_models() -> list[dict]:
    ready = local_engines()
    return [model for model in MODELS if
            (model["id"] if model["id"] in EXTERNAL_IDS else "hunyuan3d") in ready]


def capabilities() -> dict[str, Any]:
    result = remote.capabilities()
    if local_engines():
        from services import model3d_service
        local = model3d_service.capabilities()
        allowed = {model["id"] for model in enabled_models()}
        local["models"] = [m for m in local["models"] if m["id"] in allowed]
        local["presets"] = [p for p in local["presets"] if p["model_id"] in allowed]
        local["active_jobs"] += result["active_jobs"]
        result.update(local)
    return result


def start_job(
    *,
    body: dict[str, Any],
    image_paths: dict[str, str],
    output_dir: str,
    source_mesh_path: str | None = None,
    workspace: str = "default",
) -> dict[str, Any]:
    # The router resolves and pins the provider before validating source files.
    if body.get("provider") == "local":
        from services import model3d_service
        model_id = body.get("model_id") or model3d_service.PRESETS["balanced"]["model_id"]
        if model_id not in {model["id"] for model in enabled_models()}:
            raise ValueError("This 3D engine is not installed. Use Add features in Pinokio and restart.")
        if not image_paths:
            raise ValueError("Local 3D in the lightweight studio requires a reference image.")
        return model3d_service.start_job(body=body, image_paths=image_paths, output_dir=output_dir,
                                         source_mesh_path=source_mesh_path, workspace=workspace)
    merged = dict(body)
    if source_mesh_path:
        merged["source_model"] = source_mesh_path
    return remote.start_job(
        merged, workspace=str(workspace or "default"), output_dir=output_dir,
        resolved_images={view: path for view, path in image_paths.items() if path},
    )


def get_job(job_id: str) -> dict[str, Any] | None:
    job = remote.get_job(job_id)
    if job is None and local_engines():
        from services import model3d_service
        return model3d_service.get_job(job_id)
    return job


def cancel_job(job_id: str) -> dict[str, Any] | None:
    job = remote.cancel_job(job_id)
    if job is None and local_engines():
        from services import model3d_service
        return model3d_service.cancel_job(job_id)
    return job


def cancel_all_jobs() -> int:
    count = remote.cancel_all_jobs()
    if local_engines():
        from services import model3d_service
        count += model3d_service.cancel_all_jobs()
    return count


def busy_jobs(workspace: str, workspace_dir: str) -> list[dict]:
    jobs = remote.busy_jobs(workspace, workspace_dir)
    if local_engines():
        from services import model3d_service
        jobs.extend(model3d_service.busy_jobs(workspace, workspace_dir))
    return jobs
