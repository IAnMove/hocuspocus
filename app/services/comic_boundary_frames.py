"""The boundary frames of a comic transition are working files: drop them once nothing names them."""
from __future__ import annotations

from pathlib import Path


def discard_boundary_frames(root: Path, made: list[str]) -> None:
    """Remove the frames this call wrote, keeping any that a saved montage or scene refers to."""
    frames = [Path(item) for item in made if Path(item).is_file()]
    if not frames:
        return
    names = {path.name for path in frames}
    for document in root.rglob("*.json"):
        try:
            text = document.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            return  # cannot tell what it refers to: keep every frame
        names -= {name for name in names if name in text}
    for path in frames:
        if path.name in names:
            path.unlink(missing_ok=True)
