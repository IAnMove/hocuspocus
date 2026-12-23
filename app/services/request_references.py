"""Media references carried by an LLM or Director request, checked at the door.

Every value goes through ``request_media`` (the one path rule) and comes back as
the real file. What a door used to skip when it was missing is still left out,
and a log line says so. What the user chose for a render, or what the work
cannot do without, is refused with a 400 that names the field and the file.
Call this only with bodies that arrive in a request: server-made paths travel
inside the pipeline and are not checked again.
"""
from __future__ import annotations

import os
from collections.abc import Callable, Iterator

from fastapi import HTTPException

from services.request_media import ANY_PICTURE, STILL, VIDEO, resolve_source

SOUND = ("audio", "video")

# Generation parameters that name a file.
_MEDIA_PARAMS = {
    "image_start": STILL, "image_end": STILL, "image_refs": STILL,
    "video_guide": ANY_PICTURE, "video_guide2": ANY_PICTURE, "video_source": ANY_PICTURE,
    "video_end": ANY_PICTURE, "video_mask": ANY_PICTURE + ("mask",),
    "audio_guide": SOUND, "audio_guide2": SOUND,
    "h3_ref_videos": VIDEO, "h3_ref_audios": SOUND,
}
# The Director's own H3 Omni uploads; the other nested parameters are inherited from Studio settings.
_OMNI_LISTS = ("h3_ref_videos", "h3_ref_audios")
_SHOT_FILES = ("image_path", "provided_image_path", "prepared_keyframe_path")
_SHOT_LISTS = ("comic_shots", "planned_clips", "provided_clip_plans")


def base_name(value) -> str:
    """The file's own name, safe to show: no folder and no query."""
    text = str(value).replace("\\", "/").split("?")[0]
    return text.rsplit("/", 1)[-1] or "file"


def usable_file(value, workspace, *, workspace_dir: Callable, kinds=STILL) -> str | None:
    """The real file behind ``value``, or ``None`` when it is missing or not allowed."""
    try:
        return resolve_source(value, workspace or None, workspace_dir=workspace_dir, kinds=kinds)
    except (ValueError, OSError, HTTPException):  # ValueError covers MediaPathNotAllowed
        return None


def required_file(value, workspace, *, workspace_dir: Callable, field: str, kinds=STILL) -> str:
    """The real file behind ``value``, or a 400 that names the field and the file."""
    found = usable_file(value, workspace, workspace_dir=workspace_dir, kinds=kinds)
    if not found:
        raise HTTPException(
            status_code=400, detail=f"{field}: '{base_name(value)}' was not found or may not be used")
    return found


class _Files:
    """One request's checks: where its names are looked up and what was left out."""

    def __init__(self, workspace, workspace_dir: Callable, notes: list[str] | None = None) -> None:
        self.workspace, self.workspace_dir = workspace, workspace_dir
        self.notes = notes if notes is not None else []

    def one(self, value, field: str, kinds=STILL, required: bool = False) -> str | None:
        if required:
            return required_file(value, self.workspace, workspace_dir=self.workspace_dir, field=field, kinds=kinds)
        found = usable_file(value, self.workspace, workspace_dir=self.workspace_dir, kinds=kinds)
        if not found:
            note = f"{field}: '{base_name(value)}' was not found or may not be used, so it was left out"
            print(f"[Media] {note}")
            self.notes.append(note)
        return found

    def many(self, values, field: str, kinds=STILL, required: bool = False) -> list:
        """One answer per value, in order; ``None`` for one left out."""
        if not isinstance(values, list):
            return []
        return [self.one(item, field, kinds, required) if item else None for item in values]


def usable_files(values, workspace, *, workspace_dir: Callable, field: str = "image_paths",
                 notes: list[str] | None = None) -> list[str]:
    """The pictures of a list that can be read, in order."""
    return [path for path in _Files(workspace, workspace_dir, notes).many(values, field) if path]


def picture_list(body: dict, single: str, workspace, *, workspace_dir: Callable,
                 notes: list[str] | None = None) -> list[str]:
    """``image_paths``, or the one named by ``single``, keeping only what can be read."""
    values, field = body.get("image_paths") or [], "image_paths"
    if not values and body.get(single):
        values, field = [body[single]], single
    return usable_files(values, workspace, workspace_dir=workspace_dir, field=field, notes=notes)


def clean_visual_references(body: dict, workspace, *, workspace_dir: Callable, required: bool = False) -> None:
    """Check the primary, cast and location references; labels stay paired with their file."""
    files = _Files(workspace, workspace_dir)
    if body.get("reference_image_path"):
        body["reference_image_path"] = files.one(
            body["reference_image_path"], "reference_image_path", required=required)
    for kind in ("character", "location"):
        _clean_labelled(body, f"{kind}_ref_paths", f"{kind}_ref_labels", files, required)


def _clean_labelled(body: dict, key: str, label_key: str, files: _Files, required: bool) -> None:
    if not body.get(key):
        return
    found = files.many(body[key], key, required=required)
    labels = body.get(label_key) if isinstance(body.get(label_key), list) else []
    if labels:
        body[label_key] = [label for label, path in zip(labels, found) if path]
    body[key] = [path for path in found if path]


def clean_pipeline_start(body: dict, workspace, *, workspace_dir: Callable) -> None:
    """Check every file a Director pipeline start names; change ``body`` in place.

    What the caller chose is required. Files nested in the generation settings or
    kept with a shot can be left over from earlier work, so they are left out.
    """
    files = _Files(workspace, workspace_dir)
    if body.get("audio_path"):
        body["audio_path"] = files.one(body["audio_path"], "audio_path", SOUND, True)
    panels = body.get("provided_clip_image_paths")
    if panels:
        if not isinstance(panels, list):
            raise HTTPException(status_code=400, detail="provided_clip_image_paths must be a list")
        body["provided_clip_image_paths"] = [
            files.one(item, "provided_clip_image_paths", STILL, True) for item in panels]
    clean_visual_references(body, workspace, workspace_dir=workspace_dir, required=True)
    if body.get("voice_reference"):
        body["voice_reference"] = files.one(body["voice_reference"], "voice_reference", ("audio",), True)
    _clean_media_params(body, "", files, tuple(_MEDIA_PARAMS) + ("minimax_h3_references",))
    video = body.get("video_params")
    if isinstance(video, dict):
        omni = (str(body.get("video_model") or "").startswith("minimax_h3_ref2va")
                or video.get("h3_reference_mode") == "references")
        _clean_media_params(video, "video_params.", files, _OMNI_LISTS if omni else ())
    if isinstance(body.get("image_params"), dict):
        _clean_media_params(body["image_params"], "image_params.", files, ())
    for key in _SHOT_LISTS:
        _clean_shots(body.get(key), key, files)


def _clean_media_params(params: dict, prefix: str, files: _Files, required: tuple) -> None:
    for key, kinds in _MEDIA_PARAMS.items():
        value = params.get(key)
        if not value:
            continue
        must = key in required
        if isinstance(value, list):
            found = files.many(value, prefix + key, kinds, must)
            # Start and end frames are matched to clips by position.
            positional = key in ("image_start", "image_end")
            params[key] = [p or "" for p in found] if positional else [p for p in found if p]
        else:
            params[key] = files.one(value, prefix + key, kinds, must)
    references = params.get("minimax_h3_references")
    if isinstance(references, list):
        params["minimax_h3_references"] = _clean_omni(
            references, prefix + "minimax_h3_references", files, "minimax_h3_references" in required)


def _clean_omni(references: list, field: str, files: _Files, required: bool) -> list:
    kinds = {"image": STILL, "video": VIDEO, "audio": SOUND}
    kept = []
    for reference in references:
        if not isinstance(reference, dict):
            continue
        item = dict(reference)
        for key, allowed in (("path", kinds.get(str(item.get("type")), STILL)), ("audio_path", SOUND)):
            if item.get(key):
                item[key] = files.one(item[key], f"{field}.{key}", allowed, required)
        if item.get("path"):
            kept.append(item)
    return kept


def _holders(item) -> Iterator[dict]:
    """A shot or plan, and its metadata."""
    if isinstance(item, dict):
        yield item
        if isinstance(item.get("metadata"), dict):
            yield item["metadata"]


def _clean_shots(shots, field: str, files: _Files) -> None:
    """Leave out unreadable files named by a comic shot or a planned clip."""
    for shot in shots if isinstance(shots, list) else []:
        for holder in _holders(shot):
            for key in _SHOT_FILES:
                value = holder.get(key)
                if value and not _bare_name(value):
                    holder[key] = files.one(value, f"{field}.{key}")


def _bare_name(value) -> bool:
    """A file name alone: the server's own keyframes are named this way, relative to the run folder."""
    return isinstance(value, str) and value == base_name(value) and value != ".."


_PLAN_FILES = {**{key: STILL for key in _SHOT_FILES}, **_MEDIA_PARAMS}


def _held_files(state) -> Iterator[str]:
    """Every file name a stored pipeline already carries, at any depth."""
    if isinstance(state, list):
        for item in state:
            yield from _held_files(item)
    if not isinstance(state, dict):
        return
    for key, value in state.items():
        if key in _PLAN_FILES:
            yield from (v for v in (value if isinstance(value, list) else [value]) if isinstance(v, str))
        yield from _held_files(value)


def check_edited_plans(body, field: str, load: Callable[[], dict | None], *, workspace_dir: Callable,
                       workspace=None) -> None:
    """Edited plans of a stored run: what it already holds passes; a new file must be usable."""
    plans = body.get(field) if isinstance(body, dict) else None
    if not isinstance(plans, list) or not any(
            holder.get(key) for plan in plans for holder in _holders(plan) for key in _PLAN_FILES):
        return
    stored = load()
    held = set(_held_files(stored or {}))
    files = _Files((stored or {}).get("workspace") or workspace, workspace_dir)

    def checked(value, name: str, kinds):
        if not value or (isinstance(value, str) and value in held):
            return value
        return files.one(value, name, kinds, True)

    for plan in plans:
        for holder in _holders(plan):
            for key, kinds in _PLAN_FILES.items():
                value = holder.get(key)
                if isinstance(value, list):
                    holder[key] = [checked(item, f"{field}.{key}", kinds) for item in value]
                elif value:
                    holder[key] = checked(value, f"{field}.{key}", kinds)
