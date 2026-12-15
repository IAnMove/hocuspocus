"""Build the same document the Video 3D editor, scene commands and movie exporter share."""
from __future__ import annotations

import math

from services.world3d_scene_bounds import MODEL_HEIGHT
from services.world3d_scene_frame import blank_scene
from services.world3d_scenes import apply_bindings
from services.world_workshop.catalog import LOOPS

# Colour of the sky, direct light, direction, key strength, room fill and exposure.
_LIGHT = {
    "day": ("#77b6ea", "#fff4df", [-.47, -.72, -.62], 2.0, .54, -.35),
    "golden": ("#ffb076", "#ffd299", [-.88, -.55, -.44], 2.4, .45, -.35),
    "twilight": ("#53517c", "#e7d5ff", [.52, -.65, -.73], 1.6, .32, -.65),
}
_DRESSING = {"cafe": "cafe", "observatory": "observatory", "city": "street"}


def _line(items: list[dict], z: float, gap: float) -> None:
    widths = [item["size"][0] for item in items]
    x = -(sum(widths) + gap * (len(items) - 1)) / 2
    for item, width in zip(items, widths):
        item.setdefault("position", [round(x + width / 2, 4), 0, z])
        x += width + gap


def arrange(items: list[dict]) -> None:
    actors = [item for item in items if item["source"] == "skell"]
    props = [item for item in items if item["source"] == "lowpoly64"]
    _line(actors, 1.45 if props else 0, .62)
    _line(props, -3.55 if actors else 0, 1.0)
    for index, person in enumerate(actors[:2], 1):
        person["role"] = f"subject_{index}"


def binding(item: dict, duration: float, warnings: list[str]) -> dict:
    key = item["id"]
    placed = {"object_id": key, "media": "model3d", "add": True, "source_url": item["url"],
              "position": item["position"], "rotationY": math.radians(item.get("yaw", 0)),
              "height": item["height"], "grounded": item["position"][1] == 0 and item["source"] != "scenery"}
    speed = 1.0
    if "to" in item:
        placed["motion"] = {"to": item["to"], "faceTravel": True, "easing": "linear"}
        if item.get("pace"):
            natural = math.dist(item["position"], item["to"]) / duration / item["pace"]
            speed = min(3.0, max(.1, natural))
            if speed != natural:
                warnings.append(f"pace_limited:{key}")
        elif item["source"] == "skell":
            warnings.append(f"sliding_actor:{key}")
    if clip := item.get("clip"):
        placed.update(clip=clip, clips=[clip["name"]], clipPlayback={"loop": item["action"] in LOOPS, "speed": round(speed, 5)})
    return placed


def single(model: dict, workspace: str, workspace_dir) -> dict:
    item = {**model, "id": model.get("preset", "model"), "position": [0, 0, 0]}
    placed = binding(item, 1.0, [])
    document = blank_scene({})
    warnings = []
    apply_bindings(document, {"bindings": [placed]}, warnings, workspace, workspace_dir)
    return {"model": model, "binding": placed, "slot": document["slots"][0], "warnings": warnings}


def _extents(item: dict):
    width, height, depth = item["size"]
    angle = math.radians(item.get("yaw", 0))
    c, s = abs(math.cos(angle)), abs(math.sin(angle))
    rx, rz = (width * c + depth * s) / 2, (width * s + depth * c) / 2
    if "to" in item:
        rx = rz = math.hypot(width, depth) / 2
    for x, y, z in [item["position"], *([item["to"]] if "to" in item else [])]:
        yield x - rx, x + rx, y, y + height, z + rz


def _track(items: list[dict], data: dict) -> dict:
    """The renderer applies these offsets to the selected slot's rest anchor at every frame."""
    actors = [item for item in items if item["source"] == "skell"]
    default = (actors or items)[0]
    target = next((item for item in items if item["id"] == data.get("focus")), default)
    portrait = data["framing"] == "portrait" and target["source"] == "skell"
    width, height, depth = target["size"]
    aspect = data["width"] / data["height"]
    # Fitting the body uses a little extra depth when it turns. A close-up fits the upper body.
    half = .305 if portrait else .59
    radius = .22 if portrait else max(width, depth) / (2 * height)
    span = max(half, radius / aspect)
    distance = round(MODEL_HEIGHT * (span / math.tan(math.radians(17)) + depth / (2 * height)), 4)
    offset = -.17 if portrait else 0
    framing = {"targetSlot": target["id"], "anchor": "head" if portrait else "center",
               "track": "rest", "relativeToFacing": False, "ease": "smooth",
               "from": [.31, .17, round(distance * 1.18, 4)], "to": [-.09, .05, distance],
               "lookFrom": [0, offset, 0], "lookTo": [0, offset, 0]}
    x, y, z = target["position"]
    look = [x, y + height * (.76 if portrait else .5), z]
    eye = [x, look[1] + .1, z + distance * height / MODEL_HEIGHT]
    return {"family": "follow", "framing": framing, "look": look, "eye": eye, "fov": 34.0}


def _camera(items: list[dict], data: dict) -> dict:
    """Frame both ends of a path. Account for the depth of each object and a portrait canvas."""
    if data["framing"] in ("follow", "portrait"):
        return _track(items, data)
    actors = [item for item in items if item["source"] == "skell"]
    focus = actors if actors and data["framing"] == "cast" else items
    bounds = [extent for item in focus for extent in _extents(item)]
    cx = (min(box[0] for box in bounds) + max(box[1] for box in bounds)) * .5
    bottom, top = min(box[2] for box in bounds), max(box[3] for box in bounds)
    span = top - bottom
    cy = bottom + span * (.51 if focus is actors else .42)
    fov = 34.0
    tan_y = math.tan(math.radians(fov / 2))
    tan_x = tan_y * data["width"] / data["height"]
    distance = max(front + max(max(cx - left, right - cx) / tan_x,
                               max(cy - low, high - cy) / tan_y) * 1.15 for left, right, low, high, front in bounds)
    cz = sum(item["position"][2] for item in focus) / len(focus)
    eye = [cx, cy + span * .098, max(distance, cz + .6)]
    family = "establishment" if data["framing"] == "push" else "fixed"
    return {"family": family, "eye": [round(n, 4) for n in eye], "look": [round(n, 4) for n in (cx, cy, cz)], "fov": fov}


def build(data: dict, items: list[dict], workspace_dir) -> tuple[dict, list[str]]:
    document = blank_scene(data)
    arrange(items)
    subjects = [item for item in items if item["source"] != "scenery"]
    document["camera"] = _camera(subjects, data)
    sky, light, direction, intensity, fill, exposure = _LIGHT[data["light"]]
    document["light"].update(color=light, direction=direction, intensity=intensity)
    document["lighting"]["environment"]["intensity"] = fill
    document["screenBackdrop"]["color"] = sky
    document["look"]["exposure"] = exposure
    document["dressing"] = _DRESSING.get(data["setting"], "none")
    warnings = []
    scenery = [item for item in items if item["source"] == "scenery"]
    if scenery:
        from services.world_workshop.landscape import PALETTES
        document["environment"]["floorColor"] = PALETTES[data["setting"]][0]
    bindings = [binding(item, data["duration"], warnings) for item in items]
    apply_bindings(document, {"bindings": bindings}, warnings, data["workspace"], workspace_dir)
    for item, slot in zip(items, document["slots"]):
        slot["slot"] = item.get("role", "prop")
    return document, warnings
