"""Validation, prompts and stable surface identities for stored box rooms."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from typing import Any

from services import room_materials
from services.production_diorama import GROUND_STAGING
from services.production_room_box import CEILING_STAGING, WALL_STAGING
from services.room_surfaces import GEOMETRY_VERSION, SURFACES, present
from services.set_molds import defaults

RECIPE = 1
TILING = ("floor", "walls", "ceiling", "trim")
SIZE = {"floor": "1024x1024", "walls": "1024x1024", "ceiling": "1024x1024", "trim": "1024x1024", "door": "576x1280"}
# Metres one repeat of a painted picture covers, unless the request gives ``tile_m``.
TILE_M = {"floor": 1.0, "walls": 1.5, "ceiling": 1.5, "trim": 0.8}
NEGATIVE = "text, watermark, people, perspective, furniture, objects"
_FIELDS = {"workspace", "name", "style", "floor", "walls", "ceiling", "door", "trim", "tile_m", "seed", "engine"}

def _text(value: Any, what: str, limit: int) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str) or not value.strip() or len(value.strip()) > limit:
        raise ValueError(f"{what} is text of at most {limit} characters")
    return value.strip()


def parse(data: dict, spec: dict) -> dict:
    """The validated request: engine, style, the words of each surface, metres per repeat and the seed."""
    unknown = set(data) - _FIELDS
    if unknown:
        raise ValueError(f"unknown paint fields: {', '.join(sorted(unknown))}")
    engine = data.get("engine", "ai")
    if engine not in ("ai", "procedural"):
        raise ValueError('engine is "ai" (the image model, the default) or "procedural" (no model)')
    words = {}
    for surface in SURFACES:
        text = _text(data.get(surface), surface, 400)
        if text is None:
            continue
        if surface == "ceiling" and not spec.get("ceiling"):
            raise ValueError("this room has no ceiling; put it again with a ceiling to paint one")
        words[surface] = text
    tiles = data.get("tile_m", {})
    if not isinstance(tiles, dict) or set(tiles) - set(SURFACES):
        raise ValueError("tile_m is {floor, walls, ceiling, door, trim}: metres one repeat covers")
    for surface, value in tiles.items():
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0.1 <= float(value) <= 10:
            raise ValueError(f"tile_m.{surface} is metres (0.1-10)")
    seed = data.get("seed")
    if seed is not None and (type(seed) is not int or not 0 <= seed <= 2**31 - 1):
        raise ValueError("seed is an integer from 0")
    return {"engine": engine, "style": _text(data.get("style"), "style", 300) or "", "words": words,
            "tile_m": {key: float(value) for key, value in tiles.items()}, "seed": seed}


def _default_words(surface: str, spec: dict, metal: bool) -> str:
    if surface in ("floor", "walls", "ceiling"):
        return spec[surface]
    if surface == "door":
        return "a painted steel hangar door" if metal else "a wooden panelled door"
    return "painted skirting board and door frame"


def _prompt(surface: str, words: str, tile: float, style: str) -> str:
    scale = f"One repeat of this picture covers about {tile:g} m." if surface in TILING else ""
    if surface == "floor":
        text = f"A seamless tileable floor texture seen from straight above: {words}. {GROUND_STAGING}. {scale}"
    elif surface == "walls":
        text = f"A seamless tileable wall texture: {words}. {WALL_STAGING}. {scale}"
    elif surface == "ceiling":
        text = f"A seamless tileable ceiling texture: {words}. {CEILING_STAGING}. {scale}"
    elif surface == "trim":
        text = f"A seamless tileable texture of {words}, straight-on flat view, the pattern fills the picture edge to edge, no perspective, no people. {scale}"
    else:
        text = (f"A closed door seen straight on from the front: {words}. The door leaf fills the whole picture edge to edge, "
                "no frame, no wall, no floor, flat even lighting, no perspective, no people, no text.")
    return f"{text} Material look: {style}." if style else text


def plan_of(spec: dict, request: dict, name: str) -> dict:
    """Per surface: the prompt, size, metres per repeat and seed the image model is asked for."""
    metal = room_materials.pick("walls", request["words"].get("walls") or spec["walls"])["material"] in ("metal_panels", "riveted_steel")
    base = request["seed"] if request["seed"] is not None else spec.get("seed", int(hashlib.sha256(name.encode()).hexdigest()[:6], 16))
    plan = {}
    for index, surface in enumerate(present(spec)):
        tile = request["tile_m"].get(surface) or TILE_M.get(surface, 1.0)
        words = request["words"].get(surface) or _default_words(surface, spec, metal)
        plan[surface] = {"words": words, "prompt": _prompt(surface, words, tile, request["style"]), "size": SIZE[surface],
                         "tile_m": tile, "seed": (base + index) % 2**31}
    return plan


def fingerprint_of(spec: dict, style: str, plan: dict, *, config: dict | None = None) -> str:
    """Identity of a paint request: the room, the style, each surface's words, size, scale and seed, and the model settings."""
    payload = {"spec": spec, "style": style, "plan": plan, "recipe": RECIPE, "geometry": GEOMETRY_VERSION,
               "materials": room_materials.VERSION, "defaults": defaults() if config is None else config}
    return hashlib.sha256(json.dumps(payload, sort_keys=True, ensure_ascii=False, allow_nan=False).encode()).hexdigest()[:20]



@dataclass(frozen=True)
class PaintPlan:
    request: str
    keys: dict[str, str]
    items: dict[str, dict]
    config: dict

    @classmethod
    def build(cls, spec: dict, request: dict, name: str) -> PaintPlan:
        config = defaults()
        items = plan_of(spec, request, name)
        style = request["style"]
        fingerprint = fingerprint_of(spec, style, items, config=config)
        keys = {surface: fingerprint_of(spec, style, {surface: item}, config=config)
                for surface, item in items.items()}
        return cls(fingerprint, keys, items, config)

    def requests(self, reused: set[str]) -> dict[str, dict]:
        return {
            surface: {"prompt": item["prompt"], "negative": NEGATIVE, "resolution": item["size"], "seed": item["seed"]}
            for surface, item in self.items.items() if surface not in reused
        }
