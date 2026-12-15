"""Round trips for a camera note, including refreshed edits and the compact agent response."""
from __future__ import annotations

import asyncio
import json
from copy import deepcopy
from pathlib import Path

import pytest
from services import anime_board, anime_script, video2d_compile
from services.scene2d_export import validated_document

from scripts.anime import direction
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
