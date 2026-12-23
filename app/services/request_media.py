"""The one path rule for the studio and comic doors that take a media file.

A source may live in a workspace, in uploads or in outputs (which holds every
workspace). Containment, symlinks and ``..`` are decided by
``media_paths.resolve_permitted_media_path``; this module only picks the roots.
"""
from __future__ import annotations

import os
from collections.abc import Callable, Iterator
from urllib.parse import parse_qsl, urlsplit

from services.media_paths import MediaPathNotAllowed, resolve_permitted_media_path

VIDEO = ("video",)
STILL = ("image", "still")
ANY_PICTURE = ("video", "image", "still")

_FILE_PREFIX = "/api/v1/file/"
_UPLOAD_PREFIX = "/api/v1/uploads/"


def resolve_source(value, workspace: str | None, *, workspace_dir: Callable, kinds=VIDEO) -> str:
    """The real file behind ``value``.

    Accepts an absolute path, a name in the workspace/uploads/outputs, an
    uploads URL or a file URL of any workspace. Raises ``MediaPathNotAllowed``
    outside those roots and ``FileNotFoundError`` when nothing is there.
    """
    if not isinstance(value, str) or not value.strip() or "\x00" in value:
        raise MediaPathNotAllowed("Media path is not allowed")
    raw = value.strip()
    uploads = os.path.join(os.getcwd(), "uploads")
    outputs = workspace_dir("default")
    if raw.startswith((_FILE_PREFIX, _UPLOAD_PREFIX)):
        return _resolve_url(raw, workspace, workspace_dir, uploads, outputs, kinds)
    if os.path.isabs(raw) or os.path.splitdrive(raw)[0]:
        return resolve_permitted_media_path(raw, uploads_root=uploads, workspace_root=outputs, kinds=kinds)
    for candidate in _named_candidates(raw, workspace_dir(workspace), uploads, outputs):
        if os.path.lexists(candidate):
            return resolve_permitted_media_path(candidate, uploads_root=uploads, workspace_root=outputs, kinds=kinds)
    raise FileNotFoundError("Permitted media file was not found")


def _resolve_url(raw: str, workspace, workspace_dir, uploads: str, outputs: str, kinds) -> str:
    """A file URL names its own workspace; a pick from another workspace is allowed."""
    parsed = urlsplit(raw)
    if parsed.path.startswith(_UPLOAD_PREFIX):
        return resolve_permitted_media_path(raw, uploads_root=uploads, workspace_root=outputs, kinds=kinds)
    named = dict(parse_qsl(parsed.query)).get("workspace")
    if not parsed.query:
        named = workspace or "default"
        raw = f"{raw}?workspace={named}"
    if not named:
        raise MediaPathNotAllowed("Media path is not allowed")
    try:
        root = workspace_dir(named)
    except Exception as error:  # a bad workspace name: ValueError or HTTPException by binding
        raise MediaPathNotAllowed("Media path is not allowed") from error
    return resolve_permitted_media_path(
        raw, uploads_root=uploads, workspace_root=root, kinds=kinds, workspace_name=named,
    )


def _named_candidates(raw: str, folder: str, uploads: str, outputs: str) -> Iterator[str]:
    """The lookup order the doors always had: workspace, uploads, outputs, then the bare name."""
    for base in (folder, uploads, outputs):
        yield os.path.join(base, raw)
    yield os.path.abspath(raw)
    for base in (folder, uploads, outputs):
        yield os.path.join(base, os.path.basename(raw))


def request_source(value, workspace: str | None, *, workspace_dir: Callable, kinds=VIDEO, what="Video") -> str:
    """``resolve_source`` for an HTTP door: both failures are the door's 400."""
    from fastapi import HTTPException

    try:
        return resolve_source(value, workspace, workspace_dir=workspace_dir, kinds=kinds)
    except MediaPathNotAllowed:
        raise HTTPException(status_code=400, detail="Media path is not allowed") from None
    except (FileNotFoundError, OSError):
        raise HTTPException(status_code=400, detail=f"{what} not found: {value}") from None
