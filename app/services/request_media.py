"""The one path rule for the studio and comic doors that take a media file.

A source may live in a workspace, in uploads or in outputs (which holds every
workspace). Containment, symlinks and ``..`` are decided by
``media_paths.resolve_permitted_media_path``; this module only picks the roots.
"""
from __future__ import annotations

import os
from collections.abc import Callable, Iterator
from urllib.parse import parse_qsl, quote, unquote, urlsplit

from services.media_paths import MediaPathNotAllowed, resolve_permitted_media_path

VIDEO = ("video",)
STILL = ("image", "still")
ANY_PICTURE = ("video", "image", "still")

_FILE_PREFIX = "/api/v1/file/"
_UPLOAD_PREFIX = "/api/v1/uploads/"


def resolve_source(value, workspace: str | None, *, workspace_dir: Callable, kinds=VIDEO,
                   uploads_first: bool = False) -> str:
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
    if ".." in raw.replace("\\", "/").split("/"):
        raise MediaPathNotAllowed("Media path is not allowed")
    # No existence test of our own: a refused and a missing candidate must answer the same.
    folder = workspace_dir(workspace)
    order = (uploads, folder, outputs) if uploads_first else (folder, uploads, outputs)
    for candidate in _named_candidates(raw, order):
        try:
            return resolve_permitted_media_path(candidate, uploads_root=uploads, workspace_root=outputs, kinds=kinds)
        except (MediaPathNotAllowed, FileNotFoundError):
            continue
    raise FileNotFoundError("Permitted media file was not found")


def _resolve_url(raw: str, workspace, workspace_dir, uploads: str, outputs: str, kinds) -> str:
    """A file URL names its own workspace; a pick from another workspace is allowed."""
    parsed = urlsplit(raw)
    path = quote(unquote(parsed.path), safe="/")
    named = dict(parse_qsl(parsed.query)).get("workspace")
    if parsed.path.startswith(_UPLOAD_PREFIX):
        raw = path
        return resolve_permitted_media_path(raw, uploads_root=uploads, workspace_root=outputs, kinds=kinds)
    named = named or workspace or "default"
    raw = f"{path}?workspace={quote(named)}"
    try:
        root = workspace_dir(named)
    except Exception as error:  # a bad workspace name: ValueError or HTTPException by binding
        raise MediaPathNotAllowed("Media path is not allowed") from error
    return resolve_permitted_media_path(
        raw, uploads_root=uploads, workspace_root=root, kinds=kinds, workspace_name=named,
    )


def _named_candidates(raw: str, order: tuple[str, str, str]) -> Iterator[str]:
    """Each folder in ``order``, then the current directory.

    A name with a folder part is looked up only as written: dropping the folder
    could pick a same-named file of another workspace.
    """
    for base in order:
        yield os.path.join(base, raw)
    yield os.path.abspath(raw)


def optional_source(value, workspace: str | None, *, workspace_dir: Callable, kinds) -> str | None:
    """For a file the server can make again: ``None`` when it is gone, a 400 when it is not allowed."""
    from fastapi import HTTPException

    try:
        return resolve_source(value, workspace, workspace_dir=workspace_dir, kinds=kinds)
    except MediaPathNotAllowed:
        raise HTTPException(status_code=400, detail="Media path is not allowed") from None
    except (FileNotFoundError, OSError):
        return None


def request_source(value, workspace: str | None, *, workspace_dir: Callable, kinds=VIDEO, what="Video") -> str:
    """``resolve_source`` for an HTTP door: both failures are the door's 400."""
    from fastapi import HTTPException

    try:
        return resolve_source(value, workspace, workspace_dir=workspace_dir, kinds=kinds)
    except MediaPathNotAllowed:
        raise HTTPException(status_code=400, detail="Media path is not allowed") from None
    except (FileNotFoundError, OSError):
        raise HTTPException(status_code=400, detail=f"{what} not found: {value}") from None
