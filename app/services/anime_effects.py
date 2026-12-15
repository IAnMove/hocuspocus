"""Time each drawn effect against a specific spoken line, even after recording pickups."""
from __future__ import annotations

from services.anime_acting import FPS


def layers(plan, rows, duration):
    for i, effect in enumerate(plan["story"].get("effects", [])):
        row = rows[int(effect["line"]) - 1]
        when = effect.get("when", "start")
        point = 0 if when == "scene" else row[when]
        start = max(0, round((point + effect.get("offset", 0)) * FPS) / FPS)
        if start >= duration:
            raise ValueError(f"Effect {i + 1} starts after the scene")
        end = min(duration, start + effect.get("duration", duration))
        options = {k: effect[k] for k in ("color", "intensity", "period", "wind", "stroke") if k in effect}
        if "elapsed" in effect:
            # The cel clock is local to the scene. The requested age is relative to first visibility.
            options["shift"] = round(effect["elapsed"] * FPS) / FPS - start
        yield {"id": f"anime-effect-{i}", "preset": "cel-" + effect["kind"],
               "showFrom": start, "hideAt": end, "parallax": 0,
               "x": effect.get("x", 50), "y": effect.get("y", 50), "scale": effect.get("scale", 1),
               "cel": {"seed": plan["seed"], **options}}


def _move(layer, target):
    anim = layer["animation"]
    keys = anim.get("keyframes") or [
        {**layer["transform"], "rotation": 0, "time": t, "curve": "hold", "id": layer["id"] + f"-{i}"}
        for i, t in enumerate((0, anim["duration"]))
    ]
    first = next(i for i, key in enumerate(keys) if key["opacity"])
    start = keys[first]
    start["curve"] = "ease"
    end = min(start["time"] + target["seconds"], keys[first + 1]["time"])
    stop = {k: target[k] for k in ("x", "y")}
    for key in keys[first + 1:]:
        key.update(stop)
    if end < keys[first + 1]["time"] - 1e-6:
        keys.insert(first + 1, {**start, **stop, "id": layer["id"] + "-arrive", "time": end, "curve": "hold"})
    anim["end"].update(stop)
    anim["keyframes"] = keys


def foreground(scene, story, *, directed=False):
    # Keep the sky behind the skyline or the nearest actor, even with a painted backdrop.
    sky = next((layer["z"] for layer in scene["layers"] if layer["id"] == "cel-sky"), -10)
    sea = next((layer["z"] for layer in scene["layers"] if layer["id"] == "cel-harbor"), sky)
    depths = {"whale": sky + 5, "aurora": sea + 3}
    if directed:
        depths["comet"] = sky + 5
    for i, layer in enumerate(scene["layers"]):
        if layer["id"].startswith("anime-effect-"):
            cue = story["effects"][int(layer["id"].rsplit("-", 1)[1])]
            # Fireflies and brush strokes may start at a mark on the insert.
            layer.update(parallaxZoom=True, z=depths.get(cue["kind"], 810 + i))
            if cue.get("travel"):
                _move(layer, cue["travel"])
