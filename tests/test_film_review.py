"""Review local pictures without moving native edits or taking cues from untrusted dialogue."""
from __future__ import annotations

import hashlib
import json
import shutil
import subprocess

import pytest

from scripts.film_review import detection, probe, timeline
from scripts.review_video import review


@pytest.mark.parametrize(("a", "b", "result"), [(3, 4, [3]), (5, 7, [5, 6]), (0, 3, [0, 1, 2]), (7, 120, [7, 63, 119])])
def test_short_inserts_do_not_steal_a_frame(a, b, result):
    assert timeline.samples(a, b) == result


def test_a_near_match_cannot_take_an_exact_cut_and_a_flash_keeps_its_candidate():
    assert detection.compare([8, 9, 20, 32], [9, 19, 62]) == {
        "exact": 1, "adjacent": [[20, 19]], "missing": [8, 32], "extra": [62],
    }
    frames = [{"time": i / 24, "YAVG": 214 if i == 16 else 20, "YDIF": 194 if i in (16, 17) else 0,
               "scene_score": 1 if i in (16, 17) else 0} for i in range(48)]
    cuts = detection.candidates(frames, 2)
    assert cuts == [16]
    assert detection.light_returns(frames, cuts) == [{"frame": 16, "returnFrame": 17, "lumaChange": 194}]
    assert cuts == [16]


def test_crossing_voice_and_half_open_edges_keep_the_default_report_private():
    speech = [{"who": "A", "text": "No publicar", "start": .5, "end": 1.5},
              {"who": "B", "text": "Después", "start": 2, "end": 3}]
    lines = timeline.dialogue(speech, 1, 2, False)
    assert lines == [{"line": 1, "who": "A", "startsEarlier": True, "endsLater": False}]
    assert timeline.dialogue(speech, 0, 1, True)[0]["words"] == "No publicar"


def test_reject_ambiguous_frames_and_untrusted_locations(tmp_path):
    with pytest.raises(ValueError, match="order"):
        probe._parse_metadata("frame:1 pts:0 pts_time:0")
    with pytest.raises(ValueError):
        timeline.inputs(tmp_path / "https://example.net/stream.mp4")
    with pytest.raises(FileExistsError):
        review(tmp_path / "ignored.mp4", tmp_path)


def test_timeline_provenance_clock_and_hold_contract():
    doc = {"version": 1, "fps": 2, "duration": 2,
           "layers": [{"type": "camera", "z": 2,
                       "animation": {"duration": 2, "keyframes": [
                           {"time": 0, "curve": "hold"}, {"time": 1, "curve": "linear"}]}}]}
    frames = [{"time": i / 2} for i in range(4)]
    assert timeline.camera_cuts(doc, {"fps": 2}, frames) == [2]
    with pytest.raises(ValueError, match="clocks"):
        timeline.camera_cuts(doc, {"fps": 2}, frames[1:])
    with pytest.raises(ValueError, match="different edit"):
        timeline.anchors(doc, {"sha256": "0" * 64}, {"fps": 2}, frames)
    doc["layers"][0]["animation"]["speed"] = 2
    with pytest.raises(ValueError, match="Retimed"):
        timeline.camera_cuts(doc, {"fps": 2}, frames)


@pytest.mark.skipif(not all(map(shutil.which, ("ffmpeg", "ffprobe"))), reason="requires FFmpeg and ffprobe")
def test_movie_and_project_round_trip_without_guessing_dialogue_or_embedding_markup(tmp_path):
    folder = tmp_path / "film"
    folder.mkdir()
    target = folder / "movie.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=black:s=128x72:r=24:d=2",
                    "-vf", "drawbox=enable='gte(n,24)':color=white:t=fill", "-threads", "1",
                    "-c:v", "mpeg4", str(target)], check=True)
    by_eye = review(target, tmp_path / "guess", strips=False, detector="ffmpeg")
    assert by_eye["source"] == "estimated"
    assert by_eye["media"]["frames"] == 48
    assert [s["startFrame"] for s in by_eye["shots"]] == [0, 24]
    assert all(not s["voices"] and "move" not in s and "strip" not in s for s in by_eye["shots"])
    doc = {"version": 1, "fps": 24, "duration": 2,
           "layers": [{"type": "camera", "z": 1, "animation": {"duration": 2, "keyframes": [
               {"time": i / 24, "curve": "hold"} for i in (0, 1, 3, 24, 48)]}}]}
    digest = hashlib.sha256(json.dumps(doc, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    suspicious = "<script>alert(1)</script>"
    notes = {"sha256": digest, "cuts": [{"start": i / 24} for i in (0, 1, 3, 24)],
             "timeline": [{"who": "B", "start": .5, "end": 1.5, "text": suspicious}]}
    (folder / "clip.maestro-scene.json").write_text(json.dumps(doc))
    (folder / "production.json").write_text(json.dumps(notes))
    out = tmp_path / "review"
    info = review(folder, out, include_text=True, detector="ffmpeg", language="es")
    assert json.loads((out / "report.json").read_bytes()) == info
    body = (out / "index.html").read_text(encoding="utf-8")
    assert suspicious not in body and "&lt;script&gt;" in body
    assert info["source"] == "camera" and len(info["shots"]) == 4
    assert info["detection"]["ffmpeg"]["comparison"]["missing"] == [1, 3]
    assert [s["samples"] for s in info["shots"][:2]] == [[0], [1, 2]]
    assert all((out / s["strip"]).read_bytes().startswith(b"\xff\xd8") for s in info["shots"])
    assert info["shots"][2]["voices"][0]["endsLater"]
    assert info["shots"][3]["voices"][0]["startsEarlier"]
    assert info["shots"][3]["issues"] == [{"code": "uniform", "frame": 24, "frames": 24}]
    notes["cuts"][1]["start"] = 1
    (folder / "production.json").write_text(json.dumps(notes))
    with pytest.raises(ValueError, match="do not match"):
        review(folder, tmp_path / "unsafe")
    assert not (tmp_path / "unsafe").exists()


def test_a_local_picture_change_does_not_promote_itself_to_a_cut():
    frames = [{"YDIF": 1.5, "scene_score": .01, "time": i / 24} for i in range(40)]
    frames[14].update(YDIF=11, scene_score=.11)
    assert detection.candidates(frames, 40 / 24) == []
    assert detection.local_peaks(frames) == [14]
    frames[12].update(YDIF=7)
    assert detection.local_peaks(frames) == []


def test_face_checks_need_native_shots_and_are_distinct_from_optical_evidence(monkeypatch):
    from scripts.film_review import coverage

    with pytest.raises(ValueError, match="native"):
        coverage.inspect(None, {"shots": []})
    doc = {"fps": 24, "width": 1080, "height": 1920}
    shot = {"shot": 1, "startFrame": 0, "endFrame": 54, "stage": 1, "angle": "close", "issues": []}
    info = {"shots": [shot]}
    row = {"landmarks": 162, "checkedFrames": 54, "issues": [
        {"actor": "A", "frame": 12, "endFrame": 20, "peakPercent": 72}]}
    monkeypatch.setattr(coverage, "_validated", lambda d: d)
    monkeypatch.setattr(coverage.subprocess, "run",
                        lambda *_, **_kw: subprocess.CompletedProcess("node", 0, stdout=json.dumps([row])))
    coverage.inspect(doc, info)
    assert shot["issues"] == [{"code": "face_cover", **row["issues"][0]}]
    assert shot["foreground"] == {"landmarks": 162, "checkedFrames": 54}
    row["checkedFrames"] = 53
    with pytest.raises(ValueError, match="sync"):
        coverage.inspect(doc, info)
