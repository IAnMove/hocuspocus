"""A comic transition that renders for minutes holds no lock and overwrites nothing."""
from __future__ import annotations

import json
import threading
import time

import pytest
from fastapi import HTTPException
from tests.test_scene3d_comic import (
    _FakeExport, _call, _clear_exporter, _montage_call, _movie, _panels, _save_montage,  # noqa: F401
)

from services import world3d_template_commands as commands
from services.comic_boundary_frames import discard_boundary_frames
from services.montage_documents import MontageError, MontageStore
from services.scene3d_comic import _LiveExporter, bind_comic_exporter
from services.scene3d_comic_cutout import bind_comic_cutout, cutout_panel
from services.world3d_scenes import World3DSceneError


class _SlowExport(_FakeExport):
    """Blocks in the first clip until the test lets it go."""

    def __init__(self, during=None):
        self.started, self.release = threading.Event(), threading.Event()
        self.calls, self.during = 0, during

    def export_clip(self, workspace, document, output_name):
        self.calls += 1
        if self.calls == 1:
            self.started.set()
            if self.during:
                self.during()
            assert self.release.wait(30)
        return super().export_clip(workspace, document, output_name)


def _in_thread(function, *args, **kwargs):
    box: dict = {}

    def run():
        try:
            box["reply"] = function(*args, **kwargs)
        except Exception as error:  # reported by the test thread
            box["error"] = error

    thread = threading.Thread(target=run, daemon=True)
    thread.start()
    return thread, box


def test_other_scene_commands_run_while_the_clips_render(tmp_path):
    export = _SlowExport()
    bind_comic_exporter(export)
    thread, box = _in_thread(_call, tmp_path, _panels(tmp_path), export=True, paper=False)
    assert export.started.wait(30)
    free: list = []

    def take():
        free.append(commands._LOCK.acquire(timeout=5))
        if free[0]:
            commands._LOCK.release()

    other = threading.Thread(target=take)
    other.start()
    other.join(10)
    export.release.set()
    thread.join(30)
    assert free == [True]
    assert box["reply"]["status"] == "completed"


def test_the_same_intent_sent_twice_renders_once(tmp_path):
    export = _SlowExport()
    bind_comic_exporter(export)
    panels = _panels(tmp_path)
    first, one = _in_thread(_call, tmp_path, panels, export=True, paper=False)
    assert export.started.wait(30)
    second, two = _in_thread(_call, tmp_path, panels, export=True, paper=False)
    export.release.set()
    first.join(30)
    second.join(30)
    assert export.calls == 2  # exit and enter, once
    assert two["reply"]["replayed"] is True
    assert two["reply"]["result"] == one["reply"]["result"]
    with pytest.raises(HTTPException) as conflict:
        _call(tmp_path, panels, export=False, paper=False)
    assert conflict.value.status_code == 409


def test_a_montage_saved_during_the_render_is_kept_and_the_result_goes_to_a_copy(tmp_path):
    _movie(tmp_path)
    clip = {"source": "clip.mp4", "transition": "none"}
    _save_montage(tmp_path, "cuts.montage.json", [
        {"id": "a", "name": "A", "trimStart": 0, "trimEnd": 2, **clip},
        {"id": "b", "name": "B", "trimStart": 2, "trimEnd": 4, **clip},
    ])
    store = MontageStore(lambda workspace: str(tmp_path / workspace))
    path = tmp_path / "studio" / "cuts.montage.json"

    def edit():
        document = json.loads(path.read_text())
        document["clips"][0]["name"] = "edited meanwhile"
        store.save("studio", document, file=path.name, expected_revision=document["revision"])

    export = _SlowExport(during=edit)
    export.release.set()
    bind_comic_exporter(export)
    reply = _montage_call(tmp_path, path.name, 0, mode="insert")
    montage = reply["result"]["montage"]
    assert montage["conflict"] is True and montage["file"] != path.name
    assert json.loads(path.read_text())["clips"][0]["name"] == "edited meanwhile"
    assert len(json.loads(path.read_text())["clips"]) == 2
    assert len(json.loads((tmp_path / "studio" / montage["file"]).read_text())["clips"]) == 4


def test_cancelling_the_export_task_ends_the_wait_and_submits_nothing_more():
    """Activity cancels the export row; the comic wait ends there."""
    class Service:
        submitted = 0

        def submit(self, _command):
            self.submitted += 1

        def receipt(self, _workspace, _intent):
            return {"task": {"status": "cancelled"}}

    service = Service()
    with pytest.raises(World3DSceneError, match="cancelled"):
        _LiveExporter(service).export_clip("studio", {}, "comic-x-exit")
    assert service.submitted == 1


def test_a_save_landing_between_the_check_and_the_write_still_keeps_the_result(tmp_path, monkeypatch):
    _movie(tmp_path)
    clip = {"source": "clip.mp4", "transition": "none"}
    _save_montage(tmp_path, "cuts.montage.json", [
        {"id": "a", "name": "A", "trimStart": 0, "trimEnd": 2, **clip},
        {"id": "b", "name": "B", "trimStart": 2, "trimEnd": 4, **clip},
    ])
    real = MontageStore.save

    def save(self, workspace, document, **kwargs):
        if kwargs.get("expected_revision") is not None:
            raise MontageError("changed", status=409, code="revision_conflict")
        return real(self, workspace, document, **kwargs)

    monkeypatch.setattr(MontageStore, "save", save)
    export = _FakeExport()
    bind_comic_exporter(export)
    montage = _montage_call(tmp_path, "cuts.montage.json", 0, mode="insert")["result"]["montage"]
    assert montage["conflict"] is True and montage["file"] != "cuts.montage.json"
    assert len(json.loads((tmp_path / "studio" / montage["file"]).read_text())["clips"]) == 4


def _two_cuts(tmp_path):
    _movie(tmp_path)
    clip = {"source": "clip.mp4", "transition": "none"}
    _save_montage(tmp_path, "cuts.montage.json", [
        {"id": "a", "name": "A", "trimStart": 0, "trimEnd": 2, **clip},
        {"id": "b", "name": "B", "trimStart": 2, "trimEnd": 4, **clip},
    ])


@pytest.mark.parametrize("fails", [False, True])
def test_a_transition_leaves_no_boundary_frames(tmp_path, fails):
    _two_cuts(tmp_path)

    class Export(_FakeExport):
        def export_clip(self, workspace, document, output_name):
            if fails:
                raise World3DSceneError("export_failed", "no", 500)
            return super().export_clip(workspace, document, output_name)

    bind_comic_exporter(Export())
    mine = tmp_path / "studio" / "comic-boundary-old-0.png"
    mine.write_bytes(b"another call's frame")
    if fails:
        with pytest.raises(HTTPException):
            _montage_call(tmp_path, "cuts.montage.json", 0, mode="insert")
    else:
        _montage_call(tmp_path, "cuts.montage.json", 0, mode="insert")
    assert list((tmp_path / "studio").glob("comic-boundary-*")) == [mine]


def test_a_boundary_frame_that_a_saved_document_names_is_kept(tmp_path):
    named, loose = tmp_path / "comic-boundary-a-0.png", tmp_path / "comic-boundary-a-1.png"
    named.write_bytes(b"1")
    loose.write_bytes(b"2")
    (tmp_path / "kept.scene.json").write_text(json.dumps({"url": f"/api/v1/file/{named.name}?workspace=w"}))
    discard_boundary_frames(tmp_path, [str(named), str(loose)])
    assert named.exists() and not loose.exists()


def test_two_stores_cannot_both_save_over_the_same_revision(tmp_path, monkeypatch):
    _two_cuts(tmp_path)
    folder = lambda workspace: str(tmp_path / workspace)  # noqa: E731
    document = MontageStore(folder).get("studio", "cuts.montage.json")["montage"]
    real = MontageStore._read

    def slow(self, path):
        found = real(self, path)
        time.sleep(0.2)
        return found

    monkeypatch.setattr(MontageStore, "_read", slow)
    runs = [_in_thread(MontageStore(folder).save, "studio", document, file="cuts.montage.json",
                       expected_revision=document["revision"]) for _ in range(2)]
    for thread, _box in runs:
        thread.join(30)
    errors = [box["error"] for _thread, box in runs if "error" in box]
    assert [error.code for error in errors] == ["revision_conflict"]
    assert not list((tmp_path / "studio").glob("*.tmp"))


def test_two_cutouts_never_run_the_matte_at_once(tmp_path):
    inside, seen = threading.Semaphore(1), []

    def produce(_source, _dest):
        alone = inside.acquire(blocking=False)
        seen.append(alone)
        time.sleep(0.2)
        if alone:
            inside.release()

    bind_comic_cutout(produce)
    try:
        runs = [_in_thread(cutout_panel, tmp_path / "a.png", tmp_path / f"{n}.png", "studio", str) for n in range(2)]
        for thread, _box in runs:
            thread.join(30)
    finally:
        bind_comic_cutout(None)
    assert seen == [True, True]
