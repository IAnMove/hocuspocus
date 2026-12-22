"""A lost graphics context is rendered again with lighter settings, and never published as a black video."""
from __future__ import annotations

from pathlib import Path
import subprocess
import time

import pytest

from services import world3d_export as export
from services.task_manager import TaskRegistry
from services.world3d_render_attempts import CONTEXT_LOST_MARKER, RenderContextLost, attempt_plans, render_with_fallback

PAGE_GUARD = Path(__file__).resolve().parents[1] / "ui/src/features/scene3d/contextGuard.ts"
FINAL = {"samples": 4, "supersample": 1.5, "subframes": 4, "count": 2}


def _document(duration=0.5):
    return {"version": 1, "units": "meters", "up": "y", "width": 64, "height": 64, "fps": 30, "duration": duration,
            "templateId": "two-shot", "camera": {"family": "establishment", "eye": [0, 1.6, 4.2], "look": [0, 1, 0], "fov": 50},
            "light": {"kind": "directional", "direction": [-0.35, -1, -0.25], "intensity": 1.15, "color": "#fff4e5"},
            "slots": [{"id": "subject_1", "slot": "subject_1", "position": [0, 0, 0], "rotationY": 0, "scale": 1,
                       "sourceUrl": "", "media": "model3d", "clip": None}]}


def _painter(seen, *, lose=0, colour=None):
    def paint(snapshot, staging, progress, cancelled):
        seen.append((snapshot["plan"].get("samples", 0), snapshot["plan"].get("supersample", 1)))
        folder = Path(staging) / "frames"
        folder.mkdir(parents=True, exist_ok=True)
        frames = []
        for index in range(snapshot["plan"]["count"]):
            path = folder / f"frame_{index + 1:06d}.png"
            export.write_png(path, 64, 64, colour or (index * 12 % 200 + 40, 90, 160))
            frames.append(path)
            if len(seen) <= lose:
                raise RenderContextLost("lost")
        return frames
    return paint


def _run(tmp_path, painter, **options):
    folder = lambda name: str((tmp_path / name).mkdir(parents=True, exist_ok=True) or tmp_path / name)  # noqa: E731
    service = export.World3DExportService(workspace_dir=folder, renderer=painter, uploads_dir=lambda: str(tmp_path),
                                          registry_for=lambda name: TaskRegistry(folder(name), interrupt_stale=False))
    service.submit({"version": 1, "operation": export.OPERATION, "intent_id": "try-1",
                    "input": {"workspace": "shots", "document": _document(), "refs": [], **options}})
    while (view := service.receipt("shots", "try-1"))["task"]["status"] not in {"completed", "failed", "cancelled"}:
        time.sleep(0.02)
    return view, sorted(path.name for path in (tmp_path / "shots").glob("*.mp4"))


def test_the_page_and_the_server_share_the_marker():
    assert f"'{CONTEXT_LOST_MARKER}'" in PAGE_GUARD.read_text(encoding="utf-8")


def test_each_attempt_asks_for_less_and_keeps_the_motion_blur():
    assert [(plan["samples"], plan["supersample"]) for plan in attempt_plans(FINAL)] == [(4, 1.5), (2, 1.5), (0, 1)]
    assert all(plan["subframes"] == 4 for plan in attempt_plans(FINAL))
    assert attempt_plans({"count": 2}) == [{"count": 2}, {"count": 2}]


def test_a_lost_attempt_leaves_no_frames_behind(tmp_path):
    def render(snapshot):
        (tmp_path / "frames").mkdir(exist_ok=True)
        if snapshot["plan"]["samples"] == 4:
            (tmp_path / "frames" / "frame_000009.png").write_bytes(b"black")
            raise RenderContextLost("lost")
        assert not list((tmp_path / "frames").iterdir())
        return ["good"]

    frames, report = render_with_fallback({"plan": dict(FINAL)}, tmp_path, render)
    assert frames == ["good"]
    assert report == {"attempts": 2, "samples": 2, "supersample": 1.5, "reduced": True, "reason": "context_lost"}


def test_the_export_recovers_and_says_so_on_the_receipt(tmp_path):
    seen = []
    view, files = _run(tmp_path, _painter(seen, lose=1), quality="final")
    assert view["task"]["status"] == "completed" and len(files) == 1
    assert seen == [(4, 1.5), (2, 1.5)]
    assert view["receipt"]["render"]["reduced"] is True


def test_nothing_is_published_when_every_attempt_loses_the_context(tmp_path):
    seen = []
    view, files = _run(tmp_path, _painter(seen, lose=99), quality="final")
    assert view["task"]["status"] == "failed" and files == [] and len(seen) == 3
    assert "graphics context" in view["task"]["message"]


def test_the_log_of_the_browser_is_read_for_the_marker(tmp_path, monkeypatch):
    class Finished:
        returncode = 1

    def launch(command, stdout, **_options):
        stdout.write(f"Error: {CONTEXT_LOST_MARKER}: at 0.033 s\n" + "stack line\n" * 400)
        return Finished()

    monkeypatch.setattr(export.subprocess, "Popen", launch)
    monkeypatch.setattr(export, "_wait_owned_browser", lambda *args, **kwargs: None)
    with pytest.raises(RenderContextLost):
        export.run_owned_browser({"plan": {}}, tmp_path, lambda: False, app_url="http://127.0.0.1:1", module=tmp_path)


@pytest.mark.skipif(not export.shutil.which("ffmpeg"), reason="needs ffmpeg")
def test_a_black_export_is_flagged_without_being_asked(tmp_path):
    view, files = _run(tmp_path, _painter([], colour=(0, 0, 0)))
    assert view["task"]["status"] == "completed" and len(files) == 1
    assert view["receipt"]["qa"]["verdict"] == "fail"
    assert "CHECK IT: black picture at 0 s" in view["task"]["message"]


@pytest.mark.skipif(not export.shutil.which("ffmpeg"), reason="needs ffmpeg")
def test_a_montage_names_the_black_clip_and_ignores_its_cuts(tmp_path):
    from services.export_review import review_montage_export, review_summary
    target = tmp_path / "final.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc=s=64x64:r=30:d=1", "-f", "lavfi", "-i", "color=black:s=64x64:r=30:d=1",
                    "-filter_complex", "[0][1]concat=n=2", str(target)], check=True)
    clips = [{"name": "Street", "trimStart": 0, "trimEnd": 1}, {"name": "Door", "trimStart": 0, "trimEnd": 1}]
    report = review_montage_export(target, clips, 30)
    assert [(item["code"], item["slot"]) for item in report["warnings"] if item["code"] == "black"][0][0] == "black"
    assert "camera_jump" not in {item["code"] for item in report["warnings"]}
    assert "black picture at 1 s" in review_summary(report)
