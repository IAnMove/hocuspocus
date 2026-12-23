"""``montages.guide``: how to make a narrated 3D video with these tools, in one short read with a complete example."""
from __future__ import annotations

from pathlib import Path

GUIDE_PATH = Path(__file__).resolve().parents[1] / "shared" / "narrated_video_guide.md"
OPERATION = "montages.guide"
SPECIFICATION = ({}, [], False,
                 "Read this first to make a narrated video from 3D scenes: eight steps in order (voice, durations, scenes, export, "
                 "montage, review) with a complete example to copy.")


def guide_text() -> str:
    return GUIDE_PATH.read_text(encoding="utf-8")
