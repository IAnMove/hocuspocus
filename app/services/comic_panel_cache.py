"""Keep ``<workspace>/.comic-panels/`` from growing for ever.

Its files are a cache: any of them can be printed again from the source clip.
Only old files that no saved document names are removed, and only the cache's
own hash-named files directly inside that folder.
"""
from __future__ import annotations

import os
import re
import time
from pathlib import Path

MAX_AGE_SECONDS = 30 * 24 * 3600
INTERVAL_SECONDS = 24 * 3600
_NAME = re.compile(r"[0-9a-f]{32}(\.writing)?\.(png|txt)")
_REFERENCE = re.compile(r"[0-9a-f]{32}\.(?:png|txt)")
_last: dict[str, float] = {}


def mark_used(path: Path) -> None:
    """Age counts from the last use, not from the day the panel was first printed."""
    try:
        if time.time() - path.stat().st_mtime > INTERVAL_SECONDS:
            os.utime(path)
    except OSError:
        pass


def prune_panel_cache(root: Path, folder_name: str, now: float | None = None) -> int:
    """Remove stale unreferenced cache files, at most once a day per workspace."""
    now = time.time() if now is None else now
    if now - _last.get(str(root), 0) < INTERVAL_SECONDS:
        return 0
    _last[str(root)] = now
    folder = root / folder_name
    if folder.is_symlink() or not folder.is_dir():
        return 0
    stale = [path for path in folder.iterdir() if _stale(path, now)]
    if not stale:
        return 0
    kept = _referenced(root, folder)
    if kept is None:
        return 0
    removed = 0
    for path in stale:
        if path.name not in kept:
            try:
                path.unlink()
                removed += 1
            except OSError:
                pass
    return removed


def _stale(path: Path, now: float) -> bool:
    try:
        return (bool(_NAME.fullmatch(path.name)) and not path.is_symlink() and path.is_file()
                and now - path.stat().st_mtime > MAX_AGE_SECONDS)
    except OSError:
        return False


def _referenced(root: Path, folder: Path) -> set[str] | None:
    """Cache names any JSON document of the workspace mentions; ``None`` when one cannot be read."""
    names: set[str] = set()
    for document in root.rglob("*.json"):
        if folder in document.parents:
            continue
        try:
            names.update(_REFERENCE.findall(document.read_text(encoding="utf-8", errors="replace")))
        except OSError:
            return None
    return names
