"""Plan a shot in frame percentages. Sample the art in depth order before choosing a camera.
No model inference. These are protected face regions supplied by the editor, not face detections.
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any

from PIL import Image, ImageChops, ImageDraw

from services.character_reference_tags import TAG_SCHEMA

# Preferred move, change in framing, timing of the answer.
MOODS = {
    "calm": ("drift", 1.055, 0.38),
    "wonder": ("rise", 1.15, 0.31),
    "tension": ("push", 1.22, 0.18),
    "tender": ("push", 1.10, 0.45),
    "surprise": ("pull", 1.19, 0.12),
    "joy": ("arc", 1.09, 0.22),
}
ID = {"type": "string", "minLength": 1, "maxLength": 160}
NUM = {"type": "number"}
CAST = {
    "type": "object",
    "required": ["id"],
    "properties": {
        "id": ID,
        "file": ID,
        "x": NUM,
        "to": NUM,
        "feet": NUM,
        "height": NUM,
        "aspect": NUM,
        "face": {"type": "array", "minItems": 4, "maxItems": 4, "items": NUM},
        "kitId": ID,
        "kitRevision": {"type": "integer", "minimum": 1},
        "reference": TAG_SCHEMA,
        "facing": {"enum": ["left", "right", "front"]},
        "gait": {"enum": ["still", "walk", "glide"]},
        "contacts": {
            "type": "array",
            "maxItems": 128,
            "items": {
                "type": "object",
                "required": ["foot", "time", "x", "y", "planted"],
                "properties": {"foot": ID, "x": NUM, "y": NUM, "time": NUM, "planted": {"type": "boolean"}},
            },
        },
    },
}
INPUT = {
    "workspace": ID,
    "duration": NUM,
    "mood": {"enum": list(MOODS)},
    "focus": ID,
    "restage": {"type": "boolean"},
    "format": {"enum": ["landscape", "portrait", "square"]},
    "previous": ID,
    "cast": {"type": "array", "minItems": 1, "maxItems": 8, "items": CAST},
    "lines": {
        "type": "array",
        "maxItems": 48,
        "items": {
            "type": "object",
            "required": ["who", "start", "end"],
            "properties": {"who": ID, "start": NUM, "end": NUM},
        },
    },
}
DESCRIPTION = (
    "Optionally plan a 2D shot. Compare four cameras on sampled alpha masks from workspace cutouts "
    "(fallback silhouette without file). Cast back to front. x, to, feet and height are frame percentages. "
    "face is [left,top,right,bottom] in percent of the picture. Optional contacts are planted foot samples "
    "in frame percentages before the camera. Lines use seconds. Camera keys and gestures are suggestions. "
    "For generation references supply cast[].kitId, optional kitRevision and reference "
    "{view, framing, expression, style}. Read references by actor id for the selected URL and alternatives. "
    "Built-in renderers do not apply them automatically. Recheck visibility after changing poses."
)


def number(n, low, high, label):
    if type(n) not in (int, float) or not low <= n <= high:
        raise ValueError(f"{label} must be between {low} and {high}")
    return float(n)


def _alpha(root, file):
    if file is None:
        mask = Image.new("L", (72, 100))
        ImageDraw.Draw(mask).rounded_rectangle((4, 1, 67, 99), 24, fill=255)
        return mask
    if not isinstance(file, str) or not file or Path(file).is_absolute():
        raise ValueError("file must be a workspace image")
    base = Path(root).resolve()
    path = (base / file).resolve()
    if not path.is_relative_to(base) or path.suffix.lower() not in (".png", ".webp", ".jpg", ".jpeg"):
        raise ValueError("file must be a workspace image")
    try:
        with Image.open(path) as image:
            if image.width * image.height > 16777216:
                raise ValueError("cutout exceeds 16 megapixels")
            image.thumbnail((360, 360))
            mask = image.convert("RGBA").getchannel("A")
    except (OSError, Image.DecompressionBombError) as error:
        raise ValueError(f"unreadable cutout {file}") from error
    if mask.getextrema()[1] == 0:
        raise ValueError(f"empty cutout {file}")
    return mask


def _contact_warnings(contacts, duration):
    warnings = set()
    if not isinstance(contacts, list) or len(contacts) > 128:
        raise ValueError("contacts must be at most 128 foot samples")
    previous = {}
    for contact in contacts:
        if not isinstance(contact, dict) or not isinstance(contact.get("foot"), str) or not contact["foot"].strip():
            raise ValueError("each contact needs a foot")
        foot = contact["foot"]
        time = number(contact.get("time"), 0, duration, "contact time")
        xy = tuple(number(contact.get(axis), -200, 300, axis) for axis in ("x", "y"))
        old = previous.get(foot)
        if old and time <= old[0]:
            raise ValueError("contacts for each foot must be chronological")
        if type(contact.get("planted")) is not bool:
            raise ValueError("contact planted must be true or false")
        planted = contact["planted"]
        if planted and old and old[2] and math.dist(xy, old[1]) > 1.2:
            warnings.add("foot_slide")
        previous[foot] = time, xy, planted
    return warnings


def _actor(row, root, index, size, duration):
    if not isinstance(row, dict) or not isinstance(row.get("id"), str) or not row["id"].strip():
        raise ValueError("every cast member needs an id")
    mask = _alpha(root, row.get("file"))
    x = number(row.get("x", 100 * (index + 1) / (size + 1)), -100, 200, "x")
    face = row.get("face", [24, 8, 76, 43])
    if not isinstance(face, list) or len(face) != 4:
        raise ValueError("face must be [left, top, right, bottom]")
    face = [number(n, 0, 100, "face") / 100 for n in face]
    if face[0] >= face[2] or face[1] >= face[3]:
        raise ValueError("face region must have positive area")
    facing, gait = row.get("facing", "front"), row.get("gait", "still")
    if facing not in ("front", "left", "right") or gait not in ("walk", "still", "glide"):
        raise ValueError("unknown facing or gait")
    to = number(row.get("to", x), -100, 200, "to")
    warnings = set()
    if abs(to - x) > 1 and gait == "still":
        warnings.add("foot_slide_risk")
    if row.get("file") and mask.getextrema()[0] == 255:
        warnings.add("opaque_cutout")
    warnings.update(_contact_warnings(row.get("contacts", []), duration))
    return dict(
        id=row["id"],
        x=x,
        to=to,
        feet=number(row.get("feet", 89), -50, 150, "feet"),
        height=number(row.get("height", 65), 2, 200, "height"),
        aspect=number(row.get("aspect", mask.width / mask.height), 0.08, 4, "aspect"),
        mask=mask,
        face=face,
        facing=facing,
        gait=gait,
        warnings=warnings,
        measured=bool(row.get("file")),
    )


def _camera(move, zoom, focus, progress):
    u = progress * progress * (3 - 2 * progress)
    gain = {"safe": 0.94, "static": 1, "close": 1.28, "pull": zoom - (zoom - 1) * u}.get(move, 1 + (zoom - 1) * u)
    x = focus["x"] + (focus["to"] - focus["x"]) * u
    y = focus["feet"] - focus["height"] * (1 - sum(focus["face"][1::2]) / 2)
    dx = (50 - x) * (gain - 1) if gain > 1 else 0
    dy = (45 - y) * (gain - 1) if gain > 1 else 0
    if move in ("drift", "arc"):
        dx += (u - 0.5) * (4 if move == "drift" else 8)
    if move == "rise":
        dy += 4 * u
    return dict(x=round(dx, 4), y=round(dy, 4), zoom=round(gain, 4))


def _coverage(actors, camera, t, size, speaker):
    w, h = size
    zoom = camera["zoom"]
    foreground = Image.new("L", size)
    result = {}
    for actor in reversed(actors):
        x = actor["x"] + (actor["to"] - actor["x"]) * t
        cx = w * (50 + (x - 50) * zoom + camera["x"]) / 100
        bottom = h * (50 + (actor["feet"] - 50) * zoom + camera["y"]) / 100
        height = max(1, round(h * actor["height"] * zoom / 100))
        width = max(1, round(height * actor["aspect"]))
        pos = round(cx - width / 2), round(bottom - height)
        art = actor["mask"].resize((width, height), Image.Resampling.BILINEAR)
        frame = Image.new("L", size)
        frame.paste(art, pos)
        l, top, r, b = actor["face"]
        box = (int(l * width), int(top * height), math.ceil(r * width), math.ceil(b * height))
        face = art.crop(box)
        total = sum(face.tobytes())
        target = Image.new("L", size)
        target.paste(face, (pos[0] + box[0], pos[1] + box[1]))
        inside = sum(target.tobytes())
        visible = sum(ImageChops.multiply(target, ImageChops.invert(foreground)).tobytes())
        flags = set()
        if total == 0:
            flags.add("empty_face_region")
        if inside < total * 0.98:
            flags.add("face_cropped")
        if visible < inside * 0.88:
            flags.add("face_occluded")
        if sum(frame.tobytes()) < 0.93 * sum(art.tobytes()):
            flags.add("body_cropped")
        if (actor["facing"] == "left" and cx < 0.33 * w) or (actor["facing"] == "right" and cx > 0.67 * w):
            flags.add("gaze_out")
        if speaker == actor["id"] and (b - top) * height < 0.105 * h:
            flags.add("small_speaker")
        result[actor["id"]] = (flags, round(visible / max(total, 1), 3))
        foreground = ImageChops.screen(foreground, frame)
    return result


def _dialogue_timing(lines, by_id, mood, duration):
    if not isinstance(lines, list) or len(lines) > 48:
        raise ValueError("lines must be an array of at most 48 turns")
    delay = MOODS[mood][2]
    gestures = []
    times = {round(i * duration / 6, 5) for i in range(7)}
    for line in lines:
        if not isinstance(line, dict) or not isinstance(line.get("who"), str) or not line["who"]:
            raise ValueError("each line needs who")
        start = number(line.get("start"), 0, duration, "line start")
        end = number(line.get("end"), start, duration, "line end")
        if end == start:
            raise ValueError("line duration must be positive")
        times.update([start, (start + end) / 2])
        for i, actor_id in enumerate(by_id):
            speaking = actor_id == line["who"]
            at = round(start if speaking else min(start + delay + i * 0.075, end), 4)
            if at >= duration:
                continue
            gestures.append(
                {
                    "id": actor_id,
                    "at": at,
                    "until": round(min(duration, at + (0.54 if speaking else 0.74)), 4),
                    "kind": "emphasis" if speaking else "lift" if mood in ("wonder", "surprise") else "nod",
                    "lookAt": line["who"] if not speaking and line["who"] in by_id else None,
                }
            )
    return gestures, sorted(times)


def _evaluate_camera(name, zoom, by_id, focus_id, times, duration, lines, size, previous):
    actors = list(by_id.values())
    score = {"static": 94.0, "safe": 91.0, "close": 92.0}.get(name, 100.0)
    if previous == name:
        score -= 8
    issues, keys, visibility = {}, [], {key: 1.0 for key in by_id}
    for t in times:
        cam = _camera(name, zoom, by_id[focus_id], t / duration)
        keys.append({"at": round(t, 5), **cam})
        who = next((l["who"] for l in lines if l["start"] <= t < l["end"]), None)
        for key, (flags, ratio) in _coverage(actors, cam, t / duration, size, who).items():
            visibility[key] = min(visibility[key], ratio)
            for flag in flags | by_id[key]["warnings"]:
                issues.setdefault((key, flag), round(t, 3))
        score -= sum((1 - v) * (115 if key == who else 52) for key, v in visibility.items()) / len(times)
    penalties = {
        "face_cropped": 40,
        "face_occluded": 32,
        "empty_face_region": 40,
        "body_cropped": 11,
        "gaze_out": 9,
        "small_speaker": 12,
        "foot_slide": 16,
        "foot_slide_risk": 12,
        "opaque_cutout": 9,
    }
    score -= sum(penalties[code] for _, code in issues)
    return {
        "move": name,
        "score": round(score, 2),
        "minFaceVisible": visibility,
        "keys": keys,
        "warnings": [{"id": key, "code": code, "at": issues[key, code]} for key, code in sorted(issues)],
    }


def _restage(data, root, actors, result):
    # Only redistribute a static lineup with explicit permission. Moving actors keep their authored paths.
    camera = result["camera"]
    problems = {issue["code"] for issue in camera["warnings"]}
    if (
        data.get("restage") is True
        and problems & {"face_cropped", "face_occluded", "gaze_out", "body_cropped"}
        and all(a["x"] == a["to"] for a in actors)
    ):
        order = sorted(range(len(actors)), key=lambda i: actors[i]["x"])
        revised = [dict(row) for row in data["cast"]]
        for rank, i in enumerate(order):
            x = round((rank + 0.5) * 100 / len(actors), 3)
            revised[i].update(x=x, to=x)
        alt = direct({**data, "restage": False, "cast": revised}, root)
        if alt["camera"]["score"] > camera["score"]:
            alt["restaged"] = True
            alt["original"] = {k: v for k, v in camera.items() if k != "keys"}
            return alt
    return result


def direct(data: dict[str, Any], root: str) -> dict:
    mood = data.get("mood", "calm")
    if not isinstance(mood, str) or mood not in MOODS:
        raise ValueError("unknown mood")
    move, zoom, _ = MOODS[mood]
    size = {"landscape": (256, 144), "portrait": (144, 256), "square": (192, 192)}.get(
        str(data.get("format", "landscape"))
    )
    if not size:
        raise ValueError("unknown format")
    duration = number(data.get("duration"), 0.25, 300, "duration")
    cast = data.get("cast")
    if not isinstance(cast, list) or not 1 <= len(cast) <= 8:
        raise ValueError("a shot needs one to eight cast members")
    actors = [_actor(row, root, i, len(cast), duration) for i, row in enumerate(cast)]
    by_id = {a["id"]: a for a in actors}
    if len(by_id) != len(actors):
        raise ValueError("cast ids must be unique")
    lines = data.get("lines", [])
    gestures, times = _dialogue_timing(lines, by_id, mood, duration)
    focus_id = data.get("focus", next((l["who"] for l in lines if l["who"] in by_id), actors[0]["id"]))
    if not isinstance(focus_id, str) or focus_id not in by_id:
        raise ValueError("focus must be a visible cast id")
    candidates = [
        _evaluate_camera(name, zoom, by_id, focus_id, times, duration, lines, size, data.get("previous"))
        for name in (move, "static", "safe", "close")
    ]
    candidates.sort(key=lambda c: -c["score"])
    result = {
        "positions": {a["id"]: {"x": a["x"], "to": a["to"], "facing": a["facing"]} for a in actors},
        "camera": candidates[0],
        "alternatives": [{k: v for k, v in c.items() if k != "keys"} for c in candidates[1:]],
        "gestures": gestures,
        "mood": mood,
        "focus": focus_id,
        "sampleCount": len(times),
        "silhouettes": {key: "alpha" if actor["measured"] else "proxy" for key, actor in by_id.items()},
    }
    return _restage(data, root, actors, result)
