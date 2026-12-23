"""Look at a montage before it is exported (``montages.review``): the shots themselves, the cuts and the voice.

The checks a person makes by scrubbing: a cut that shows the same picture twice, a shot that is black, one that never
moves or starts late, a voice that runs over the next one, over a cut or past the end. Small frames, CPU, read-only.
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import shutil
import subprocess
from typing import Any, Callable

import numpy as np

from services.montage_shots import media_duration, timeline_slots

OPERATION = "montages.review"
WIDTH, HEIGHT = 96, 54
SAME = 3.0          # mean difference (0-255) between two pictures that read as one
STILL = 0.3        # mean difference between two moments of a shot in which nothing moves
BLACK = 12
LATE_S = 0.8        # a shot that holds this long before its first movement
_VOICE_SLACK = 0.08
_MARKS = ("first", "early", "middle", "last")
_ADVICE = {
    "same_picture": "the cut to this shot shows the picture the last one ended on: change the angle, the size or the place",
    "black_shot": "the picture is black inside the shot, not only in a fade: render it again",
    "still_shot": "nothing moves from the first frame to the last",
    "late_start": f"nothing moves in the first {LATE_S:g} s: start the camera or the action at 0",
    "unreadable": "its pictures cannot be read",
    "voice_overlap": "this line starts before the one before it ends",
    "voice_over_cut": "this line runs over a cut: make the shot longer, or keep it if the overlap is wanted",
    "voice_past_end": "this line runs past the end of the video",
}


def specification(workspace: dict, file: dict) -> tuple[dict, list[str], bool, str]:
    return ({"workspace": workspace, "file": file}, ["workspace", "file"], False,
            "Look at a saved montage before exporting it. Compares the last picture of each shot with the first of the next, samples every "
            "shot and checks the voice cues. Returns findings [{code, clip, name, t, advice, ...}]: " + ", ".join(_ADVICE) + ". They are "
            "advice: a held card or a voice over a cut can be wanted. Fix the scene, export it again with the same output_name and review again.")


def review(root: Path, montage: dict) -> dict[str, Any]:
    clips = montage.get("clips") or []
    paths = [_media(root, clip.get("source")) for clip in clips]
    lengths = {id(clip): media_duration(path) if path else 0.0 for clip, path in zip(clips, paths)}
    slots = timeline_slots(clips, lambda clip: lengths[id(clip)])
    with ThreadPoolExecutor(4) as pool:
        pictures = list(pool.map(lambda job: _pictures(*job, lengths[id(job[1])]), zip(paths, clips)))
    findings: list[dict] = []
    for index, (clip, shot) in enumerate(zip(clips, pictures)):
        def found(code: str, clip=clip, start=slots[index][0], **extra) -> None:
            findings.append({"code": code, "clip": clip.get("id"), "name": clip.get("name"), "t": start, "advice": _ADVICE[code], **extra})
        _look_at_shot(shot, slots[index][1] - slots[index][0], found)
        if index and _is_same(pictures[index - 1], shot) and clips[index - 1].get("transition", "none") == "none":
            found("same_picture", after=clips[index - 1].get("name"))
    findings += _voice(root, montage.get("audioCues") or [], slots)
    findings.sort(key=lambda item: item["t"])
    return {"shots": len(clips), "duration": slots[-1][1] if slots else 0, "findings": findings, "verdict": "look" if findings else "ok"}


def _media(root: Path, source: Any) -> Path | None:
    name = str(source or "").split("?", 1)[0].split("/api/v1/file/", 1)[-1]
    path = (root / name).resolve()
    return path if root.resolve() in path.parents and path.is_file() else None


def _pictures(path: Path | None, clip: dict, length: float) -> dict[str, np.ndarray]:
    """The shot's first, early, middle and last pictures, as it is trimmed."""
    if path is None:
        return {}
    start = float(clip.get("trimStart") or 0)
    end = min(float(clip.get("trimEnd") or length), length)
    last = max(start, end - .06)
    times = (start, min(last, start + LATE_S), (start + last) / 2, last)
    found = {mark: _picture(path, at) for mark, at in zip(_MARKS, times)}
    return found if all(picture is not None for picture in found.values()) else {}


def _picture(path: Path, seconds: float) -> np.ndarray | None:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return None
    run = subprocess.run([ffmpeg, "-v", "error", "-ss", f"{seconds:.3f}", "-i", str(path), "-frames:v", "1", "-vf", f"scale={WIDTH}:{HEIGHT}:flags=area",
                          "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, timeout=120, check=False)
    if len(run.stdout) != WIDTH * HEIGHT * 3:
        return None
    return np.frombuffer(run.stdout, np.uint8).astype(np.float32).reshape(HEIGHT, WIDTH, 3)


def _far(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.abs(a - b).mean())


def _is_black(shot: dict) -> bool:
    """Black inside the shot. Only its first or last picture being black is a fade."""
    return any(float(shot[mark].max()) <= BLACK for mark in ("early", "middle"))


def _is_same(before: dict, after: dict) -> bool:
    return bool(before and after) and before["last"].max() > BLACK and _far(before["last"], after["first"]) < SAME


def _look_at_shot(shot: dict, seconds: float, found: Callable[..., None]) -> None:
    if not shot:
        found("unreadable")
    elif _is_black(shot):
        found("black_shot")
    elif max(_far(shot["first"], shot[mark]) for mark in _MARKS[1:]) < STILL:
        found("still_shot")
    elif seconds > 2 * LATE_S and _far(shot["first"], shot["early"]) < STILL:
        found("late_start")


def _voice(root: Path, cues: list[dict], slots: list[tuple[float, float]]) -> list[dict]:
    """Voice cues in time order. A cue whose length cannot be read is left alone."""
    spoken = []
    for cue in cues:
        path = _media(root, cue.get("source"))
        length = (float(cue.get("trimEnd") or 0) or (media_duration(path) if path else 0.0)) - float(cue.get("trimStart") or 0)
        if length > 0:
            spoken.append((float(cue["start"]), float(cue["start"]) + length, cue))
    spoken.sort(key=lambda item: item[0])
    findings, total = [], slots[-1][1] if slots else 0.0
    for index, (start, end, cue) in enumerate(spoken):
        codes = {"voice_overlap": index > 0 and start < spoken[index - 1][1] - _VOICE_SLACK,
                 "voice_past_end": end > total + _VOICE_SLACK,
                 "voice_over_cut": any(start + _VOICE_SLACK < cut < end - _VOICE_SLACK for _, cut in slots[:-1])}
        findings += [{"code": code, "clip": None, "cue": cue.get("id"), "name": cue.get("name"), "t": round(start, 3), "advice": _ADVICE[code]}
                     for code, yes in codes.items() if yes]
    return findings
