"""Workspace-relative paths shared by planning, clip checks and model assembly."""
from __future__ import annotations

from pathlib import Path

from services.production_assets import ModelError


def workspace_rel(path: str) -> str | None:
    """A relative file path inside the workspace (``pack/ape.glb``), or None if it climbs out or is absolute (a
    Windows drive such as ``C:/x.glb`` or ``c:x.glb`` is absolute there: ``root / "C:/x.glb"`` is ``C:/x.glb``)."""
    import ntpath
    if not isinstance(path, str):
        return None
    text = path.replace("\\", "/").split("?", 1)[0]
    if not text or text.startswith("/") or "\x00" in text or ntpath.splitdrive(text)[0]:
        return None
    parts = [part for part in text.split("/") if part]
    if not parts or any(part in (".", "..") for part in parts):
        return None
    return "/".join(parts)


def workspace_file(root: Path, value: str) -> Path | None:
    """Check the resolved path too. A relative name can point through a link outside the workspace."""
    relative = workspace_rel(value)
    if relative is None:
        return None
    try:
        base = Path(root).resolve()
        path = (base / relative).resolve()
        if path.is_relative_to(base) and path.is_file():
            return path
    except (OSError, RuntimeError, ValueError):
        return None
    return None


def glb_name(glb: str, name: str) -> str:
    relative = workspace_rel(glb)
    if relative is None:
        raise ModelError(f"models.{name}.glb is a file inside the workspace, not a path that climbs out")
    if Path(relative).suffix.lower() != ".glb":
        raise ModelError(f"models.{name}.glb must name a .glb file in the workspace")
    return relative


def glb_file(root: Path, glb: str, name: str) -> tuple[str, Path]:
    relative = glb_name(glb, name)
    path = workspace_file(root, relative)
    if path is None:
        raise ModelError(f"models.{name}.glb: no file {Path(relative).name} in the workspace")
    return relative, path
