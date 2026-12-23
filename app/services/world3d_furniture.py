"""``furniture`` in a ``world3d.scene.patch`` binding: a plain chair, table, bed... made in the workspace at its real size.

``{"object_id": "chair_1", "add": true, "furniture": {"kind": "chair", "seat": 0.46}}`` writes
``world3d-furniture/<kind>-<hash>.glb`` (named boxes from ``procedural_3d.furniture``, made once per size), binds it as
the object's ``sourceUrl``, stands it on the floor (``grounded``) and sets ``scale`` so it is drawn at its real height
(a model is drawn 1.7 m x scale tall). The declaration stays on the object, so a later patch with another size remakes
it; ``furniture: null`` forgets the declaration and keeps the bound file.
"""
from __future__ import annotations

import hashlib
import json
import math
from pathlib import Path

from services.procedural_3d.furniture import KINDS, furniture_glb, furniture_spec
from services.procedural_3d.street_pieces import KINDS as STREET_KINDS, street_glb, street_spec
from services.world3d_scene_bounds import MODEL_HEIGHT, native_bounds

FOLDER = "world3d-furniture"
FURNITURE_DOC = ("furniture: {kind: " + " | ".join(KINDS) + ", height?, seat?, width?, depth?, color? #rrggbb} (metres) makes a plain "
                 "piece in the workspace with named parts (seat, back, top, mattress...) at its real size, front +z, length along x (a bed's "
                 "headboard at -x: seen from its front the head is on the left), "
                 "and binds it to the object (add: true creates the object); a chair is 0.9 m with its seat at 0.46, a table 0.75, a bed's "
                 "mattress 0.55 (seat sets a chair's or sofa's seat height and its height follows). Set pieces work the same way: kind " + " | ".join(STREET_KINDS) + ", with "
                 "width?, depth?, color?, floors? (building 1-12, house 1-3; their height follows), height? (the others) and lit? (0 to 1: the share of "
                 "windows lit, or a lamp or tv on, or daylight in a room's window; or the exact windows [[column, floor], ...] from 0). A room is three walls open toward +z around its position: put the furniture and the camera inside. Patch furniture again with one number changed to edit it. null forgets the declaration.")


def _refuse(code: str, message: str):
    from services.world3d_scenes import World3DSceneError
    return World3DSceneError(code, message)


def bind_furniture(slot: dict, binding: dict, workspace: str | None, workspace_dir) -> None:
    """Make and bind the binding's ``furniture``; ``null`` removes the declaration."""
    if "furniture" not in binding:
        return
    value = binding["furniture"]
    if value is None:
        slot.pop("furniture", None)
        return
    if any(key in binding for key in ("sourceUrl", "source_url", "scale", "fit", "height")):
        raise _refuse("invalid_furniture", f"{slot.get('id')}: furniture makes its own file and size; give it without source_url, scale, fit or height")
    if (slot.get("media") or "model3d") != "model3d":
        raise _refuse("invalid_furniture", f"{slot.get('id')}: furniture is a 3D model; bind it on a model3d object")
    try:
        spec = _spec(value)
    except ValueError as error:
        raise _refuse("invalid_furniture", f"{slot.get('id')}: {error}") from error
    if not workspace or workspace_dir is None:
        raise _refuse("invalid_furniture", "furniture needs a workspace to write its file")
    relative, path = _written(spec, Path(workspace_dir(workspace)))
    from services.cc0_props import workspace_file_url
    slot.update(sourceUrl=workspace_file_url(relative, workspace), media="model3d", clip=None, grounded=True, furniture=spec,
                scale=round(native_bounds(path)["size"][1] / MODEL_HEIGHT, 6))
    slot.pop("sourceRef", None)


def _spec(value) -> dict:
    if isinstance(value, str):
        value = {"kind": value}
    if isinstance(value, dict) and value.get("kind") in STREET_KINDS:
        return street_spec(value)
    try:
        return furniture_spec(value)
    except ValueError as error:
        kind = value.get("kind") if isinstance(value, dict) else None
        raise error if kind in KINDS else ValueError(f"{error}; or a set piece: {', '.join(STREET_KINDS)}") from error


REST_M = 0.04
_HOLLOW = ("room",)          # its height is the wall, not something to stand on


def floating_pieces(document: dict) -> list[str]:
    """A warning for each piece put up in the air with nothing under it: a television beside its table, not on it."""
    slots = [slot for slot in document.get("slots") or [] if (slot.get("media") or "model3d") == "model3d" and slot.get("visible") is not False]
    return [found for slot in slots if (found := _floating(slot, [other for other in slots if other is not slot]))]


def _floating(slot: dict, others: list[dict]) -> str | None:
    piece = slot.get("furniture")
    if not piece or slot.get("rotationX") or slot.get("rotationZ") or slot.get("motion") not in (None, "none"):
        return None
    x, y, z = slot["position"]
    if y <= REST_M:
        return None
    below = [other for other in others if _under(other, x, z)]
    # An object with no declared size may well be a shelf: only pieces of known height are judged.
    if any(not other.get("furniture") or abs(other["position"][1] + other["furniture"]["height"] - y) <= REST_M for other in below):
        return None
    tops = ", ".join(f"{other['id']} is {other['position'][1] + other['furniture']['height']:g} m high" for other in below)
    return (f"piece_floating: {slot['id']} is {y:g} m up with nothing touching it from below" + (f" ({tops})" if tops else "")
            + "; put it at the x and z of the piece that holds it, and y at that piece's height (ignore it for something hung on a wall)")


def _under(other: dict, x: float, z: float) -> bool:
    piece = other.get("furniture")
    if piece and piece["kind"] in _HOLLOW:
        return False
    if piece:
        width, depth = piece["width"], piece["depth"]
    else:
        width = depth = 1.7 * float(other.get("scale") or 1)
    turn, dx, dz = float(other.get("rotationY") or 0), x - other["position"][0], z - other["position"][2]
    along, across = dx * math.cos(turn) - dz * math.sin(turn), dx * math.sin(turn) + dz * math.cos(turn)
    return abs(along) <= width / 2 and abs(across) <= depth / 2


def _written(spec: dict, root: Path) -> tuple[str, Path]:
    """``world3d-furniture/<kind>-<hash>.glb``, written once for these sizes."""
    digest = hashlib.sha256(json.dumps(spec, sort_keys=True).encode()).hexdigest()[:12]
    relative = f"{FOLDER}/{spec['kind']}-{digest}.glb"
    path = root / relative
    if not path.is_file():
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(".glb.tmp")
        temporary.write_bytes((street_glb if spec["kind"] in STREET_KINDS else furniture_glb)(spec))
        temporary.replace(path)
    return relative, path
