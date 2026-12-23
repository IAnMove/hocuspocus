"""Everything else a person has: any number of photos, 3D models, recordings, videos and documents.

``kit["files"] = [{url, kind, name, note?, addedAt?}]``. The photos that serve as the character's reference stay in
``portraitPhotos``, its voice in ``voice`` and its two main models in ``models3d``. This list is the rest, open-ended: a
third GLB, more recordings, a video, a PDF. Each file stays where it is (an upload or a workspace file); a file that went
away never breaks a save of the kit.
"""
from __future__ import annotations

import filecmp
import hashlib
import os
from collections.abc import Callable, Iterable
from datetime import datetime, timezone
from typing import Any
from urllib.parse import parse_qs, unquote, urlparse

# Sanity caps of one library document, far above a real person's album. They are not a product limit.
MAX_PHOTOS = 500
MAX_FILES = 1000
_PREFIXES = ("/api/v1/uploads/", "/api/v1/file/")
KIND_EXTENSIONS = {
    "image": (".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".tif", ".tiff", ".avif"),
    "model3d": (".glb", ".gltf", ".obj", ".fbx"),
    "audio": (".wav", ".mp3", ".m4a", ".aac", ".flac", ".ogg", ".opus"),
    "video": (".mp4", ".mov", ".webm", ".mkv", ".m4v"),
    "document": (".txt", ".md", ".pdf", ".json", ".csv", ".srt", ".vtt", ".zip"),
}
FILE_KINDS = tuple(KIND_EXTENSIONS)
_KIND_OF = {extension: kind for kind, extensions in KIND_EXTENSIONS.items() for extension in extensions}
_FIELDS = {"url", "kind", "name", "note", "addedAt"}


def now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def file_kind(name: str) -> str | None:
    """image, model3d, audio, video or document, from the extension of a file name or URL; None for anything else."""
    return _KIND_OF.get(os.path.splitext(urlparse(name).path if name.startswith("/api/") else name)[1].lower())


def _line(value: Any, label: str, maximum: int) -> str:
    if not isinstance(value, str):
        raise ValueError(f"{label} must be text")
    text = " ".join(value.split())
    if len(text) > maximum:
        raise ValueError(f"{label} has at most {maximum} characters")
    return text


def _stored_file(value: Any) -> dict[str, str]:
    if not isinstance(value, dict) or set(value) - _FIELDS:
        raise ValueError("A character file is {url, kind, name, note}")
    url = value.get("url")
    if not isinstance(url, str) or len(url) > 2000 or not url.startswith(_PREFIXES) or ".." in unquote(url).split("/"):
        raise ValueError("A character file must be an upload or a file of a workspace")
    kind = file_kind(url)
    if kind is None:
        raise ValueError("A character file must be an image, 3D model, audio, video or document")
    entry = {"url": url, "kind": kind, "name": _line(value.get("name") or "", "A file name", 240) or os.path.basename(unquote(urlparse(url).path))}
    for key, maximum in (("note", 1000), ("addedAt", 80)):
        text = _line(value.get(key) or "", f"A file's {key}", maximum)
        if text:
            entry[key] = text
    return entry


def stored_files(value: Any) -> list[dict[str, str]]:
    """The library's check of a saved ``files``: its shape, never whether the files are still there."""
    if not isinstance(value, list) or len(value) > MAX_FILES:
        raise ValueError(f"files is a list of at most {MAX_FILES} character files")
    entries = [_stored_file(item) for item in value]
    if len({entry["url"] for entry in entries}) != len(entries):
        raise ValueError("Duplicate character file")
    return entries


def character_files(kit: dict[str, Any]) -> list[dict[str, str]]:
    """The index's ``files``: what is stored, or nothing for a kit without them."""
    try:
        return stored_files(kit.get("files") or [])
    except ValueError:
        return []


def local_path(url: str, workspace_dir: Callable[[str], str], workspace_names: Iterable[str], uploads_dir: str) -> str:
    """The file behind an upload or workspace URL. ``ValueError`` for any other address, ``FileNotFoundError`` when it is gone."""
    parsed = urlparse(url if isinstance(url, str) else "")
    if parsed.scheme or parsed.netloc or not parsed.path.startswith(_PREFIXES):
        raise ValueError("Use an upload (/api/v1/uploads/...) or a workspace file (/api/v1/file/...?workspace=W)")
    if parsed.path.startswith(_PREFIXES[0]):
        root, name = uploads_dir, unquote(parsed.path[len(_PREFIXES[0]):])
    else:
        owner = (parse_qs(parsed.query).get("workspace") or [""])[0]
        if owner not in set(workspace_names):
            raise ValueError("The file must name its workspace (?workspace=W)")
        root, name = workspace_dir(owner), unquote(parsed.path[len(_PREFIXES[1]):])
    if not name or "\x00" in name or name.startswith("/") or ".." in name.replace("\\", "/").split("/"):
        raise ValueError("Invalid file name")
    root = os.path.realpath(root)
    path = os.path.realpath(os.path.join(root, name))
    if os.path.commonpath((root, path)) != root or not os.path.isfile(path):
        raise FileNotFoundError(name)
    return path


class ContentIndex:
    """Which of a character's files already hold these bytes, so adding the same photo twice adds it once.

    Uploads get a new name each time, so the URL cannot tell. Sizes are compared first: most files are never read."""

    def __init__(self, urls: Iterable[str], resolve: Callable[[str], str]):
        self._resolve = resolve
        self._paths: dict[str, str] = {}
        for url in urls:
            self.add(url)

    def add(self, url: str) -> None:
        try:
            self._paths[url] = self._resolve(url)
        except (ValueError, OSError):
            pass  # gone or unreadable: nothing to compare with

    def find(self, url: str) -> str | None:
        """The URL already held with the same content (or this same URL)."""
        if url in self._paths:
            return url
        try:
            path = self._resolve(url)
        except (ValueError, OSError):
            return None
        return next((held for held, other in self._paths.items() if _same(path, other)), None)

    def holds(self, size: int, digest: str) -> bool:
        """Whether a file of ``size`` bytes and SHA-256 ``digest`` is here, for a client that asks before it uploads."""
        return any(os.path.getsize(path) == size and file_digest(path) == digest for path in self._paths.values())


def _same(first: str, second: str) -> bool:
    return first == second or (os.path.getsize(first) == os.path.getsize(second) and filecmp.cmp(first, second, shallow=False))


def file_digest(path: str) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()
