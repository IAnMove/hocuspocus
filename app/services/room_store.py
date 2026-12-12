"""The workspace file that holds the metric box rooms: ``scene3d-rooms.json`` and ``rooms/<name>.glb``.

A record is ``{"spec", "file", "surfaces", "paint"}``. ``spec`` is the normalised room, ``file`` its GLB, ``surfaces`` what each
surface wears (``room_surfaces``) and ``paint`` the state of the look: ``status`` (``not_painted``, ``queued``, ``running``,
``completed``, ``failed``), ``look`` (the fingerprint a Series shot compares) and, once painted, the request, the style and the
warnings. Old records have no ``surfaces`` or ``paint``: they read as an unpainted room with its default materials.
"""
from __future__ import annotations

import json
import os
import threading
from pathlib import Path

from services.kernel.paths import safe_join
from services.media_publication import publication_transaction
from services.prop_library import atomic_json
from services.room_box import build_room
from services.room_surfaces import default_entries, file_sha, look_fingerprint, prop_hashes, textures_of

STORE = "scene3d-rooms.json"
LOCK = threading.RLock()


def read(root: Path) -> dict:
    path = root / STORE
    if not path.is_file():
        return {"rooms": {}}
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or not isinstance(data.get("rooms"), dict):
        raise ValueError("scene3d-rooms.json is unreadable")
    return data


def write(root: Path, library: dict) -> None:
    atomic_json(root / STORE, library)


def record_of(root: Path, name: str) -> dict | None:
    record = (read(root).get("rooms") or {}).get(name)
    return record if isinstance(record, dict) and isinstance(record.get("spec"), dict) else None


def surfaces_of(record: dict) -> dict:
    """What each surface wears. A record from before painting wears the procedural defaults of its words."""
    stored = record.get("surfaces")
    return stored if isinstance(stored, dict) and stored else default_entries(record["spec"])


def look_of(record: dict) -> str:
    """The fingerprint of how the room looks now."""
    paint = record.get("paint")
    if isinstance(paint, dict) and isinstance(paint.get("look"), str):
        return paint["look"]
    return look_fingerprint(record["spec"], surfaces_of(record), record.get("propImages"))


def rebuild(root: Path, name: str, spec: dict, entries: dict) -> str:
    """Write the room's GLB from its surfaces at ``rooms/<name>.glb``; a failure leaves the old file where it was."""
    file = f"rooms/{name}.glb"
    target = root / file
    temporary = target.with_name(f"{name}.glb.tmp")
    try:
        build_room(temporary, spec, textures_of(root, spec, entries))
        os.replace(temporary, target)
    finally:
        if temporary.exists():
            temporary.unlink()
    return file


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


def published(root: Path, name: str, record: dict, props: dict) -> bool:
    file = f"rooms/{name}.glb"
    return (record.get("file") == file and record.get("propImages", {}) == props
            and bool(safe_join(str(root), file)) and (root / file).is_file())


def publish(root: Path, name: str, library: dict, record: dict, *, staged: dict | None = None) -> dict:
    """Under LOCK, restore the previous GLB and surface files if the library cannot be saved."""
    staged = staged or {}
    spec, prior = record["spec"], record["surfaces"]
    props = prop_hashes(root, spec)
    targets = [root / "rooms" / f"{name}.glb", *(root / "rooms" / name / f"{key}.png" for key in staged)]
    if not all(safe_join(str(root), path.relative_to(root).as_posix()) for path in targets):
        raise ValueError("room files must stay in the workspace")
    targets[0].parent.mkdir(parents=True, exist_ok=True)
    with publication_transaction(targets):
        file = rebuild(root, name, spec, {**prior, **staged})
        entries = {**prior, **_publish(root, name, staged)}
        paint = {**record["paint"], "look": look_fingerprint(spec, entries, props)}
        result = {**record, "file": file, "surfaces": entries, "paint": paint}
        if props:
            result["propImages"] = props
        else:
            result.pop("propImages", None)
        library["rooms"][name] = result
        write(root, library)
    return result


def put(root: Path, name: str, spec: dict) -> dict:
    """Rebuild a missing mesh from its current look. Recheck supplied pictures even when their names stay the same."""
    library = read(root)
    record = library["rooms"].get(name)
    if not isinstance(record, dict) or record.get("spec") != spec or not record.get("surfaces"):
        record = {"spec": spec, "surfaces": default_entries(spec) if not spec.get("plate") else {},
                  "paint": {"status": "not_painted"}}
    intact = published(root, name, record, prop_hashes(root, spec))
    if spec.get("plate"):
        from services.room_plate_commands import entries_of
        entries = entries_of(root, spec)
        intact = intact and entries == record["surfaces"]
        record = {**record, "surfaces": entries}
    return record if intact else publish(root, name, library, record)


def summary(record: dict) -> dict:
    """What an agent needs to see of each surface: where its look comes from and what it is."""
    rows = {}
    for surface, entry in surfaces_of(record).items():
        rows[surface] = {key: entry[key] for key in ("source", "material", "color", "file", "tile_m") if key in entry}
    return rows
