"""Place a reusable background and a close-up insert on regular image layers."""
from __future__ import annotations

from pathlib import Path
from urllib.parse import quote

from services.anime_acting import FPS
from services.anime_locations import IMAGE_KEYS

PICTURES = ("background", "detail")
IMAGE_TYPES = {".png": "PNG", ".jpg": "JPEG", ".jpeg": "JPEG", ".webp": "WEBP"}
MAX_BYTES = 16 * 1024 ** 2
MAX_PIXELS = 16_777_216


def checked_image(root, name):
    from PIL import Image, UnidentifiedImageError

    path = Path(root) / name
    fmt = IMAGE_TYPES.get(path.suffix.lower())
    if (path.name != name or "\\" in name or ":" in name or not fmt
            or path.is_symlink() or not path.is_file() or path.stat().st_size > MAX_BYTES):
        raise ValueError(f"Expected a local PNG, JPEG or WebP up to 16 MiB: {name}")
    try:
        with Image.open(path, formats=[fmt]) as im:
            if im.width * im.height > MAX_PIXELS or getattr(im, "is_animated", False):
                raise ValueError("Use one still up to 16 megapixels")
            im.verify()
        # JPEG verify() alone accepts truncated data, which the viewer cannot decode.
        with Image.open(path, formats=[fmt]) as im:
            im.load()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError, SyntaxError) as error:
        raise ValueError("Unreadable background or insert") from error
    return path


def validate_paintings(plan, workspace_dir):
    for key in IMAGE_KEYS:
        if key in plan["assets"]:
            if not workspace_dir:
                raise ValueError("A local workspace is required for illustrations")
            checked_image(workspace_dir(plan["workspace"]), plan["assets"][key])


def _pose(scale, opacity=1):
    return {"x": 50, "y": 50, "scale": scale, "opacity": opacity, "rotation": 0}


def _key(time, scale, opacity=1, curve="hold"):
    return {**_pose(scale, opacity), "time": time, "curve": curve}


def _insert_keys(cuts, duration):
    points = {0: _key(0, 1, 0), duration: _key(duration, 1, 0)}
    for index, row in enumerate(cuts):
        if not row.get("insert"):
            continue
        start = row["start"]
        end = cuts[index + 1]["start"] if index + 1 < len(cuts) else duration
        last = end - 1 / FPS
        points[start] = _key(start, 1.025, curve="ease")
        points[last] = _key(last, 1.155)
        points[end] = _key(end, 1, 0)
    return [{**points[t], "id": f"detail-{i}"} for i, t in enumerate(sorted(points))]


def _layer(key, name, plan, duration, cuts):
    insert = key == "detail"
    start, end = (_pose(1, 0), _pose(1, 0)) if insert else (_pose(1.05), _pose(1.1))
    animation = {"start": start, "end": end, "curve": "ease", "duration": duration}
    if insert:
        animation["keyframes"] = _insert_keys(cuts, duration)
        start.update({key: animation["keyframes"][0][key] for key in ("scale", "opacity")})
    elif plan["set"] == "carriage":
        start.update(x=59, scale=1.27)
        end.update(x=41, scale=1.27)
        animation["curve"] = "linear"
    base = {
        "id": "art-" + key, "name": "Insert" if insert else "Background",
        "visible": True, "z": 800 if insert else -10,
        "parallax": 0 if insert else .19, "parallaxZoom": True, "transform": start, "animation": animation,
    }
    if not name:
        return {**base, "type": "cel", "source": "",
                "cel": {"kind": plan["story"]["prop"], "seed": plan["seed"], "palette": plan["story"]["light"]}}
    return {**base, "type": "image", "fill": True,
            "source": f"/api/v1/file/{quote(name, safe='')}?workspace={plan['workspace']}"}


def place_paintings(plan, scene, cuts):
    for key in PICTURES:
        if key == "detail" and not any(cut.get("insert") for cut in cuts):
            continue
        name = plan["assets"].get(key)
        if name or (key == "detail" and plan["story"].get("prop")):
            layer = _layer(key, name, plan, scene["duration"], cuts)
            if key == "background":
                scene["layers"].insert(0, layer)
            else:
                scene["layers"].append(layer)


def _distant(actor):
    # Perspective about the ground between the actors. Keep both pairs of feet planted.
    scale = actor["scale"]
    ground = actor["y"] + scale * 47
    return {**actor, "x": 50 + (actor["x"] - 50) * .57, "y": ground - scale * 47 * .56,
            "scale": scale * .56}


def _distance_keys(layer, cuts):
    # Actors have fixed transforms and optional visibility holds. Preserve the entrance
    # and change the blocking on the exact same frame as the camera.
    anim = layer["animation"]
    original = anim.get("keyframes") or [
        {**layer["transform"], "rotation": 0, "time": t} for t in (0, anim["duration"])]
    keys = []
    times = sorted({key["time"] for key in original} | {cut["start"] for cut in cuts})
    for start in times:
        distant = next(cut for cut in reversed(cuts) if cut["start"] <= start).get("sky")
        pose = next(k for k in reversed(original) if k["time"] <= start + 1e-8)
        keys.append({**(_distant(pose) if distant else pose), "time": start})
    anim["keyframes"] = [{**key, "id": f'{layer["id"]}-distance-{i}', "curve": "hold"}
                         for i, key in enumerate(keys)]
    for target, key in ((anim["start"], keys[0]), (layer["transform"], keys[0]), (anim["end"], keys[-1])):
        target.update({field: key[field] for field in ("x", "y", "scale", "opacity")})


def sky_view(scene, cuts):
    if not any(cut.get("sky") for cut in cuts):
        return
    for layer in scene["layers"]:
        if layer["id"] in {"A", "B"} and not layer["cel"]["seated"]:
            _distance_keys(layer, cuts)
