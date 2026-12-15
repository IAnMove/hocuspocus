"""Round trips for a camera note, including refreshed edits and the compact agent response."""
from __future__ import annotations

import asyncio
import json
from copy import deepcopy
from pathlib import Path

import pytest
from services import anime_board, anime_script, video2d_compile
from services.scene2d_export import validated_document

from scripts.anime import direction, recut
from scripts.direct_anime import direct, parser

NODE = Path(__file__).parents[1] / "ui/node_modules/tsx/dist/cli.mjs"
requires_node = pytest.mark.skipif(not NODE.is_file(), reason="needs UI dependencies")
SCRIPT = {"title": "La noche", "moment": {"line": 3, "kind": "comet"}, "lines": [
    {"who": "A", "text": "¿Me esperas?", "shot": "two"},
    {"who": "B", "text": "Mira hacia arriba.", "beat": "quiet"},
    {"who": "A", "text": "¡Una estrella fugaz!", "beat": "wonder"},
    {"who": "B", "text": "No hay prisa.", "beat": "resolve", "shot": "push"},
]}


def _run(**params):
    return video2d_compile.execute({"version": 1, "operation": anime_script.OPERATION,
                                    "input": {"story": deepcopy(SCRIPT), "full": True, **params}})["result"]


def _directed(notes, **params):
    result = _run(director=notes, **params)
    validated_document(result["document"])
    return result


@pytest.mark.parametrize("bad", [
    {"style": "horror"}, {"scenery": "external"}, {"overrides": [{"line": 0, "motion": "left"}]},
    {"overrides": [{"line": 1, "shot": 1, "motion": "left"}]}, {"revision": "a" * 64 + "\n"},
    {"overrides": [{"line": True, "motion": "pull"}]}, {"document": {}}, {"shot": 1},
    {"overrides": [{"line": 1, "motion": "left", "seconds": 2}]},
])
def test_notes_reject_programs_and_non_dialogue_fields(bad):
    with pytest.raises(ValueError):
        anime_script.plan({"story": SCRIPT, "director": bad})


def test_shot_notes_require_the_right_edit_and_never_steal_a_crossing_line():
    shots = [{"shot": 1}, {"shot": 2, "line": 1}, {"shot": 3, "line": 2}]
    saved = {"shot": 3, "motion": "left"}
    line = {"line": 2, "motion": "hold"}
    assert anime_board._overrides({"overrides": [line]}, shots, "a") == {3: "hold"}
    with pytest.raises(ValueError, match="revision"):
        anime_board._overrides({"overrides": [saved]}, shots, "a")
    with pytest.raises(ValueError, match="Stale"):
        anime_board._overrides({"overrides": [saved], "revision": "b"}, shots, "a")
    with pytest.raises(ValueError, match="Only one"):
        anime_board._overrides({"overrides": [line, saved], "revision": "a"}, shots, "a")
    with pytest.raises(ValueError, match="No matching"):
        anime_board._overrides({"overrides": [{**line, "line": 4}]}, shots, "a")


def test_detail_is_an_independent_lens():
    cut = {"start": 0, "insert": True, "view": "front", "move": "wide", "stage": 1, "set": "roof", "line": 1}
    data = {"cuts": [cut], "document": {"duration": 1},
            "timeline": [{"start": .2, "end": 1, "beat": "fear", "who": "A"}]}
    assert anime_board.plan_board(data, {})["shots"][0]["angle"] == "detail"
    with pytest.raises(ValueError, match="insert"):
        anime_board.plan_board(data, {"overrides": [{"line": 1, "motion": "push"}]})


@requires_node
def test_the_same_mcp_tool_handles_looking_then_reframing_without_moving_time():
    body = {"version": 1, "input": {"story": SCRIPT, "director": {}}}
    handle = video2d_compile.command_handlers()[anime_script.OPERATION]
    response = asyncio.run(handle(body))["result"]
    board = response["director"]
    assert board["fps"] == 24 and "document" not in response
    assert "media" not in response and "estrella" not in json.dumps(response)
    assert 3 in board["crossingLines"]
    hero = next(s for s in board["shots"] if s.get("line") == 3)
    assert hero["angle"] == "sky"
    assert 3 in board["shots"][hero["shot"] - 2]["lines"]
    notes = {"revision": board["revision"], "scenery": "chime", "style": "dramatic",
             "overrides": [{"shot": hero["shot"], "motion": "left"}]}
    cut = _directed(notes)
    plain = _run()
    assert "director" not in plain and all("line" not in c for c in plain["cuts"])
    assert cut["timeline"] == plain["timeline"] and cut["media"] == plain["media"]
    assert [c["start"] for c in cut["cuts"]] == [c["start"] for c in plain["cuts"]]
    directed = cut["director"]
    assert directed["revision"] == board["revision"]
    shots = directed["shots"]
    assert [s["motion"] for s in shots if s["reason"] == "note"] == ["left"]
    assert sum(s["review"]["checkedFrames"] for s in shots) == directed["frames"]
    layers = cut["document"]["layers"]
    lens = next(l for l in layers if l["type"] == "camera")
    keys = lens["animation"]["keyframes"]
    points = [k for k in keys if hero["startFrame"] <= round(k["time"] * 24) < hero["endFrame"]]
    assert points[0]["x"] > points[-1]["x"] and points[-1]["curve"] == "hold"
    assert len({k["time"] for k in keys}) == len(keys)
    assert keys[-1]["time"] == cut["document"]["duration"]
    depth = {l["cel"]["kind"]: l["z"] for l in layers if l.get("cel")}
    assert depth["sky"] < depth["comet"] < depth["actor"] < depth["chime"]
    with pytest.raises(video2d_compile.CompileError, match="Stale"):
        _run(director=notes, seed=123)


@requires_node
@pytest.mark.parametrize("fmt", ["portrait", "square", "landscape"])
def test_scoped_multiset_notes_and_cast(fmt):
    result = _directed({"overrides": [{"line": 5, "motion": "right"}]}, story="anime-august", format=fmt)
    shots = result["director"]["shots"]
    assert {s["stage"] for s in shots} == {1, 2, 3}
    assert [s["stage"] for s in shots if s["reason"] == "note"] == [2]
    assert {s["review"]["scenery"] for s in shots if "scenery" in s["review"]} == {"wisteria", "straps", "reeds"}
    assert all(not s["review"]["issues"] for s in shots)
    assert any(s["stage"] == 3 and s["angle"] == "push" and s["reason"] == "emphasis" for s in shots)
    assert sum(s["review"]["backFrames"] for s in shots) > 0
    assert all(not s["review"]["landmarks"] for s in shots if s["view"] == "back")
    assert result["director"]["frames"] == round(result["document"]["duration"] * 24)


@pytest.mark.parametrize("payload", [
    {"decisions": []}, {"decisions": [{"line": 1, "motion": "hold", "reason": "Not editable"}]},
    {"decisions": [{"line": 2, "motion": "push", "reason": "", "path": "out.mp4"}]},
    {"decisions": [{"line": 2, "motion": "push", "reason": "yes"}] * 2},
    {"decisions": [{"line": 2, "motion": "zoom", "reason": "fast"}]},
    {"decisions": [{"line": 2, "motion": "push", "reason": "a" * 121}]},
])
def test_a_writer_can_only_choose_from_unlocked_lines(payload):
    with pytest.raises(ValueError):
        direction._check(payload, {2})


def test_note_on_repeated_words_and_review_without_movie_fail_early(tmp_path):
    with pytest.raises(ValueError, match="exactly one"):
        args = parser().parse_args(["--example", "anime-august", "--out", str(tmp_path), "--on-words", "sí", "hold"])
        direction.configure({"story": {"title": "Repetir", "lines": [{"who": "A", "text": "Sí."}] * 2}}, args)
    with pytest.raises(ValueError, match="--mp4"):
        direct(parser().parse_args(["--example", "anime-sky", "--out", str(tmp_path / "no-render"), "--review"]))
    assert not (tmp_path / "no-render").exists()


@requires_node
def test_local_camera_pass_sees_only_dialogue_and_cannot_overwrite_a_human_note(monkeypatch, tmp_path):
    from scripts.anime.transport import LocalAPI

    script = tmp_path / "story.json"
    script.write_text(json.dumps(SCRIPT), encoding="utf-8")
    out = tmp_path / "take"
    calls = []

    def reply(_self, _path, params):
        calls.append(params)
        if len(calls) == 1:
            data = json.loads(params["messages"][1]["content"])
            assert [s["line"] for s in data["shots"] if s["editable"]] == [1, 2, 4]
            assert "generation." not in json.dumps(data)
        proposal = {"line": 3 if len(calls) == 1 else 4, "motion": "push", "reason": "Ver su reacción."}
        return {"choices": [{"message": {"content": json.dumps({"decisions": [proposal]})}}]}

    monkeypatch.setattr(LocalAPI, "post", reply)
    args = parser().parse_args([str(script), "--out", str(out), "--director", "calm", "--camera-brief", "Un gesto.",
                               "--llm", "http://127.0.0.1:8888/v1", "--model", "local", "--on-words", "Estrella fugaz", "hold"])
    log = direct(args)
    assert len(calls) == 2
    decision = json.loads((out / "director.json").read_bytes())
    assert log["director"] == decision
    assert [(s["line"], s["motion"]) for s in decision["shots"] if s["reason"] == "note"] == [(3, "hold"), (4, "push")]
    saved = json.loads((out / "recorded.json").read_bytes())
    assert "revision" not in saved["director"]
    assert _run(**saved)["director"] == decision


def test_operator_can_change_a_saved_line_and_keeps_other_notes(tmp_path):
    saved = {"story": SCRIPT, "director": {"overrides": [{"line": 2, "motion": "hold"}, {"line": 3, "motion": "right"}]}}
    args = parser().parse_args(["--example", "anime-sky", "--out", str(tmp_path), "--on-words", "estrella", "left"])
    notes = direction.configure(saved, args)["director"]["overrides"]
    assert notes == [{"line": 2, "motion": "hold"}, {"line": 3, "motion": "left"}]
    assert saved["director"]["overrides"][1]["motion"] == "right"


def test_recut_never_changes_a_source_project_or_creates_new_voices(tmp_path):
    source = tmp_path / "source"
    source.mkdir()
    with pytest.raises(ValueError, match="outside"):
        direct(parser().parse_args(["--recut", str(source), "--out", str(source / "render")]))
    with pytest.raises(ValueError, match="mix"):
        direct(parser().parse_args(["--recut", str(source), "--out", str(tmp_path / "new"), "--voices", "cpu"]))
    assert not list(source.iterdir())
    assert not (tmp_path / "new").exists()


def _optical_report(board, flagged):
    shots = board["shots"]
    missed = [s["startFrame"] for s in shots if s.get("line") in flagged]
    hits = {"missing": missed, "extra": [], "adjacent": []}
    return {"shots": [{**s, "issues": []} for s in shots], "detection": {
        "selected": "ffmpeg", "lightReturns": [], "ffmpeg": {"comparison": hits},
    }}


@requires_node
def test_recut_limits_a_writer_to_flagged_lines_and_preserves_original_score(monkeypatch, tmp_path):
    from scripts.anime.transport import LocalAPI

    script = tmp_path / "story.json"
    script.write_text(json.dumps(SCRIPT), encoding="utf-8")
    old, out = tmp_path / "old", tmp_path / "new"
    initial = direct(parser().parse_args([str(script), "--out", str(old), "--director", "calm", "--score", "dusk",
                                          "--motion", "2", "left"]))
    (old / "render/movie.mp4").write_bytes(b"fixture")
    before = {p: p.read_bytes() for p in old.rglob("*") if p.is_file()}
    sample = _optical_report(initial["director"], {2, 3})
    monkeypatch.setattr(recut, "measure", lambda *_args, **_kwargs: sample)
    calls = []

    def reply(_self, _path, params):
        calls.append(params)
        if len(calls) == 1:
            shots = json.loads(params["messages"][1]["content"])["shots"]
            assert [s["line"] for s in shots] == [3]
            assert shots[0]["previous"]["entry"] == "unconfirmed"
            assert not {"voices", "shot", "actor", "workspace"}.intersection(shots[0])
        decision = {"line": 4 if len(calls) == 1 else 3, "motion": "hold", "reason": "Esperar la estrella."}
        return {"choices": [{"message": {"content": json.dumps({"decisions": [decision]})}}]}

    monkeypatch.setattr(LocalAPI, "post", reply)
    args = parser().parse_args(["--recut", str(old), "--out", str(out), "--focus-review", "--camera-brief", "Deja tiempo",
                               "--model", "local", "--llm", "http://127.0.0.1:8888/v1"])
    result = direct(args)
    assert len(calls) == 2
    assert result["director"]["revision"] == initial["director"]["revision"]
    assert [(s["line"], s["motion"]) for s in result["director"]["shots"] if s["reason"] == "note"] == [
        (2, "left"), (3, "hold")]
    comparison = json.loads((out / "camera-comparison.json").read_bytes())
    assert comparison["detectorAfter"] is None
    original = next((old / "render").glob("theme-*.wav"))
    assert (out / "render" / original.name).read_bytes() == original.read_bytes()
    assert before == {p: p.read_bytes() for p in old.rglob("*") if p.is_file()}
    # A clean review skips the model call rather than manufacturing a new correction.
    args.out = tmp_path / "clean"
    sample["detection"]["ffmpeg"]["comparison"]["missing"].clear()
    clean = direct(args)
    assert len(calls) == 2 and clean["director"] == initial["director"]
    assert json.loads((args.out / "camera/decisions.json").read_bytes())["decisions"] == []
    args.out = tmp_path / "stale"
    data = json.loads((old / "recorded.json").read_text())
    data["story"]["lines"][0]["text"] = "Una frase diferente"
    (old / "recorded.json").write_text(json.dumps(data))
    with pytest.raises(ValueError, match="changed"):
        direct(args)
    assert len(calls) == 2


@requires_node
def test_shared_sky_holds_for_the_next_line_preserving_its_cut_and_reusing_the_pose():
    spec = {"story": {"title": "Cielo", "lines": [
        {"who": "A", "text": "¿Lo ves?", "shot": "sky"},
        {"who": "B", "text": "Va buscando a su familia.", "shot": "sky"},
    ]}}
    result = _directed({"overrides": [{"line": 1, "motion": "hold"}, {"line": 2, "motion": "pull"}]}, **spec)
    linked = next(s for s in result["director"]["shots"] if s.get("line") == 2)
    assert linked["review"]["linked"]
    assert linked["review"]["omitted"] == "sky"
    compact = anime_board.compact(result["director"])
    assert compact["shots"][linked["shot"] - 1]["linked"]
    review = _optical_report(result["director"], {2})
    for shot in review["shots"]:
        shot["linked"] = shot.get("line") == 2
    assert list(recut.evidence(review))[linked["shot"] - 1]["entry"] == "continuous"
    assert direction._candidates(result, review, True) == []


def test_shared_example_is_rehearsable_without_a_model():
    path = Path(__file__).parents[1] / "docs/development/procedural-video/pelos.story.json"
    planned = anime_script.plan(json.loads(path.read_text(encoding="utf-8")))
    assert len(planned["story"]["lines"]) == 8
    assert planned["director"]["overrides"][1] == {"line": 8, "motion": "push"}

def test_invalid_camera_options_do_not_call_a_writer_or_create_output(tmp_path):
    out = tmp_path / "out"
    camera = tmp_path / "camera.json"
    valid = {"style": "calm", "scenery": "none", "revision": "b" * 64, "overrides": []}
    argv = ["--example", "anime-sky", "--camera-file", str(camera), "--out", str(out)]
    for obj in [[], {}, {**valid, "source": "other"}, {**valid, "revision": True},
                {**valid, "overrides": [{"line": 1, "motion": "left", "angle": 35}]}]:
        camera.write_text(json.dumps(obj), encoding="utf-8")
        with pytest.raises(ValueError, match="camera.json"):
            direct(parser().parse_args(argv))
    camera.write_text(" " * 16385, encoding="utf-8")
    with pytest.raises(ValueError, match="16 KiB"):
        direct(parser().parse_args(argv))
    camera.write_text(json.dumps(valid), encoding="utf-8")
    for extra in (["--director", "still"], ["--voices", "cpu"], ["--camera-brief", "Move"]):
        with pytest.raises(ValueError, match="camera-file"):
            direct(parser().parse_args([*argv, *extra]))
    with pytest.raises(ValueError, match="focus-review"):
        direct(parser().parse_args(["--idea", "Text", "--out", str(out), "--focus-review"]))
    assert not out.exists()


@requires_node
def test_offline_camera_is_opt_in_and_exports_only_framing_choices(tmp_path):
    script = tmp_path / "episode.json"
    script.write_text(json.dumps({"story": SCRIPT}), encoding="utf-8")
    output = tmp_path / "preview"
    args = parser().parse_args([str(script), "--out", str(output), "--edit-camera", "--director", "calm",
                                "--motion", "2", "right"])
    log = direct(args)
    board = log["director"]
    html = (output / "render/player.html").read_text(encoding="utf-8")
    clip, = json.loads(html.split('id="clips">', 1)[1].split("</script>", 1)[0])
    assert clip["board"]["revision"] == board["revision"]
    assert not any("review" in shot for shot in clip["board"]["shots"])
    assert "esperas" not in json.dumps(clip["board"]) and "workspace" not in clip["scene"]
    assert set(clip["defaults"]) == set(anime_board.STYLES)
    assert set(clip["defaults"]["still"]) == {"hold"}
    assert not any(layer["id"].startswith("director-") for layer in clip["scene"]["layers"])
    final = json.loads((output / "render/clip.maestro-scene.json").read_bytes())
    assert any(layer["id"].startswith("director-") for layer in final["layers"])
    assert "board" not in log and "defaults" not in log
    notes = {"revision": board["revision"], "scenery": "none", "style": "dramatic",
             "overrides": [{"shot": 1, "motion": "right"}, {"line": 2, "motion": "left"}]}
    path = tmp_path / "camera.json"
    path.write_text(json.dumps(notes), encoding="utf-8-sig")
    edited = tmp_path / "edited"
    after = direct(parser().parse_args([str(script), "--camera-file", str(path), "--out", str(edited)]))
    assert json.loads((edited / "recorded.json").read_bytes())["director"] == notes
    assert after["timeline"] == log["timeline"]
    assert [s["motion"] for s in after["director"]["shots"] if s["reason"] == "note"] == ["right", "left"]
    assert not any(s["review"].get("scenery") for s in after["director"]["shots"])
    stale = {**SCRIPT, "title": "Otro episodio"}
    script.write_text(json.dumps({"story": stale}), encoding="utf-8")
    with pytest.raises(ValueError, match="Stale"):
        direct(parser().parse_args([str(script), "--camera-file", str(path), "--out", str(tmp_path / "wrong")]))
    assert not (tmp_path / "wrong/render").exists()
