"""Keep a silent camera edit through dubbing without relaxing the locked-cut rule."""
from __future__ import annotations

import json
import shutil
import wave
from copy import deepcopy
from pathlib import Path

import pytest
from services import anime_script, anime_voice

from scripts.anime import media, rehearsal
from scripts.direct_anime import direct, parser

NODE = Path(__file__).parents[1] / "ui/node_modules/tsx/dist/cli.mjs"
STORY = {"title": "En el muelle", "lines": [
    {"who": "A", "text": "¿Qué llevas?"},
    {"who": "B", "text": "Un regalo para la abuela.", "beat": "quiet"},
]}


def _camera(revision, edits):
    return {"revision": revision, "style": "calm", "scenery": "none", "overrides": edits}


def _read(path):
    return json.loads(path.read_bytes())


@pytest.mark.parametrize("flags", [
    [], ["--voices", "cpu", "--art", "gpu"], ["--voices", "cpu", "--motion", "2", "left"],
    ["--voices", "cpu", "--after-pause", "regalo"], ["--voices", "cpu", "--reflected-light"],
    ["--voices", "cpu", "--llm", "http://127.0.0.1:8080/v1", "--model", "local"],
])
def test_transfer_cannot_change_script_or_render_new_paintings(tmp_path, flags):
    out = tmp_path / "out"
    args = parser().parse_args(["source.json", "--rehearsal-camera", "missing.json", "--out", str(out), *flags])
    with pytest.raises(ValueError, match="rehearsal-camera|reflected-light"):
        direct(args)
    assert not out.exists()


def test_never_transfer_to_a_different_script_cast_or_cut(monkeypatch, tmp_path):
    with pytest.raises(ValueError, match="silent"):
        rehearsal.approve({"assets": {"takes": ["rec.wav"]}}, tmp_path)
    shot = {"shot": 1, "line": 1, "set": "roof", "stage": 1, "angle": "close", "view": "front",
            "actors": ["A"], "startFrame": 0, "reason": "note", "motion": "push"}
    board = {"revision": "a" * 64, "frames": 56, "shots": [shot]}
    notes = _camera(board["revision"], [{"line": 1, "motion": "push"}])
    approval = rehearsal.Approval(board, [("A", "Sol")], notes)
    target = {**board, "revision": "b" * 64, "frames": 64}
    spoken = {"mode": "recorded", "timeline": [{"who": "A", "text": "Sol"}], "director": target}
    monkeypatch.setattr(rehearsal, "_compile", lambda *_: spoken)
    result, report = approval.transfer({}, tmp_path)
    assert result == {"director": {k: v for k, v in notes.items() if k != "revision"}}
    assert report["fromFrames"] == 56 and report["toFrames"] == 64
    for patch in ({"actors": ["B"]}, {"stage": 2}, {"angle": "two"}, {"line": 2}, {"view": "back"}):
        target["shots"] = [{**shot, **patch}]
        with pytest.raises(ValueError, match="shot list changed"):
            approval.transfer({}, tmp_path)
    target["shots"] = [shot]
    spoken["timeline"][0]["text"] = "Mar"
    with pytest.raises(ValueError, match="dialogue"):
        approval.transfer({}, tmp_path)


def _cached_dub(spec, folder):
    (folder / "media").mkdir(parents=True)
    for job in anime_script.plan(spec)["media"]:
        if job["command"]["operation"] != "generation.speech":
            continue
        path = folder / "media" / media.filename(job)
        with wave.open(str(path), "wb") as stream:
            stream.setparams((1, 2, 16000, 0, "NONE", ""))
            stream.writeframes(b"\x00\x14" * 15360)
        media.seal(path)


@pytest.mark.skipif(not NODE.is_file() or not shutil.which("ffmpeg") or not shutil.which("ffprobe"),
                    reason="needs UI and local audio tools")
def test_approved_rehearsal_binds_shot_notes_to_the_new_revision_after_dubbing(tmp_path, monkeypatch):
    spec = {"story": deepcopy(STORY), "director": {}}
    visible = rehearsal._compile(spec, tmp_path)["director"]
    files = tmp_path / "camera.json"
    files.write_text(json.dumps(_camera(visible["revision"], [
        {"shot": 1, "motion": "right"}, {"line": 2, "motion": "hold"}])), encoding="utf-8")
    script, source, out = tmp_path / "script.json", tmp_path / "cache", tmp_path / "spoken"
    _cached_dub(spec, source)
    monkeypatch.setattr(anime_voice, "installed_analyzer", lambda: anime_voice.energy)
    monkeypatch.setattr(media, "_worker", lambda *_: pytest.fail("No generator expected"))
    argv = [str(script), "--rehearsal-camera", str(files), "--voices", "cached", "--reuse", str(source), "--out"]
    script.write_text(json.dumps({"story": {**STORY, "title": "Otro día"}}), encoding="utf-8")
    bad = tmp_path / "stale"
    with pytest.raises(ValueError, match="Stale"):
        direct(parser().parse_args([*argv, str(bad)]))
    assert not (bad / "media").exists()
    script.write_text(json.dumps(spec), encoding="utf-8")
    log = direct(parser().parse_args([*argv, str(out)]))
    saved = _read(out / "recorded.json")
    transfer = _read(out / "camera-transfer.json")
    assert transfer["fromRevision"] == visible["revision"] != transfer["toRevision"]
    assert transfer["toRevision"] == saved["director"]["revision"] == log["director"]["revision"]
    assert transfer["fromFrames"] != transfer["toFrames"] == log["director"]["frames"]
    assert [s["motion"] for s in transfer["shots"]] == ["right", "hold"]
    assert [s["motion"] for s in log["director"]["shots"] if s["reason"] == "note"] == ["right", "hold"]
    assert saved["story"] == spec["story"] and _read(script) == spec
