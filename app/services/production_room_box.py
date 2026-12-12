"""Box rooms for a production: a metric interior from flat textures, beside the mold rooms.

``spec.sets`` maps a name to ``{kind: "room", prompt, size: {w, d, h}, floor, walls, ceiling?, door?, windows?, props?, seed}``
with no ``mold``. ``prompt`` is the place. It is stored and it is not painted into the floor, the walls or the ceiling:
those are flat repeating textures, and a place (or the production's look) makes the image model draw a scene in
perspective. A prop is its own cutout, also without the place or the look. Door and windows are holes, not pictures.

The default engine generates missing surfaces. The procedural engine uses room materials and supplied cutouts.
A stored camera plate and its side views always come from the workspace.

The built record's kind is ``room_box`` (see ``production_models``), so the mold builder is never asked to build one.
"""
from __future__ import annotations

import copy
from pathlib import Path
from typing import Any

from services.production_diorama import GROUND_STAGING
from services.production_seeds import default_seed
from services.production_assets.files import workspace_file
from services.room_box import build_room, normalize
from services.room_plate import SIDES
from services.room_surfaces import textures_of

WALL_STAGING = ("Flat orthographic view straight at a wall, the pattern fills the whole picture edge to edge and repeats "
                "evenly, everything in sharp focus, flat even lighting, no perspective, no floor, no ceiling, no corners, "
                "no furniture, no people, no shadows")
CEILING_STAGING = ("Flat orthographic view straight at a ceiling, the pattern fills the whole picture edge to edge and "
                   "repeats evenly, everything in sharp focus, flat even lighting, no perspective, no walls, no lights, no people")
PROP_STAGING = ("One object alone, full height, centered, on a plain flat background, no room, no floor, no walls, no people, no text")
SURFACE_SIZE = "1024x1024"
PROP_SIZE = "768x1024"
RECIPE = 1


def check_room_box(name: str, entry: dict, _text=None) -> str | None:
    try:
        _spec(entry)
    except (TypeError, ValueError) as error:
        return f"sets.{name}: {error}"
    return None


def _spec(entry: dict) -> dict:
    engine = entry.get("engine", "ai")
    if engine not in ("ai", "procedural"):
        raise ValueError('engine must be "ai" or "procedural"')
    spec = normalize({key: value for key, value in entry.items() if key != "engine"})
    if engine == "procedural" and any("image" not in prop for prop in spec["props"]):
        raise ValueError("procedural rooms need a supplied cutout image for every entry in props")
    return spec


def supplied_files(entry: dict, root: Path) -> dict[str, Path]:
    """The plate and any cutouts that must come from this workspace, indexed like the generated parts."""
    spec = _spec(entry)
    plate = spec.get("plate", {})
    refs = {side: plate[side] for side in SIDES if side in plate}
    refs.update({f"prop-{index}": prop["image"] for index, prop in enumerate(spec["props"], 1) if "image" in prop})
    files = {}
    for part, source in refs.items():
        path = workspace_file(root, source["file"])
        if not path:
            raise ValueError(f"{part} needs a supplied picture inside the workspace")
        files[part] = path
    return files


def recipe(entry: dict) -> dict:
    return {**entry, "recipe": RECIPE}


def is_built(record: dict) -> bool:
    return bool(record.get("file"))


def picture_parts(entry: dict, look: str) -> dict[str, tuple[str, str]]:
    """Flat textures deliberately ignore the production look and the description of the place."""
    spec = _spec(entry)
    if spec.get("plate") or entry.get("engine") == "procedural":
        return {}
    parts = {
        "floor": (f"A seamless tileable texture seen from straight above: {spec['floor']}. {GROUND_STAGING}", SURFACE_SIZE),
        "walls": (f"A seamless tileable wall texture: {spec['walls']}. {WALL_STAGING}", SURFACE_SIZE),
    }
    if spec.get("ceiling"):
        parts["ceiling"] = (f"A seamless tileable ceiling texture: {spec['ceiling']}. {CEILING_STAGING}", SURFACE_SIZE)
    for index, prop in enumerate(spec["props"]):
        if "image" in prop:
            continue
        parts[f"prop-{index + 1}"] = (f"{prop['prompt']}. {PROP_STAGING}", PROP_SIZE)
    return parts


def picture_jobs(production: Any, name: str, entry: dict, look: str, choice: tuple) -> dict[str, str | None]:
    """Standalone box generation uses the same part ordering and batch admission as production."""
    from services.production_assets.sets import part_pictures, submit_parts
    production.state["sets"][name]["entry"] = copy.deepcopy(entry)
    seed = entry.get("seed", default_seed(production, 11))
    pictures = part_pictures(name, picture_parts(entry, look), seed, choice, production.ws)
    return submit_parts(production, name, pictures)


def build(production: Any, name: str, record: dict) -> None:
    """One GLB for the set, from the pictures already in the workspace."""
    pictures = record.pop("pictures", {})
    spec = _spec(record.get("entry") or {})
    stem = f"set-{production.id}-{name}.glb"
    try:
        supplied_files(record["entry"], production.root)
        textures = textures_of(production.root, spec, {})
        textures.update({key: production.root / pictures[key] for key in ("floor", "walls", "ceiling") if key in pictures})
        props = textures.setdefault("props", [None] * len(spec["props"]))
        for index, prop in enumerate(spec["props"]):
            if "image" not in prop:
                props[index] = production.root / pictures[f"prop-{index + 1}"]
        build_room(production.root / stem, spec, textures)
    except (OSError, ValueError, KeyError) as error:
        record["error"] = f"room build failed: {error}"
        return
    record.update(file=stem, url=_url(production, stem), roomBox=spec)
    production.log(f"set {name}: box room {spec['size']['w']}×{spec['size']['d']}×{spec['size']['h']} m")


def image_counts(entry: dict) -> int:
    """How many pictures a box room asks for. An entry that does not normalise counts as none."""
    try:
        return len(picture_parts(entry, ""))
    except (TypeError, ValueError, KeyError):
        return 0


def _url(production: Any, file: str) -> str:
    return f"/api/v1/file/{file}?workspace={production.ws}"
