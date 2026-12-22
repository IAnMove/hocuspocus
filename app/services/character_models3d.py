"""A character's own 3D models, shown in its details next to its pictures: a bust and a full body.

``kit["models3d"] = {"bust": url, "body": url}``, both optional and independent of the photos. A bust (head and
shoulders) shows the likeness from every side. A body stands in a T or A pose, the pose ``model3d.rig`` detects to add a
skeleton and clips. Each URL has the form the character index gives a file: an upload (``/api/v1/uploads/<name>.glb``)
or a workspace file (``/api/v1/file/<name>.glb?workspace=W``). The file stays where it is: models are large, and the
library reads its media in place. These models are not ``speech3d``, the character's Video 3D model (the GLB its 3D
speech is set up on), so a bust is never offered for 3D speech.
"""
from __future__ import annotations

import os
from collections.abc import Callable, Iterable
from typing import Any
from urllib.parse import parse_qs, unquote, urlparse

SLOTS = ("bust", "body")
_PREFIXES = ("/api/v1/uploads/", "/api/v1/file/")
_NOT_A_MODEL = "A character's 3D model is a .glb file of HocusPocus: an upload or a file of a workspace"


def _glb_url(value: Any) -> bool:
    return (isinstance(value, str) and len(value) <= 2000 and value.startswith(_PREFIXES)
            and urlparse(value).path.lower().endswith(".glb"))


def stored_models3d(value: Any) -> dict[str, str]:
    """The library's check of a saved ``models3d``: its shape only. A file that went away shows as missing where it is
    shown, so it never breaks a save of the whole kit."""
    if not isinstance(value, dict) or set(value) - set(SLOTS):
        raise ValueError("models3d holds a bust and a body model")
    models = {}
    for slot in SLOTS:
        url = value.get(slot)
        if not url:
            continue
        if not _glb_url(url):
            raise ValueError(_NOT_A_MODEL)
        models[slot] = url
    return models


def character_models3d(kit: dict[str, Any]) -> dict[str, str]:
    """The index's ``models3d``: what is stored, or ``{}`` for a kit without models."""
    try:
        return stored_models3d(kit.get("models3d") or {})
    except ValueError:
        return {}


def model_file(url: str, workspace_dir: Callable[[str], str], workspace_names: Iterable[str], uploads_dir: str) -> str:
    """The GLB behind a model URL: ``ValueError`` for anything else, ``FileNotFoundError`` when it is not there."""
    parsed = urlparse(url)
    if parsed.path.startswith("/api/v1/uploads/"):
        root, name = uploads_dir, unquote(parsed.path[len("/api/v1/uploads/"):])
    else:
        owner = (parse_qs(parsed.query).get("workspace") or [""])[0]
        if owner not in set(workspace_names):
            raise ValueError(_NOT_A_MODEL)
        root, name = workspace_dir(owner), unquote(parsed.path[len("/api/v1/file/"):])
    if not name or name.startswith("/") or ".." in name.replace("\\", "/").split("/"):
        raise ValueError(_NOT_A_MODEL)
    root = os.path.realpath(root)
    path = os.path.realpath(os.path.join(root, name))
    if os.path.commonpath((root, path)) != root or not os.path.isfile(path):
        raise FileNotFoundError(name)
    with open(path, "rb") as handle:
        if handle.read(4) != b"glTF":
            raise ValueError("This file is not a GLB model")
    return path


def model_url(value: Any, workspace: str, workspace_dir: Callable[[str], str], workspace_names: Iterable[str],
              uploads_dir: str) -> str:
    """A model URL as sent, checked, in the index's form. A bare file name or a file URL without a workspace is a file of
    ``workspace``."""
    from .character_references import canonical_source  # it reads the kit library, which checks models3d with this module
    url = canonical_source(value, workspace)
    if not _glb_url(url):
        raise ValueError(_NOT_A_MODEL)
    model_file(url, workspace_dir, workspace_names, uploads_dir)
    return url


def apply_models3d(kit: dict[str, Any], wanted: Any, resolve: Callable[[str], str]) -> None:
    """Set or clear each slot ``wanted`` names (``{"bust": url}``, ``""`` clears it). A slot it does not name is kept."""
    if not isinstance(wanted, dict) or not wanted or set(wanted) - set(SLOTS):
        raise ValueError('models3d names "bust" and/or "body", each a GLB URL or "" to remove it')
    models = character_models3d(kit)
    for slot, url in wanted.items():
        if url in ("", None):
            models.pop(slot, None)
        elif isinstance(url, str):
            models[slot] = resolve(url)
        else:
            raise ValueError(_NOT_A_MODEL)
    if models:
        kit["models3d"] = {slot: models[slot] for slot in SLOTS if slot in models}
    else:
        kit.pop("models3d", None)
