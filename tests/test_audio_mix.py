"""One mixer under every rendered scene: the same limiter for Video 2D and Video 3D, files anywhere in the workspace."""
import struct
from pathlib import Path

import pytest

from services import audio_mix
from services.audio_mix import AUDIO_FILTER_TAIL, _usable_tracks, mix_audio_tracks, mux_wav_audio, track_source
from services.effect_duck import _curve, effect_control


def test_tracks_may_live_in_a_subfolder_but_never_outside_the_workspace(tmp_path):
    (tmp_path / "music").mkdir()
    (tmp_path / "music" / "theme.wav").write_bytes(b"x")
    assert track_source(tmp_path, "music/theme.wav") == (tmp_path / "music" / "theme.wav").resolve()
    assert track_source(tmp_path, "music\\theme.wav") == (tmp_path / "music" / "theme.wav").resolve()
    for outside in ("../theme.wav", "music/../../theme.wav", "/etc/passwd", "", None):
        assert track_source(tmp_path, outside) is None
    usable = _usable_tracks([{"filename": "music/theme.wav", "startTime": 1, "volume": 0.4, "kind": "music"},
                             {"filename": "missing.wav", "startTime": 0}], tmp_path, 10.0)
    assert usable == [((tmp_path / "music" / "theme.wav").resolve(), 1.0, 0.4, "music")]


def test_both_mixers_end_in_the_same_limiter(tmp_path, monkeypatch):
    commands = []

    def fake_run(command, **_kwargs):
        commands.append(command)
        Path(command[-1]).write_bytes(b"mp4")
        return type("R", (), {"returncode": 0, "stderr": ""})()

    monkeypatch.setattr(audio_mix.subprocess, "run", fake_run)
    video, wav = tmp_path / "v.mp4", tmp_path / "fx.wav"
    video.write_bytes(b"v"); wav.write_bytes(b"w")
    (tmp_path / "theme.wav").write_bytes(b"t")
    mux_wav_audio(video, wav, 3.0)
    mix_audio_tracks(video, [{"filename": "theme.wav", "startTime": 0, "volume": 0.5, "kind": "music"}], tmp_path, 3.0)
    filters = [command[command.index("-filter_complex") + 1] for command in commands]
    assert len(filters) == 2 and all(AUDIO_FILTER_TAIL in chain for chain in filters)
    assert "alimiter=limit=0.97" in AUDIO_FILTER_TAIL
    for chain in filters:
        assert chain.index("alimiter") < chain.index("apad"), "limit, then pad to length"


def test_a_failed_mix_names_its_label(tmp_path, monkeypatch):
    monkeypatch.setattr(audio_mix.subprocess, "run", lambda *a, **k: type("R", (), {"returncode": 1, "stderr": "boom"})())
    with pytest.raises(RuntimeError, match="World3D audio mix failed: boom"):
        mux_wav_audio(tmp_path / "v.mp4", tmp_path / "w.wav", 1.0, label="World3D audio mix")


def test_effects_keep_their_level_away_from_dialogue_and_dip_before_a_word():
    def frame(index):
        voice = -25 if 50 <= index < 70 else "-inf"
        channels = (voice, "-inf", "-inf", -16)
        return f"frame:{index}\n" + "".join(f"lavfi.astats.{i}.{field}={value}\n"
                                             for i, value in enumerate(channels, 1) for field in ("Peak_level", "RMS_level"))

    gain = struct.unpack("<3000f", _curve("".join(frame(i) for i in range(150)), 12))
    assert gain[0] == gain[-1] == 1
    assert gain[900] < 0.05
    assert gain[1100] == pytest.approx(10 ** ((-25 - 12 + 16) / 20))
    assert gain[1700] < gain[1850] < gain[2100]


def test_no_effect_analysis_when_no_audible_pair_or_opted_out(tmp_path):
    speech = (tmp_path / "speech.wav", 0.0, 1.0, "speech")
    effect = (tmp_path / "effect.wav", 0.0, 1.0, "sfx")
    assert effect_control([speech], 2, None) is None
    assert effect_control([effect], 2, None) is None
    assert effect_control([speech, effect], 2, 0) is None


def test_short_first_voice_leaves_the_mix_clock_running_through_the_last_effect(tmp_path, monkeypatch):
    observed = []

    def capture(command, **kwargs):
        assert kwargs["input"] == b"gain"
        observed.append(command[command.index("-filter_complex") + 1])
        Path(command[-1]).touch()
        return type("R", (), {"returncode": 0})()

    target, fx = tmp_path / "sound.m4a", tmp_path / "fx.wav"
    fx.touch()
    (tmp_path / "line.wav").touch()
    monkeypatch.setattr(audio_mix, "effect_control", lambda *_args: b"gain")
    monkeypatch.setattr(audio_mix.subprocess, "run", capture)
    assert audio_mix.mix_audio_only(target, [], tmp_path, 8) is None
    tracks = [{"filename": "line.wav", "kind": "speech", "startTime": .32}]
    assert audio_mix.mix_audio_only(target, tracks, tmp_path, 8, extras=[fx]) == target
    mix_audio_tracks(tmp_path / "silent.mp4", tracks, tmp_path, 8, extras=[fx])
    for offset, graph in enumerate(observed):
        assert f"[{offset + 2}:a]aresample=48000,pan=" in graph
        assert f"[a{offset + 1}]apad=whole_len=386048[clocked]" in graph
        assert "[clocked][ducked]amix=" in graph and graph.endswith("atrim=0:8.0000[mix]")
    assert len(observed) == 2
