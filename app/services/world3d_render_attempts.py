"""Render a 3D export again with lighter settings when the browser loses its graphics context.

A lost WebGL context used to give an all-black MP4 marked completed. The render page now stops with
``CONTEXT_LOST_MARKER`` (``ui/src/features/scene3d/contextGuard.ts``). The page cannot recover by itself, so each
attempt is a new browser. The same settings lose the context again, so each attempt asks for less antialiasing; the
output size, the motion blur and the frame count never change. What was used is reported as ``render`` on the receipt.
"""
from __future__ import annotations

from copy import deepcopy
import json
from pathlib import Path
import shutil
from typing import Callable

CONTEXT_LOST_MARKER = "HOCUS_WEBGL_CONTEXT_LOST"


class RenderContextLost(RuntimeError):
    """The headless browser lost its WebGL context, so its next frames would be black."""


def lost_context(log_text: str) -> bool:
    return CONTEXT_LOST_MARKER in log_text


def attempt_plans(plan: dict) -> list[dict]:
    """The plan as asked, then lighter ones. A draft has nothing to give up: it gets one more try as it is."""
    samples, supersample = int(plan.get("samples") or 0), float(plan.get("supersample") or 1)
    plans = [plan]
    if samples > 2:
        plans.append({**plan, "samples": 2})
    if samples or supersample > 1:
        plans.append({**plan, "samples": 0, "supersample": 1})
    else:
        plans.append(dict(plan))
    return plans


def _clear_attempt(staging: Path) -> None:
    """Frames and progress of a lost attempt must not be encoded with the next one."""
    shutil.rmtree(staging / "frames", ignore_errors=True)
    for name in ("progress.json", "geometry.json", "fx.wav", "audio-error.txt"):
        (staging / name).unlink(missing_ok=True)


def render_with_fallback(snapshot: dict, staging: Path, render: Callable[[dict], list[Path]]) -> tuple[list[Path], dict]:
    """``(frames, report)`` of the first attempt that keeps its context; ``render`` takes one snapshot."""
    plans = attempt_plans(snapshot["plan"])
    for index, plan in enumerate(plans):
        if index:
            _clear_attempt(staging)
        attempt = snapshot if index == 0 else {**deepcopy(snapshot), "plan": plan}
        try:
            frames = render(attempt)
        except RenderContextLost:
            continue
        return frames, _report(plan, index, plan != snapshot["plan"])
    raise RenderContextLost(
        f"The browser lost its graphics context in {len(plans)} attempts, the last without antialiasing. Nothing was "
        "published. Free graphics memory (close other GPU programs), use fewer or lighter models, or export in draft.")


def _report(plan: dict, index: int, reduced: bool) -> dict:
    report = {"attempts": index + 1, "samples": int(plan.get("samples") or 0),
              "supersample": float(plan.get("supersample") or 1), "reduced": reduced}
    if index:
        report["reason"] = "context_lost"
    return report


def write_render_report(staging: Path, report: dict) -> None:
    (Path(staging) / "render.json").write_text(json.dumps(report), encoding="utf-8")


def read_render_report(staging: Path) -> dict | None:
    try:
        report = json.loads((Path(staging) / "render.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return report if isinstance(report, dict) else None
