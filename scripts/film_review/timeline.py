"""Map a decoded film to its native cut list. Input times are seconds, intervals are half-open."""
from __future__ import annotations

import hashlib
import json
import math
from itertools import pairwise
from pathlib import Path

from scripts.film_review.probe import local

EXTENSIONS = {".mov", ".mp4", ".m4v", ".webm", ".mkv"}


def _read(path):
    if local(path).stat().st_size > 16 * 1024**2:
        raise ValueError("Editing metadata exceeds 16 MiB")
    obj = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(obj, dict):
        raise TypeError(f"Expected an object in {path.name}")
    return obj


def inputs(path: Path):
    if path.is_symlink():
        raise ValueError("Choose a local movie or the original production folder")
    if path.is_file() and path.suffix.lower() in EXTENSIONS:
        return local(path), None, None
    for folder in (path, path / "render"):
        movie = folder / "movie.mp4"
        scene = folder / "clip.maestro-scene.json"
        if not folder.is_symlink() and movie.is_file() and scene.is_file():
            report = path / "production.json"
            return local(movie), _read(scene), _read(report) if report.exists() else None
    raise ValueError("Choose a local MP4, MOV, M4V, WebM, MKV or a rendered production directory")


def camera_cuts(doc, meta, frames):
    fps = float(doc["fps"])
    if (doc.get("version") != 1 or abs(meta["fps"] - fps) > .01
            or round(doc["duration"] * fps) != len(frames)
            or any(abs(row["time"] * fps - i) > .2 for i, row in enumerate(frames))):
        raise ValueError("Scene and movie clocks do not match. Review the movie alone to estimate cuts.")
    cameras = [x for x in doc["layers"] if x.get("type") == "camera" and x.get("visible", True)]
    if not cameras:
        return None
    anim = max(cameras, key=lambda x: x["z"])["animation"]
    if (anim.get("offset") or anim.get("trimStart") or anim.get("speed", 1) != 1 or anim.get("loop")
            or anim.get("trimEnd", anim["duration"]) != anim["duration"]):
        raise ValueError("Retimed camera. Review the movie alone to estimate cuts.")
    keys = sorted(anim.get("keyframes", []), key=lambda x: x["time"])
    marks = {math.floor(k["time"] * fps + .5) for prev, k in pairwise(keys) if prev["curve"] == "hold"}
    return sorted(f for f in marks if 0 < f < len(frames))


def _direction(shot):
    row = {k: shot[k] for k in ("angle", "view", "motion", "line", "stage") if k in shot}
    if shot.get("review", {}).get("linked") is True:
        row["linked"] = True
    return row


def _known_directions(doc, report, marks, count):
    if not report:
        return {}
    fingerprint = hashlib.sha256(json.dumps(doc, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    if report.get("sha256") != fingerprint:
        raise ValueError("production.json belongs to a different edit")
    starts = [round(c["start"] * doc["fps"]) for c in report["cuts"]]
    if marks is None or starts != [0, *marks]:
        raise ValueError("The production cuts do not match the camera")
    notes = report.get("director", {}).get("shots")
    if notes is not None:
        expected = list(zip(starts, [*marks, count]))
        if [(s["startFrame"], s["endFrame"]) for s in notes] != expected:
            raise ValueError("The shot list does not match the rendered scene")
        return {s["startFrame"]: _direction(s) for s in notes}
    fields = ("move", "view", "target", "sky", "insert")
    return {f: {k: cut[k] for k in fields if k in cut} for f, cut in zip(starts, report["cuts"])}


def anchors(doc, report, meta, frames):
    if not doc:
        return None, {}, []
    marks = camera_cuts(doc, meta, frames)
    directions = _known_directions(doc, report, marks, len(frames))
    timeline = report.get("timeline", []) if report else []
    if len(timeline) > 1024:
        raise ValueError("Too many dialogue cues")
    for row in timeline:
        if not 0 <= row["start"] < row["end"] <= doc["duration"] + .001:
            raise ValueError("Invalid dialogue time")
    return marks, directions, timeline


def dialogue(timeline, start, end, include_text):
    audible = []
    for i, row in enumerate(timeline):
        if row["start"] >= end - 1e-6 or row["end"] <= start + 1e-6:
            continue
        line = {"line": i + 1, "who": str(row["who"])[:64], "startsEarlier": row["start"] < start - 1e-6,
                "endsLater": row["end"] > end + 1e-6}
        if include_text:
            line["words"] = str(row["text"])[:350]
        audible.append(line)
    return audible


def _issues(frames, first, duration):
    issues = []
    uniform = [first + i for i, f in enumerate(frames) if f["YMAX"] - f["YMIN"] < 6]
    if uniform:
        issues.append({"code": "uniform", "frame": uniform[0], "frames": len(uniform)})
    if (len(frames) >= 3 and duration >= 1.2
            and max(f["YDIF"] + f["UDIF"] + f["VDIF"] for f in frames[1:]) < .16):
        issues.append({"code": "still", "frame": first, "frames": len(frames)})
    return issues


def samples(a, b):
    # A two-frame insert has exactly two samples. Never borrow another shot's first frame.
    return sorted({a, (a + b - 1) // 2, b - 1})


def cards(frames, meta, anchors, detection, include_text):
    marks, directions, speech = anchors
    detected = detection[detection["selected"]]["frames"]
    starts = [0, *(detected if marks is None else marks)]
    for i, (a, b) in enumerate(zip(starts, [*starts[1:], len(frames)])):
        start = frames[a]["time"]
        end = frames[b]["time"] if b < len(frames) else max(meta["seconds"], frames[-1]["time"] + 1 / meta["fps"])
        if marks is not None:
            start, end = a / meta["fps"], b / meta["fps"]
        yield {"shot": i + 1, "startFrame": a, "endFrame": b, "start": round(start, 6), "end": round(end, 6),
               "samples": samples(a, b), **directions.get(a, {}),
               "voices": dialogue(speech, start, end, include_text),
               "issues": _issues(frames[a:b], a, end - start)}
