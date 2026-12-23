"""Every studio and comic door that takes a media path uses the same rule.

Allowed: a workspace (also another one), uploads, outputs. Refused: anything
else, a symlink that leaves those folders, and ``..``. No model is loaded: the
first call behind each door is a fake that records the path it was given.
"""
from __future__ import annotations

import asyncio
import json
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from routers import outpaint, repaint
from services import (
    recast_endpoint,
    recast_preview,
    recast_reference_prepare,
    scene3d_comic,
    studio_edit_requests,
    studio_segmentation,
)
from services.media_paths import MediaPathNotAllowed
from services.request_media import ANY_PICTURE, resolve_source
from services.world3d_scenes import World3DSceneError


class Roots:
    def __init__(self, base: Path) -> None:
        self.base = base
        self.uploads = base / "uploads"
        self.outputs = base / "outputs"
        self.outside = base / "outside"
        for folder in (self.uploads, self.outputs / "film", self.outputs / "other", self.outside):
            folder.mkdir(parents=True)

    def folder(self, name=None) -> str:
        name = "film" if name is None else name
        if not name.isalnum():
            raise ValueError("Invalid workspace name")
        return str(self.outputs if name == "default" else self.outputs / name)


def _file(path: Path) -> Path:
    path.write_bytes(b"media")
    return path


@pytest.fixture
def roots(tmp_path, monkeypatch):
    found = Roots(tmp_path)
    monkeypatch.chdir(tmp_path)
    for module in (studio_edit_requests, studio_segmentation, outpaint, recast_reference_prepare):
        monkeypatch.setattr(module, "_workspace_dir", found.folder)
    monkeypatch.setattr(studio_edit_requests, "_get_active_workspace", lambda: "film")
    monkeypatch.setattr(studio_segmentation, "_get_active_workspace", lambda: "film")
    return found


def _allowed(roots: Roots):
    """(value the client sends, file it must resolve to)."""
    uploaded = _file(roots.uploads / "drop.mp4")
    local = _file(roots.outputs / "film" / "clip.mp4")
    foreign = _file(roots.outputs / "other" / "clip.mp4")
    top = _file(roots.outputs / "top.mp4")
    return {
        "uploads-absolute": (str(uploaded), uploaded),
        "uploads-url": ("/api/v1/uploads/drop.mp4", uploaded),
        "uploads-name": ("drop.mp4", uploaded),
        "workspace-name": ("clip.mp4", local),
        "workspace-url": ("/api/v1/file/clip.mp4?workspace=film", local),
        "other-workspace-url": ("/api/v1/file/clip.mp4?workspace=other", foreign),
        "other-workspace-absolute": (str(foreign), foreign),
        "outputs-absolute": (str(top), top),
    }


def _refused(roots: Roots):
    secret = _file(roots.outside / "secret.mp4")
    (roots.uploads / "link.mp4").symlink_to(secret)
    (roots.outputs / "film" / "linked.mp4").symlink_to(secret)
    return {
        "outside-absolute": str(secret),
        "outside-relative": "outside/secret.mp4",
        "dot-dot": "../../outside/secret.mp4",
        "dot-dot-url": "/api/v1/uploads/%2E%2E/outside/secret.mp4",
        "symlink-absolute": str(roots.uploads / "link.mp4"),
        "symlink-url": "/api/v1/uploads/link.mp4",
        "symlink-name": "linked.mp4",
        "bad-workspace": "/api/v1/file/clip.mp4?workspace=..",
    }


ALLOWED = ("uploads-absolute", "uploads-url", "uploads-name", "workspace-name", "workspace-url",
           "other-workspace-url", "other-workspace-absolute", "outputs-absolute")
REFUSED = ("outside-absolute", "outside-relative", "dot-dot", "dot-dot-url", "symlink-absolute",
           "symlink-url", "symlink-name", "bad-workspace")


def _request(body):
    async def read():
        return body

    return SimpleNamespace(json=read)


def _probe(monkeypatch, seen):
    """decord is the first thing behind the video doors."""
    def reader(path, *_args, **_kwargs):
        seen.append(path)
        raise ValueError("stop after the path check")

    monkeypatch.setitem(sys.modules, "decord", SimpleNamespace(VideoReader=reader))


def _through(endpoint, body, seen):
    try:
        asyncio.run(endpoint(_request(body)))
    except (HTTPException, ValueError) as error:
        if not seen:
            raise error
    return seen[0]


def _retake(monkeypatch, value):
    seen: list = []
    _probe(monkeypatch, seen)
    return _through(studio_edit_requests.retake_video_endpoint,
                    {"video_path": value, "workspace": "film", "model_type": "m"}, seen)


def _edit_anything(monkeypatch, value):
    seen: list = []
    _probe(monkeypatch, seen)
    return _through(studio_edit_requests.edit_anything_endpoint,
                    {"video_path": value, "workspace": "film", "model_type": "m", "prompt": "p"}, seen)


def _inpaint(monkeypatch, value):
    seen: list = []
    _probe(monkeypatch, seen)
    return _through(studio_edit_requests.inpaint_endpoint,
                    {"video_path": value, "workspace": "film", "model_type": "m", "description": "d"}, seen)


def _outpaint(monkeypatch, value):
    seen: list = []
    _probe(monkeypatch, seen)
    return _through(outpaint.outpaint_endpoint,
                    {"video_path": value, "workspace": "film", "model_type": "m", "pad_top": 32}, seen)


def _extract_frames(monkeypatch, value):
    seen: list = []

    def run(command, **_kwargs):
        seen.append(command[command.index("-i") + 1])
        return SimpleNamespace(returncode=1, stderr="stop")

    monkeypatch.setattr(subprocess, "run", run)
    return _through(studio_edit_requests.extract_frames_endpoint,
                    {"video_path": value, "workspace": "film", "start_time": 0}, seen)


def _segment(monkeypatch, value):
    seen: list = []

    def preview(**kwargs):
        seen.append(kwargs["video_path"])
        return {}

    monkeypatch.setitem(sys.modules, "services.inpaint_service", SimpleNamespace(
        ensure_sam_running=lambda: True, segment_image_preview=preview, segment_video=preview))
    return _through(studio_segmentation.segment_preview_endpoint,
                    {"video_path": value, "workspace": "film", "text": "coat"}, seen)


def _recast_and_repaint(_monkeypatch, value):
    """Recast, its preview, Repaint and its preview all resolve through this one helper."""
    found = recast_reference_prepare._resolve_recast_media(value, "film")
    if found is None:
        raise HTTPException(status_code=400, detail="refused")
    return found


def _comic(monkeypatch, value):
    folder = recast_reference_prepare._workspace_dir
    try:
        return str(scene3d_comic._read_path(value, "film", folder))
    except World3DSceneError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


DOORS = {
    "retake": _retake, "extract-frames": _extract_frames, "edit-anything": _edit_anything,
    "inpaint": _inpaint, "inpaint-preview": _segment, "outpaint": _outpaint,
    "recast-repaint": _recast_and_repaint, "comic": _comic,
}


@pytest.mark.parametrize("case", ALLOWED)
@pytest.mark.parametrize("door", DOORS)
def test_door_accepts_media_from_the_app_folders(roots, monkeypatch, door, case):
    value, expected = _allowed(roots)[case]
    assert Path(DOORS[door](monkeypatch, value)).resolve() == expected.resolve()


@pytest.mark.parametrize("case", REFUSED)
@pytest.mark.parametrize("door", DOORS)
def test_door_refuses_media_outside_the_app_folders(roots, monkeypatch, door, case):
    value = _refused(roots)[case]
    with pytest.raises(HTTPException) as error:
        DOORS[door](monkeypatch, value)
    assert error.value.status_code == 400


@pytest.mark.parametrize("endpoint", [
    recast_endpoint.recast_endpoint, recast_preview.recast_preview_endpoint,
    repaint.repaint_preview_endpoint, repaint.repaint_endpoint,
])
def test_recast_and_repaint_routes_refuse_an_outside_video(roots, monkeypatch, endpoint):
    secret = _file(roots.outside / "secret.mp4")
    for module in (recast_endpoint, recast_preview, repaint):
        monkeypatch.setattr(module, "_resolve_recast_media", recast_reference_prepare._resolve_recast_media)
    with pytest.raises(HTTPException) as error:
        asyncio.run(endpoint(_request({"video_path": str(secret), "workspace": "film"})))
    assert error.value.status_code == 400
    assert "Video not found" in error.value.detail


def test_a_reachable_folder_behind_a_symlinked_prefix_is_still_allowed(roots, tmp_path):
    uploaded = _file(roots.uploads / "drop.mp4")
    alias = tmp_path / "alias"
    alias.symlink_to(tmp_path)
    found = resolve_source(str(alias / "uploads" / "drop.mp4"), "film", workspace_dir=roots.folder)
    assert Path(found) == uploaded.resolve()


@pytest.mark.parametrize("name", ["a.gif", "a.bmp", "a.tiff", "a.avif", "a.webp"])
def test_the_stills_uploads_keeps_stay_usable(roots, name):
    uploaded = _file(roots.uploads / name)
    assert resolve_source(str(uploaded), "film", workspace_dir=roots.folder, kinds=ANY_PICTURE)


def test_a_file_that_is_not_media_is_refused(roots):
    notes = _file(roots.uploads / "notes.txt")
    with pytest.raises(MediaPathNotAllowed):
        resolve_source(str(notes), "film", workspace_dir=roots.folder, kinds=ANY_PICTURE)


@pytest.mark.parametrize("field", ["start_anchor_path", "end_anchor_path"])
def test_edit_anything_anchors_follow_the_rule(roots, monkeypatch, field):
    source = _file(roots.uploads / "drop.mp4")
    secret = _file(roots.outside / "secret.png")
    with pytest.raises(HTTPException) as error:
        asyncio.run(studio_edit_requests.edit_anything_endpoint(_request({
            "video_path": str(source), "workspace": "film", "model_type": "m", "prompt": "p", field: str(secret)})))
    assert error.value.detail == "Media path is not allowed"


def test_inpaint_refuses_a_mask_outside_and_never_rewrites_it(roots):
    source = _file(roots.uploads / "drop.mp4")
    secret = _file(roots.outside / "mask.npy")
    with pytest.raises(HTTPException) as error:
        asyncio.run(studio_edit_requests.inpaint_endpoint(_request({
            "video_path": str(source), "workspace": "film", "model_type": "m", "description": "d",
            "masks_path": str(secret), "invert_mask": True})))
    assert error.value.detail == "Media path is not allowed"
    assert secret.read_bytes() == b"media"


def test_the_sam_copy_never_replaces_a_file_next_to_the_source(roots, monkeypatch):
    from services.sam_prescale import discard_scaled, scale_for_sam

    source = _file(roots.uploads / "drop.mp4")
    mine = roots.uploads / "drop_sam_scaled.mp4"
    mine.write_bytes(b"the user's own file")
    monkeypatch.setattr(subprocess, "run", lambda command, **_k: Path(command[-1]).write_bytes(b"scaled"))
    first = scale_for_sam(str(source), "640x360", 1920, 1080)
    second = scale_for_sam(str(source), "640x360", 1920, 1080)
    assert first != second and str(mine) not in {first, second}
    assert Path(first).parent == roots.uploads
    discard_scaled(first)
    discard_scaled(second)
    assert mine.read_bytes() == b"the user's own file"
    assert sorted(path.name for path in roots.uploads.iterdir()) == ["drop.mp4", "drop_sam_scaled.mp4"]
    assert scale_for_sam(str(source), "", 1920, 1080) is None
    assert scale_for_sam(str(source), "1920x1080", 1280, 720) is None


@pytest.mark.parametrize("value", ["{outside}/secret.mp4", "outside/secret.mp4", "../../outside/secret.mp4", "linked.mp4"])
@pytest.mark.parametrize("door", ["retake", "comic"])
def test_the_answer_does_not_say_whether_an_outside_file_exists(roots, monkeypatch, door, value):
    value = value.format(outside=roots.outside)
    (roots.outputs / "film" / "linked.mp4").symlink_to(roots.outside / "secret.mp4")

    def answer():
        with pytest.raises(HTTPException) as error:
            DOORS[door](monkeypatch, value)
        return error.value.status_code, error.value.detail

    missing = answer()
    _file(roots.outside / "secret.mp4")
    assert answer() == missing


@pytest.mark.parametrize("value", [
    "/api/v1/file/..%2F..%2Foutside%2Fsecret.mp4?workspace=film",
    "/api/v1/uploads/..%2Foutside%2Fsecret.mp4",
    "/api/v1/file/secret.mp4?workspace=..%2F..%2Foutside",
])
@pytest.mark.parametrize("door", ["retake", "comic"])
def test_an_encoded_climb_in_a_media_url_is_refused(roots, monkeypatch, door, value):
    _file(roots.outside / "secret.mp4")
    with pytest.raises(HTTPException):
        DOORS[door](monkeypatch, value)


def test_a_name_with_a_folder_is_not_answered_by_another_folder(roots, monkeypatch):
    _file(roots.outputs / "elsewhere.mp4")
    _file(roots.outputs / "film" / "a.mp4")
    for value in ("nothere/elsewhere.mp4", "nothere/a.mp4"):
        with pytest.raises(HTTPException):
            DOORS["retake"](monkeypatch, value)


def test_a_deleted_mask_is_made_again_and_an_outside_one_is_refused(roots):
    from services.request_media import optional_source

    def workspace_dir(name):
        return str(roots.outputs if name in (None, "default") else roots.outputs / name)

    assert optional_source(str(roots.outputs / "film" / ".masks" / "gone.npy"), "film",
                           workspace_dir=workspace_dir, kinds=("mask",)) is None
    mask = _file(roots.outside / "mask.npy")
    with pytest.raises(HTTPException) as refused:
        optional_source(str(mask), "film", workspace_dir=workspace_dir, kinds=("mask",))
    assert refused.value.status_code == 400


@pytest.mark.parametrize("failure", ["unavailable", "no mask", "crash"])
def test_inpaint_segments_a_deleted_mask_again_and_leaves_no_sam_copy(roots, monkeypatch, failure):
    from services import inpaint_service

    source = _file(roots.uploads / "drop.mp4")
    _probe(monkeypatch, [])
    asked: list = []

    def segment_video(**kwargs):
        asked.append(Path(kwargs["video_path"]))
        assert asked[0].is_file()
        if failure == "crash":
            raise RuntimeError("out of memory")
        return {}

    monkeypatch.setattr(inpaint_service, "ensure_sam_running", lambda: failure != "unavailable")
    monkeypatch.setattr(inpaint_service, "segment_video", segment_video)
    monkeypatch.setattr(subprocess, "run", lambda command, **_k: Path(command[-1]).write_bytes(b"scaled"))
    monkeypatch.setitem(sys.modules, "decord", SimpleNamespace(VideoReader=_WideVideo))
    with pytest.raises(HTTPException) as error:
        asyncio.run(studio_edit_requests.inpaint_endpoint(_request({
            "video_path": str(source), "workspace": "film", "model_type": "m", "description": "d",
            "sam_target": "sky", "resolution": "640x360",
            "masks_path": str(roots.outputs / "film" / ".masks" / "gone.npy")})))
    assert error.value.status_code == (500 if failure == "no mask" else 503)
    assert bool(asked) == (failure != "unavailable")
    assert [path.name for path in roots.uploads.iterdir()] == ["drop.mp4"]


class _WideVideo:
    def __init__(self, _path):
        pass

    def __len__(self):
        return 8

    def __getitem__(self, _index):
        return SimpleNamespace(shape=(1080, 1920, 3))

    def get_avg_fps(self):
        return 8.0
