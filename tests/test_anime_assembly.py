"""Finished anime clips join on cel boundaries, even when AAC has partial frames."""
from __future__ import annotations

import json
from pathlib import Path
import shutil
import subprocess
import wave

import pytest

from scripts import assemble_anime as reel
from services.cel_composition import prepared

FFMPEG = shutil.which("ffmpeg") and shutil.which("ffprobe")


def _episode(root, frames=13, *, name="El tren", music=False):
    dest = root / "render"
    dest.mkdir(parents=True)
    doc = {"version": 1, "name": name, "width": 128, "height": 72, "fps": 24, "duration": frames / 24, "layers": []}
    if music:
        doc["audioTracks"] = [{"id": "bed", "filename": "bed.wav", "name": "Bed", "kind": "music",
                               "volume": .8, "startTime": 0}]
        with wave.open(str(dest / "bed.wav"), "wb") as stream:
            stream.setparams((1, 2, 24000, 0, "NONE", ""))
            stream.writeframes(b"\x00\x14" * (1000 * frames))
    rows = [{"start": .01, "end": .45, "text": "¿Mi tren? #1 & <2>"}]
    (root / "production.json").write_text(json.dumps({**prepared(doc), "timeline": rows}), encoding="utf-8")
    (dest / "clip.maestro-scene.json").write_text(json.dumps(doc), encoding="utf-8")
    return doc


def _video(root: Path, frames, color):
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", f"color={color}:size=128x72:rate=24",
                    "-frames:v", str(frames), "-c:v", "libx264", "-threads", "1",
                    str(root / "render/movie.mp4")], check=True)


def _frames(path):
    report = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(path), "-map", "0:v:0",
                                      "-threads", "1", "-f", "framemd5", "-"])
    return [s.rsplit(b",", 1)[-1] for s in report.splitlines() if not s.startswith(b"#")]


@pytest.mark.skipif(not FFMPEG, reason="ffmpeg and ffprobe needed")
def test_chapters_keep_every_frame_and_align_a_quieter_score_after_a_silent_clip(tmp_path, monkeypatch):
    a, b = tmp_path / "L'île #1", tmp_path / "Café; [2]"
    first = _episode(a, name="¡Otra vez! #1; =\\hola")
    second = _episode(b, 23, name="Cometa", music=True)
    _video(a, 13, "red")
    _video(b, 23, "blue")
    target = tmp_path / "season"

    def player(clips, path, *, captions):
        assert captions and [p for _, p in clips] == [a / "render", b / "render"]
        assert clips[1][0]["audioTracks"][0]["volume"] == pytest.approx(.8 * 10 ** (-6 / 20))
        path.write_text("<html></html>", encoding="utf-8")

    monkeypatch.setattr(reel, "write_player", player)
    reel.assemble([a, b], target, title="Final\n[CHAPTER]\nSTART=9", language="spa", music_db=-6, html=True, web=True)
    assert (target / "player.html").is_file()
    assert json.loads((b / "render/clip.maestro-scene.json").read_bytes()) == second
    names = {"player.html", "movie.mp4", "web.mp4", "dialogue.vtt", "chapters.json"}
    assert {p.name for p in target.iterdir()} == names
    movie = target / "movie.mp4"
    assert _frames(movie) == _frames(a / "render/movie.mp4") + _frames(b / "render/movie.mp4")
    web = target / "web.mp4"
    assert _frames(web) == _frames(movie)
    streams = {s["codec_type"]: s for s in reel._probe(web)["streams"]}
    assert "subtitle" not in streams and streams["audio"]["tags"]["language"] == "spa"
    probe = reel._probe(movie)
    assert [c["tags"]["title"] for c in probe["chapters"]] == [first["name"], second["name"]]
    assert float(probe["chapters"][1]["start_time"]) == pytest.approx(13 / 24, abs=.00051)
    assert json.loads((target / "chapters.json").read_bytes())["chapters"][1]["startFrame"] == 13
    streams = {s["codec_type"]: s for s in probe["streams"]}
    assert streams["audio"]["tags"]["language"] == streams["subtitle"]["tags"]["language"] == "spa"
    text = (target / "dialogue.vtt").read_text(encoding="utf-8")
    assert "00:00:00.552 --> 00:00:00.992" in text and text.count("#1 &amp; &lt;2&gt;") == 2
    raw = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(movie), "-map", "0:a", "-ac", "1",
                                   "-ar", "48000", "-f", "s16le", "-"])
    assert not any(raw[:22000 * 2]) and any(raw[29000 * 2:45000 * 2])


def test_a_mismatched_production_or_missing_render_does_not_publish(tmp_path):
    project, out = tmp_path / "chapter", tmp_path / "out"
    doc = _episode(project)
    with pytest.raises(ValueError, match="--mp4"):
        reel.assemble([project], out)
    doc["name"] = "Another scene"
    (project / "render/clip.maestro-scene.json").write_text(json.dumps(doc), encoding="utf-8")
    with pytest.raises(ValueError, match="disagree"):
        reel.assemble([project], out)
    assert not out.exists()


def test_never_overwrite_an_earlier_movie(tmp_path):
    dest = tmp_path / "movie.mp4"
    dest.write_bytes(b"earlier")
    with pytest.raises(FileExistsError):
        reel.assemble([tmp_path / "missing"], tmp_path)
    assert dest.read_bytes() == b"earlier"


@pytest.mark.parametrize("gain, tag", [(1, "spa"), (-37, "spa"), (float("nan"), "spa"), (0, "es"), (0, "eng\n")])
def test_bad_delivery_parameters_fail_before_reading_media(tmp_path, gain, tag):
    with pytest.raises(ValueError, match="music gain"):
        reel.assemble([tmp_path / "missing"], tmp_path / "out", music_db=gain, language=tag)


def test_refuse_size_changes_or_a_cue_outside_the_clip(tmp_path):
    first = reel.Clip(_episode(tmp_path / "a"), tmp_path, [{"start": 0, "end": .45, "text": "A"}], 13)
    second = reel.Clip({**first.scene, "width": 146}, tmp_path, first.lines, 13)
    with pytest.raises(ValueError, match="width"):
        reel._timeline([first, second], "A")
    first.lines[0]["end"] = .9
    with pytest.raises(ValueError, match="timing"):
        reel._timeline([first], "B")


@pytest.mark.parametrize("field,value", [("nb_frames", "11"), ("codec_name", "hevc"), ("width", 99),
                                         ("duration", ".6"), ("start_time", ".02"), ("avg_frame_rate", "30/1")])
def test_refuse_a_different_cut_or_video_format(tmp_path, field, value):
    clip = {"codec_type": "video", "codec_name": "h264", "nb_frames": "13", "width": 128, "height": 72,
            "avg_frame_rate": "24/1", "duration": ".541667", "start_time": "0"}
    clip[field] = value
    with pytest.raises(ValueError):
        reel._check_video({"streams": [clip]}, 13, _episode(tmp_path), tmp_path / "wrong.mp4")
