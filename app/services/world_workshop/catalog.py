"""Discover authored presets without leaking the two local project paths into an agent response."""
from __future__ import annotations

import json
import re
from functools import lru_cache

from services.world3d_scenes import World3DSceneError
from services.world_workshop import runtime

SOURCES = ("lowpoly64", "skell")
ID = re.compile(r"[A-Za-z][A-Za-z0-9_-]{0,63}")
GESTURES = ("wave", "point", "nod", "shake", "shrug", "cheer", "dance")
LOOPS = ("motion", "idle", "walk", "run", "dance")
ACTIONS = ("still", "motion", "idle", "walk", "run", *GESTURES)
# How a LowPoly64 model is painted, and the ways of explaining the drawing strokes to a text model.
FINISHES = ("psx", "ps2", "ps2plus", "ps3")
FINISH = "ps2plus"
SUBJECTS = ("object", "actor", "set")
GUIDES = (*SUBJECTS, "puppet")
# LowPoly64 makes every puppet to one scale: a whole body is some 3.3 units, a talking burger 1.4. This makes a body 1.2 m.
PUPPET_SCALE = .36
TECHNIQUES = ("sections", "curves", "relief", "contour", "anchors", "paint")
TECHNIQUE = "relief"
MOODS = ("normal", "contento", "sorprendido", "enfadado", "triste", "pensativo")
# Useful starting sizes, in metres. The object editor's native units are deliberately stylised.
HEIGHTS = {"stool": .48, "lantern": .42, "radio": .32, "camera": .22, "arcade": 1.8, "fan": .65,
           "guitar": 1.03, "camper": 2.65, "seaplane": 3.2, "locomotive": 3.8, "bonsai": .75, "toucan": .48,
           "chest": .54, "windmill": 5.7, "walker": 1.6, "factory": 4.65, "invention": 1.25}


def examples(tool: runtime.Provider) -> dict:
    if tool.root is None:
        return {}
    base = tool.root / "visor/ejemplos"
    return {path.stem: path for path in sorted(base.glob("*.json"))
            if ID.fullmatch(path.stem) and path.is_file() and not path.is_symlink() and path.stat().st_size <= 65536}


def example(tool: runtime.Provider, preset: str) -> dict:
    path = examples(tool).get(preset)
    if not path:
        raise World3DSceneError("workshop_preset", "Choose a Skell preset from world3d.workshop.catalog")
    return _load(path)


def _load(path) -> dict:
    try:
        recipe = json.loads(path.read_text(encoding="utf-8"))
    except (ValueError, OSError) as exc:
        raise World3DSceneError("workshop_recipe", "Cannot read this Skell preset") from exc
    if not isinstance(recipe, dict):
        raise World3DSceneError("workshop_recipe", "Invalid Skell recipe")
    return recipe


@lru_cache(maxsize=8)
def _features(tool: runtime.Provider, stamp: int) -> dict:
    """Only immutable capability data is cached, never caller recipes or generated files."""
    return runtime.invoke(tool, {"catalog": True})[0]


def features(tool: runtime.Provider) -> dict:
    if problem := tool.missing():
        raise World3DSceneError("workshop_unavailable", f"{tool.source}: {problem}", 503)
    marker = "object-api.js" if tool.source == "lowpoly64" else "addons/personajes/datos/pj_receta.gd"
    return _features(tool, (tool.root / marker).stat().st_mtime_ns)


def need_drawing(data: dict) -> None:
    if not data.get("drawing"):
        raise World3DSceneError("workshop_update", "Free drawing and finishes need LowPoly64 0.10 or later. Update it and configure it again.", 503)


def puppet_ids(data: dict) -> set[str]:
    return {row["id"] for row in data.get("puppets") or []}


def need_puppets(data: dict) -> None:
    if not data.get("puppets"):
        raise World3DSceneError("workshop_update", "Puppets need a LowPoly64 with the puppet studio. Update it and configure it again.", 503)


def guide(tool: runtime.Provider, subject: str, finish: str, technique: str) -> str:
    """The stroke grammar in LowPoly64's own words, for the text model that writes the drawing."""
    (need_puppets if subject == "puppet" else need_drawing)(features(tool))
    return runtime.invoke(tool, {"guide": subject, "finish": finish, "technique": technique})[0]["guide"]


def _lowpoly(data: dict) -> dict:
    cards = [{"id": name, "height": HEIGHTS.get(name, 1.0)} for name in data["presets"] if ID.fullmatch(name)]
    drawing = {"finishes": list(FINISHES), "subjects": list(SUBJECTS)} if data.get("drawing") else {}
    puppets = [row for row in data.get("puppets") or [] if ID.fullmatch(row["id"])]
    return {"presets": cards, "actions": ["motion", "still"], **drawing, **({"puppets": puppets} if puppets else {}),
            **{key: data[key] for key in ("shapes", "components", "limits")}}


def _skell(tool: runtime.Provider, data: dict) -> dict:
    cards = []
    for name, path in examples(tool).items():
        try:
            style = _load(path).get("pintor")
        except World3DSceneError:
            continue
        if style in data["styles"]:
            cards.append({"id": name, "style": style})
    return {"presets": cards, "styles": data["styles"], "moods": [m for m in MOODS if m in data["moods"]],
            "actions": ["idle", "walk", "run", "still", *(key for key in GESTURES if key in data["gestures"])]}


def inspect_provider(tool: runtime.Provider) -> dict:
    try:
        if issue := tool.missing():
            return {"available": False, "reason": issue}
        data = features(tool)
        return {"available": True, **(_lowpoly(data) if tool.source == "lowpoly64" else _skell(tool, data))}
    except (OSError, KeyError, ValueError, TypeError):
        return {"available": False, "reason": "engine"}


def catalog(sources=SOURCES) -> dict:
    return {"providers": {name: inspect_provider(runtime.provider(name)) for name in sources}}
