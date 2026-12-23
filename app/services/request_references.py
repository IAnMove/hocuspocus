"""Media references carried by an LLM or Director request, checked at the door.

Every value goes through ``request_media`` (the one path rule) and comes back as
the real file. A picture the server can work without is left out when it is
missing or not allowed. What the work cannot do without is refused with a 400.
Call this only with bodies that arrive in a request: server-made paths travel
inside the pipeline and are not checked again.
"""
from __future__ import annotations

import os
from collections.abc import Callable

from fastapi import HTTPException

from services.request_media import ANY_PICTURE, STILL, VIDEO, request_source, resolve_source

SOUND = ("audio", "video")

# Generation parameters that name a file, inside video_params and image_params.
_MEDIA_PARAMS = {
    "image_start": STILL, "image_end": STILL, "image_refs": STILL,
    "video_guide": ANY_PICTURE, "video_guide2": ANY_PICTURE, "video_source": ANY_PICTURE,
    "video_end": ANY_PICTURE, "video_mask": ANY_PICTURE + ("mask",),
    "audio_guide": SOUND, "audio_guide2": SOUND,
    "h3_ref_videos": VIDEO, "h3_ref_audios": SOUND,
}
_SHOT_FILES = ("image_path", "provided_image_path", "prepared_keyframe_path")
_SHOT_LISTS = ("comic_shots", "planned_clips", "provided_clip_plans")


def usable_file(value, workspace, *, workspace_dir: Callable, kinds=STILL) -> str | None:
    """The real file behind ``value``, or ``None`` when it is missing or not allowed."""
    try:
        return resolve_source(value, workspace or None, workspace_dir=workspace_dir, kinds=kinds)
    except (ValueError, OSError, HTTPException):  # ValueError covers MediaPathNotAllowed
        return None


def usable_files(values, workspace, *, workspace_dir: Callable, kinds=STILL) -> list[str]:
    """The files of a list that can be read, in order."""
    if not isinstance(values, list):
        return []
    found = (usable_file(item, workspace, workspace_dir=workspace_dir, kinds=kinds) for item in values)
    return [path for path in found if path]


def picture_list(body: dict, single: str, workspace, *, workspace_dir: Callable) -> list[str]:
    """``image_paths``, or the one named by ``single``, keeping only what can be read."""
    values = body.get("image_paths") or []
    if not values and body.get(single):
        values = [body[single]]
    return usable_files(values, workspace, workspace_dir=workspace_dir)


def clean_visual_references(body: dict, workspace, *, workspace_dir: Callable) -> None:
    """Keep only readable primary, cast and location references; labels stay paired."""
    if body.get("reference_image_path"):
        body["reference_image_path"] = usable_file(
            body["reference_image_path"], workspace, workspace_dir=workspace_dir)
    for kind in ("character", "location"):
        _clean_labelled(body, f"{kind}_ref_paths", f"{kind}_ref_labels", workspace, workspace_dir)


def _clean_labelled(body: dict, key: str, label_key: str, workspace, workspace_dir) -> None:
    values = body.get(key)
    if not values:
        return
    values = values if isinstance(values, list) else []
    labels = body.get(label_key) if isinstance(body.get(label_key), list) else []
    kept = [
        (usable_file(value, workspace, workspace_dir=workspace_dir), labels[i] if i < len(labels) else "")
        for i, value in enumerate(values)
    ]
    body[key] = [path for path, _ in kept if path]
    if labels:
        body[label_key] = [label for path, label in kept if path]


def clean_pipeline_start(body: dict, workspace, *, workspace_dir: Callable) -> None:
    """Check every file a Director pipeline start names; change ``body`` in place."""

    def required(value, kinds, what: str) -> str:
        try:
            return request_source(value, workspace or None, workspace_dir=workspace_dir, kinds=kinds, what=what)
        except ValueError:  # the workspace name itself
            raise HTTPException(status_code=400, detail="Media path is not allowed") from None

    if body.get("audio_path"):
        body["audio_path"] = required(body["audio_path"], SOUND, "Audio")
    panels = body.get("provided_clip_image_paths")
    if panels:
        if not isinstance(panels, list):
            raise HTTPException(status_code=400, detail="provided_clip_image_paths must be a list")
        body["provided_clip_image_paths"] = [required(item, STILL, "Panel image") for item in panels]
    clean_visual_references(body, workspace, workspace_dir=workspace_dir)
    if body.get("voice_reference"):
        body["voice_reference"] = usable_file(
            body["voice_reference"], workspace, workspace_dir=workspace_dir, kinds=("audio",))
    for params in (body, body.get("video_params"), body.get("image_params")):
        if isinstance(params, dict):
            _clean_media_params(params, workspace, workspace_dir)
    for key in _SHOT_LISTS:
        _clean_shots(body.get(key), workspace, workspace_dir)


def _clean_media_params(params: dict, workspace, workspace_dir) -> None:
    for key, kinds in _MEDIA_PARAMS.items():
        value = params.get(key)
        if not value:
            continue
        if isinstance(value, list):
            found = [usable_file(item, workspace, workspace_dir=workspace_dir, kinds=kinds) for item in value]
            # Start and end frames are matched to clips by position.
            params[key] = [p or "" for p in found] if key.startswith("image_") and key != "image_refs" \
                else [p for p in found if p]
        else:
            params[key] = usable_file(value, workspace, workspace_dir=workspace_dir, kinds=kinds)
    references = params.get("minimax_h3_references")
    if isinstance(references, list):
        params["minimax_h3_references"] = _clean_omni(references, workspace, workspace_dir)


def _clean_omni(references: list, workspace, workspace_dir) -> list:
    kinds = {"image": STILL, "video": VIDEO, "audio": SOUND}
    kept = []
    for reference in references:
        if not isinstance(reference, dict):
            continue
        item = dict(reference)
        for key, allowed in (("path", kinds.get(str(item.get("type")), STILL)), ("audio_path", SOUND)):
            if item.get(key):
                item[key] = usable_file(item[key], workspace, workspace_dir=workspace_dir, kinds=allowed)
        if item.get("path"):
            kept.append(item)
    return kept


def _clean_shots(shots, workspace, workspace_dir) -> None:
    """Drop unreadable files named by a comic shot or a planned clip."""
    for shot in shots if isinstance(shots, list) else []:
        if not isinstance(shot, dict):
            continue
        for holder in (shot, shot.get("metadata")):
            if not isinstance(holder, dict):
                continue
            for key in _SHOT_FILES:
                value = holder.get(key)
                if value and not _bare_name(value):
                    holder[key] = usable_file(value, workspace, workspace_dir=workspace_dir)


def _bare_name(value) -> bool:
    """A file name alone: the server's own keyframes are named this way, relative to the run folder."""
    return isinstance(value, str) and value == os.path.basename(value.replace("\\", "/")) and value != ".."
