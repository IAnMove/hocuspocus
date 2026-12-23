"""Characters as reusable references: one index for every picker, MCP tool and Wizard action.

A Character Kit is made once in Character Creator. Any field that takes a reference image (Studio edit,
image and video references, Labs) can then choose one of the kit's pictures instead of a file. This module
reads the kits of one workspace or of all of them and returns, per kit, every picture as a canonical URL
that names its source workspace, so a pick keeps working after the user switches workspace. Nothing is
copied.

Usage (how often and when a kit was last chosen) lives in a sidecar file next to the library. It never
touches the kit document: writing the kit bumps the library revision, and an open editor would then hit a
revision conflict.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import threading
import uuid
from collections.abc import Callable, Iterable
from datetime import datetime, timezone
from typing import Any
from urllib.parse import parse_qs, quote, unquote, urlparse

from .character_kit_library import CHARACTER_KIT_LIBRARY_FILENAME, read_character_kit_library
from .character_files import character_files
from .character_models3d import character_models3d

USAGE_FILENAME = ".character-kit-usage-v1.json"
SORTS = ("created", "used", "uses", "name")
ORDERS = ("desc", "asc")
_LOCK = threading.RLock()
_WORKSPACE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]*$")
_UPLOAD = re.compile(r"^/api/v1/uploads/[A-Za-z0-9][A-Za-z0-9._-]*$")
_BARE_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 ._()-]*\.[A-Za-z0-9]{2,5}$")
_PICTURE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _iso(seconds: float) -> str:
    return datetime.fromtimestamp(seconds, timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


# ---------------------------------------------------------------- usage sidecar

def read_character_usage(workspace_dir: str) -> dict[str, dict[str, Any]]:
    """``{kit_id: {count, lastUsedAt}}``. A missing or broken file means no use yet."""
    path = os.path.join(workspace_dir, USAGE_FILENAME)
    try:
        with open(path, encoding="utf-8") as handle:
            raw = json.load(handle)
    except (OSError, ValueError):
        return {}
    kits = raw.get("kits") if isinstance(raw, dict) else None
    if not isinstance(kits, dict):
        return {}
    usage: dict[str, dict[str, Any]] = {}
    for kit_id, entry in kits.items():
        if not isinstance(entry, dict):
            continue
        count = entry.get("count")
        last = entry.get("lastUsedAt")
        usage[str(kit_id)] = {
            "count": count if isinstance(count, int) and not isinstance(count, bool) and count > 0 else 0,
            "lastUsedAt": last if isinstance(last, str) else "",
        }
    return usage


def record_character_use(workspace_dir: str, kit_id: str) -> dict[str, Any]:
    """Count one use of a kit that exists in this workspace. Returns its new usage."""
    library = read_character_kit_library(workspace_dir)
    if kit_id not in library["kits"]:
        raise KeyError(kit_id)
    with _LOCK:
        usage = read_character_usage(workspace_dir)
        usage = {key: value for key, value in usage.items() if key in library["kits"]}
        entry = usage.get(kit_id) or {"count": 0, "lastUsedAt": ""}
        entry = {"count": min(int(entry["count"]) + 1, 1_000_000), "lastUsedAt": _now()}
        usage[kit_id] = entry
        path = os.path.join(workspace_dir, USAGE_FILENAME)
        temporary = f"{path}.{uuid.uuid4().hex}.tmp"
        try:
            with open(temporary, "w", encoding="utf-8") as handle:
                json.dump({"version": 1, "kits": usage}, handle, ensure_ascii=False)
            os.replace(temporary, path)
        finally:
            if os.path.isfile(temporary):
                os.remove(temporary)
    return entry


# ---------------------------------------------------------------- canonical sources

def canonical_source(source: Any, workspace: str) -> str:
    """The URL a generation accepts for this kit source, or ``""`` when it cannot be read locally.

    Kits saved over time hold three shapes: ``/api/v1/file/<name>?workspace=W``, the same without the
    workspace, and a bare file name. Uploads (``/api/v1/uploads/<name>``) are global and keep no query."""
    if not isinstance(source, str) or not source.strip():
        return ""
    text = source.strip()
    if _UPLOAD.fullmatch(text):
        return text
    if _BARE_NAME.fullmatch(text):
        return f"/api/v1/file/{quote(text)}?workspace={quote(workspace)}"
    parsed = urlparse(text)
    if parsed.scheme or parsed.netloc or not parsed.path.startswith("/api/v1/file/"):
        return ""
    name = unquote(parsed.path[len("/api/v1/file/"):])
    if not name or name.startswith("/") or ".." in name.split("/"):
        return ""
    owner = (parse_qs(parsed.query).get("workspace") or [workspace])[0]
    if not _WORKSPACE.fullmatch(owner):
        return ""
    return f"/api/v1/file/{quote(name)}?workspace={quote(owner)}"


def _local_file(url: str, workspace: str, workspace_dir: str) -> str:
    """The file behind a URL of this same workspace (for an approximate creation time)."""
    parsed = urlparse(url)
    if not parsed.path.startswith("/api/v1/file/"):
        return ""
    if (parse_qs(parsed.query).get("workspace") or [""])[0] != workspace:
        return ""
    return os.path.join(workspace_dir, unquote(parsed.path[len("/api/v1/file/"):]))


# ---------------------------------------------------------------- one kit as a reference

def _picture_tags(asset: dict[str, Any]) -> dict[str, str]:
    tags = dict(asset.get("referenceTags") or {})
    if asset.get("facing") in ("left", "right", "front"):
        tags.setdefault("view", asset["facing"])
    return tags


def _picture(role: str, asset: Any, workspace: str, label: str = "") -> dict[str, Any] | None:
    if not isinstance(asset, dict) or asset.get("kind") == "overlay":
        return None
    owner = asset.get("workspace") or workspace
    if not isinstance(owner, str) or not _WORKSPACE.fullmatch(owner):
        owner = workspace
    url = canonical_source(asset.get("source"), owner)
    if not url:
        return None
    entry = {"role": role, "id": str(asset.get("id") or role), "label": label or str(asset.get("name") or role), "url": url}
    tags = _picture_tags(asset)
    if tags:
        entry["tags"] = tags
    if asset.get("reviewState"):
        entry["reviewState"] = asset["reviewState"]
    for key in ("width", "height"):
        if isinstance(asset.get(key), int):
            entry[key] = asset[key]
    return entry


def character_pictures(kit: dict[str, Any], workspace: str) -> list[dict[str, Any]]:
    """Every picture a reference field may take: base, identity reference, poses, then the person's photos."""
    found: list[dict[str, Any] | None] = [
        _picture("base", kit.get("base"), workspace),
        _picture("identity", kit.get("identityReference"), workspace),
    ]
    poses = kit.get("poses") if isinstance(kit.get("poses"), dict) else {}
    found.extend(_picture("pose", asset, workspace, str(pose_id)) for pose_id, asset in poses.items())
    for index, photo in enumerate(kit.get("portraitPhotos") or []):
        tags = (kit.get("portraitTags") or {}).get(photo, {})
        found.append(_picture("photo", {"id": f"photo-{index + 1}", "name": f"photo {index + 1}",
                                        "source": photo, "referenceTags": tags}, workspace))
    pictures: list[dict[str, Any]] = []
    seen: set[str] = set()
    for picture in found:
        if picture and picture["url"] not in seen:
            seen.add(picture["url"])
            pictures.append(picture)
    return pictures


def _voice(language: str, voice: Any, workspace: str) -> dict[str, Any] | None:
    if not isinstance(voice, dict):
        return None
    entry = {"language": language, "model": str(voice.get("model") or ""), "name": str(voice.get("name") or voice.get("voiceId") or "")}
    if voice.get("language"):
        entry["speaks"] = str(voice["language"])
    audio = canonical_source(voice.get("referenceAudio"), workspace)
    if audio:
        entry["audioUrl"] = audio
        if isinstance(voice.get("transcript"), str):
            entry["transcript"] = voice["transcript"]
    return entry


def character_voices(kit: dict[str, Any], workspace: str) -> list[dict[str, Any]]:
    voices = [_voice("default", kit.get("voice"), workspace)]
    by_language = kit.get("voicesByLanguage") if isinstance(kit.get("voicesByLanguage"), dict) else {}
    voices.extend(_voice(str(language), voice, workspace) for language, voice in by_language.items())
    return [voice for voice in voices if voice]


def _drawn(asset: Any) -> bool:
    return isinstance(asset, dict) and isinstance(asset.get("source"), str) and bool(asset["source"].strip())


def character_traits(kit: dict[str, Any]) -> dict[str, Any]:
    """What the kit is ready for, so a list can filter by it: mouth drawings for 2D lip sync, a blink, a 3D model."""
    mouth = kit.get("mouth") if isinstance(kit.get("mouth"), dict) else {}
    eyes = kit.get("eyes") if isinstance(kit.get("eyes"), dict) else {}
    speech3d = kit.get("speech3d") if isinstance(kit.get("speech3d"), dict) else {}
    return {
        "mouthShapes": sum(1 for asset in mouth.values() if _drawn(asset)),
        "blink": _drawn(eyes.get("blink")),
        "model3d": isinstance(speech3d.get("model"), dict) and bool(speech3d["model"]),
    }


def character_favorite(kit: dict[str, Any], pictures: list[dict[str, Any]]) -> str:
    """The kit's favorite picture, while it is still one of its pictures; ``""`` otherwise."""
    favorite = kit.get("favoritePicture")
    return favorite if isinstance(favorite, str) and any(picture["url"] == favorite for picture in pictures) else ""


def _created(kit: dict[str, Any], pictures: list[dict[str, Any]], workspace: str, workspace_dir: str,
             library_time: str) -> tuple[str, bool]:
    """``(time, exact)``. Older kits have no ``createdAt``: use their first picture's file time instead."""
    if isinstance(kit.get("createdAt"), str) and kit["createdAt"]:
        return kit["createdAt"], True
    for picture in pictures:
        path = _local_file(picture["url"], workspace, workspace_dir)
        try:
            return _iso(os.path.getmtime(path)), False
        except OSError:
            continue
    return str(kit.get("updatedAt") or library_time), False


def character_reference(kit: dict[str, Any], workspace: str, workspace_dir: str, usage: dict[str, Any],
                        library_time: str = "") -> dict[str, Any]:
    pictures = character_pictures(kit, workspace)
    created, exact = _created(kit, pictures, workspace, workspace_dir, library_time)
    used = usage.get(kit["id"]) or {}
    favorite = character_favorite(kit, pictures)
    entry: dict[str, Any] = {
        "workspace": workspace,
        "id": kit["id"],
        "identityId": kit.get("identityId") or f"{workspace}:{kit['id']}",
        "name": kit.get("name") or kit["id"],
        "style": kit.get("style") or "",
        "createdAt": created,
        "createdAtExact": exact,
        "useCount": int(used.get("count") or 0),
        "lastUsedAt": str(used.get("lastUsedAt") or ""),
        # The favorite is the picture automatic tasks and agents take when nothing else decides.
        "cover": favorite or (pictures[0]["url"] if pictures else ""),
        "pictures": pictures,
        "voices": character_voices(kit, workspace),
        "traits": character_traits(kit),
    }
    if favorite:
        entry["favorite"] = favorite
    models = character_models3d(kit)
    if models:
        entry["models3d"] = models
    files = character_files(kit)
    if files:
        entry["files"] = files
    if kit.get("personality"):
        entry["personality"] = kit["personality"]
    if kit.get("lookNotes"):
        entry["lookNotes"] = kit["lookNotes"]
    if kit.get("personKind"):
        entry["personKind"] = kit["personKind"]
    return entry


# ---------------------------------------------------------------- the index

def _workspace_references(name: str, directory: str) -> list[dict[str, Any]]:
    path = os.path.join(directory, CHARACTER_KIT_LIBRARY_FILENAME)
    if not os.path.isfile(path):
        return []
    library = read_character_kit_library(directory)
    usage = read_character_usage(directory)
    library_time = _iso(os.path.getmtime(path))
    return [character_reference(kit, name, directory, usage, library_time) for kit in library["kits"].values()]


def _matches(entry: dict[str, Any], query: str) -> bool:
    if not query:
        return True
    haystack = " ".join((entry["name"], entry["id"], entry.get("lookNotes", ""), entry.get("personality", ""), entry["workspace"])).casefold()
    return all(word in haystack for word in query.casefold().split())


def _sort_key(sort: str) -> Callable[[dict[str, Any]], Any]:
    if sort == "name":
        return lambda entry: (entry["name"].casefold(), entry["workspace"])
    if sort == "uses":
        return lambda entry: (entry["useCount"], entry["lastUsedAt"])
    if sort == "used":
        return lambda entry: (entry["lastUsedAt"], entry["useCount"])
    return lambda entry: (entry["createdAt"], entry["name"].casefold())


def sort_character_references(entries: list[dict[str, Any]], sort: str = "created", order: str = "desc") -> list[dict[str, Any]]:
    """Newest (or most used) first by default. Kits never used stay after the used ones in both orders."""
    if sort not in SORTS:
        raise ValueError(f"sort must be one of {', '.join(SORTS)}")
    if order not in ORDERS:
        raise ValueError("order must be desc or asc")
    ranked = sorted(entries, key=_sort_key(sort), reverse=order == "desc")
    if sort in {"used", "uses"}:
        ranked = [entry for entry in ranked if entry["useCount"]] + [entry for entry in ranked if not entry["useCount"]]
    return ranked


def list_character_references(workspaces: Iterable[tuple[str, str]], *, query: str = "", sort: str = "created",
                              order: str = "desc", limit: int = 200, only: str = "",
                              offset: int = 0, pictures_only: bool = False) -> dict[str, Any]:
    """Characters of the given ``(name, directory)`` workspaces, filtered by name and sorted.

    ``only`` keeps one workspace's characters. ``workspaces`` in the reply still lists every workspace that
    holds characters (with their count before any filter), so a picker can offer them in its menu."""
    entries: list[dict[str, Any]] = []
    holders: list[dict[str, Any]] = []
    for name, directory in workspaces:
        try:
            found = _workspace_references(name, directory)
        except (OSError, ValueError):
            continue  # one unreadable library must not hide every other workspace's characters
        if pictures_only:
            found = [entry for entry in found if entry["pictures"]]
        if found:
            holders.append({"name": name, "characters": len(found)})
        if not only or name == only:
            entries.extend(entry for entry in found if _matches(entry, query))
    ranked = sort_character_references(entries, sort, order)
    start = max(0, offset)
    return {"characters": ranked[start:start + max(1, min(int(limit), 500))], "total": len(ranked), "workspaces": holders,
            "sort": sort, "order": order}


# ---------------------------------------------------------------- a picture from another workspace

_UPLOAD_NAME = re.compile(r"^[0-9a-f]{32}\.(?:png|jpg|webp)$")


def _picture_source(url: str, workspace_dir: Callable[[str], str], workspace_names: Iterable[str],
                    uploads_dir: str) -> tuple[str, str]:
    """The file behind a picture URL of a workspace or of the uploads folder, and its root folder."""
    parsed = urlparse(url if isinstance(url, str) else "")
    if parsed.scheme or parsed.netloc:
        raise ValueError("Choose a character picture of a workspace")
    if parsed.path.startswith("/api/v1/uploads/"):
        root, name = uploads_dir, unquote(parsed.path[len("/api/v1/uploads/"):])
    elif parsed.path.startswith("/api/v1/file/"):
        owner = (parse_qs(parsed.query).get("workspace") or [""])[0]
        if owner not in set(workspace_names):
            raise ValueError("Choose a character picture of a workspace")
        root, name = workspace_dir(owner), unquote(parsed.path[len("/api/v1/file/"):])
    else:
        raise ValueError("Choose a character picture of a workspace")
    if not name or name.startswith("/") or ".." in name.replace("\\", "/").split("/"):
        raise ValueError("Choose a character picture of a workspace")
    if os.path.splitext(name)[1].lower() not in _PICTURE_EXTENSIONS:
        raise ValueError("Only PNG, JPEG or WebP pictures can be used as a reference")
    root = os.path.realpath(root)
    source = os.path.realpath(os.path.join(root, name))
    if os.path.commonpath((root, source)) != root or not os.path.isfile(source):
        raise FileNotFoundError(name)
    return source, root


def stage_character_picture(url: str, workspace_dir: Callable[[str], str], workspace_names: Iterable[str],
                            uploads_dir: str) -> dict[str, str]:
    """Give a character picture the shape of a file from «From my computer»: an upload, ``{filename, path, url}``.

    Most Studio doors resolve a file name in the active workspace only, so a picture of another workspace is
    copied to the uploads folder. Its name comes from the content (the first 32 hex digits of its SHA-256), so
    choosing the same picture again reuses that file. An upload whose name already has that form (a source
    photo) is returned where it is, never copied."""
    source, root = _picture_source(url, workspace_dir, workspace_names, uploads_dir)
    uploads_root = os.path.realpath(uploads_dir)
    if root == uploads_root and _UPLOAD_NAME.fullmatch(os.path.basename(source)):
        name = os.path.basename(source)
        return {"filename": name, "path": source, "url": f"/api/v1/uploads/{name}"}
    digest = hashlib.sha256()
    with open(source, "rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    extension = os.path.splitext(source)[1].lower()
    filename = f"{digest.hexdigest()[:32]}{'.jpg' if extension == '.jpeg' else extension}"
    os.makedirs(uploads_root, exist_ok=True)
    target = os.path.join(uploads_root, filename)
    with _LOCK:
        if not os.path.isfile(target):
            temporary = f"{target}.{uuid.uuid4().hex}.tmp"
            try:
                shutil.copyfile(source, temporary)
                os.replace(temporary, target)
            finally:
                if os.path.isfile(temporary):
                    os.remove(temporary)
    return {"filename": filename, "path": target, "url": f"/api/v1/uploads/{filename}"}
