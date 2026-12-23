"""The frame of a Video 3D working scene and an empty stage to start one from, so an agent never writes a document by hand.

- ``world3d.scene.patch`` takes ``width``, ``height`` (even pixels, ``FRAME_PIXELS``; 1080 x 1920 is a vertical 9:16,
  1920 x 1080 a 16:9) and ``fps`` (24, 30 or 60).
- ``world3d.scene.instantiate`` with ``template_id: "blank"`` makes an empty stage (a fixed camera at [0, 1.6, 6] on the
  origin, a sun, a soft sky light, a pale floor and sky, no objects) of ``width`` x ``height`` and ``duration``: a sitter,
  a table, a bed need no card.
- ``world3d.scene.publish`` takes ``name``: the saved scene is ``<name>-<scene id>``.
"""
from __future__ import annotations

import copy
import math
import re

from services.world3d_blank_scene import CAMERA_FAMILIES, blank_document

BLANK_ID = "blank"
FRAME_PIXELS = (128, 4096)
FPS = (24, 30, 60)
FRAME_DOC = ("width and height: the frame in even pixels (128-4096; 1080 x 1920 is a vertical 9:16, 1920 x 1080 a 16:9), and fps "
             "24, 30 or 60.")
CAMERA_DOC = ("Camera fields to merge (family, fov, eye, look, framing, ...). family is one of " + ", ".join(CAMERA_FAMILIES)
              + ": fixed holds eye and look still (use it for a still shot), orbit circles look (orbitRadius, orbitHeight, orbitTurns), "
              "encounter, follow, pursuit, side and front frame and follow the subjects, the others are moving presets. The simplest moving "
              "camera is framing {space: \"world\", from, to, lookFrom, lookTo}: where it is and what it looks at when the shot starts and "
              "ends, in scene metres [x, y, z] (fovFrom and fovTo change the lens). Without space, a framing {targetSlot, anchor, from, to, "
              "lookFrom, lookTo} gives offsets from that object, multiplied by its scale (its height / 1.7), and moves any family but fixed. shake: [{start, end, amplitude (m), "
              "frequency (Hz), seed?, decay? (1/s)}] in scene seconds; [] removes it.")
STILL_DOC = ("still: true paints real frames instead: the export's own renderer at each time (at most 3; "
             "default the middle of the shot), 640 px on the long side, models, clips, faces and light as the MP4 will show them; "
             "seconds to a minute per frame on CPU. Use it to check people seated at a table or on a bed, and what a camera sees.")
BLANK_DOC = ("template_id \"blank\" makes an empty stage of width x height pixels (1280 x 720 unless given) lasting duration seconds "
             "(5): a fixed camera at eye [0, 1.6, 6] looking at [0, 1, 0] (fov 45; set your own with camera), a sun and a soft sky "
             "light, a pale grey floor disc 23 m across under a pale sky, no walls and no objects. Add objects with world3d.scene.patch "
             "bindings (add: true). No card is needed to seat people at a table or on a bed.")
# The blank stage's look: a light floor and sky and a soft fill, so a bare scene reads (the editor's defaults are a dark
# studio). Document fields only: the renderer is unchanged.
BLANK_LOOK = {
    "environment": {"reflectiveFloor": False, "platform": False, "bloom": 0, "floorColor": "#b9b5ad"},
    "screenBackdrop": {"color": "#cdd6de", "sfx": []},
    "lighting": {"environment": {"source": "room", "intensity": 0.7, "rotation": 0, "background": "set", "blur": 0}},
    "look": {"toneMapping": "aces", "exposure": -0.2},
}


def _refuse(code: str, message: str):
    from services.world3d_scenes import World3DSceneError
    return World3DSceneError(code, message)


def _pixels(value, key: str) -> int:
    if type(value) is not int or value % 2 or not FRAME_PIXELS[0] <= value <= FRAME_PIXELS[1]:
        raise _refuse("invalid_frame", f"{key} is an even number of pixels from {FRAME_PIXELS[0]} to {FRAME_PIXELS[1]}")
    return value


def set_frame(document: dict, changes: dict) -> None:
    """``width``, ``height`` and ``fps`` of a patch."""
    for key in ("width", "height"):
        if key in changes:
            document[key] = _pixels(changes[key], key)
    if "fps" in changes:
        if changes["fps"] not in FPS:
            raise _refuse("invalid_frame", "fps is 24, 30 or 60")
        document["fps"] = changes["fps"]


def _hex(value, key: str) -> str:
    if not (isinstance(value, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", value)):
        raise ValueError(f"{key} is a colour #rrggbb")
    return value


def set_sky(document: dict, value) -> None:
    """The plain colour behind the scene. A named light only changes the lamps, so a night needs a dark sky too."""
    document["screenBackdrop"] = {"sfx": [], **(document.get("screenBackdrop") or {}), "color": _hex(value, "sky")}


def set_ground(document: dict, value) -> None:
    document["environment"] = {"reflectiveFloor": False, "platform": False, "bloom": 0, **(document.get("environment") or {}),
                               "floorColor": _hex(value, "ground")}


def settle_world_framing(document: dict) -> None:
    """A framing in scene metres (``space: "world"``) needs no object: fill what the editor's parser asks for, and never
    leave it under the ``fixed`` family, which ignores a framing."""
    camera = document.get("camera") or {}
    framing = camera.get("framing")
    if not isinstance(framing, dict) or framing.get("space") != "world":
        return
    for key in ("from", "to", "lookFrom", "lookTo"):
        fallback = framing.get({"to": "from", "lookTo": "lookFrom"}.get(key, ""))
        value = framing.setdefault(key, copy.deepcopy(fallback))
        if not (isinstance(value, list) and len(value) == 3 and all(type(number) in (int, float) and math.isfinite(number) for number in value)):
            raise _refuse("invalid_camera", f"camera.framing.{key} is [x, y, z] in scene metres")
    if not document.get("slots"):
        raise _refuse("invalid_camera", "Add an object before moving the camera")
    framing.setdefault("anchor", "feet")
    if not any(slot.get("id") == framing.get("targetSlot") for slot in document["slots"]):
        framing["targetSlot"] = document["slots"][0]["id"]
    if camera.get("family", "fixed") == "fixed":
        camera["family"] = "follow"
    camera["eye"], camera["look"] = list(framing["from"]), list(framing["lookFrom"])


def blank_scene(data: dict) -> dict:
    """The document of ``template_id: "blank"``."""
    duration = data.get("duration", 5)
    if type(duration) not in (int, float) or not 0 < duration <= 600:
        raise _refuse("invalid_duration", "duration must be between 0 and 600 seconds")
    width, height = (_pixels(data.get(key, fallback), key) for key, fallback in (("width", 1280), ("height", 720)))
    document = {**blank_document(width=width, height=height, duration=duration), **copy.deepcopy(BLANK_LOOK)}
    document["templateId"] = BLANK_ID          # the editor opens it on its plain stage; replies and names say "blank"
    return document
