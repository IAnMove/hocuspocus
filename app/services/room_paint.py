"""``scene3d.room.paint``: texture a stored box room with the image model, as a job in the background.

Every stored room already wears procedural materials (``room_materials``), so it is never flat. Painting replaces them with
pictures from the image model (the project's fastest installed Qwen Image 2.1, through the same admission as sets and
props): a seamless floor, walls, ceiling and trim, and a front view of the door. Each tiling picture is healed at its wrap
with ``set_skins`` (inpaint, as ``location.set3d`` does) and, if a seam is still visible, its edges are blended; a picture
that will still not repeat is not used and the surface keeps its procedural look, with a warning. A picture the model never
returns does the same: the room keeps what it wears and the job says what failed.

The result is a PNG per surface (``rooms/<name>/<surface>.png``, so it can be opened again), the rebuilt GLB at the same path
and a fingerprint of the new look, which a Series shot that stands in the room compares to know it must render again.
The same room, words, style and seed give the same request, so a second call finds the finished look and runs nothing.
"""
from __future__ import annotations

import contextlib
import copy
import os
import threading
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

import numpy as np
from PIL import Image, ImageOps

from services import room_materials, room_store, set_skins
from services.diorama_set import trim_border
from services.game_tiles import seam_error
from services.media_publication import publication_transaction
from services.room_paint_plan import PaintPlan, fingerprint_of, parse, plan_of
from services.room_surfaces import default_entries, file_sha, look_fingerprint
from services.set_generation import PictureBatchError, generate_batch

__all__ = ["blend_edges", "fingerprint_of", "paint", "parse", "plan_of", "status"]

_BUSY = ("queued", "running")
_ACTIVE: set[tuple[str, str, str]] = set()
_ACTIVE_LOCK = threading.Lock()

Call = Callable[[str, dict], dict]


@dataclass(frozen=True)
class _PaintJob:
    plan: PaintPlan
    build_id: str
    attempt: int
    reused: set[str]
    requests: dict[str, dict]

    @property
    def tag(self) -> str:
        suffix = f"-r{self.attempt}" if self.attempt else ""
        return f"room-{self.plan.request[:14]}{suffix}"


def _active(root: Path, name: str, state: dict) -> bool:
    with _ACTIVE_LOCK:
        return (str(root), name, state.get("buildId")) in _ACTIVE


def _intact(root: Path, name: str, surface: str, entry: dict) -> bool:
    canonical = f"rooms/{name}/{surface}.png"
    if entry.get("source") != "ai" or entry.get("file") != canonical:
        return False
    path = (root / canonical).resolve()
    try:
        return path.is_relative_to(root.resolve()) and path.is_file() and entry.get("sha") == file_sha(path)
    except OSError:
        return False


def _reusable(root: Path, name: str, record: dict, plan: PaintPlan) -> set[str]:
    state = record.get("paint") or {}
    keys = state.get("surfaceRequests") or {}
    legacy = state.get("request") == plan.request and not keys
    entries = room_store.surfaces_of(record)
    reused = set()
    for surface, item in plan.items.items():
        entry = entries.get(surface) or {}
        # A pre-upgrade record proves only the surfaces it actually published for this request.
        if legacy and surface in state.get("painted", ()):
            if not all(entry.get(key) == item[key] for key in ("seed", "prompt", "tile_m")):
                continue
        elif keys.get(surface) != plan.keys[surface]:
            continue
        if _intact(root, name, surface, entry):
            reused.add(surface)
    return reused


def _attempt(state: dict, request: str) -> int:
    if state.get("request") != request:
        return 0
    # A transport error may hide a successful admission. Keep its journal identity.
    retry = state.get("status") == "completed" or (state.get("status") == "failed" and bool(state.get("warnings")))
    return state.get("attempt", 0) + int(retry)


def paint(call: Call | None, workspace: str, root: Path, name: str, data: dict, *, inline: bool = False) -> dict:
    """Start or reuse a paint. A missing GLB can be rebuilt from intact surfaces without an image model."""
    with room_store.LOCK:
        record = room_store.record_of(root, name)
        if record is None:
            raise ValueError(f"unknown room {name}")
        request = parse(data, record["spec"])
        if request["engine"] == "procedural":
            return _procedural(root, name, record, request)
        plan = PaintPlan.build(record["spec"], request, name)
        state = record.get("paint") or {}
        same = state.get("request") == plan.request
        if same and state.get("status") in _BUSY and _active(root, name, state):
            return status(root, name)
        reused = _reusable(root, name, record, plan)
        requests = plan.requests(reused)
        if not requests and same and state.get("status") == "completed" and (root / "rooms" / f"{name}.glb").is_file():
            return {**status(root, name), "cached": True}
        if requests and call is None:
            raise ValueError('the image model is not reachable from this server; use engine "procedural"')
        job = _PaintJob(plan, uuid.uuid4().hex, _attempt(state, plan.request), reused, requests)
        keys = {**state.get("surfaceRequests", {}), **{key: plan.keys[key] for key in reused}}
        _mark(root, name, record, {"status": "queued", "request": plan.request, "style": request["style"],
                                   "buildId": job.build_id, "surfaceRequests": keys, "attempt": job.attempt})
        with _ACTIVE_LOCK:
            _ACTIVE.add((str(root), name, job.build_id))
    args = (call, workspace, root, name, job)
    if inline:
        _work(*args)
    else:
        threading.Thread(target=_work, args=args, daemon=True).start()
    return status(root, name)


def status(root: Path, name: str) -> dict:
    """The state of a room's look. A job a restart cut short reads ``interrupted``: call paint again."""
    record = room_store.record_of(root, name)
    if record is None:
        raise ValueError(f"unknown room {name}")
    state = copy.deepcopy(record.get("paint") or {"status": "not_painted", "look": room_store.look_of(record)})
    if state.get("status") in _BUSY and not _active(root, name, state):
        state["status"] = "interrupted"
        state["error"] = "the server restarted while this room was being painted; call scene3d.room.paint again"
    for private in ("buildId", "surfaceRequests", "attempt"):
        state.pop(private, None)
    return {"name": name, "file": record.get("file"), **state, "surfaces": room_store.summary(record)}


def _mark(root: Path, name: str, record: dict, state: dict) -> None:
    """Record a queued paint. The look stays the one the room has now: a paint that has not finished changes nothing a shot sees."""
    library = room_store.read(root)
    library["rooms"][name] = {**record, "surfaces": room_store.surfaces_of(record),
                              "paint": {"look": room_store.look_of(record), **state, "warnings": []}}
    room_store.write(root, library)


def _procedural(root: Path, name: str, record: dict, request: dict) -> dict:
    """Give every surface the procedural look its words choose, undoing any painted picture. No model, no job."""
    spec = record["spec"]
    spoken = {**spec, **{key: request["words"][key] for key in ("floor", "walls", "ceiling") if key in request["words"]}}
    entries = default_entries(spoken, request["style"])
    for surface in ("door", "trim"):
        if surface in request["words"]:
            entries[surface] = {**entries[surface], **room_materials.pick(surface, request["words"][surface])}
    for surface, tile in request["tile_m"].items():
        if surface in entries:
            entries[surface]["tile_m"] = tile
    with publication_transaction([root / "rooms" / f"{name}.glb"]):
        file = room_store.rebuild(root, name, spec, entries)
        library = room_store.read(root)
        library["rooms"][name] = {**record, "file": file, "surfaces": entries,
                                  "paint": {"status": "completed", "engine": "procedural", "style": request["style"],
                                            "look": look_fingerprint(spec, entries), "warnings": []}}
        room_store.write(root, library)
    return status(root, name)


# ---------------------------------------------------------------- the job


def _work(call: Call | None, workspace: str, root: Path, name: str, job: _PaintJob) -> None:
    try:
        with room_store.LOCK:
            if not _set_state(root, name, job.build_id, {"status": "running"}):
                return
        entries, warnings = _paint_all(call, workspace, root, name, job) if job.requests else ({}, [])
        _finish(root, name, job, entries, warnings)
    except Exception as error:  # noqa: BLE001 - a failed paint must leave the room as it was and say why
        with room_store.LOCK:
            _set_state(root, name, job.build_id, {"status": "failed", "error": str(error)[:400]})
    finally:
        with _ACTIVE_LOCK:
            _ACTIVE.discard((str(root), name, job.build_id))
        _drop_staging(root, name, job.build_id)


def _staging_dir(root: Path, name: str, build_id: str) -> Path:
    """Pictures of this request, away from the canonical ``rooms/<name>/<surface>.png`` a newer paint already published."""
    return root / "rooms" / name / f".paint-{build_id}"


def _is_current(root: Path, name: str, build_id: str) -> bool:
    record = room_store.record_of(root, name)
    return isinstance(record, dict) and (record.get("paint") or {}).get("buildId") == build_id


def _drop_staging(root: Path, name: str, build_id: str) -> None:
    folder = _staging_dir(root, name, build_id)
    if not folder.is_dir():
        return
    for item in folder.iterdir():
        item.unlink(missing_ok=True)
    with contextlib.suppress(OSError):
        folder.rmdir()


def _publish(root: Path, name: str, painted: dict) -> dict:
    """Move each staged picture onto ``rooms/<name>/<surface>.png`` once this request still owns the room."""
    published = {}
    for surface, entry in painted.items():
        canonical = f"rooms/{name}/{surface}.png"
        source = root / entry["file"]
        if not source.is_file():
            raise FileNotFoundError(f"staged {surface} picture is missing")
        os.replace(source, root / canonical)
        published[surface] = {**entry, "file": canonical, "sha": file_sha(root / canonical)}
    return published


def _set_state(root: Path, name: str, build_id: str, changes: dict) -> bool:
    """Change the paint state while this request is still the room's current one; False when a newer one replaced it."""
    library = room_store.read(root)
    record = (library.get("rooms") or {}).get(name)
    if not isinstance(record, dict) or (record.get("paint") or {}).get("buildId") != build_id:
        return False
    record["paint"] = {**record["paint"], **changes}
    room_store.write(root, library)
    return True


def _draw(call: Call, workspace: str, job: _PaintJob) -> tuple[dict, list]:
    """Admit all pending surfaces together. A terminal failure affects only that surface."""
    labels = tuple(job.requests)
    try:
        rows = generate_batch(call, workspace, list(job.requests.values()), job.tag, labels=labels, config=job.plan.config)
    except PictureBatchError as batch:
        rows_by_surface = {labels[i]: {"files": files} for i, files in batch.completed.items()}
        warnings = [{"code": "paint_failed", "surface": labels[i], "error": str(error)[:300]}
                    for i, error in batch.failures.items()]
        return rows_by_surface, warnings
    return dict(zip(labels, rows)), []


def _paint_all(call: Call, workspace: str, root: Path, name: str, job: _PaintJob) -> tuple[dict, list]:
    (root / "rooms" / name).mkdir(parents=True, exist_ok=True)
    made, warnings = _draw(call, workspace, job)
    entries = {}
    for surface, row in made.items():
        if not _is_current(root, name, job.build_id):
            break
        try:
            entry = _process(call, workspace, root, name, job, surface, row, warnings)
        except Exception as error:  # noqa: BLE001
            warnings.append({"code": "paint_failed", "surface": surface, "error": str(error)[:300]})
            continue
        if entry:
            entries[surface] = entry
    return entries, warnings


def _process(call, workspace, root, name, job: _PaintJob, surface, row, warnings) -> dict | None:
    item = job.plan.items[surface]
    request = job.requests[surface]
    tag = f"{job.tag}-{surface}"
    path = set_skins.asset_path(row["files"][0], root, workspace)
    with Image.open(path) as opened:
        picture = opened.convert("RGB")
    metrics: dict = {}
    if surface == "door":
        picture = ImageOps.fit(trim_border(picture), tuple(int(v) for v in item["size"].split("x")), method=Image.Resampling.LANCZOS)
    else:
        limit = job.plan.config["texture"]["seamMax"]
        picture, ok, metrics = _tileable(picture, request, root, workspace, call, tag, limit)
        if not ok:
            warnings.append({"code": "seam_fallback", "surface": surface, "seam_error": metrics["seam_error"],
                             "limit": limit})
            return None
    folder = _staging_dir(root, name, job.build_id)
    folder.mkdir(parents=True, exist_ok=True)
    file = (folder / f"{surface}.png").relative_to(root).as_posix()
    picture.save(root / file)
    return {"source": "ai", "file": file, "tile_m": item["tile_m"], "prompt": item["prompt"], "seed": item["seed"],
            "sha": file_sha(root / file), **({"metrics": metrics} if metrics else {})}


def blend_edges(picture: Image.Image) -> Image.Image:
    """Make a picture repeat by cross-fading it into itself shifted half a picture: the edges become the shifted copy's
    middle, which is continuous, and the middle stays as it was. The fade keeps the grain's strength (a plain average of two
    grains is smoother than either), so the blend does not read as a soft patch. Used only when healing fell short."""
    data = np.asarray(picture.convert("RGB"), dtype=np.float32)
    height, width = data.shape[:2]
    shifted = np.roll(data, (height // 2, width // 2), axis=(0, 1))
    mean = data.mean(axis=(0, 1), keepdims=True)

    def window(length: int) -> np.ndarray:
        ramp = 1 - np.abs(np.linspace(-1, 1, length))
        return ramp * ramp * (3 - 2 * ramp)

    weight = (window(height)[:, None] * window(width)[None, :])[..., None]
    mixed = (weight * (data - mean) + (1 - weight) * (shifted - mean)) / np.sqrt(weight**2 + (1 - weight) ** 2)
    return Image.fromarray(np.clip(mean + mixed, 0, 255).astype(np.uint8))


def _tileable(picture: Image.Image, request: dict, root: Path, workspace: str, call: Call, tag: str, limit: float):
    """The picture, whether it now repeats, and what it took: healed by the model, then edge-blended, then give up."""
    error = seam_error(picture)
    metrics: dict = {"seam_error": round(error, 3)}
    if error > limit:
        picture, error = set_skins._heal_texture(picture, request, root, workspace, call, tag)
        metrics["healed"] = True
    if error > limit:
        picture = blend_edges(picture)
        error = seam_error(picture)
        metrics["blended"] = True
    metrics["seam_error"] = round(error, 3)
    for leftover in (*root.glob(f"{tag}-guide-*.png"), *root.glob(f"{tag}-mask-*.png")):
        leftover.unlink(missing_ok=True)   # the heal's own guide and mask; the pictures the model made stay in the workspace
    return picture, error <= limit, metrics


def _finish(root: Path, name: str, job: _PaintJob, painted: dict, warnings: list) -> None:
    with room_store.LOCK:
        library = room_store.read(root)
        record = (library.get("rooms") or {}).get(name)
        if not isinstance(record, dict) or (record.get("paint") or {}).get("buildId") != job.build_id:
            return
        if not painted and job.requests:
            record["paint"] = {**record["paint"], "status": "failed", "warnings": warnings,
                               "error": "no surface could be painted; the room keeps its previous painted or procedural materials"}
            room_store.write(root, library)
            return
        targets = [root / "rooms" / f"{name}.glb", *(root / "rooms" / name / f"{key}.png" for key in painted)]
        # Keep the published room consistent if replacing a later picture or writing the library fails.
        with publication_transaction(targets):
            prior = room_store.surfaces_of(record)
            spec = record["spec"]
            record["file"] = room_store.rebuild(root, name, spec, {**prior, **painted})
            entries = {**prior, **_publish(root, name, painted)}
            record["surfaces"] = entries
            keys = {**record["paint"]["surfaceRequests"], **{key: job.plan.keys[key] for key in painted}}
            record["paint"] = {**record["paint"], "status": "completed", "engine": "ai", "warnings": warnings,
                               "look": look_fingerprint(spec, entries), "painted": sorted(painted),
                               "surfaceRequests": keys, "reused": sorted(job.reused)}
            room_store.write(root, library)
