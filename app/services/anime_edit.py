"""Join directed sets into one ordinary editable timeline. No clips, nested players or model calls."""
from __future__ import annotations

from services.anime_acting import FPS


def _time(value):
    return round(value * FPS) / FPS


def _local_clock(cel, prefix, at):
    if cel["kind"] != "actor":
        cel["shift"] = _time(cel.get("shift", 0) - at)
        return
    if "anchorTime" in cel:
        cel["anchorTime"] = _time(cel["anchorTime"] + at)
    for beat in cel["beats"]:
        beat["time"] = _time(at + beat["time"])
    for cue in cel.get("cues", []):
        cue["start"] += at
        cue["end"] += at
    # Recorded visemes are relative to the audio track, even after moving it in Studio.
    for voice in cel.get("speech", []):
        voice["trackId"] = prefix + voice["trackId"]


def _pose(key):
    return {k: key[k] for k in ("x", "y", "scale", "rotation", "opacity")}


def _keys(layer, at, until, total):
    anim = layer["animation"]
    keys = anim.get("keyframes") or [
        {"rotation": 0, "opacity": 1, **anim[k], "time": t, "curve": anim["curve"]}
        for k, t in (("start", 0), ("end", anim["duration"]))
    ]
    shifted = [{**key, "time": key["time"] + at} for key in keys]
    before = at > 0 and layer["type"] != "camera"
    if before:
        shifted.insert(0, {**shifted[0], "time": 0, "opacity": 0, "curve": "hold"})
    if until < total:
        end = shifted.pop()
        last = _time(until - 1 / FPS)
        if shifted[-1]["time"] < last - 1e-6:
            # A hidden endpoint must never fade the preceding drawing or move a camera early.
            pose = shifted[-1] if shifted[-1]["curve"] == "hold" else end
            shifted.append({**pose, "time": last})
        shifted[-1]["curve"] = "hold"
        if layer["type"] != "camera":
            shifted.append({**end, "time": until, "curve": "hold", "opacity": 0})
    for i, key in enumerate(shifted):
        key["id"] = layer["id"] + f"-key-{i}"
    return shifted


def _attach(layer, keys, duration):
    start, end = _pose(keys[0]), _pose(keys[-1])
    layer["transform"] = start.copy()
    layer["animation"].update(start=start, end=end, keyframes=keys, duration=duration)


def _track(doc, part, at, prefix):
    for track in part.get("audioTracks", []):
        doc.setdefault("audioTracks", []).append({
            **track, "id": prefix + track["id"], "startTime": _time(at + track["startTime"]),
        })
    for text in part.get("texts", []):
        doc.setdefault("texts", []).append({
            **text, "id": prefix + text["id"], "start": _time(at + text["start"]), "end": at + text["end"],
        })


def _layers(doc, part, at, until, prefix, lens):
    for layer in part["layers"]:
        if prefix:
            layer["id"] = prefix + layer["id"]
        keys = _keys(layer, at, until, doc["duration"])
        if layer["type"] == "camera":
            lens.extend(keys)
            continue
        if layer.get("cel"):
            _local_clock(layer["cel"], prefix, at)
        _attach(layer, keys, doc["duration"])
        doc["layers"].append(layer)


def _cue(row, at, prefix):
    result = {**row, "start": _time(row["start"] + at)}
    if "end" in row:
        result["end"] += at
    for key in ("target", "partner"):
        if key in row:
            result[key] = prefix + row[key]
    return result


def join(scenes):
    if len(scenes) == 1:
        return scenes[0]
    duration = _time(sum(s["document"]["duration"] for s in scenes))
    if duration > 600:
        raise ValueError("This episode exceeds ten minutes. Split it into scenes.")
    first = scenes[0]["document"]
    doc = {k: v for k, v in first.items() if k not in ("audioTracks", "texts", "layers")}
    doc.update(duration=duration, layers=[])
    camera = next(layer for layer in first["layers"] if layer["type"] == "camera")
    at = 0
    lens, cuts, rows, warnings = [], [], [], []
    for i, scene in enumerate(scenes):
        part = scene["document"]
        until = _time(at + part["duration"])
        prefix = f"s{i + 1}-" if i else ""
        _layers(doc, part, at, until, prefix, lens)
        _track(doc, part, at, prefix)
        cuts.extend(_cue(row, at, prefix) for row in scene["cuts"])
        rows.extend(_cue(row, at, prefix) for row in scene["timeline"])
        warnings.extend(scene["warnings"])
        at = until
    _attach(camera, lens, duration)
    doc["layers"].append(camera)
    return dict(document=doc, warnings=warnings, cuts=cuts, timeline=rows)
