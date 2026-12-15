"""Optical events are evidence for inspection. They never rewrite a known edit."""
from __future__ import annotations

from scripts.film_review.probe import recast


def candidates(frames, duration):
    found = []
    for i, row in enumerate(frames):
        time = row["time"]
        if row["scene_score"] <= .30 or not .35 <= time <= duration - .35:
            continue
        if not found or time - frames[found[-1]]["time"] >= .35:
            found.append(i)
    return found


def light_returns(frames, cuts):
    """A flash can look like a cut. Preserve the candidate and flag its quick return."""
    out = []
    for i in sorted(set(cuts)):
        if not 0 < i < len(frames) - 1:
            continue
        base = frames[i - 1]["YAVG"]
        step = frames[i]["YAVG"] - base
        if abs(step) < max(5, .70 * frames[i]["YDIF"]):
            continue
        for j in range(i + 1, min(i + 4, len(frames))):
            if frames[j]["time"] - frames[i]["time"] > .15:
                break
            if abs(frames[j]["YAVG"] - base) <= min(3, .2 * abs(step)):
                out.append({"frame": i, "returnFrame": j, "lumaChange": round(step, 2)})
                break
    return out


def local_peaks(frames):
    """Secondary evidence for a new subject on a nearly identical, moving background.

    Measure before consulting any edit points. A local spike is a reason to look, never an
    extra cut. Require a clear luma step above the fastest movement on both sides.
    """
    spikes = []
    for i in range(4, len(frames) - 4):
        row = frames[i]
        if row["scene_score"] < .08 or row["YDIF"] < 8:
            continue
        others = frames[i - 4:i] + frames[i + 1:i + 5]
        if row["YDIF"] > 2.5 * max(f["YDIF"] for f in others):
            spikes.append(i)
    return spikes


def compare(marks, found):
    if marks is None:
        return None
    absent, extra = set(marks), set(found)
    exact = absent & extra
    absent -= exact
    extra -= exact
    adjacent = []
    for i in sorted(absent):
        for other in (i - 1, i + 1):
            if other in extra:
                adjacent.append([i, other])
                absent.remove(i)
                extra.remove(other)
                break
    return {"exact": len(exact), "adjacent": adjacent, "missing": sorted(absent), "extra": sorted(extra)}


def detect(movie, frames, duration, marks, detector):
    optical = candidates(frames, duration)
    result = {"ffmpeg": {"frames": optical, "comparison": compare(marks, optical)}}
    selected = "ffmpeg"
    if detector != "ffmpeg":
        try:
            detected = recast(movie, len(frames))
        except ImportError:
            if detector == "recast":
                raise ValueError("Recast needs the application's NumPy and OpenCV environment") from None
        else:
            result["recast"] = {"frames": detected, "comparison": compare(marks, detected)}
            selected = "recast"
    flashes = light_returns(frames, [i for row in result.values() for i in row["frames"]])
    return {"selected": selected, **result, "lightReturns": flashes, "localPeaks": local_peaks(frames)}
