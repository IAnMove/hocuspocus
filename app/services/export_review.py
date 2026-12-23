"""The automatic look at a finished export: the ``qa.export`` probe, run by the exporter itself.

``completed`` only says that a file was written. The report goes to ``receipt.qa`` and one line of it to the task
message, so nobody has to remember to ask. It warns and never blocks: a black or held shot can be deliberate.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

from services.export_qa import probe, verdict_of
from services.montage_shots import media_duration, timeline_slots

_NAMES = {"black": "black picture", "frozen": "still picture", "camera_jump": "picture jump",
          "duration_drift": "wrong length", "fps_drift": "wrong frame rate", "clipping": "clipped sound",
          "too_quiet": "very quiet sound"}
_LISTED = 3


def _checked(path: Path | str, **options: Any) -> dict[str, Any]:
    try:
        return probe(str(path), **options)
    except Exception:  # noqa: BLE001 - a review that breaks must not lose a published export
        return {"verdict": "unreliable", "warnings": [], "measured": {}, "reason": "probe_failed"}


def review_scene_export(path: Path | str, plan: dict) -> dict[str, Any]:
    """One rendered scene. Its sound is judged in the final mix, not here."""
    return _checked(path, expected_duration=plan.get("duration"), expected_fps=plan.get("fps"), sound=False)


def review_montage_export(path: Path | str, clips: list[dict], fps: int | None) -> dict[str, Any]:
    """A finished montage, sound included. ``clips`` are the export's resolved clips; each warning names its clip.

    Jumps are left out: a clip may hold its own cuts, and a transition is not a fault.
    """
    report = _checked(path, shots=_clip_windows(clips), expected_fps=fps)
    warnings = [item for item in report.get("warnings") or [] if item.get("code") != "camera_jump"]
    return {**report, "warnings": warnings, "verdict": verdict_of(warnings)} if report["verdict"] != "unreliable" else report


def _clip_windows(clips: list[dict]) -> list[dict]:
    slots = timeline_slots(clips, lambda clip: media_duration(Path(clip.get("resolved_path") or "")))
    return [{"start": start, "end": end, "slot": str(clip.get("name") or f"clip {index + 1}")[:80]}
            for index, (clip, (start, end)) in enumerate(zip(clips, slots))]


def review_summary(report: dict | None, *, stills: bool = True) -> str:
    """`` - CHECK IT: black picture at 0 s`` for a failed review, else nothing.

    ``stills=False`` leaves held pictures to the report: a montage of comic panels or title cards is made of them.
    """
    if not isinstance(report, dict) or report.get("verdict") != "fail":
        return ""
    found = [f"{_NAMES[item['code']]} at {item['t']:g} s" for item in report.get("warnings") or [] if item.get("code") in _NAMES and (stills or item["code"] != "frozen")]
    more = f" and {len(found) - _LISTED} more" if len(found) > _LISTED else ""
    return f" - CHECK IT: {', '.join(found[:_LISTED])}{more}" if found else ""
