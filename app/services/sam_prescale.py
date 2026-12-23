"""A smaller copy of the source for SAM, under a name nothing else can have."""
from __future__ import annotations

import os
import subprocess
import uuid
from contextlib import contextmanager


def scale_for_sam(video_path: str, resolution: str, src_w: int, src_h: int) -> str | None:
    """The scaled copy's path, or ``None`` when SAM should read the source.

    The copy stays next to the source because SAM saves its mask in ``.masks``
    beside the video it read, and the generation reads that mask later.
    """
    try:
        user_w, user_h = (int(part) for part in str(resolution or "").split("x")[:2])
    except ValueError:
        return None
    if user_w <= 0 or user_h <= 0 or (user_w >= src_w and user_h >= src_h):
        return None
    max_dim = max(user_h, user_w)
    if max(src_h, src_w) <= max_dim:
        return None
    # Aspect-preserving scale (same logic as retake)
    scale = max_dim / max(src_h, src_w)
    size = (int(src_w * scale) // 32) * 32, (int(src_h * scale) // 32) * 32
    stem = os.path.splitext(os.path.basename(video_path))[0]
    scaled = os.path.join(os.path.dirname(video_path), f".{stem}_sam_scaled_{uuid.uuid4().hex[:8]}.mp4")
    try:
        subprocess.run([
            "ffmpeg", "-n", "-i", video_path, "-vf", f"scale={size[0]}:{size[1]}:flags=lanczos",
            "-c:v", "libx264", "-crf", "18", "-preset", "fast", "-an", scaled,
        ], capture_output=True, timeout=120)
    except (OSError, subprocess.SubprocessError) as error:
        print(f"[Inpaint] Pre-scale warning (non-fatal): {error}")
        discard_scaled(scaled)
        return None
    if not os.path.isfile(scaled):
        return None
    print(f"[Inpaint] Pre-scaled video for SAM: {src_w}x{src_h} → {size[0]}x{size[1]}")
    return scaled


@contextmanager
def scaled_for_sam(video_path: str, resolution: str, src_w: int, src_h: int):
    """The video SAM should read; a scaled copy is removed however the block ends."""
    scaled = scale_for_sam(video_path, resolution, src_w, src_h)
    try:
        yield scaled or video_path
    finally:
        discard_scaled(scaled)


def discard_scaled(path: str | None) -> None:
    """Remove only the copy this module made."""
    if path and os.path.isfile(path):
        try:
            os.remove(path)
        except OSError:
            pass
