"""Plain set pieces at real size, beside the furniture: a building, a house, a street lamp, a tree, a television,
and a room: three walls open to the front, with a window.

Same frame as ``furniture``: metres, y up, the floor at y = 0, the footprint centred, the front at +z. The numbers are
the piece: a scene keeps them, and changing one (a floor more, another window lit) makes the file again.
"""
from __future__ import annotations

import math
import random
import re

from services.procedural_3d.compose import _faces, _normal, _transform, normalized_pieces
from services.procedural_3d.furniture import _box, _pack

# kind: (height, width along x, depth along z, colour). A building's height comes from its floors.
DEFAULTS = {
    "building": (None, 6.0, 4.0, "#5e79b8"), "house": (None, 5.0, 4.0, "#d8a25a"),
    "streetlamp": (3.2, 0.5, 0.5, "#2a3350"), "tree": (3.5, 2.4, 2.4, "#3f9a68"), "tv": (0.75, 0.95, 0.45, "#e8765a"),
    "room": (2.7, 6.0, 5.0, "#cdb99a"),
}
KINDS = tuple(DEFAULTS)
FLOOR_M, BASE_M, WINDOW_PITCH_M = 2.9, 0.3, 1.6
FRAME, DARK, WOOD, ROOF, GLASS = "#e9e2d2", "#1d2440", "#5d3d2c", "#a3483f", "#141b36"
WARM, SCREEN, DAY = "#ffc26b", "#8fc4ff", "#dcebf7"
WALL_M = 0.12
_BUILT = ("building", "house")
_FLOORS = {"building": (1, 12, 4), "house": (1, 3, 2)}
_LIMITS = {"height": (0.3, 12.0), "width": (0.3, 30.0), "depth": (0.2, 30.0)}
_MAX_LIT = 200


def street_spec(value: dict) -> dict:
    """The stored declaration with every size filled in: ``{kind, height, width, depth, color, lit, floors?}``."""
    kind = value["kind"]
    built = kind in _BUILT
    allowed = {"kind", "width", "depth", "color", "lit", "floors" if built else "height"} - ({"lit"} if kind == "tree" else set())
    extra = set(value) - allowed
    if extra:
        raise ValueError(f"{kind}: {', '.join(sorted(extra))} does not apply; it takes {', '.join(sorted(allowed - {'kind'}))}")
    _check_sizes_and_colour(value, kind)
    height, width, depth, colour = DEFAULTS[kind]
    spec = {"kind": kind, "width": float(value.get("width") or width), "depth": float(value.get("depth") or depth), "color": value.get("color") or colour}
    if built:
        if spec["width"] < 2 or spec["depth"] < 1:
            raise ValueError(f"a {kind} is at least 2 m wide and 1 m deep")
        spec["floors"] = _floors(value.get("floors"), kind)
        spec["height"] = round(BASE_M + spec["floors"] * FLOOR_M, 4)
    else:
        spec["height"] = float(value.get("height") or height)
        if kind == "room" and min(spec["height"], spec["width"], spec["depth"]) < 2:
            raise ValueError("a room is at least 2 m wide, deep and high")
    if kind != "tree":
        spec["lit"] = _lit(value.get("lit"), spec)
    return spec


def _check_sizes_and_colour(value: dict, kind: str) -> None:
    for key, (low, high) in _LIMITS.items():
        number = value.get(key)
        if number is not None and (type(number) not in (int, float) or not math.isfinite(number) or not low <= number <= high):
            raise ValueError(f"furniture.{key} of a {kind} is {low:g}-{high:g} m")
    color = value.get("color")
    if color is not None and not (isinstance(color, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", color)):
        raise ValueError("furniture.color is #rrggbb")


def _floors(value, kind: str) -> int:
    low, high, default = _FLOORS[kind]
    if value is None:
        return default
    if type(value) is not int or not low <= value <= high:
        raise ValueError(f"furniture.floors of a {kind} is a whole number from {low} to {high}")
    return value


def columns(spec: dict) -> int:
    return max(2, round(spec["width"] / WINDOW_PITCH_M))


def _lit(value, spec: dict):
    """A share from 0 to 1, or the exact windows ``[[column, floor], ...]`` counted from 0, left to right and from the street up."""
    if value is None:
        return 0.5 if spec["kind"] in _BUILT else 1.0
    if type(value) in (int, float) and 0 <= value <= 1:
        return float(value)
    if spec["kind"] not in _BUILT or not isinstance(value, list) or len(value) > _MAX_LIT:
        raise ValueError("furniture.lit is a share from 0 to 1" + (", or [[column, floor], ...]" if spec["kind"] in _BUILT else ""))
    wide, tall = columns(spec), spec["floors"]
    for cell in value:
        if not _is_window(cell, wide, tall):
            raise ValueError(f"furniture.lit: this {spec['kind']} has columns 0-{wide - 1} and floors 0-{tall - 1}; got {cell}")
    return [list(cell) for cell in value]


def _is_window(cell, wide: int, tall: int) -> bool:
    return isinstance(cell, list) and len(cell) == 2 and all(type(n) is int for n in cell) and 0 <= cell[0] < wide and 0 <= cell[1] < tall


def street_glb(spec: dict) -> bytes:
    return _pack(spec["kind"], _BUILDERS[spec["kind"]](spec))


def _slab(name: str, x, y, z, colour: str, glow: bool = False) -> tuple:
    """A box from its three ranges."""
    low, high = zip(x, y, z)
    return (name, _box(low, high), colour, glow)


def _round(name: str, colour: str, glow: bool = False, **piece) -> tuple:
    """A ``model3d.compose`` primitive as a named part."""
    ready = normalized_pieces([{"segments": 12, "color": colour, **piece}])[0]
    vertices, normals = [], []
    for face in _faces(ready):
        points = [_transform(point, ready) for point in face]
        vertices.extend(points)
        normals.extend([_normal(*points)] * 3)
    return (name, (vertices, normals), colour, glow)


def _lit_cells(spec: dict, cells: list[tuple[int, int]]) -> set[tuple[int, int]]:
    if isinstance(spec["lit"], list):
        return {tuple(cell) for cell in spec["lit"]}
    # The same building always lights the same windows, and a larger share only adds to them.
    order = sorted(cells)
    random.Random(f"{spec['floors']}x{len(cells)}").shuffle(order)
    return set(order[:round(spec["lit"] * len(order))])


def _facade(spec: dict) -> list[tuple]:
    w, d, wide = spec["width"] / 2, spec["depth"] / 2, columns(spec)
    pitch, door = spec["width"] / wide, wide // 2
    cells = [(column, floor) for floor in range(spec["floors"]) for column in range(wide) if (column, floor) != (door, 0)]
    lit = _lit_cells(spec, cells)
    parts = [_slab("walls", (-w, w), (BASE_M, spec["height"]), (-d, d), spec["color"]),
             _slab("base", (-w - .06, w + .06), (0, BASE_M), (-d - .06, d + .06), FRAME)]
    for column, floor in cells:
        x, y = -w + pitch * (column + .5), BASE_M + floor * FLOOR_M + 1.5
        name = f"window_{column}_{floor}"
        parts.append(_slab(f"{name}_frame", (x - .52, x + .52), (y - .67, y + .67), (d, d + .05), FRAME))
        on = (column, floor) in lit
        parts.append(_slab(name, (x - .44, x + .44), (y - .59, y + .59), (d + .05, d + .07), WARM if on else GLASS, on))
    x = -w + pitch * (door + .5)
    parts.append(_slab("door", (x - .5, x + .5), (BASE_M, BASE_M + 2.1), (d, d + .06), WOOD))
    return parts


def _building(spec: dict) -> list[tuple]:
    w, d, h = spec["width"] / 2, spec["depth"] / 2, spec["height"]
    return [*_facade(spec), _slab("cornice", (-w - .12, w + .12), (h, h + .2), (-d - .12, d + .12), FRAME)]


def _house(spec: dict) -> list[tuple]:
    w, d, h = spec["width"] / 2 + .2, spec["depth"] / 2 + .2, spec["height"]
    rise = spec["depth"] * .35
    a, b, c, e = (-w, h, d), (w, h, d), (-w, h, -d), (w, h, -d)
    left, right = (-w, h + rise, 0.0), (w, h + rise, 0.0)
    faces = [(a, b, right), (a, right, left), (e, c, left), (e, left, right), (b, e, right), (c, a, left), (a, c, e), (a, e, b)]
    roof = ([point for face in faces for point in face], [_normal(*face) for face in faces for _ in range(3)])
    return [*_facade(spec), ("roof", roof, ROOF, False)]


def _streetlamp(spec: dict) -> list[tuple]:
    h, w, on = spec["height"], spec["width"], spec["lit"] > 0
    return [_round("foot", spec["color"], type="cylinder", position=[0, .08, 0], scale=[w * .55, .16, w * .55]),
            _round("post", spec["color"], type="cylinder", position=[0, (h - .3) / 2, 0], scale=[.1, h - .3, .1]),
            _round("bulb", WARM if on else GLASS, on, type="sphere", position=[0, h - .3, 0], scale=[w * .55, .3, w * .55]),
            _round("shade", spec["color"], type="cone", position=[0, h - .1, 0], scale=[w, .2, w])]


def _tree(spec: dict) -> list[tuple]:
    h, w, d = spec["height"], spec["width"], spec["depth"]
    crown = h * .7
    parts = [_round("trunk", WOOD, type="cylinder", position=[0, h * .2, 0], scale=[w * .12, h * .4, w * .12])]
    for index, (x, y, z, size) in enumerate(((0, .5, 0, .8), (.22, .42, .1, .55), (-.24, .45, -.08, .52), (.04, .76, -.05, .48))):
        parts.append(_round(f"leaves_{index + 1}", spec["color"], type="sphere", position=[x * w, h - crown + y * crown, z * d],
                            scale=[size * w, size * crown, size * d]))
    return parts


def _tv(spec: dict) -> list[tuple]:
    w, d, h, on = spec["width"] / 2, spec["depth"] / 2, spec["height"], spec["lit"] > 0
    feet = h * .12
    return [_slab("body", (-w, w), (feet, h), (-d, d - .02), spec["color"]),
            _slab("screen_frame", (-w * .9, w * .55), (feet + h * .08, h * .94), (d - .02, d - .005), FRAME),
            _slab("screen", (-w * .82, w * .47), (feet + h * .14, h * .88), (d - .005, d), SCREEN if on else GLASS, on),
            *(_slab(f"knob_{index + 1}", (w * .68, w * .84), (h * y, h * y + w * .16), (d - .02, d), DARK) for index, y in enumerate((.72, .52))),
            *(_slab(f"foot_{index + 1}", (x - .03, x + .03), (0, feet), (-d * .6, d * .6), WOOD) for index, x in enumerate((-w * .7, w * .7)))]


def _room(spec: dict) -> list[tuple]:
    """Three walls outside the given width and depth, open toward the camera; the scene's ground is its floor."""
    w, d, h, on = spec["width"] / 2, spec["depth"] / 2, spec["height"], spec["lit"] > 0
    x, half = -w * .45, min(.7, w * .35)          # the window is off the middle, where the furniture usually stands
    return [_slab("wall_back", (-w - WALL_M, w + WALL_M), (0, h), (-d - WALL_M, -d), spec["color"]),
            _slab("wall_left", (-w - WALL_M, -w), (0, h), (-d, d), spec["color"]),
            _slab("wall_right", (w, w + WALL_M), (0, h), (-d, d), spec["color"]),
            _slab("skirting_back", (-w, w), (0, .1), (-d, -d + .02), FRAME),
            _slab("skirting_left", (-w, -w + .02), (0, .1), (-d, d), FRAME),
            _slab("skirting_right", (w - .02, w), (0, .1), (-d, d), FRAME),
            _slab("window_frame", (x - half - .07, x + half + .07), (h * .35 - .07, h * .8 + .07), (-d, -d + .04), FRAME),
            _slab("window", (x - half, x + half), (h * .35, h * .8), (-d + .04, -d + .06), DAY if on else GLASS, on)]


_BUILDERS = {"building": _building, "house": _house, "streetlamp": _streetlamp, "tree": _tree, "tv": _tv, "room": _room}
