"""Translate a bounded declarative recipe, never a path or a command, into a bridge request."""
from __future__ import annotations

import json
from typing import Any

from services.world3d_scenes import World3DSceneError
from services.world_workshop import catalog, runtime

MAX_RECIPE_BYTES = 24 * 1024
_GROUPS = {"piezas", "colores", "rasgos", "complementos", "variantes"}
_SKELL_KEYS = _GROUPS | {"version", "semilla", "pintor", "paleta", "sprite", "kit"}


def _validate_tree(value: Any, level: int = 0) -> None:
    if level > 12:
        raise ValueError("nesting")
    if isinstance(value, dict):
        if set(value) & {"__proto__", "prototype", "constructor"}:
            raise ValueError("unsupported keys")
        for item in value.values():
            _validate_tree(item, level + 1)
    elif isinstance(value, list):
        for item in value:
            _validate_tree(item, level + 1)


def bounded(recipe: dict) -> None:
    try:
        if len(json.dumps(recipe, ensure_ascii=False, allow_nan=False).encode()) > MAX_RECIPE_BYTES:
            raise ValueError("too long")
        _validate_tree(recipe)
    except (ValueError, TypeError, RecursionError) as exc:
        raise World3DSceneError("workshop_recipe", "Use a finite JSON recipe of at most 24 KiB and 12 levels") from exc


def _design(item: dict, data: dict) -> dict:
    if item.get("action") not in (None, "motion", "still") or "mood" in item or "recipe" in item:
        raise World3DSceneError("workshop_recipe", "LowPoly64 takes design, preset and motion or still")
    design = dict(item.get("design") or {})
    if "puppet" in design or item.get("preset") in catalog.puppet_ids(data):
        return _puppet(item, design, data)
    if preset := item.get("preset"):
        if design.get("template", preset) != preset:
            raise World3DSceneError("workshop_recipe", "Choose a single LowPoly64 template")
        design["template"] = preset
    if "template" in design and design["template"] not in data["presets"]:
        raise World3DSceneError("workshop_preset", "Choose a LowPoly64 preset from world3d.workshop.catalog")
    if not any(design.get(key) for key in ("template", "parts", "program", "draw")):
        raise World3DSceneError("workshop_design", "Use a preset or a LowPoly64 design with draw, parts or a program")
    return {"design": design, "animate": item.get("action") != "still", **_surface(item, design, data)}


def _puppet(item: dict, design: dict, data: dict) -> dict:
    """A ready puppet by its id, or a new one from the card a text model wrote."""
    catalog.need_puppets(data)
    if {"finish", "subject"} & set(item) or item.get("action") == "motion":
        raise World3DSceneError("workshop_recipe", "A puppet takes only a preset or design.puppet. It moves on its own")
    if not design:
        return {"puppet": {"preset": item["preset"]}}
    card = design.get("puppet")
    if set(design) != {"puppet"} or not isinstance(card, dict) or not isinstance(card.get("head"), dict) or item.get("preset"):
        raise World3DSceneError("workshop_design", "Send design {puppet: card} on its own, with a head. Read catalog with guide puppet")
    return {"puppet": {"card": card}}


def _surface(item: dict, design: dict, data: dict) -> dict:
    """The fields a drawing or a finish adds. A recipe without them builds exactly the model it always did."""
    drawn = "draw" in design
    if drawn and {"template", "parts", "program"} & set(design):
        raise World3DSceneError("workshop_design", "A drawing takes name, palette, anchors and draw, without preset, parts or program")
    if "subject" in item and not drawn:
        raise World3DSceneError("workshop_recipe", "subject belongs to a design with draw")
    if not drawn and "finish" not in item:
        return {}
    catalog.need_drawing(data)
    chosen = {"finish": item.get("finish", catalog.FINISH)}
    return {**chosen, "subject": item.get("subject", "object")} if drawn else chosen


def _customize(recipe: dict, changes: dict) -> dict:
    if set(changes) - _SKELL_KEYS:
        raise World3DSceneError("workshop_recipe", "Unsupported Skell recipe fields")
    for group in _GROUPS.intersection(changes):
        if not isinstance(changes[group], dict):
            raise World3DSceneError("workshop_recipe", f"{group} must be an object")
        recipe[group] = {**recipe.get(group, {}), **changes[group]}
    return {**recipe, **{k: v for k, v in changes.items() if k not in _GROUPS}, "sprite": "no"}


def _actor(item: dict, tool: runtime.Provider, data: dict) -> dict:
    if {"design", "finish", "subject"} & set(item) or item.get("action") == "motion":
        raise World3DSceneError("workshop_recipe", "Skell takes an actor recipe and an action from its catalog")
    preset = item.get("preset")
    if not preset and not item.get("recipe"):
        raise World3DSceneError("workshop_recipe", "Choose a Skell preset or supply a character recipe")
    start = catalog.example(tool, preset) if preset else {}
    recipe = _customize(start, item.get("recipe", {}))
    if recipe.get("pintor") not in data["styles"]:
        raise World3DSceneError("workshop_style", "Choose a pintor from the installed Skell styles")
    return {"recipe": recipe, "action": item.get("action", "idle"), "mood": item.get("mood", "normal")}


def request(item: dict) -> tuple[runtime.Provider, dict]:
    bounded(item)
    tool = runtime.provider(item["source"])
    try:
        data = catalog.features(tool)
        return tool, _design(item, data) if tool.source == "lowpoly64" else _actor(item, tool, data)
    except World3DSceneError:
        raise
    except (OSError, KeyError, TypeError) as exc:
        raise World3DSceneError("workshop_engine", f"Check the local {tool.source} version", 503) from exc


def generate(tool: runtime.Provider, payload: dict, name: str):
    from services.world_workshop.convert import lowpoly, skell

    report, frames = runtime.invoke(tool, payload)
    try:
        if tool.source == "lowpoly64":
            return lowpoly(name, report, frames)
        return skell(name, payload["action"], report, frames)
    except World3DSceneError:
        raise
    except (TypeError, IndexError, KeyError, ValueError, OverflowError) as exc:
        raise World3DSceneError("workshop_geometry", f"Invalid {tool.source} geometry. Check the recipe and version.") from exc
