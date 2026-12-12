"""Textured, rigged 3D models for a production, made once and in one batch before the frames.

``spec.models`` maps a name to a source, optional image and mesh selectors, and rig settings.

- ``from`` is a cast id (its plain portrait is used), a ``stills`` name or a picture URL; an object with no
  picture gives a ``prompt`` instead and gets one from the production's image model.
- ``model_id`` selects a local engine. An omitted selector retains the profile's default 3D provider.
  ``image_model`` and ``image_steps`` override the production style for this picture.
- A character (``rig: "humanoid"``, the default for a cast id) is first redrawn in a T-pose from its portrait,
  because the humanoid rig needs one; a rigged model's clips follow the song's tempo.
- ``rig`` is ``humanoid``, a procedural profile (prop, vehicle, quadruped, flying, serpentine) or ``none``.
- ``glb`` is a model already in the workspace (``ape.glb`` or ``pack/ape.glb``): it skips the picture and the
  mesh and is only rigged. A path that climbs out of the workspace is refused.
  ``fallback`` is the procedural profile a humanoid rig falls back to when the body is not one it can rig
  (legs together, arms down, a tail).

``height`` (metres) is the model's real size in a scene; without it every model stands 1.7 m tall. It does not
remake the model.

``spec.sets`` maps a name to ``{prompt, seed, staging}``: a painted set for a scene3d ``background``. ``staging``
``floor`` (the default) draws it with a fixed recipe (eye-level, an open floor across the lower third, a clear
horizon, nobody in it) so the projected floor has ground to stand on; ``backdrop`` asks only for a far view with a
clear horizon and nobody in it; ``none`` sends the prompt and the look as written. ``floor`` and ``backdrop`` leave
out the look's sentences that put people in the picture; dry_run lists them (``set_report``).
``{kind: "diorama", ...}`` is a set built in 3D instead (``production_diorama``).

Every picture (sets included), then every generated mesh, then every rig is submitted together, so each model
loads once. A scene3d ``cast`` entry names a model, and a ``background`` a set, by its name
(``production_scene3d.resolve_media``).
"""
from __future__ import annotations

import hashlib
import json
import time
from typing import Any, Callable

from services.media_publication import file_sha256
from services.production_assets import ModelError
from services.production_assets.files import glb_file as _glb_file, model_file, workspace_file, workspace_rel
from services.production_assets.models import ModelPlan, check_model_entries, plan_models, rig_of, tempo
from services.production_assets.pictures import (
    RECIPE, SET_LEAD, SET_STAGING, legacy_fingerprint as _fingerprint, production_intent, scenery_look, scenery_parts, set_prompt,
)
from services.production_assets.sets import assemble, check_sets, set_jobs as _set_jobs, set_report
from services.glb_cleanup import CLEANUP as GLB_CLEANUP
from services.humanoid_rig.rig import RIG_VERSION
from services.production_control import sleep_until

WAVE = 4                        # model3d_service._MAX_ACTIVE_JOBS
_DONE = ("completed", "failed", "cancelled", "discarded", "error")


def check_models(spec: dict) -> None:
    check_sets(spec)
    check_model_entries(spec)


def _digest(value: str) -> str:
    """Intents follow their input: a retry with a new picture or mesh is a new job, a resume replays the same one."""
    return hashlib.sha256(value.encode()).hexdigest()[:12]


def _job(reply: dict) -> dict:
    result = reply.get("result") if isinstance(reply.get("result"), dict) else {}
    return result or reply


def _submit(production: Any, operation: str, intent: str, payload: dict) -> tuple[str | None, str | None]:
    """(job id, None), or (None, why it was not admitted): a refusal, a tool error or an uninstalled engine."""
    reply = production.mcp(operation, {"version": 1, "intent_id": production_intent(intent),
                                       "input": {"workspace": production.ws, **payload}})
    job = None if reply.get("status") == "failed" or reply.get("_is_error") else _job(reply).get("job_id")
    if job:
        return job, None
    error = reply.get("error") if isinstance(reply.get("error"), dict) else {"message": reply.get("error") or reply}
    return None, str(error.get("message") or error)[:200]


def _await(production: Any, operation: str, jobs: dict[str, tuple[str | None, str | None]], poll: float = 5,
           sleep=time.sleep) -> dict[str, dict]:
    """Final job record per name; a job that was never admitted is reported failed with the reason."""
    done = {name: {"status": "failed", "error": f"not admitted: {why}"} for name, (job, why) in jobs.items() if not job}
    jobs = {name: job for name, (job, _why) in jobs.items()}
    unknown: dict[str, int] = {}
    while len(done) < len(jobs):
        for name, job in jobs.items():
            if name in done:
                continue
            record = _job(production.mcp(operation, {"version": 1, "input": {"workspace": production.ws, "job_id": job}}))
            if record.get("status") in _DONE:
                done[name] = record
            elif not record.get("status"):     # the queue forgot the job (a restart, or long finished): stop asking
                unknown[name] = unknown.get(name, 0) + 1
                if unknown[name] >= 5:
                    done[name] = {"status": "failed", "error": "job lost"}
        if len(done) < len(jobs):
            sleep_until(getattr(production, "_cancel", None), poll, sleep)
    return done


def _picture_jobs(production: Any, todo: dict[str, ModelPlan], made: dict, pictures: dict) -> dict[str, str | None]:
    jobs = {}
    for name, plan in todo.items():
        record = made[name]
        if not plan.picture or record.get("mesh"):
            continue
        if record.get("picture_file"):
            pictures[name] = record["picture"] = _picture_url(production, record)
            continue
        attempt = production._attempt("model_picture_attempts", name)
        jobs[name] = plan.picture.submit(production, f"model-{name}", attempt)
    return jobs


def _picture_url(production, record: dict) -> str:
    """Preserve the exact URL for journal replay, or re-upload the staged workspace file if the copy expired."""
    url = record.get("picture") or ""
    if isinstance(url, str) and url.startswith("/api/v1/uploads/"):
        name = url.removeprefix("/api/v1/uploads/")
        if not hasattr(production, "uploads") or (name in production.state.get("uploads", []) and workspace_file(production.uploads, name)):
            return url
    return production.upload(record["picture_file"])[1]


def _collect_pictures(production: Any, jobs: dict, made: dict, sets: dict, pictures: dict) -> None:
    for name, file in production.wait(jobs).items():
        is_set = name.startswith("set:")
        set_name, _, part = name[4:].partition(":")
        record = sets[set_name] if is_set else made[name]
        if not file or not workspace_file(production.root, file):
            record["error"] = f"picture failed ({production.failures.get(name, 'no output')})"
        elif part:
            record.setdefault("pictures", {})[part] = file
        elif is_set:
            record.update(picture_file=file, url=production.upload(file)[1])
        else:
            pictures[name] = production.upload(file)[1]
            record.update(picture=pictures[name], picture_file=file)
    for name in sorted({key.split(":")[1] for key in jobs if key.startswith("set:")}):
        assemble(production, name, sets[name])
    production.save()


def _in_waves(production: Any, status: str, requests: dict[str, Callable[[], tuple[str | None, str | None]]], sleep) -> dict[str, dict]:
    """Submit at most WAVE jobs at a time: the 3D and rig services refuse a fifth active job ("Too many queued")."""
    done: dict[str, dict] = {}
    names = list(requests)
    for start in range(0, len(names), WAVE):
        done.update(_await(production, status, {name: requests[name]() for name in names[start:start + WAVE]}, sleep=sleep))
    return done


def _mesh_job(production: Any, name: str, picture: str, record: dict, plan: ModelPlan) -> Callable:
    key = _digest(json.dumps([picture, record["fingerprint"], record.get("mesh_attempt", 0)]))
    intent = f"{production.id}-mesh-{name}-{key}"
    return lambda: _submit(production, "model3d.generate", intent, plan.mesh_request(picture))


def _land_meshes(production, todo: dict[str, ModelPlan], made: dict, pictures: dict, sleep) -> None:
    jobs = {name: _mesh_job(production, name, picture, made[name], todo[name]) for name, picture in pictures.items()}
    for name, record in _in_waves(production, "model3d.status", jobs, sleep).items():
        output = record.get("filename")
        if record.get("status") != "completed" or not model_file(production.root, output):
            made[name]["error"] = f"mesh {record.get('status')}: {str(record.get('error') or 'missing output')[:120]}"
            continue
        made[name].update(mesh=output, file=output)


def _meshes_and_rigs(production: Any, bpm: int, todo: dict[str, ModelPlan], pictures: dict, made: dict, sleep) -> None:
    _land_meshes(production, todo, made, pictures, sleep)
    rigs = {}
    for name, plan in todo.items():
        record = made[name]
        if plan.glb and not record.get("mesh"):
            mesh = _cleaned(production, name, plan.glb, standing=plan.rig == "humanoid", digest=plan.glb_digest)
            record.update(mesh=mesh, file=mesh)
        if record.get("mesh") and plan.rig != "none":
            rigs[name] = _rig_job(production, name, plan.rig_request(record["mesh"], bpm), record)
    production.save()
    _land_rigs(production, made, _in_waves(production, "model3d.rig.status", rigs, sleep))
    _fall_back(production, todo, made, [name for name in rigs if made[name].get("rig_error")], bpm, sleep)


def _rig_job(production: Any, name: str, request: dict, record: dict) -> Callable:
    """A crash replays the same job. Replaced input, lost output and actual errors need a fresh journal entry."""
    identity = [request, record["fingerprint"], record["rig_fingerprint"],
                record.get("mesh_attempt", 0), record.get("rig_attempt", 0)]
    intent = f"{production.id}-rig-{name}-{_digest(json.dumps(identity, sort_keys=True))}"
    return lambda: _submit(production, "model3d.rig", intent, request)


def _cleaned(production: Any, name: str, glb: str, *, standing: bool, digest: str | None = None) -> str:
    """The model's cleaned copy, named by the original's content and the clean-up: a clean-up that changes the mesh
    changes the file name, so rigs and clips made from an earlier copy are not taken for this one."""
    from pathlib import PurePosixPath
    from services.glb_cleanup import clean_glb
    relative, source = _glb_file(production.root, glb, name)
    digest = _digest(f"{digest or file_sha256(source)}:{GLB_CLEANUP}:{standing}")
    target = str(PurePosixPath(relative).with_name(f"{PurePosixPath(relative).stem}.clean-{digest}.glb"))
    destination = production.root / target
    if destination.is_symlink() or not destination.resolve().is_relative_to(production.root.resolve()):
        raise ModelError(f"models.{name}.glb: invalid clean-up path in the workspace")
    if fixes := clean_glb(source, destination, standing=standing):
        production.log(f"model {name}: {'; '.join(fixes)}; rigging {target}")
        return target
    return relative


def _fall_back(production: Any, todo: dict, made: dict, failed: list[str], bpm: int, sleep) -> None:
    """A refused humanoid rig is done again with the model's fallback profile. A humanoid rig that was lost or
    not admitted (no refusal) falls back the same way so the video gets made, but keeps its error: the next run
    asks for the humanoid rig again."""
    refused = [name for name in failed if todo[name].fallback]
    for name in refused:
        made[name]["rigged_as"] = todo[name].fallback
        error = made[name]["rig_error"]
        if "not_humanoid" in error:
            production.log(f"model {name}: humanoid rig refused ({made[name].pop('rig_error')}), using the {made[name]['rigged_as']} profile")
        else:
            production.log(f"model {name}: humanoid rig {error}; using the {made[name]['rigged_as']} profile, the next run asks for it again")
    fallbacks = {
        name: _rig_job(production, name, todo[name].rig_request(made[name]["mesh"], bpm, fallback=True), made[name])
        for name in refused
    }
    _land_rigs(production, made, _in_waves(production, "model3d.rig.status", fallbacks, sleep))


def _land_rigs(production: Any, made: dict, records: dict[str, dict]) -> None:
    for name, record in records.items():
        if record.get("status") == "completed" and model_file(production.root, record.get("filename")):
            made[name]["file"] = record["filename"]
        elif not made[name].get("rig_error"):          # a fallback after a lost rig keeps that rig's error
            # The textured mesh still plays as a rigid model; a named clip on it fails at its 3D shot.
            made[name]["rig_error"] = f"{record.get('status')}: {str(record.get('error') or 'missing output')[:160]}"


def _outcome(model: dict) -> str:
    """What the stage made of a model: its error, its lost rig when nothing landed, else its file and clips."""
    file = model.get("file")
    if model.get("error") or (not file and model.get("rig_error")):
        return model.get("error") or model["rig_error"]
    return f"{file} ({', '.join(model['clips']) or 'rigid'})"


def make_models(production: Any, spec: dict, *, sleep=time.sleep) -> None:
    from services.model_animation import glb_clip_names

    check_models(spec)
    bpm = tempo(spec)
    made, todo = plan_models(production, spec, bpm, RIG_VERSION)
    before_sets = production.state.get("sets") or {}
    set_jobs = _set_jobs(production, spec)
    sets = production.state.setdefault("sets", {})
    if not todo and not set_jobs:
        if made != (production.state.get("models") or {}):
            production.state["models"] = made
            production.save()
        elif sets != before_sets:
            production.save()
        return
    production.state["models"] = made
    pictures = {}
    jobs = _picture_jobs(production, todo, made, pictures)
    _collect_pictures(production, {**jobs, **set_jobs}, made, sets, pictures)
    _meshes_and_rigs(production, bpm, todo, pictures, made, sleep)
    for name in todo:
        file = model_file(production.root, made[name].get("file"))
        made[name]["clips"] = glb_clip_names(file) if file else []
        production.log(f"model {name}: {_outcome(made[name])}")
    production.save()
    asked = {key[4:].partition(":")[0] for key in set_jobs}
    failed = [name for name in todo if made[name].get("error")] + [f"set {name}" for name in sorted(asked) if sets[name].get("error")]
    if failed:
        raise ModelError(f"models failed: {', '.join(failed)}")
