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

@pytest.mark.parametrize("shape", [{"value": "X"}, {"viseme": "rest"}])
def test_gesture_waits_for_an_internal_pause_and_the_listener_follows_later(shape):
    from services import anime_acting, anime_pauses

    sound = {"value": "B"} if "value" in shape else {"viseme": "E"}
    text = "No es un perro. Mira arriba."
    cues = [{**kind, "start": a, "end": b} for a, b, kind in [
        (0, .45, shape), (.45, 1, sound), (1, 1.24, shape), (1.24, 1.5, sound), (1.5, 1.9, shape),
        (1.9, 2.95, sound), (2.95, 4, shape)]]
    timing = anime_pauses.cue(text, 4, {"cues": cues}, 24)
    assert timing == {"source": "voice", "offsetFrames": 46}
    row = {"who": "B", "start": 2, "end": 6, "beat": "quiet", "gesture": "point", "look": "sky",
           "gestureCue": timing}
    speaker = anime_acting.performance("B", [row], [])
    listener = anime_acting.performance("A", [row], [])
    look = next(b for b in speaker if b.get("lookY") == -.9)
    point = next(b for b in speaker if b.get("action") == "point")
    follow = next(b for b in listener if b.get("lookY") == -.9)
    assert [round(b["time"] * 24) for b in (look, point, follow)] == [90, 94, 98]
    assert anime_pauses.on_board({**row, "start": 5}, 24) == {"gestureCue": {"source": "voice", "frame": 166}}


def test_punctuation_estimates_only_a_silent_rehearsal_and_a_missing_pause_keeps_the_old_performance():
    from services import anime_acting, anime_pauses

    text = "No es un perro. Mira arriba."
    assert anime_pauses.cue(text, 3.5, None, 24)["source"] == "estimate"
    assert anime_pauses.cue("空を見て。ほら！", 4, None, 24)["source"] == "estimate"
    assert anime_pauses.cue("¿Me oyes?", 2, None, 24) == {"source": "noPause"}
    voice = {"cues": [{"value": "X", "start": 0, "end": .8}, {"value": "H", "start": .8, "end": 2.2},
                      {"value": "X", "start": 2.2, "end": 2.34}, {"value": "B", "start": 2.34, "end": 3.5}]}
    timing = anime_pauses.cue(text, 3.5, voice, 24)
    assert timing == {"source": "noPause"}
    row = {"start": 1, "end": 4.5, "who": "A", "beat": "quiet", "gesture": "point", "look": "sky"}
    for actor in ("A", "B"):
        assert anime_acting.performance(actor, [row], []) == anime_acting.performance(actor, [{**row, "gestureCue": timing}], [])


@requires_node
def test_gesture_mark_tracks_the_right_location_and_does_not_change_the_cut(tmp_path):
    story = deepcopy(SCRIPT)
    story["lines"][2].update(text="No es un perro. Mira arriba.", gesture="point", look="sky")
    story["changes"] = [{"line": 3, "set": "coast"}]
    original = _run(story=story, director={})
    args = parser().parse_args(["--example", "anime-sky", "--out", str(tmp_path), "--after-pause", "Mira arriba"])
    data = direction.configure({"story": story}, args)
    assert "afterPause" not in story["lines"][2]
    edited = _run(**data)
    assert original["cuts"] == edited["cuts"]
    assert original["director"]["revision"] != edited["director"]["revision"]
    line = edited["timeline"][2]
    mark = next(s for s in anime_board.compact(edited["director"])["shots"] if s.get("line") == 3)
    assert mark["gestureCue"] == {"source": "estimate",
                                  "frame": round(line["start"] * 24) + line["gestureCue"]["offsetFrames"]}
    actor = next(l for l in edited["document"]["layers"] if l["id"] == "s2-A")
    point = next(b for b in actor["cel"]["beats"] if b.get("action") == "point")
    assert round(point["time"] * 24) == mark["gestureCue"]["frame"]
    with pytest.raises(ValueError, match="after-pause"):
        direct(parser().parse_args(["--recut", "previous", "--out", str(tmp_path), "--after-pause", "Mira arriba"]))


ACT = {"line": 2, "gesture": "point", "look": "sky", "afterPause": True, "reason": "Que lo descubra al final."}
LOCAL = ["--llm", "http://127.0.0.1:8080/v1", "--model", "local"]


@pytest.mark.parametrize("change", [
    {"line": True}, {"line": 1.0}, {"line": 0}, {"line": 3}, {"gesture": "teleport"}, {"gesture": []},
    {"look": 2}, {"look": "away"}, {"afterPause": "true"}, {"afterPause": 1}, {"afterPause": False},
    {"text": "No."}, {"shot": "two"}, {"file": "speech.wav"}, {"reason": "a\nb"}, {"reason": ""},
])
def test_acting_has_no_authority_over_fixed_poses_files_or_text(change):
    from scripts.anime import performance

    options = {2: {"pause": "voice", "fixed": {"look": "sky", "afterPause": True}}}
    with pytest.raises(ValueError):
        performance._check({"decisions": [{**ACT, **change}]}, options)


def test_one_acting_note_at_a_time_and_only_real_or_estimated_gaps():
    from scripts.anime import performance

    second = {**ACT, "line": 1, "afterPause": False}
    options = {1: {"pause": "noPause", "fixed": {}}, 2: {"pause": "estimate", "fixed": {"look": "sky"}}}
    with pytest.raises(ValueError, match="one acting"):
        performance._check({"decisions": [second, ACT]}, options)
    with pytest.raises(ValueError, match="no pause"):
        performance._check({"decisions": [{**ACT, "line": 1}]}, options)
    assert performance._check({"decisions": []}, options) == []
    assert performance._check({"decisions": [ACT]}, options) == [ACT]
    story = deepcopy(SCRIPT)
    story["lines"][1]["look"] = "sky"
    revised = performance._apply({"story": story}, [{**ACT, "look": "keep"}])
    assert revised["story"]["lines"][1] == {**story["lines"][1], "afterPause": True, "gesture": "point"}
    assert "afterPause" not in story["lines"][1]


@pytest.mark.parametrize("extra", [
    ["--acting-brief", "a"], [*LOCAL, "--acting-brief", " "], [*LOCAL, "--acting-brief", "x" * 801],
    ["--llm", "http://example.org", "--model", "x", "--acting-brief", "a"],
    [*LOCAL, "--acting-brief", "a", "--camera-file", "never.json"],
])
def test_acting_brief_rejected_before_production(tmp_path, extra):
    out = tmp_path / "empty"
    with pytest.raises(ValueError):
        direct(parser().parse_args(["--example", "anime-sky", "--out", str(out), *extra]))
    assert not out.exists()


def test_no_stale_camera_shots_on_a_new_performance(tmp_path):
    args = parser().parse_args(["--example", "anime-sky", "--out", str(tmp_path), "--acting-brief", "Espera.", *LOCAL])
    data = {"story": SCRIPT, "director": {"revision": "a" * 64, "overrides": [{"shot": 1, "motion": "hold"}]}}
    with pytest.raises(ValueError, match="camera revision"):
        direction.configure(data, args)


@requires_node
def test_acting_brief_retries_then_emits_the_delayed_performance(monkeypatch, tmp_path):
    from scripts.anime.transport import LocalAPI

    story = deepcopy(SCRIPT)
    story["lines"][1].update(text="No es un perro. Mira arriba.")
    story["lines"][2]["gesture"] = "heart"
    path, out = tmp_path / "input.json", tmp_path / "movie"
    original = {"story": story, "workspace": "private-cast", "cast": {"A": {"name": "Nora"}, "B": {"name": "Dani"}}}
    path.write_text(json.dumps(original), encoding="utf-8")
    calls = []

    def reply(_self, _path, params):
        content = params["messages"][1]["content"]
        assert all(term not in content for term in ("private-cast", "generation.", "filename", "voice.wav", "offsetFrames"))
        if not calls:
            lines = json.loads(content)["lines"]
            assert json.loads(content)["allowedLines"] == [2, 4]
            assert lines[1]["actor"] == "Dani" and lines[1]["pause"] == "estimate" and lines[1]["fixed"] == {}
            assert lines[2]["fixed"] == {"gesture": "heart"}
        calls.append(params)
        data = {"decisions": [ACT if len(calls) == 2 else {**ACT, "line": 3, "afterPause": False}]}
        return {"choices": [{"message": {"content": json.dumps(data)}}]}

    monkeypatch.setattr(LocalAPI, "post", reply)
    log = direct(parser().parse_args([str(path), "--out", str(out), *LOCAL, "--acting-brief", "Dani espera y señala."]))
    assert len(calls) == 2
    assert json.loads((out / "acting/decisions.json").read_bytes())["decisions"] == [ACT]
    assert json.loads((out / "media.commands.json").read_bytes()) == anime_script.plan(original)["media"]
    expected = deepcopy(story)
    expected["lines"][1].update(afterPause=True, look="sky", gesture="point")
    for name in ("recorded.json", "story.json"):
        assert json.loads((out / name).read_bytes())["story"] == expected
    assert log["timeline"][1]["gestureCue"]["source"] == "estimate"
    assert log["timeline"][1]["gesture"] == "point"
    assert log["director"]["shots"]


def test_leading_name_anchors_acting_to_the_speaker_and_handles_accents():
    from scripts.anime.performance import _eligible

    cast = {"A": {"name": "Lía"}, "B": {"name": "Lía Sol"}}
    choices = {1: {"actor": "Lía"}, 2: {"actor": "Lía Sol"}, 3: {"actor": "Lía"}}
    assert list(_eligible(" li\u0301a SOL, saluda a Lía", cast, choices)) == [2]
    assert list(_eligible("Lía espera a Lía Sol", cast, choices)) == [1, 3]
    assert _eligible("Mientras habla Lía", cast, choices) == choices
    assert _eligible("Líada", cast, choices) == choices
    with pytest.raises(ValueError, match="no dialogue"):
        _eligible("Lía Sol escucha", cast, {1: choices[1]})
    with pytest.raises(ValueError, match="single cast"):
        _eligible("Lía espera", {**cast, "B": {"name": "LÍA"}}, choices)


def test_wrong_speaker_rejected_and_previous_media_can_still_be_used(monkeypatch, tmp_path):
    from scripts.anime.transport import LocalAPI

    script, out, calls = tmp_path / "input.json", tmp_path / "production", []
    script.write_text(json.dumps(SCRIPT), encoding="utf-8")

    def reply(_self, _path, params):
        calls.append(params)
        return {"choices": [{"message": {"content": json.dumps({"decisions": [ACT]})}}]}

    monkeypatch.setattr(LocalAPI, "post", reply)
    args = parser().parse_args([str(script), "--out", str(out), "--acting-brief", "Lía saluda a Nico.", *LOCAL])
    with pytest.raises(ValueError, match="Invalid acting"):
        direct(args)
    assert len(calls) == 2
    assert json.loads((out / "recorded.json").read_bytes())["story"] == SCRIPT
    assert not (out / "render").exists()


@requires_node
def test_reflected_light_keeps_media_edit_and_clocks_but_invalidates_old_camera_notes():
    story = deepcopy(SCRIPT)
    story["changes"] = [{"line": 3, "set": "coast"}]
    story["effects"] = [{"kind": "signal", "line": 1, "when": "scene"}]
    original = _run(story=story, director={})
    lit = _run(story=story, director={}, reflectedLight=True)
    validated_document(lit["document"])
    assert original["director"]["revision"] != lit["director"]["revision"]
    for field in ("media", "timeline", "cuts"):
        assert lit[field] == original[field]
    actors = set()
    for layer in lit["document"]["layers"]:
        cel = layer.get("cel", {})
        if cel.get("kind") == "actor":
            assert cel["reflectedLight"] is True
            actors.add(layer["id"])
        else:
            assert "reflectedLight" not in cel
    assert {"A", "B", "s2-A", "s2-B"} <= actors
    assert "reflectedLight" not in json.dumps(original["document"])
    assert "reflectedLight" not in json.dumps(_run(story=story, reflectedLight=False)["document"])


def test_reflected_light_is_explicit_and_never_edited_during_a_locked_recut(tmp_path):
    opts = ["--reflected-light", "--out", str(tmp_path / "new")]
    args = parser().parse_args(["--example", "anime-sky", *opts])
    before = {"story": "anime-sky"}
    after = direction.configure(before, args)
    assert after["reflectedLight"] is True and "reflectedLight" not in before
    with pytest.raises(ValueError):
        anime_script.plan({**before, "reflectedLight": 1})
    with pytest.raises(ValueError, match="reflected-light"):
        direct(parser().parse_args(["--recut", "prev", *opts]))
    assert not args.out.exists()


def test_camera_budget_rejects_all_extra_edits_and_retries_with_the_original_prompt(monkeypatch, tmp_path):
    from scripts.anime.transport import LocalAPI

    history = []
    first = {"line": 1, "motion": "hold", "reason": "Que se vea la luz."}
    second = {"line": 2, "motion": "left", "reason": "Enseñar el faro."}

    def reply(_self, _path, params):
        history.append(params["messages"])
        obj = {"decisions": [first, second] if len(history) == 1 else [first]}
        return {"choices": [{"message": {"content": json.dumps(obj)}}]}

    monkeypatch.setattr(LocalAPI, "post", reply)
    args = parser().parse_args(["--example", "anime-sky", "--out", str(tmp_path),
                                "--camera-brief", "Deja quieta la luz.", "--camera-limit", "1", *LOCAL])
    data = {"director": {"shots": [{"shot": n, "line": n, "reason": "auto",
                                     "motion": "push", "angle": "two", "view": "front", "lines": [n]}
                                   for n in (1, 2)]},
            "timeline": [{"who": l["who"], "text": l["text"], "beat": "quiet"} for l in SCRIPT["lines"][:2]]}
    choice = direction.advise(data, args, {"language": "es", "seed": 41}, None)
    assert choice == [first]
    assert len(history) == 2 and "Máximo 1" in history[0][0]["content"]
    assert history[1][-1]["content"].startswith(history[0][-1]["content"])
    assert "at most 1" in history[1][-1]["content"]


def test_camera_limit_only_applies_to_the_model(tmp_path):
    args = parser().parse_args(["--example", "anime-sky", "--out", str(tmp_path), "--camera-limit", "2"])
    with pytest.raises(ValueError, match="camera-limit"):
        direction.preflight(args)


def test_pickup_prefers_the_closest_pace_if_every_correct_reading_is_outside_the_range():
    from scripts.anime.dubbing import _metrics, _rank

    text = "Nunca había visto esa ventana a oscuras."

    def reading(seconds, heard=text):
        return _metrics(text, heard, seconds, "es", [], strict=True)

    slow = [reading(seconds) for seconds in (5.5, 8.2, 4.93)]
    assert all(take["checkPace"] and take["review"] for take in slow)
    assert min(slow, key=_rank) is slow[2]
    assert _rank(reading(1.42)) < _rank(reading(.93))
    assert _rank(reading(2.4)) == _rank(reading(3.1)) < _rank(slow[2])
    assert _rank(slow[1]) < _rank(reading(3., "Nunca había visto esa ventana."))


def test_named_motion_uses_the_script_not_a_shot_number_and_preserves_input(tmp_path):
    spec = {"story": deepcopy(SCRIPT)}
    args = parser().parse_args(["--example", "anime-sky", "--out", str(tmp_path),
                                "--motion", "first", "left", "--motion", "reveal", "hold", "--motion", "last", "push"])
    result = direction.configure(spec, args)
    assert spec == {"story": SCRIPT}
    assert result["director"]["overrides"] == [{"line": 1, "motion": "left"}, {"line": 3, "motion": "hold"},
                                               {"line": 4, "motion": "push"}]
    del spec["story"]["moment"]
    with pytest.raises(ValueError, match="story.moment"):
        direction.configure(spec, args)


@pytest.mark.parametrize(("flags", "match"), [
    (["--camera-at", "last"], "--camera-brief"),
    (["--camera-at", "reveal", "--camera-at", "last", "--camera-limit", "1", "--camera-brief", "a"], "limit"),
    (["--camera-at", "4", "--camera-brief", "a", "--motion", "last", "left"], "replace"),
    (["--camera-at", "7", "--camera-brief", "a"], "line number"),
])
def test_invalid_camera_selection_never_reaches_dubbing(tmp_path, flags, match):
    src = tmp_path / "story.json"
    src.write_text(json.dumps(SCRIPT))
    out = tmp_path / "directed"
    args = parser().parse_args([str(src), "--voices", "cpu", "--out", str(out), *LOCAL, *flags])
    with pytest.raises(ValueError, match=match):
        direct(args)
    assert not (out / "media").exists()


@requires_node
def test_select_only_the_reveal_and_the_last_line_before_the_camera_pass(monkeypatch, tmp_path):
    from scripts.anime.transport import LocalAPI

    src = tmp_path / "story.json"
    src.write_text(json.dumps({"story": SCRIPT, "cast": {"A": {"name": "Lía"}, "B": {"name": "Iván"}}}))
    out = tmp_path / "directed"
    attempts = []
    a = {"line": 3, "motion": "hold", "reason": "Ver la estrella."}
    b = {"line": 4, "motion": "push", "reason": "Ver su reacción."}

    def reply(_self, _path, params):
        if not attempts:
            shots = json.loads(params["messages"][1]["content"])["shots"]
            assert [(s["line"], s.get("actor")) for s in shots] == [(3, None), (4, "Iván")]
            assert shots[0]["effects"] == ["comet"] and "lastLine" not in shots[0]
            assert shots[1]["lastLine"] and "effects" not in shots[1]
        attempts.append(params)
        selected = [a] if len(attempts) == 1 else [a, b]
        return {"choices": [{"message": {"content": json.dumps({"decisions": selected})}}]}

    monkeypatch.setattr(LocalAPI, "post", reply)
    args = parser().parse_args([str(src), "--out", str(out), *LOCAL, "--camera-at", "reveal",
                                "--camera-at", "last", "--camera-brief", "Quietud y acercamiento a Iván."])
    result = direct(args)
    assert len(attempts) == 2 and "each of these lines" in attempts[1]["messages"][1]["content"]
    assert [(s["line"], s["motion"]) for s in result["director"]["shots"] if s["reason"] == "note"] == [
        (3, "hold"), (4, "push")]
    assert json.loads((out / "camera/decisions.json").read_bytes())["decisions"] == [a, b]


def test_focused_selection_intersects_editable_shots_and_keeps_real_last_line():
    shots = [{"line": 2, "editable": False, "who": "A"}, {"line": 3, "editable": True, "who": "B"}]
    picked = direction._requested(shots, {2, 3, 5}, True)
    assert list(direction._camera_rows(picked, {}, 5)) == [shots[1]]
    assert direction._check({"decisions": []}, {3}, optional=True) == []
    with pytest.raises(ValueError, match="editable"):
        direction._requested(shots, {2, 3}, False)
