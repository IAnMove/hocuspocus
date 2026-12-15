"""Decode only a local movie. No playlists, input URLs, model downloads or GPU work."""
from __future__ import annotations

import json
import math
import re
import subprocess
from fractions import Fraction
from pathlib import Path

LIMIT = 36_000
CLOCK = re.compile(r"frame:(\d+)\s+pts:\s*-?\d+\s+pts_time:([-\d.e+]+)")
FIELDS = ("scene_score", "YDIF", "UDIF", "VDIF", "YMIN", "YMAX", "YAVG")
INPUT = ["-v", "error", "-protocol_whitelist", "file,pipe", "-format_whitelist", "mov,matroska,webm"]


def local(path: Path):
    if path.is_symlink() or not path.is_file():
        raise ValueError(f"Expected a local regular file for {path.name}")
    return path.resolve()


def run(args):
    result = subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True, timeout=600, check=False)
    if result.returncode:
        reason = result.stderr.decode(errors="replace")[-350:]
        raise ValueError(f"{args[0]} could not read this movie. {reason}")
    return result.stdout


def probe(movie):
    entries = "stream=codec_type,codec_name,width,height,avg_frame_rate,r_frame_rate,duration:format=duration"
    info = json.loads(run(["ffprobe", *INPUT, "-show_entries", entries, "-of", "json", str(local(movie))]))
    streams = info.get("streams", [])
    video = next((s for s in streams if s["codec_type"] == "video"), None)
    if not video or not 1 <= video["width"] * video["height"] <= 16_777_216:
        raise ValueError("Expected a movie of up to 16 megapixels per frame")
    rate = video.get("avg_frame_rate")
    if not rate or rate == "0/0":
        rate = video.get("r_frame_rate")
    if not rate or rate == "0/0":
        raise ValueError("This video has no frame rate")
    fps = float(Fraction(rate))
    duration = float(video.get("duration") or info.get("format", {}).get("duration") or 0)
    if not 0 < fps <= 240 or not 0 < duration <= 900 or duration * fps > LIMIT + 1:
        raise ValueError("Choose up to 15 minutes, 240 fps and 36,000 frames")
    return {"size": [video["width"], video["height"]], "codec": video["codec_name"], "fps": fps,
            "seconds": duration, "audio": [s["codec_name"] for s in streams if s["codec_type"] == "audio"]}


def ffmpeg(movie, filters):
    return ["ffmpeg", "-nostdin", *INPUT, "-threads", "3", "-i", str(local(movie)), "-filter_threads", "1",
            "-map", "0:v:0", "-an", "-sn", "-dn", "-vf", filters, "-fps_mode", "passthrough"]


def _parse_metadata(raw):
    frames = []
    for line in raw.splitlines():
        if line.startswith("frame:"):
            match = CLOCK.match(line)
            if not match or int(match[1]) != len(frames):
                raise ValueError("Ambiguous frame order")
            frames.append({"time": float(match[2])})
        elif line.startswith("lavfi.") and frames:
            name, _, value = line.rpartition("=")
            key = name.split(".")[-1]
            if key in FIELDS:
                frames[-1][key] = float(value)
    if not 1 <= len(frames) <= LIMIT:
        raise ValueError("Unsupported frame count")
    return frames


def analyze(movie):
    # Score the original and compute brightness and motion on a 192 x 108 proxy.
    vf = "select='gte(scene,0)',scale=192:108:flags=area,format=yuv420p,signalstats,metadata=mode=print:file=-"
    result = run([*ffmpeg(movie, vf), "-frames:v", str(LIMIT + 1), "-f", "null", "-"])
    frames = _parse_metadata(result.decode("utf-8"))
    start = frames[0]["time"]
    for i, frame in enumerate(frames):
        frame["time"] -= start
        if not math.isfinite(frame["time"]) or (i and frames[i - 1]["time"] >= frame["time"]):
            raise ValueError("Expected increasing presentation times")
        if not all(key in frame and math.isfinite(frame[key]) for key in FIELDS):
            raise ValueError("Incomplete FFmpeg diagnostics")
    return frames


def recast(movie, count):
    """Use the application's cut detector on bounded RGB proxies, never a buffer of HD images."""
    import numpy as np
    from services.recast_shot_planning import _detect_recast_shot_ranges

    raw = run([*ffmpeg(movie, "scale=64:36:flags=area,format=rgb24"),
               "-frames:v", str(count + 1), "-threads", "1", "-f", "rawvideo", "-"])
    if len(raw) != count * 64 * 36 * 3:
        raise ValueError("The two passes decoded different numbers of frames")
    frames = np.frombuffer(raw, dtype=np.uint8).reshape((count, 36, 64, 3))
    return [int(a) for a, _ in _detect_recast_shot_ranges(frames) if a > 0]
