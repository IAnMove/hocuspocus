"""Contract checks without installing models or connecting to a provider."""

from contextlib import contextmanager
import io
import wave

import pytest

from services.ace_music_flash_handler import family_handler
from services import ace_music_flash as flash
from tests.test_studio_music_preparation import frozen_params, invoke


def test_flash_studio_to_local_service():
    definition = family_handler.query_model_def(flash.MODEL_ID, {})
    definition["architecture"] = flash.MODEL_ID
    params = frozen_params(model_type=flash.MODEL_ID, prompt="[Verse]\n¡Aquí voy!", lyrics_language="es")
    (native, _), _, _ = invoke(params, definition=definition)
    assert flash.song_request(native) == {
        "caption": "Warm acoustic pop", "lyrics": "[Verse]\n¡Aquí voy!", "duration": 20,
        "seed": 7, "steps": 8, "abc": False,
    }


@pytest.mark.parametrize("changes", [
    {"alt_prompt": " "}, {"prompt": "[Verse]"}, {"duration_seconds": 601},
    {"duration_seconds": 0}, {"num_inference_steps": 101}, {"guidance_scale": 2},
    {"prompt": "🎶" * 4096}, {"audio_guide": ["ref.wav"]}, {"activated_loras": ["x"]},
])
def test_bad_song_rejected_before_render(changes):
    params = {"prompt": "Vuela", "alt_prompt": "Pop", **changes}
    with pytest.raises(ValueError):
        flash.song_request(params)


def test_instrumental_and_unicode_boundary():
    song = flash.song_request({"prompt": "[Instrumental]", "alt_prompt": "🎶" * 4096, "seed": 0})
    assert song["lyrics"] == "" and song["seed"] == 0 and song["steps"] == 15


@pytest.mark.parametrize("lyrics", ["[Verse]\nVuela, vuela", "", "[Instrumental]"])
def test_instrumental_flag_wins_over_leftover_lyrics(lyrics):
    # Wizard and MCP set music_instrumental with whatever prompt the agent wrote.
    song = flash.song_request({"prompt": lyrics, "alt_prompt": "Bossa nova", "_music_instrumental": True})
    assert song["lyrics"] == "" and song["caption"] == "Bossa nova"


@pytest.mark.parametrize("lyrics", ["", "   ", "[Verse]\nVuela, vuela"])
def test_instrumental_command_reaches_the_service_without_lyrics(lyrics):
    # Whole server path of generation.music (MCP and HTTP): schema, preparation
    # with the lyrics-language guard, then the Flash request.
    definition = family_handler.query_model_def(flash.MODEL_ID, {})
    definition["architecture"] = flash.MODEL_ID
    params = frozen_params(model_type=flash.MODEL_ID, prompt=lyrics, _music_instrumental=True, lyrics_language="es")
    assert params["prompt"] == "[Instrumental]"
    (native, _), _, _ = invoke(params, definition=definition)
    song = flash.song_request(native)
    assert song["lyrics"] == "" and song["caption"] == "Warm acoustic pop"


def test_instrumental_flag_still_needs_a_style():
    with pytest.raises(ValueError):
        flash.song_request({"prompt": "", "alt_prompt": " ", "_music_instrumental": True})


def test_unrelated_or_warming_service_is_unavailable(monkeypatch):
    for service, readiness in (("elsewhere", "ready"), ("acemusic", "warming")):
        monkeypatch.setattr(flash, "_json", lambda *a, **k: {"service": service, "readiness": readiness})
        assert flash.ready_port() is None


def test_cancel_stops_only_owned_session(monkeypatch, tmp_path):
    paths = []
    def reply(port, path, *args, **kwargs):
        paths.append(path)
        return {"id": "test-1"}
    monkeypatch.setattr(flash, "ready_port", lambda: 1234)
    monkeypatch.setattr(flash, "_json", reply)
    assert flash.generate({"duration": 10}, tmp_path / "song.wav", lambda: bool(paths), None) is None
    assert paths == ["sessions", "sessions/test-1/stop"]
    assert not list(tmp_path.iterdir())


@pytest.mark.parametrize("rate", [24000, 48000])
def test_render_publishes_only_valid_stereo_wav(monkeypatch, tmp_path, rate):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as out:
        out.setparams((2, 2, rate, 0, "NONE", "NONE"))
        out.writeframes(bytes(48 * 4))
    @contextmanager
    def response(port, path, **kwargs):
        assert path == "sessions/song/wav"
        yield io.BytesIO(buf.getvalue())
    def reply(port, path, *args, **kwargs):
        if path == "sessions":
            return {"id": "song"}
        assert path == "sessions/song/events?since=0"
        return {"events": [{"seq": 1, "event": "audio", "end": 24000}], "status": "complete"}
    monkeypatch.setattr(flash, "ready_port", lambda: 1234)
    monkeypatch.setattr(flash, "_json", reply)
    monkeypatch.setattr(flash, "_response", response)
    progress = []
    dest = tmp_path / "song.wav"
    args = ({"duration": 1}, dest, lambda: False, progress.append)
    if rate == 48000:
        assert flash.generate(*args) == "song"
        assert progress == [50]
        assert dest.read_bytes() == buf.getvalue()
    else:
        with pytest.raises(RuntimeError, match="48 kHz"):
            flash.generate(*args)
        assert not list(tmp_path.iterdir())
