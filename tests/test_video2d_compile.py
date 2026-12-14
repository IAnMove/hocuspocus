"""MCP envelopes for template compile, text templates, and lyrics import."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

from services.video2d_compile import CompileError, command_catalog, execute, spawn_bridge

ROOT = Path(__file__).resolve().parents[1]
TSX = ROOT / "ui" / "node_modules" / "tsx" / "dist" / "cli.mjs"
ASSETS = {"subject_1": "/api/v1/file/hero.png", "background": "/api/v1/file/plate.png"}


def _compile(template_id="cinema-establishing", *, full=False, **extra):
    payload = {"templateId": template_id, "assets": ASSETS, **extra}
    if full:
        payload["full"] = True
    return {"version": 1, "operation": "scenes.template.compile", "input": payload}


def test_catalog_lists_compile_operations_without_mutation():
    published = command_catalog()
    assert [item["name"] for item in published] == [
        "scenes.anime.direct",
        "scenes.cels.compose",
        "scenes.template.compile",
        "scenes.text.template",
        "scenes.lyrics.import",
    ]
    assert all(item["mutation"] is False and item["inputSchema"]["properties"]["version"]["const"] == 1 for item in published)


def test_production_can_read_schema_and_register_commands_without_scene_validation():
    # Repeat the lightweight production browser's imports in a clean interpreter.
    program = """
import sys
sys.modules["jsonschema"] = None
from services.scene2d_schema import document_schema
from services.scene_cels import validate_cels
from services.video2d_compile import command_catalog
assert document_schema() and command_catalog()
validate_cels([{"type": "camera"}])
"""
    subprocess.run([sys.executable, "-c", program], check=True, cwd=ROOT / "app", timeout=30)


def test_unknown_template_is_rejected_before_node_starts(monkeypatch):
    def explode(payload):
        raise AssertionError(payload)

    monkeypatch.setattr("services.video2d_compile.spawn_bridge", explode)
    with pytest.raises(CompileError) as caught:
        execute(_compile("not-a-template"))
    assert caught.value.code == "template_unknown"
    assert str(caught.value).startswith("template_unknown:")


def test_missing_required_slot_is_rejected_before_node_starts(monkeypatch):
    monkeypatch.setattr("services.video2d_compile.spawn_bridge", lambda payload: pytest.fail(str(payload)))
    with pytest.raises(CompileError) as caught:
        execute({"version": 1, "operation": "scenes.template.compile", "input": {
            "templateId": "cinema-establishing",
            "assets": {"subject_1": "/api/v1/file/hero.png"},
        }})
    assert caught.value.code == "template_missing_slot"


def test_unknown_text_template_and_bad_lyrics_format_do_not_spawn(monkeypatch):
    monkeypatch.setattr("services.video2d_compile.spawn_bridge", lambda payload: pytest.fail(str(payload)))
    with pytest.raises(CompileError) as unknown:
        execute({"version": 1, "operation": "scenes.text.template", "input": {"templateId": "not-a-title"}})
    assert unknown.value.code == "text_template_unknown"
    with pytest.raises(CompileError) as lyrics:
        execute({"version": 1, "operation": "scenes.lyrics.import", "input": {"format": "vtt", "text": "1\n00:00:01,000 --> 00:00:02,000\nHi"}})
    assert lyrics.value.code == "lyrics_bad_format"


def test_compile_envelope_returns_the_document_and_does_not_save(monkeypatch):
    seen = {}

    def fake_bridge(payload):
        seen["payload"] = payload
        return {"ok": True, "result": {"document": {"version": 1, "name": "kept", "layers": [{"id": "plate"}]}, "warnings": [], "saved": True}}

    monkeypatch.setattr("services.video2d_compile.spawn_bridge", fake_bridge)
    result = execute(_compile())
    assert seen["payload"]["input"]["templateId"] == "cinema-establishing"
    assert "full" not in seen["payload"]["input"]
    assert result["status"] == "completed"
    assert result["result"]["layerIds"] == ["plate"]
    assert "document" not in result["result"]
    full = execute(_compile(full=True))
    assert set(full["result"]) == {"document", "warnings"}
    assert full["result"]["document"]["layers"][0]["id"] == "plate"


@pytest.mark.parametrize(
    ("command", "code"),
    [
        ({"version": 1, "input": {"templateId": "cinema-establishing"}}, "compile_bad_envelope"),
        ({"version": 2, "operation": "scenes.template.compile", "input": {"templateId": "cinema-establishing"}}, "compile_bad_envelope"),
        ({"version": 1, "operation": "scenes.template.compile", "input": {"assets": ASSETS}}, "compile_bad_envelope"),
    ],
)
def test_bad_envelopes_use_a_stable_code(command, code, monkeypatch):
    monkeypatch.setattr("services.video2d_compile.spawn_bridge", lambda payload: pytest.fail(str(payload)))
    with pytest.raises(CompileError) as caught:
        execute(command)
    assert caught.value.code == code


@pytest.mark.skipif(not TSX.is_file(), reason="ui node_modules is not installed")
def test_compile_calls_the_typescript_builders():
    result = execute(_compile(full=True))
    assert result["result"]["document"]["name"] == "Plano de establecimiento", "an approved card is no longer named a candidate"
    assert [layer["id"] for layer in result["result"]["document"]["layers"]] == ["background", "subject_1", "camera", "atmosphere-dust"]


@pytest.mark.skipif(not TSX.is_file(), reason="ui node_modules is not installed")
def test_bridge_template_errors_keep_their_message():
    """The compiler's messages come from the UI catalogs; the Node bridge must start them."""
    bridged = spawn_bridge({
        "operation": "scenes.template.compile", "input": {"templateId": "cinema-establishing", "assets": {}},
    })
    assert bridged["ok"] is False
    assert bridged["code"] == "template_missing_slot"
    assert bridged["message"] == "Required slot subject_1 is missing."


def test_example_urls_are_durable_and_reach_the_bridge(monkeypatch):
    seen = {}

    def fake_bridge(payload):
        seen["payload"] = payload
        return {"ok": True, "result": {"document": {"version": 1, "layers": []}, "warnings": []}}

    monkeypatch.setattr("services.video2d_compile.spawn_bridge", fake_bridge)
    examples = {"hero": "/examples/hero.png", "plate": "/examples/plate.png"}
    renamed = {"subject_1": "/examples/hero.png", "background": "/examples/plate.png"}
    execute(_compile("documentary-history", assets=examples))
    assert seen["payload"]["input"]["assets"] == renamed
    execute(_compile("cinema-establishing", assets=examples))
    assert seen["payload"]["input"]["assets"] == renamed


def test_video2d_candidate_forwards_catalog_duration_and_keeps_assets(monkeypatch):
    seen = {}

    def fake_bridge(payload):
        seen["payload"] = payload
        return {"ok": True, "result": {"document": {"version": 1, "layers": []}, "warnings": []}}

    monkeypatch.setattr("services.video2d_compile.spawn_bridge", fake_bridge)
    execute(_compile("documentary-history"))
    assert seen["payload"]["input"]["duration"] == 6
    assert seen["payload"]["input"]["controls"]["duration"] == 6
    assert seen["payload"]["input"]["controls"]["caption"] == "The harbour keeps the light"
    assert seen["payload"]["input"]["assets"] == ASSETS


@pytest.mark.skipif(not TSX.is_file(), reason="ui node_modules is not installed")
def test_video2d_candidate_compile_keeps_slot_images():
    result = execute(_compile("documentary-history", full=True))
    layers = {layer["id"]: layer for layer in result["result"]["document"]["layers"]}
    assert result["result"]["document"]["duration"] == 6
    assert layers["subject_1"]["source"] == ASSETS["subject_1"]
    assert layers["background"]["source"] == ASSETS["background"]
    assert layers["background"]["type"] == "image"
    assert layers["atmosphere-dust"]["type"] == "effect"


def test_compile_bridge_holds_the_cpu_lane(monkeypatch):
    from services import resource_scheduler

    seen = {}

    def fake_run(*_args, **_kwargs):
        lane = resource_scheduler.cpu_lane("video2d-compile")
        state = resource_scheduler.coordinator._state[lane.key]
        seen["active"] = state["active"]
        return SimpleNamespace(returncode=0, stdout='{"ok": true, "result": {"texts": []}}\n', stderr="")

    monkeypatch.setattr("services.video2d_compile.subprocess.run", fake_run)
    assert spawn_bridge({"operation": "scenes.text.template", "input": {}})["ok"] is True
    assert seen["active"] == 1


def _anime(**changes):
    data = {
        "layers": [
            {"preset": "cel-sky", "cel": {"palette": "dawn"}},
            {"preset": "cel-pilot", "id": "lead", "cel": {"beats": [
                {"time": 0, "action": "walk"}, {"time": 1.5, "action": "listen", "lookX": .7}]}},
            {"preset": "cel-rain", "showFrom": 1, "hideAt": 3},
        ],
        "shots": [{"move": "wide", "start": 0}, {"start": 2, "move": "push", "target": "lead"}],
        "lines": [{"actor": "lead", "id": "hola", "filename": "hello.wav", "startTime": 2, "driver": "phonetic",
                   "cues": [{"start": .01, "end": .1, "value": "A"}, {"start": .1, "end": .31, "value": "D"}]}],
        "duration": 4, "width": 720, "height": 1280, **changes,
    }
    return {"version": 1, "operation": "scenes.cels.compose", "input": data}


@pytest.mark.skipif(not TSX.is_file(), reason="ui node_modules is not installed")
def test_compose_produces_an_editable_portrait_scene_using_the_same_voice_and_camera_contracts(tmp_path):
    from services.mcp_profiles import SERIES_TOOLS
    from services.scene2d_export import media_refs, validated_document
    from services.scene2d_validate import normalize_document
    from services.video2d_compile import command_handlers

    assert {"scenes.cels.compose", "scenes.video2d.validate"} <= SERIES_TOOLS
    assert "scenes.cels.compose" in command_handlers()
    short = execute(_anime())["result"]
    assert "document" not in short and short["layerIds"] == ["cel-sky", "lead", "cel-rain", "cel-camera"]
    assert short["size"] == {"width": 720, "height": 1280}
    doc = execute(_anime(full=True))["result"]["document"]
    assert doc["generationPolicy"] == "provided_only" and doc["fps"] == 24
    assert all(not layer["source"] for layer in doc["layers"])
    assert [r["filename"] for r in media_refs(validated_document(doc), "test")] == ["hello.wav"]
    checked = normalize_document(doc, workspace="test", workspace_dir=lambda _: str(tmp_path), uploads_dir=lambda: str(tmp_path))
    assert checked["errors"] == []
    sky, lead, rain, camera = doc["layers"]
    assert sky["cel"]["palette"] == "dawn"
    assert lead["transform"]["scale"] < .8
    assert lead["cel"]["beats"][1]["action"] == "listen"
    assert [c["viseme"] for c in lead["cel"]["speech"][0]["cues"]] == ["M", "A"]
    assert doc["audioTracks"][0]["startTime"] == 2
    assert [k["opacity"] for k in rain["animation"]["keyframes"]] == [0, 1, 0, 0]
    assert camera["animation"]["keyframes"][1]["curve"] == "hold"
    assert camera["animation"]["keyframes"][-1]["scale"] > 1
    assert not list(tmp_path.iterdir())


@pytest.mark.parametrize("changes", [
    {"layers": [{"preset": "missing"}]},
    {"layers": [{"preset": "cel-sky", "cel": {"hair": "bob"}}]},
    {"layers": [{"preset": "cel-courier", "cel": {"path": "M0 0"}}]},
    {"layers": [{"preset": "cel-rain", "cel": {"intensity": float("inf")}}]},
    {"lines": [{"actor": "lead", "filename": "../voice.wav", "startTime": 0, "cues": [{"start": 0, "end": 1, "value": "A"}]}]},
    {"lines": [{"actor": "lead", "filename": "voice.mp4", "startTime": 0, "cues": [{"start": 0, "end": 1, "value": "A"}]}]},
    {"shots": [{"move": "invented-motion", "start": 0}]},
])
def test_bad_anime_input_never_runs_the_typescript_bridge(changes, monkeypatch):
    monkeypatch.setattr("services.video2d_compile.spawn_bridge", lambda payload: pytest.fail(str(payload)))
    with pytest.raises(CompileError) as caught:
        execute(_anime(**changes))
    assert caught.value.code == "invalid_cel"


@pytest.mark.skipif(not TSX.is_file(), reason="ui node_modules is not installed")
def test_cel_composition_reports_a_missing_speaker():
    with pytest.raises(CompileError) as caught:
        execute(_anime(layers=[{"preset": "cel-sky"}]))
    assert caught.value.code == "invalid_cel"


@pytest.mark.skipif(not TSX.is_file(), reason="ui node_modules is not installed")
def test_automatic_dialogue_measures_only_uncued_takes_and_preserves_a_manual_correction(tmp_path, monkeypatch):
    from services import speech_file_commands as speech

    clip = tmp_path / "hola.wav"
    clip.write_bytes(b"fixture")
    read = []

    def measure(window, source, *, whole_clip):
        assert whole_clip
        read.append((window.dialogue, window.language, source))
        return {"mouthCues": [{"start": .01, "end": .18, "value": "F"}], "duration": 1.75, "recognizer": "phonetic",
                "fallbackReason": "phoneme_not_installed"}

    monkeypatch.setattr(speech, "analyze_source", measure)
    line = {"actor": "lead", "filename": clip.name, "startTime": 1, "text": "Tú", "language": "es"}
    manual = {"actor": "lead", "filename": "other.wav", "startTime": 2,
              "cues": [{"start": 0, "end": .13, "viseme": "F", "manual": True}]}
    request = _anime(full=True, lines=[line, manual, {**line, "startTime": 3}], workspace="series")
    result = execute(request, workspace_dir=lambda name: str(tmp_path))["result"]
    first, second, repeat = result["document"]["layers"][1]["cel"]["speech"]
    assert first["trackId"] != repeat["trackId"] and first["cues"] == repeat["cues"]
    assert read == [("Tú", "es", clip)]
    assert first["driver"] == "phonetic" and first["cues"] == [{"start": .01, "end": .18, "viseme": "U"}]
    assert second["cues"] == manual["cues"] and second["driver"] == "manual"
    assert result["warnings"] == [{"code": "phoneme_not_installed", "line": i, "recognizer": "phonetic"} for i in [0, 2]]
    assert list(tmp_path.iterdir()) == [clip] and "cues" not in line
    # Dialogue direction uses the full audio duration, including silence after the last vowel.
    takes = [{k: v for k, v in line.items() if k != "startTime"}] * 2
    auto = _anime(full=True, lines=takes, workspace="series", direction="dialogue", overShoulder=True)
    for key in ("shots", "duration"):
        del auto["input"][key]
    doc = execute(auto, workspace_dir=lambda name: str(tmp_path))["result"]["document"]
    a, b = [track["startTime"] for track in doc["audioTracks"]]
    assert b > a + 1.75 and doc["duration"] >= b + 1.75
    assert len(read) == 2  # once per request, never cached across workspace changes
    with pytest.raises(CompileError):
        execute(_anime(lines=takes, workspace="series"), workspace_dir=lambda name: str(tmp_path))
    assert len(read) == 2


@pytest.mark.parametrize("changes", [{}, {"workspace": "unavailable"}, {"workspace": "../other"}])
def test_raw_dialogue_requires_a_readable_workspace_voice(changes, tmp_path, monkeypatch):
    monkeypatch.setattr("services.video2d_compile.spawn_bridge", lambda _: pytest.fail("unexpected bridge"))
    line = {"actor": "lead", "filename": "unknown.wav", "startTime": 1, "language": "es"}
    with pytest.raises(CompileError) as caught:
        execute(_anime(lines=[line], **changes), workspace_dir=lambda _: str(tmp_path))
    assert caught.value.code == "invalid_cel"


@pytest.mark.skipif(not TSX.is_file(), reason="ui node_modules is not installed")
def test_terminal_example_compiles_without_audio_or_media_and_never_overwrites_a_project(tmp_path):
    import json
    from scripts.compose_cels import audio_files, preview_times, produce

    example = ROOT / "docs" / "development" / "procedural-video" / "rooftop.direction.json"
    folder = tmp_path / "original"
    produce(example, folder)
    doc = json.loads((folder / "clip.maestro-scene.json").read_text(encoding="utf-8"))
    times = preview_times(json.loads(example.read_text(encoding="utf-8")), doc["duration"])
    assert len(times) == 7 and all(0 <= time < 12 for time in times)
    assert len(doc["layers"]) == 15
    assert {layer["type"] for layer in doc["layers"]} == {"camera", "cel"}
    assert not any(layer["source"] for layer in doc["layers"])
    assert not doc.get("audioTracks")
    with pytest.raises(FileExistsError):
        produce(example, folder)
    take = tmp_path / "voice.wav"
    take.write_bytes(b"fixture")
    doc["audioTracks"] = [{"filename": take.name}]
    assert audio_files(doc, tmp_path) == {take.name: take}
    for name in ("../voice.wav", r"other\voice.wav", "file:voice.wav", "missing.wav", example.name):
        doc["audioTracks"] = [{"filename": name}]
        with pytest.raises(ValueError):
            audio_files(doc, tmp_path)


def test_portable_scene_keeps_only_the_matched_voice_and_explicit_captions():
    import json
    from services.cel_player import playback_document

    take = {"filename": "private.wav", "id": "secret", "kind": "speech", "volume": 1, "prompt": "Buenos días"}
    voice = {"trackId": "secret", "filename": "private.wav", "cues": [{"start": 0, "end": 1, "viseme": "A"}]}
    actor = {"kind": "actor", "speech": [voice, {**voice, "filename": "old.wav"}], "cues": voice["cues"]}
    scene = {"audioTracks": [take], "layers": [{"cel": actor, "thumbnail": "private", "animation": {"events": ["private"]}}],
             "narrative": {"prompt": "private"}, "copilotAudit": ["private"],
             "lyrics": {"source": {"file": "private.lrc"}, "lines": [{"id": "line"}]}}
    public = playback_document(scene)
    assert public["lyrics"] == {"lines": [{"id": "line"}]}
    assert not any(key in json.dumps(public, ensure_ascii=False) for key in ("private", "secret", "Buenos", "old.wav"))
    assert playback_document(scene, captions=True)["audioTracks"][0]["prompt"] == "Buenos días"
    track, = public["audioTracks"]
    spoken, = public["layers"][0]["cel"]["speech"]
    assert (spoken["trackId"], spoken["filename"]) == (track["id"], track["filename"])
    assert voice["filename"] == "private.wav" and len(actor["speech"]) == 2
    take["filename"] = "new.wav"
    silent = playback_document(scene)["layers"][0]["cel"]
    assert not silent["speech"] and "cues" not in silent


def test_portable_titles_and_lyrics_use_only_their_own_vendored_fonts():
    from services.cel_player import _fonts

    plain = {"scene": {"texts": [{"font": "mono"}, {}], "lyrics": {"lines": []}}}
    assert _fonts([plain]) == ("", "")
    title = {"scene": {"texts": [{"font": "serif"}, {"font": "../../private.woff2"}]}}
    song = {"scene": {"lyrics": {"style": {"font": "marker"}}}}
    css, credits = _fonts([plain, title, song, title])
    assert css.count("data:font/woff2;base64,") == 3
    assert not any(token in css for token in ("private", "/fonts/", "Hocus Display"))
    assert css.count("Hocus Serif") == 2 and css.count("Hocus Marker") == 1
    assert "SIL OPEN FONT LICENSE" in credits and "Apache License" in credits
    assert "Claus Eggers Sørensen" in credits and "Font Diner" in credits


@pytest.mark.skipif(not TSX.is_file(), reason="ui node_modules is not installed")
def test_offline_player_uses_inert_data_one_hashed_script_and_no_video(tmp_path):
    import base64
    import hashlib
    import json
    import re
    from scripts.compose_cels import produce

    example = ROOT / "docs" / "development" / "procedural-video" / "carriage.direction.json"
    scene = tmp_path / "short.json"
    title = "Estación </script><script>window.injected = true</script> ##PLAYER##"
    scene.write_text(json.dumps({"name": title, "version": 1, "duration": 2, "layers": []}), encoding="utf-8")
    output = tmp_path / "release"
    with pytest.raises(ValueError, match="require --html"):
        produce(scene, output, episodes=[example])
    produce(scene, output, html=True, episodes=[example])
    page = (output / "player.html").read_text(encoding="utf-8")
    data, player = re.findall(r"<script[^>]*>(.*?)</script>", page, re.S)
    first, second = json.loads(data)
    assert first["scene"]["name"] == title and not first["audio"] and not second["audio"]
    assert any(layer.get("cel", {}).get("kind") == "carriage" for layer in second["scene"]["layers"])
    digest = base64.b64encode(hashlib.sha256(player.encode("utf-8")).digest()).decode("ascii")
    assert f"script-src 'sha256-{digest}'" in page and "default-src 'none'" in page
    assert "data:video/" not in page and "<video" not in page and "three.js" not in player
    assert "font-src data:" in page and "##FACES##" not in page and "@font-face" not in page
    assert {path.name for path in output.iterdir()} == {"player.html", "clip.maestro-scene.json"}
