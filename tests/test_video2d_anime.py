"""What a small writer needs to send, and what the Studio receives back."""
from __future__ import annotations

from copy import deepcopy
from pathlib import Path
import shutil
import wave

import pytest

from services.video2d_compile import CompileError, command_catalog, execute

NODE = Path(__file__).parents[1] / "ui/node_modules/tsx/dist/cli.mjs"
requires_node = pytest.mark.skipif(not NODE.is_file(), reason="needs UI dependencies")
STORY = {
    "title": "La última sesión",
    "place": "A projection booth with tall windows",
    "detail": "A yellow sun hand-painted on one frame of film",
    "light": "night",
    "weather": "rain",
    "lines": [
        {"who": "A", "text": "¿Apago ya?", "beat": "ask"},
        {"who": "B", "text": "Espera al final.", "beat": "quiet", "shot": "reaction"},
        {"who": "A", "text": "¡El sol de papá!", "beat": "wonder", "shot": "detail"},
        {"who": "A", "text": "Pásame el pincel.", "beat": "resolve"},
    ],
}


def command(**values):
    return {"version": 1, "operation": "scenes.anime.direct",
            "input": {"story": deepcopy(STORY), "workspace": "cine", "full": True, **values}}


def test_read_only_surface_and_small_story():
    from services.mcp_profiles import SERIES_TOOLS
    from services.video2d_compile import command_handlers
    from routers.video2d_catalog import TEMPLATE_COMMANDS
    from jsonschema import Draft202012Validator

    op = "scenes.anime.direct"
    assert op in command_handlers() and op in SERIES_TOOLS and op in TEMPLATE_COMMANDS
    entry = next(i for i in command_catalog() if i["name"] == op)
    assert not entry["mutation"]
    Draft202012Validator(entry["inputSchema"]).validate({
        "version": 1, "input": {"story": {"title": "Luz", "lines": [{"who": "A", "text": "¡Hola!"}]}}
    })


@requires_node
@pytest.mark.parametrize(("key", "lines", "images"), [("anime-august", 15, 0), ("anime-sky", 9, 2)])
def test_catalogue_scripts_rehearse_and_remain_editable(key, lines, images):
    from services.anime_script import plan
    from services.video2d_catalogs import query_catalog

    script = query_catalog({"kind": "cels", "id": key})["result"]["entry"]["script"]
    assert not ({"workspace", "assets"} & set(script))
    assert plan({"story": key}) == plan(script)
    edited = plan({"story": key, "workspace": "studio", "seed": 909})
    assert edited["seed"] == 909 and edited["workspace"] == "studio"
    edited["story"]["lines"][0]["text"] = "Prueba"
    assert plan({"story": key})["story"] == script["story"]
    result = execute(command(story=key, full=False))["result"]
    assert result["mode"] == "rehearsal"
    assert (result["lineCount"], result["images"], result["voices"]) == (lines, images, lines)


@pytest.mark.parametrize("data", [
    {"story": "unknown"}, {"story": "anime-sky", "assets": {"detail": "../outside.png"}},
    {"story": "anime-august", "seed": -2},
])
def test_example_names_do_not_bypass_the_script_contract(data):
    from services.anime_script import plan

    with pytest.raises(ValueError):
        plan(data)


@requires_node
def test_story_directs_a_silent_editable_rehearsal_before_running_any_model(tmp_path):
    from services.scene2d_export import validated_document, media_refs
    from services.studio_image_spec import freeze_studio_image_spec
    from services.studio_speech_spec import freeze_studio_speech_spec

    original = command()
    result = execute(original, workspace_dir=lambda name: str(tmp_path))["result"]
    assert original == command() and list(tmp_path.iterdir()) == []
    assert result["state"] == "prepared" and len(result["sha256"]) == 64
    doc = validated_document(result["document"])
    assert not media_refs(doc, "cine") and doc["generationPolicy"] == "provided_only"
    assert len(result["timeline"]) == 4 and result["mode"] == "rehearsal"
    assert [t["text"] for t in doc["texts"]] == [line["text"] for line in STORY["lines"]]
    assert len(next(l for l in doc["layers"] if l["id"] == "A")["cel"]["cues"]) > 4
    assert len(next(l for l in doc["layers"] if l["type"] == "camera")["animation"]["keyframes"]) > 3
    assert len(result["media"]) == 6
    for job in result["media"]:
        req = job["command"]
        assert req["input"]["workspace"] == "cine"
        params = req["input"]["params"]
        if req["operation"] == "generation.speech":
            freeze_studio_speech_spec(req)
            assert params["model_type"] == "qwen3_tts_customvoice"
            assert params["model_mode"] in {"vivian", "ryan"}
        else:
            freeze_studio_image_spec(req)
            assert params["model_type"] == "qwen_image_21_turbo"
            assert params["num_inference_steps"] == 8
    short = execute(command(full=False))["result"]
    assert "document" not in short and "media" not in short
    assert short["lineCount"] == 4 and short["images"] == 2 and short["voices"] == 4


@requires_node
def test_held_eyes_follow_the_speaker_without_replacing_audio_or_a_cut(tmp_path):
    from services.scene2d_export import validated_document

    original = command()
    original["input"]["story"]["lines"][0]["shot"] = "profile"
    modified = deepcopy(original)
    modified["input"]["story"]["lines"][0]["eyelids"] = 1
    base = execute(original, workspace_dir=lambda name: str(tmp_path))["result"]
    result = execute(modified, workspace_dir=lambda name: str(tmp_path))["result"]
    assert result["media"] == base["media"] and result["cuts"] == base["cuts"]
    assert result["timeline"][0]["eyelids"] == 1
    doc = validated_document(result["document"])
    actors = {layer["id"]: layer["cel"] for layer in doc["layers"] if layer["type"] == "cel"}
    first = result["timeline"][0]
    lids = [(b["time"], b["eyelids"]) for b in actors["A"]["beats"] if "eyelids" in b]
    assert [level for _, level in lids] == [1, 0]
    assert lids[0][0] < first["start"] and lids[1][0] == pytest.approx(first["end"], abs=1 / 48)
    assert all("eyelids" not in b for b in actors["B"]["beats"])


def test_adjacent_lines_can_keep_the_eyes_closed_until_the_last_sound():
    from services.anime_acting import performance

    rows = [{"who": "A", "start": 1, "end": 2, "eyelids": 1, "beat": "quiet"},
            {"who": "A", "start": 2.125, "end": 5, "eyelids": 1, "beat": "quiet"},
            {"who": "A", "start": 6, "end": 9, "eyelids": .4, "beat": "quiet"}]
    beats = performance("A", rows, [{"start": 3, "view": "profile"}])
    lids = [(b["time"], b["eyelids"]) for b in beats if "eyelids" in b]
    assert lids == [(.75, 1), (1.875, 1), (5, 0), (5.75, .4), (9, 0)]
    assert next(b for b in beats if b["time"] == 3)["view"] == "profile"


@pytest.mark.parametrize("bad", [
    {"url": "https://example.org"},
    {"eyelids": 1.1}, {"eyelids": -.01}, {"eyelids": True},
    {"who": "C"}, {"text": " "}, {"text": "/etc/sample.wav"}, {"text": "dos\nlíneas"},
    {"text": "final\n"}, {"text": "final\u2028"}, {"text": "a\\b"},
    {"text": "README.md"}, {"text": ".env"}, {"text": "D:file.txt"},
    {"shot": "orbit"}, {"beat": "maybe"}, {"duration": 12}, {"text": "a" * 181},
])
def test_writer_cannot_request_operations_or_files_or_own_the_clock(bad):
    msg = command()
    msg["input"]["story"]["lines"][0].update(bad)
    with pytest.raises(CompileError, match=r"lines\[0\]"):
        execute(msg)


def test_one_pickup_keeps_the_other_voice_and_image_receipts():
    from services.anime_script import plan

    original = command()["input"]
    modified = deepcopy(original)
    modified["story"]["lines"][2]["text"] = "Dame el pincel."
    first, second = [plan({k: v for k, v in data.items() if k != "full"}) for data in (original, modified)]
    def ids(job):
        return {row["key"]: row["command"]["intent_id"] for row in job["media"]}
    assert [k for k, v in ids(first).items() if ids(second)[k] != v] == ["voice-03"]
    assert all(c["command"]["input"]["params"]["seed"] >= 0 for c in first["media"])


@pytest.mark.parametrize("extra", [
    {"opening": "skip"},
    {"effects": [{"kind": "whale", "line": 1, "elapsed": -.01}]},
    {"effects": [{"kind": "echo", "line": 1, "elapsed": 601}]},
    {"effects": [{"kind": "signal", "line": 6}]},
    {"effects": [{"kind": "signal", "line": 1, "stroke": [{"x": 0, "y": 0}] * 2}]},
    {"effects": [{"kind": "brush", "line": 1, "stroke": [{"x": 5, "y": 0}] * 2}]},
    {"changes": [{"set": "coast", "line": 5}]},
    {"changes": [{"set": "coast", "line": 3}, {"set": "roof", "line": 3}]},
])
def test_invalid_cue_is_rejected_before_rendering(extra):
    with pytest.raises(CompileError):
        execute(command(story={**STORY, **extra}))


def test_locations_share_the_cast_but_request_only_the_paintings_in_use():
    from services.anime_script import plan

    changed = {"line": 3, "set": "carriage", "place": "An old town", "detail": "A ticket"}
    story = {**STORY, "changes": [changed]}
    story["lines"] = [{**r, "shot": "two"} for r in story["lines"]]
    spec = {"story": story}
    assert [r["key"] for r in plan(spec)["media"]] == [
        "background", "background2", "voice-01", "voice-02", "voice-03", "voice-04"]
    story["ending"] = "detail"
    assert plan(spec)["media"][2]["key"] == "detail2"
    with pytest.raises(ValueError, match="outside"):
        plan({**spec, "artTakes": {"detail3": 2}})


def _voice(path):
    with wave.open(str(path), "wb") as stream:
        stream.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
        stream.writeframes(bytes(8000) + b"\x00\x40\x00\xc0" * 4000 + bytes(8000))


@requires_node
@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="audio conversion needs ffmpeg")
def test_measured_composition_has_one_camera_and_retimes_voice_effect_and_final_insert(tmp_path, monkeypatch):
    from PIL import Image
    from services import anime_voice
    from services.scene2d_export import validated_document

    monkeypatch.setattr(anime_voice, "installed_analyzer", lambda: anime_voice.energy)
    _voice(tmp_path / "line.wav")
    Image.new("RGB", (78, 42), "#121060").save(tmp_path / "sky.png")
    msg = command(assets={"takes": ["line.wav"] * 4, "detail2": "sky.png"})
    story = msg["input"]["story"]
    story["lines"][2].update(shot="two")
    story["lines"][-1].update(pause=4)
    stroke = [{"x": -.5, "y": .5}, {"x": .5, "y": -.4, "pressure": .1}]
    story.update(ending="detail", changes=[{"line": 3, "set": "coast"}],
                 effects=[{"kind": "brush", "line": 4.0, "when": "end", "offset": .25, "stroke": stroke}])
    output = execute(msg, workspace_dir=lambda name: str(tmp_path))["result"]
    doc = validated_document(output["document"])
    assert output["mode"] == "recorded" and not doc.get("texts")
    assert all(w["code"] == "using_audio_energy" for w in output["warnings"])
    assert len(doc["audioTracks"]) == len(output["timeline"]) == 4
    assert len([l for l in doc["layers"] if l["type"] == "camera"]) == 1
    layers = {l["id"]: l for l in doc["layers"]}
    assert "s2-cel-pier" in layers and "s2-art-detail" in layers and output["cuts"][-1]["insert"]
    line = output["timeline"][-1]
    assert line["end"] - line["start"] == pytest.approx(1, abs=.02)
    assert doc["audioTracks"][-1]["startTime"] == pytest.approx(line["start"])
    last = layers["s2-A"]["cel"]["speech"][-1]
    assert last["driver"] == "energy" and last["trackId"] == doc["audioTracks"][-1]["id"]
    assert [r["viseme"] for r in last["cues"]][0] == "rest" and any(r["viseme"] == "A" for r in last["cues"])
    brush = layers["s2-anime-effect-0"]
    assert brush["cel"]["stroke"] == stroke and -brush["cel"]["shift"] == pytest.approx(line["end"] + .25, abs=1/24)
    assert layers["A"]["animation"]["end"]["opacity"] == 0
    assert layers["s2-A"]["animation"]["start"]["opacity"] == 0
    for layer in layers.values():
        keys = layer["animation"]["keyframes"]
        times = [k["time"] for k in keys]
        assert times == sorted(set(times)) and len({k["id"] for k in keys}) == len(keys)


@requires_node
def test_sky_view_keeps_the_floor_and_the_first_reveal_then_restores_the_original_blocking(tmp_path):
    from PIL import Image
    from services.scene2d_export import validated_document

    Image.new("RGB", (192, 108), "orange").save(tmp_path / "roof.png")
    request = command(assets={"background": "roof.png"}, set="roof")
    story = request["input"]["story"]
    story["lines"][1]["shot"] = "sky"
    story["effects"] = [{"kind": "whale", "line": 2, "period": 16}]
    output = execute(request, workspace_dir=lambda _: str(tmp_path))["result"]
    layers = {l["id"]: l for l in validated_document(output["document"])["layers"]}
    assert layers["art-background"]["z"] < layers["anime-effect-0"]["z"] < layers["A"]["z"]
    sky = next(cut for cut in output["cuts"] if cut.get("sky"))
    assert sky["view"] == "back" and sky["move"] == "wide"
    for who in ("A", "B"):
        keys = layers[who]["animation"]["keyframes"]
        start, normal, distant, restored = keys[:4]
        assert start["opacity"] == 0 and normal["opacity"] == 1
        assert distant["time"] == sky["start"] and distant["scale"] < normal["scale"]
        assert restored["scale"] == normal["scale"]
        assert distant["y"] + 47*distant["scale"] == pytest.approx(normal["y"] + 47*normal["scale"])


@requires_node
def test_continue_opens_in_the_air_and_carries_phase_from_the_first_frame(tmp_path):
    from PIL import Image
    from services.scene2d_export import validated_document

    Image.new("RGB", (192, 108), "orange").save(tmp_path / "roof.png")
    request = command(assets={"background": "roof.png"}, set="roof")
    story = request["input"]["story"]
    story.update(opening="continue", effects=[
        {"kind": "whale", "line": 2, "when": "scene", "period": 16, "elapsed": 8},
        {"kind": "echo", "line": 2, "when": "start", "elapsed": .75},
    ])
    story["lines"][0]["shot"] = "sky"
    output = execute(request, workspace_dir=lambda _: str(tmp_path))["result"]
    layers = {l["id"]: l for l in validated_document(output["document"])["layers"]}
    first = output["cuts"][0]
    assert first["start"] == 0 and first["sky"] and first["view"] == "back"
    for who in ("A", "B"):
        actor = layers[who]
        keys = actor["animation"]["keyframes"]
        assert keys[0]["opacity"] == 1 and keys[0]["scale"] < keys[1]["scale"]
        assert actor["cel"]["beats"][0]["view"] == "back"
        assert actor["animation"]["start"]["scale"] == actor["transform"]["scale"] == keys[0]["scale"]
    assert layers["anime-effect-0"]["cel"]["shift"] == 8
    second = output["timeline"][1]["start"]
    assert layers["anime-effect-1"]["cel"]["shift"] + second == pytest.approx(.75)


@requires_node
def test_continue_can_open_directly_on_the_prop():
    from services.scene2d_export import validated_document

    request = command()
    story = request["input"]["story"]
    story.update(opening="continue", prop="radio")
    story["lines"][0]["shot"] = "detail"
    output = execute(request)["result"]
    layers = validated_document(output["document"])["layers"]
    detail = next(layer for layer in layers if layer["id"] == "art-detail")
    first = detail["animation"]["keyframes"][0]
    assert first["time"] == 0 and first["opacity"] == 1
    assert detail["transform"] == detail["animation"]["start"]
    assert all(detail["transform"][key] == first[key] for key in ("scale", "opacity"))


def test_opening_is_local_to_each_set_and_keeps_an_entrance_in_frame():
    from services.anime_acting import cameras, timeline
    from services.anime_locations import locations
    from services.anime_script import plan

    change = {"line": 3, "set": "roof", "place": "The roof at dawn"}
    story = deepcopy(STORY)
    story["changes"] = [change]
    for line in story["lines"]:
        line["shot"] = "close"
    media = plan({"story": story})["media"]
    story["opening"] = "continue"
    spec = plan({"story": story})
    assert media == spec["media"]

    def opening_moves():
        return [cameras(part, *timeline(part, []))[0]["move"] for _, _, part in locations(plan({"story": story}))]

    assert opening_moves() == ["close", "wide"]
    change["opening"] = "continue"
    assert opening_moves() == ["close", "close"]
    story["entrance"] = {"B": "run"}
    assert opening_moves() == ["wide", "close"]


@requires_node
def test_paintings_replace_the_procedural_radio_without_moving_a_single_cut(tmp_path):
    from PIL import Image
    from services.scene2d_export import validated_document

    Image.new("RGB", (192, 108), "orange").save(tmp_path / "roof.png")
    layers = []
    shots = []
    for assets in ({}, {"background": "roof.png", "detail": "roof.png"}):
        answer = execute(command(story="anime-sky", assets=assets), workspace_dir=lambda _: str(tmp_path))["result"]
        layers.append({layer["id"]: layer for layer in validated_document(answer["document"])["layers"]})
        shots.append((answer["timeline"], answer["cuts"]))
    drawn, painted = layers
    assert shots[0] == shots[1] and any(cut.get("insert") for cut in shots[0][1])
    assert "cel-terrace" in drawn and not any(l["type"] == "image" for l in drawn.values())
    assert "cel-terrace" not in painted and "art-background" in painted
    assert drawn["art-detail"]["cel"]["kind"] == "radio" and drawn["art-detail"]["source"] == ""
    assert painted["art-detail"]["type"] == "image"
    assert drawn["art-detail"]["animation"] == painted["art-detail"]["animation"]
    for actor in ("A", "B"):
        # Two drawn layers are replaced by one image. Their z indices can differ.
        assert drawn[actor] == {**painted[actor], "z": drawn[actor]["z"]}
        for version in (drawn, painted):
            assert version["anime-effect-0"]["z"] < version[actor]["z"] < version["art-detail"]["z"]


def test_a_prop_works_without_an_art_prompt_and_stays_in_its_own_location():
    from services.anime_acting import cameras, timeline
    from services.anime_locations import locations
    from services.anime_script import plan

    story = {"title": "Señal", "prop": "radio", "changes": [{"set": "roof", "line": 2}],
             "lines": [{"who": "A", "text": "¿Lo oyes?"}, {"who": "B", "text": "Sí."}]}
    spec = plan({"story": story})
    assert [job["key"] for job in spec["media"]] == ["voice-01", "voice-02"]
    first, second = [part for _, _, part in locations(spec)]
    assert any(cut.get("insert") for cut in cameras(first, *timeline(first, [])))
    assert "prop" not in second["story"]
    with pytest.raises(ValueError, match="prop"):
        plan({"story": {**story, "prop": "arbitrary-file"}})


@requires_node
def test_rehearsal_cli_uses_only_the_script_and_round_trips_the_mcp_request(tmp_path):
    import json
    from scripts.direct_anime import direct, parser

    source = tmp_path / "command.json"
    request = command()
    request["input"]["story"]["lines"][0]["text"] = "¿Luz & sombra?"
    source.write_text(json.dumps(request))
    out = tmp_path / "production"
    args = parser().parse_args([str(source), "--out", str(out)])
    result = direct(args)
    assert result["mode"] == "rehearsal"
    assert len(json.loads((out / "media.commands.json").read_text())) == 6
    assert "Luz &amp; sombra" in (out / "dialogue.vtt").read_text(encoding="utf-8")
    assert list((out / "media").iterdir()) == [out / "media/scene.json"]
    assert (out / "render/clip.maestro-scene.json").is_file()
    assert not (out / "writer.json").exists()
    with pytest.raises(FileExistsError):
        direct(args)


def test_artwork_is_local_static_metadata_free_and_deduplicated(tmp_path):
    import base64
    from PIL import Image, PngImagePlugin
    from services.anime_stills import checked_image
    from services.cel_artwork import embed_art, image_name

    meta = PngImagePlugin.PngInfo()
    meta.add_text("comment", "discard-receipt")
    image = Image.new("RGB", (14, 14), "navy")
    image.save(tmp_path / "sky.png", pnginfo=meta)
    layer = {"type": "image", "source": "/api/v1/file/sky.png?workspace=cine"}
    doc = {"layers": [layer, layer.copy()]}
    pictures = embed_art(doc, tmp_path)
    assert len(pictures) == 1 and b"discard-receipt" not in base64.b64decode(pictures["art-0"])
    assert all(l["source"] == "art-0" for l in doc["layers"])
    for url in ["https://example.net/api/v1/file/sky.png?workspace=cine",
                "/api/v1/file/..%2fsky.png?workspace=cine", "/api/v1/file/a.png?workspace=cine&other=y"]:
        with pytest.raises(ValueError):
            image_name(url)
    image.save(tmp_path / "test.jpg")
    bad = tmp_path / "test.jpg"
    bad.write_bytes(bad.read_bytes()[:-9])
    with pytest.raises(ValueError):
        checked_image(tmp_path, "test.jpg")
    for name in ("../sky.png", "sky.png?foo=1", "missing.gif", "sky.txt"):
        with pytest.raises(ValueError):
            checked_image(tmp_path, name)


@pytest.mark.parametrize(("cue", "effect", "shot"), [
    ("aurora", "aurora", "sky"), ("comet", "comet", "sky"), ("whale", "whale", "sky"),
    ("fireflies", "fireflies", "back"), ("signal", "signal", "back"), ("radio", "echo", "detail"),
])
def test_one_visual_cue_stages_only_its_location_and_never_rewrites_words(cue, effect, shot):
    from services.anime_script import plan

    source = {"story": {"title": "Moment", "lines": [
        {"who": "A", "text": "¿Lo oyes?"}, {"who": "B", "text": "Allí."},
        {"who": "A", "text": "¡Ah!", "gesture": "wave"}, {"who": "B", "text": "Adiós."}],
        "changes": [{"line": 2, "set": "coast"}, {"line": 4, "set": "roof"}],
        "moment": {"kind": cue, "line": 2}}}
    before = deepcopy(source)
    result = plan(source)["story"]
    assert source == before
    assert result["lines"][0] == source["story"]["lines"][0]
    assert result["lines"][-1] == source["story"]["lines"][-1]
    assert result["lines"][1]["shot"] == shot and result["lines"][2]["gesture"] == "wave"
    assert result["effects"][0]["kind"] == effect and result["effects"][0]["line"] == 2
    assert "ending" not in result and "prop" not in result
    assert ("prop" in result["changes"][0]) == (cue == "radio")
    assert [r["text"] for r in result["lines"]] == [r["text"] for r in source["story"]["lines"]]
    assert plan({"story": result})["story"] == result


def test_visual_cue_keeps_manual_performance_and_rejects_invalid_lines_or_overflow():
    from services.anime_script import plan

    raw = {"title": "Test", "lines": [{"who": "A", "text": "¡Fíjate!", "shot": "close", "pause": .25},
                                      {"who": "B", "text": "¿Qué?", "look": "down"}],
           "moment": {"kind": "fireflies", "line": 2}}
    script = plan({"story": raw})["story"]
    first, second = script["lines"]
    assert first["shot"] == "close" and first["pause"] == .25 and second["look"] == "down"
    script["effects"][0]["travel"]["y"] = -1
    assert plan({"story": raw})["story"]["effects"][0]["travel"]["y"] > 0
    with pytest.raises(ValueError, match="existing line"):
        plan({"story": {**raw, "moment": {"kind": "signal", "line": 3}}})
    with pytest.raises(ValueError, match="one effect"):
        plan({"story": {**raw, "effects": [{"kind": "comet", "line": 1}] * 8}})


@requires_node
def test_sky_moment_sits_above_the_water_and_behind_the_cast():
    from services.scene2d_export import validated_document

    story = {"title": "Luz", "lines": [{"who": "A", "text": "Cierra los ojos."},
                                         {"who": "B", "text": "Mira el cielo."}],
             "moment": {"kind": "aurora", "line": 2}}
    output = execute(command(story=story, set="coast"))["result"]
    by_id = {l["id"]: l for l in validated_document(output["document"])["layers"]}
    aurora = by_id["anime-effect-0"]
    assert by_id["cel-harbor"]["z"] < aurora["z"] < by_id["cel-lighthouse"]["z"] < by_id["A"]["z"]
    assert aurora["cel"]["kind"] == "aurora" and any(cut.get("sky") for cut in output["cuts"])
    start = output["timeline"][1]["start"]
    assert -aurora["cel"]["shift"] == pytest.approx(start - 2.1, abs=1 / 24)
