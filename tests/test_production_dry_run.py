"""production.run dry_run checks the spec and does not call MCP or start a run."""
from __future__ import annotations

import asyncio
import shutil
import sys
import time
import types

import pytest

from services.music_production import RUN, command_handlers, h3_frames_for
from services.production_dry_run import dry_run


def _spy():
    calls = []

    def mcp(tool, arguments):
        calls.append((tool, arguments))
        raise AssertionError("mcp invoked")

    return mcp, calls


def _spec(**extra):
    spec = {
        "title": "123456789012345",
        "song": {"lyrics": "one uncovered line", "caption": "pop", "duration": 30, "bpm": 120},
        "style": {},
        "shots": [{"key": "card", "kind": "still", "t0": 0, "still": "k"}],
    }
    spec.update(extra)
    return spec


def test_uncovered_line_and_long_title_warn_without_mcp():
    mcp, calls = _spy()
    spec = _spec()
    spec["song"] = {**spec["song"], "caption": "c" * 33}
    spec["shots"][0]["title"] = {"fields": {"caption": "c" * 33}}
    started = time.perf_counter()
    result = dry_run(spec, mcp=mcp)
    assert time.perf_counter() - started < 1
    assert calls == []
    assert result["running"] is False
    assert result["windows"] and result["windows"][0]["key"] == "card"
    assert result["h3_frames"] == 0
    assert result["lines_without_shot"] == [{"index": 0, "text": "one uncovered line"}]
    assert result["long_titles"] == [{"field": "title", "text": "123456789012345", "length": 15}]
    assert any(item["length"] == 33 for item in result["long_captions"])
    assert isinstance(result["minutes"], float) and result["minutes"] > 0
    codes = {item["code"] for item in result["warnings"]}
    assert "line_without_shot" in codes and "title_too_long" in codes and "caption_too_long" in codes


def test_h3_window_frames_and_gap_without_fill():
    mcp, calls = _spy()
    shot = {"key": "s0", "kind": "h3", "line": 0, "frame": "f", "action": "a"}
    result = dry_run(_spec(title="Short", shots=[shot]), mcp=mcp)
    assert calls == []
    window = result["windows"][0]
    assert window["frames"] == h3_frames_for(window["t1"] - window["t0"]) == result["h3_frames"]
    assert result["gaps"] and result["gaps"][0]["key"] == "s0"
    assert "gap_without_fill" in {item["code"] for item in result["warnings"]}
    filled = dry_run(_spec(title="Short", shots=[shot], fill=[{"kind": "still", "still": "k"}]), mcp=mcp)
    assert filled["gaps"] == []


def test_auto_shots_stay_unexpanded_when_the_planner_is_missing(monkeypatch):
    import builtins
    real_import = builtins.__import__

    def blocked(name, globals=None, locals=None, fromlist=(), level=0):
        if name == "services.production_shot_plan":
            raise ImportError("hidden")
        return real_import(name, globals, locals, fromlist, level)

    monkeypatch.delitem(sys.modules, "services.production_shot_plan", raising=False)
    monkeypatch.setattr(builtins, "__import__", blocked)
    mcp, calls = _spy()
    result = dry_run(_spec(shots="auto"), mcp=mcp)
    assert calls == []
    assert result["expanded"] is False and result["shots"] == "auto"
    assert result["windows"] == []
    assert any(item["code"] == "shots_auto_unavailable" for item in result["warnings"])


def test_auto_shots_expand_when_the_planner_is_present(monkeypatch):
    module = types.ModuleType("services.production_shot_plan")
    module.plan_shots = lambda spec: {**spec, "shots": [{"key": "a", "kind": "still", "t0": 0, "line": 0, "still": "x"}]}
    monkeypatch.setitem(sys.modules, "services.production_shot_plan", module)
    mcp, calls = _spy()
    result = dry_run(_spec(title="Short", shots="auto"), mcp=mcp)
    assert calls == []
    assert result["expanded"] is True and result["shots"] == "expanded"
    assert result["windows"][0]["key"] == "a"
    assert "line_without_shot" not in {item["code"] for item in result["warnings"]}
    assert "shots_auto_unavailable" not in {item["code"] for item in result["warnings"]}


def test_handler_returns_before_the_thread_and_does_not_call_mcp(monkeypatch, tmp_path):
    def forbid(*_args, **_kwargs):
        raise AssertionError("production.run touched the studio")

    monkeypatch.setattr("services.music_production.loopback_mcp", forbid)
    monkeypatch.setattr("services.music_production.threading.Thread", forbid)
    handlers = command_handlers(lambda _name: str(tmp_path), forbid, forbid, forbid)
    started = time.perf_counter()
    result = asyncio.run(handlers[RUN]({
        "version": 1,
        "input": {"workspace": "ws", "production_id": "dry", "dry_run": True, "spec": _spec()},
    }))
    assert time.perf_counter() - started < 1
    report = result["result"]
    codes = {item["code"] for item in report["warnings"]}
    assert result["operation"] == RUN and report["running"] is False
    assert "line_without_shot" in codes and "title_too_long" in codes


def _quality_spec(**extra):
    lyrics = "\n".join(f"line {i}" for i in range(8))
    spec = {"title": "t", "song": {"lyrics": lyrics, "caption": "pop", "duration": 80, "bpm": 120, "seeds": [1, 2, 3]}, "style": {},
            "max_takes": 2, "shots": [{"key": "still0", "kind": "still", "line": 0, "span": 8, "still": "a.png"}], "fill": []}
    spec.update(extra)
    return spec


def test_a_mostly_still_video_is_flagged_before_any_gpu_work():
    report = dry_run(_quality_spec())
    assert report["motion"]["static_ratio"] == 1.0 and report["motion"]["longest_shot"] == "still0"
    codes = {item["code"] for item in report["warnings"]}
    assert {"too_static", "long_shot"} <= codes


def test_a_moving_video_with_retakes_and_seeds_has_no_quality_warnings():
    shots = [{"key": f"c{i}", "kind": "h3", "line": i, "frame": "f", "action": "a"} for i in range(8)]
    report = dry_run(_quality_spec(shots=shots))
    assert report["motion"]["static_ratio"] == 0.0 and report["motion"]["avg_shot_s"] == 10.0
    assert not {"too_static", "single_take", "few_song_seeds", "still_reused"} & {item["code"] for item in report["warnings"]}


def test_single_take_few_seeds_and_a_reused_still_are_named():
    shots = [{"key": f"s{i}", "kind": "still", "line": i, "still": "same.png"} for i in range(3)] + [{"key": "h", "kind": "h3", "line": 3, "span": 5, "frame": "f", "action": "a"}]
    spec = _quality_spec(shots=shots, max_takes=1)
    spec["song"]["seeds"] = [7]
    codes = {item["code"]: item for item in dry_run(spec)["warnings"]}
    assert codes["single_take"] and codes["few_song_seeds"]["seeds"] == 1 and codes["still_reused"]["shots"] == 3


def test_the_bar_follows_the_quality_profile():
    shots = [{"key": f"c{i}", "kind": "h3", "line": i, "frame": "f", "action": "a"} for i in range(4)] + [{"key": "s", "kind": "still", "line": 4, "span": 4, "still": "a.png"}]
    spec = _quality_spec(shots=shots)                                     # 80 s, 4 clips: 3 a minute, half the runtime on a still
    codes = {item["code"] for item in dry_run(spec)["warnings"]}
    assert {"too_static", "few_clips"} <= codes
    draft = {item["code"] for item in dry_run({**spec, "quality": "draft"})["warnings"]}
    assert "too_static" not in draft and "few_clips" not in draft          # a draft may be mostly stills
    assert "too_static" in {item["code"] for item in dry_run({**spec, "quality": "max"})["warnings"]}


def test_dry_run_plans_with_the_preset_and_profile_the_run_will_use():
    spec = {"title": "t", "quality": "draft", "song": {"lyrics": "[Verse]\na\nb\n[Chorus]\nc\nd", "caption": "pop", "duration": 24, "bpm": 120},
            "style": {"preset": "omarchy-desktop"}, "shots": "auto"}
    report = dry_run(spec)
    assert {row["kind"] for row in report["windows"] if not row["key"].startswith("fill")} == {"screen"}      # the desktop look: no clips, no singer
    assert report["h3_frames"] == 0


def test_a_native_look_with_no_generated_clips_is_not_told_it_has_too_few():
    shots = [{"key": f"s{i}", "kind": "screen", "line": i, "desktop": {"layout": "single", "apps": "mixed"}} for i in range(8)]
    codes = {item["code"] for item in dry_run(_quality_spec(shots=shots, quality="max"))["warnings"]}
    assert "few_clips" not in codes and "too_static" not in codes


def _wav(path, seconds):
    import wave
    with wave.open(str(path), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(1)
        out.setframerate(8000)
        out.writeframes(b"\x80" * int(8000 * seconds))


def _pilot_spec():
    """The pilot: six shots planned for 30 s over a song file that runs 115 s."""
    shots = [{"key": f"s{i}", "kind": "scene3d", "t0": i * 5, "scene3d": {"template": "two-shot"}} for i in range(5)]
    shots.append({"key": "title", "kind": "scene3d", "t0": 25, "t1": 30, "scene3d": {"template": "two-shot"}})
    return {"title": "Pilot", "quality": "draft", "song": {"file": "song.wav", "lyrics": "", "caption": "instrumental", "duration": 30, "bpm": 100},
            "style": {}, "shots": shots}


@pytest.mark.skipif(shutil.which("ffprobe") is None, reason="ffprobe reads the song file")
def test_song_file_length_drives_the_windows_and_warns_the_held_tail(tmp_path):
    _wav(tmp_path / "song.wav", 115)
    report = dry_run(_pilot_spec(), root=str(tmp_path))
    codes = {item["code"]: item for item in report["warnings"]}
    assert codes["song_duration_mismatch"]["spec_s"] == 30 and abs(codes["song_duration_mismatch"]["file_s"] - 115) < 0.1
    held = codes["held_tail"]
    assert held["key"] == "title" and held["shot_end"] == 30 and abs(held["seconds"] - 85) < 0.2
    assert report["motion"]["longest_shot"] == "title" and abs(report["motion"]["longest_shot_s"] - 90) < 0.2
    _wav(tmp_path / "song.wav", 30.4)
    fitted = {item["code"] for item in dry_run(_pilot_spec(), root=str(tmp_path))["warnings"]}
    assert not {"song_duration_mismatch", "held_tail"} & fitted


def test_without_a_readable_file_the_spec_duration_is_used(tmp_path):
    spec = _pilot_spec()
    for root in (None, str(tmp_path)):                      # no workspace, or no such file
        report = dry_run(spec, root=root)
        codes = {item["code"] for item in report["warnings"]}
        assert "song_duration_mismatch" not in codes and "held_tail" not in codes
        assert report["motion"]["longest_shot_s"] == 5.0
    spec["song"]["duration"] = 40
    assert {item["code"]: item for item in dry_run(spec)["warnings"]}["held_tail"]["seconds"] == 10.0


def test_an_h3_tail_is_left_to_gap_without_fill():
    shot = {"key": "s0", "kind": "h3", "t0": 0, "t1": 6, "frame": "f", "action": "a"}
    codes = {item["code"] for item in dry_run(_spec(title="Short", shots=[shot]))["warnings"]}
    assert "gap_without_fill" in codes and "held_tail" not in codes


def test_dry_run_shows_each_set_prompt_staging_and_the_look_it_left_out():
    spec = _spec(title="Short", style={"image": "Stop-motion figurine look. People dance in the street."},
                 sets={"square": {"prompt": "a village square"}, "far": {"prompt": "distant hills", "staging": "backdrop"},
                       "raw": {"prompt": "a market", "staging": "none"},
                       "town": {"kind": "diorama", "prompt": "a town", "houses": ["a red house", "a blue house"],
                                "ground": "cobble", "sky": "a clear night"}})
    sets = dry_run(spec)["sets"]
    assert sets["square"]["staging"] == "floor" and sets["square"]["prompt_sent"].startswith("An EMPTY set with nobody in it")
    assert sets["square"]["look_sentences_dropped"] == ["People dance in the street."]
    assert "Stop-motion figurine look." in sets["square"]["prompt_sent"]
    assert sets["far"]["prompt_sent"].endswith("wide view of the scenery, clear horizon, nobody in it, no text")
    assert sets["raw"] == {"staging": "none", "prompt_sent": "a market. Stop-motion figurine look. People dance in the street.",
                           "look_sentences_dropped": []}
    assert sets["town"] == {"staging": "diorama", "look_sentences_dropped": ["People dance in the street."]}
    wrong = dry_run(_spec(title="Short", sets={"roof": {"prompt": "a roof", "staging": "wall"}}))["sets"]["roof"]
    assert wrong == {"staging": "wall", "error": "sets.roof.staging must be one of floor, backdrop, none"}
    assert "sets" not in dry_run(_spec(title="Short"))


def test_dry_run_shows_what_auto_planning_filled_in_and_the_trailer_beats():
    lyrics = "[Verse]\nfirst line\nsecond line\n[Chorus]\nthird line\nfourth line\n"
    auto = dry_run(_spec(title="Short", song={"lyrics": lyrics, "caption": "pop", "duration": 30, "bpm": 120},
                         cast=[{"id": "hero", "sheet_prompt": "a hero"}], shots="auto",
                         section_actions={"scene": "a rainy rooftop"}))
    assert auto["auto_plan"]["scene"] == "a rainy rooftop" and auto["auto_plan"]["scene_from"] == "section_actions.scene"
    assert any(row.get("sing") for row in auto["windows"]) and not all(row.get("sing") for row in auto["windows"])
    assert "auto_plan" not in dry_run(_spec(title="Short"))
    trailer = dry_run(_spec(title="Short", song={"lyrics": "", "caption": "score", "duration": 40, "bpm": 120},
                            cast=[{"id": "hero", "sheet_prompt": "a hero"}], shots="auto", structure="trailer"))
    beats = {row["beat"]: row for row in trailer["windows"] if row.get("beat")}
    assert set(beats) == {"presentation", "tension", "escalation", "reveal", "close"}
    assert beats["presentation"]["action"].startswith("Slow establishing shot of the world")
    assert trailer["auto_plan"]["structure"] == "trailer"


def test_asset_plan_counts_first_pass_and_connects_templates_without_exposing_inputs():
    import copy
    import json
    mcp, calls = _spy()
    spec = _spec(
        style={"image_model": "qwen_image_21_turbo", "image_steps": 42},
        models={"hero": {"prompt": "private description", "rig": "humanoid"},
                "bird": {"glb": "private-folder/bird.glb", "rig": "flying"},
                "boat": {"prompt": "wooden toy"}},
        sets={"stage": {"kind": "room", "mold": "despacho", "skin": {"wall_back": {"image": "painted cabinets"}}},
              "kitchen": {"kind": "room", "prompt": "plain kitchen", "size": {"w": 4, "d": 5}, "floor": "oak", "walls": "white"},
              "village": {"kind": "diorama", "prompt": "village", "houses": ["cafe", "bakery"], "ground": "meadow", "sky": "sunny"},
              "forest": {"kind": "parallax", "prompt": "trees", "far": "hills", "mid": "oaks", "ground": "mossy rocks"},
              "hall": {"kind": "splat", "file": "private-folder/hall.ply"},
              "sea": {"prompt": "sea"}},
        shots=[{"kind": "scene3d", "key": "intro", "t0": 0, "scene3d": {
            "template": "dance-stage", "background": {"source": "stage"},
            "cast": {"subject_1": {"source": "hero", "clip": "idle"}, "group": {"sources": ["bird", "boat"]}}}}],
        fill=[{"kind": "scene3d", "scene3d": {"template": "product-orbit", "subject": "boat", "background": "sea"}}],
    )
    before = copy.deepcopy(spec)
    result = dry_run(spec, mcp=mcp)
    plan = result["procedural_assets"]
    assert calls == [] and spec == before
    assert plan["first_pass"] == {"images": 12, "meshes": 2, "rigs": 2}
    assert [row["kind"] for row in plan["sets"].values()] == ["room", "room_box", "diorama", "parallax", "splat", "painted"]
    assert plan["sets"]["village"]["images"] == {"house-1": "768x1024", "house-2": "768x1024", "sky": "1664x928"}
    assert plan["sets"]["hall"]["images"] == {} and plan["models"]["bird"]["source"] == "glb"
    assert plan["models"]["hero"]["image_steps"] == 8
    assert plan["models"]["hero"]["uses"] == [{"shot": "intro", "template": "dance-stage", "slot": "subject_1"}]
    assert [use["slot"] for use in plan["models"]["boat"]["uses"]] == ["group_2", "subject_1"]
    assert plan["sets"]["sea"]["uses"][0]["shot"] == "fill[0]"
    assert plan["sets"]["stage"]["uses"][0]["slot"] == "background"
    assert result["room_skin_images"] == 1 and result["room_box_images"] == 2
    assert "private" not in json.dumps(plan)
    assert "procedural_assets" not in dry_run(_spec())


def test_asset_preflight_in_dry_run_reports_shape_and_workspace_errors_without_mcp(tmp_path):
    mcp, calls = _spy()
    for entry in ({"models": {"late": {"glb": "missing.glb"}}},
                  {"models": {"late": {"from": "unknown"}}},
                  {"sets": {"late": {"kind": "splat", "prompt": "a hall"}}},
                  {"sets": {"late": {"kind": "splat", "file": "missing.ply"}}},
                  {"sets": {"late": {"kind": "room", "mold": "despacho", "skin": {"wall_back": {"image": {"asset": "missing.png"}}}}}},
                  {"models": {"late": {"prompt": "van", "rig": "vehicle", "animations": ["walk"]}}}):
        plan = dry_run(_spec(**entry), mcp=mcp, root=tmp_path, workspace="w", allow_thin=True)
        errors = [problem for problem in plan["blocking"] if problem["code"] == "invalid_asset"]
        assert errors and "late" in errors[0]["message"]
    assert calls == [] and not list(tmp_path.iterdir())


@pytest.mark.parametrize("source", [
    "/api/v1/unknown/ref.png", "/api/v1/file/no-workspace.png",
    "/api/v1/file/absent.png?workspace=w", "/api/v1/file/ref.png?workspace=w&workspace=w",
    "/api/v1/uploads/..%2Felsewhere.png", "https://example.test/invalid", {},
])
def test_bad_model_picture_sources_are_blocked_before_song_or_cast(tmp_path, source):
    mcp, calls = _spy()
    spec = _spec(stills={"design": source}, models={"toy": {"from": "design"}})
    result = dry_run(spec, mcp=mcp, root=tmp_path, workspace="w", allow_thin=True)
    assert result["procedural_assets"] == {"blocked": True}
    assert any(p["code"] == "invalid_asset" and "models.toy.from" in p["message"] for p in result["blocking"])
    assert calls == [] and not list(tmp_path.iterdir())


def test_picture_preflight_does_not_decode_or_hash_and_defers_unavailable_roots(tmp_path, monkeypatch):
    from services import studio_image_resources

    def unexpected(*args):
        raise AssertionError("a dry run must not hash an image")

    monkeypatch.setattr(studio_image_resources, "file_identity", unexpected)
    (tmp_path / "ref.png").write_bytes(b"placeholder")
    spec = _spec(cast=[{"id": "future", "sheet_prompt": "stub"}], models={
        "local": {"from": "/api/v1/file/ref.png?workspace=w"},
        "cast": {"from": "future"},
        "external": {"from": "/api/v1/file/ref.png?workspace=another"},
        "uploaded": {"from": "/api/v1/uploads/opaque.png"},
    })
    plan = dry_run(spec, root=tmp_path, workspace="w")
    assert plan["procedural_assets"]["first_pass"]["images"] == 4
    assert [path.name for path in tmp_path.iterdir()] == ["ref.png"]


@pytest.mark.parametrize("extra, field", [
    ({"style": {"image": ["invalid"]}}, "style.image"),
    ({"song": {"duration": {}}}, "song.duration"),
    ({"song": {"bpm": "no tempo"}}, "song.bpm"),
    ({"shots": [{"key": "bad", "kind": [], "t0": 0}]}, "shots[0].kind"),
    ({"shots": [{"key": ["bad"], "kind": "scene3d"}]}, "shots[0].key"),
    ({"shots": [{"key": "bad", "kind": "still", "t0": None}]}, "shots[0].t0"),
    ({"shots": [{"key": "bad", "kind": "still", "t1": float("inf")}]}, "shots[0].t1"),
    ({"shots": [{"key": "bad", "kind": "still", "line": 0, "span": -1}]}, "shots[0].span"),
    ({"fill": [{"kind": ["still"]}]}, "fill[0].kind"),
    ({"quality": []}, "quality"),
    ({"shots": "auto", "cast": 4}, "cast"),
    ({"max_takes": []}, "max_takes"),
    ({"style": {"preset": "missing-preset"}}, "preset"),
])
def test_bad_plan_fields_block_preview_and_execution_with_one_diagnostic(monkeypatch, extra, field):
    from services.music_production import ProductionError, validate_spec
    from services import production_image_defaults
    monkeypatch.setattr(production_image_defaults, "default_image_model", lambda: pytest.fail("unexpected GPU probe"))
    spec = _spec(sets={"stage": {"prompt": "plain backdrop"}}, **extra)
    report = dry_run(spec, allow_thin=True)
    assert not report["running"] and report["procedural_assets"] == {"blocked": True}
    assert report["windows"] == [] and report["warnings"] == []
    with pytest.raises(ProductionError) as caught:
        validate_spec(spec)
    assert report["blocking"] == [{"code": caught.value.code, "message": str(caught.value)}]
    assert field in str(caught.value)


@pytest.mark.parametrize("auto", [False, True])
def test_preview_expands_the_same_painted_look_without_probing_the_gpu(monkeypatch, auto):
    import copy
    from services import production_image_defaults
    from services.music_production import validate_spec
    from services.production_models import set_report
    spec = _spec(style={"preset": "anime"}, sets={"stage": {"prompt": "a hall"}})
    if auto:
        spec["shots"] = "auto"
    before = copy.deepcopy(spec)
    monkeypatch.setattr(production_image_defaults, "default_image_model", lambda: "qwen_image_21_turbo")
    expected = set_report(validate_spec(spec))
    monkeypatch.setattr(production_image_defaults, "default_image_model", lambda: pytest.fail("unexpected GPU probe"))
    report = dry_run(spec)
    assert report["sets"] == expected
    assert report["procedural_assets"]["sets"]["stage"]["image_model"] == "auto"
    assert spec == before


def test_documented_production_example_is_runnable_and_previews_only_first_pass_work(tmp_path):
    import json
    from pathlib import Path
    from services.music_production import validate_spec
    example = Path(__file__).resolve().parents[1] / "docs/development/examples/procedural-production.json"
    args = json.loads(example.read_text(encoding="utf-8"))
    assert args["input"]["dry_run"] is True
    mcp, calls = _spy()
    run = command_handlers(lambda _: str(tmp_path), lambda: str(tmp_path), lambda: "", lambda: "", mcp=mcp)[RUN]
    result = asyncio.run(run(args))["result"]
    assert result["dry_run"] and not result["running"] and not result["blocking"] and not result["warnings"]
    plan = result["procedural_assets"]
    assert plan["first_pass"] == {"images": 2, "meshes": 1, "rigs": 1}
    assert [use["template"] for use in plan["models"]["toy"]["uses"]] == ["product-orbit", "dance-stage"]
    assert plan["sets"]["study"]["images"] == {"wall_back": "1536x768"}
    assert calls == [] and not list(tmp_path.iterdir())
    validate_spec(args["input"]["spec"])


def test_line_span_cost_is_limited_to_the_lyrics_even_for_an_overlong_last_shot(monkeypatch):
    from services import production_dry_run as preview

    def bounded_range(*args):
        span = range(*args)
        assert len(span) <= 3, "the preview should never allocate lines outside the song"
        return span

    monkeypatch.setattr(preview, "range", bounded_range, raising=False)
    spec = _spec(shots=[{"key": "last", "kind": "still", "line": 1, "span": 10**12, "still": "k"}])
    spec["song"]["lyrics"] = "opening\nverse\nending"
    assert dry_run(spec)["lines_without_shot"] == [{"index": 0, "text": "opening"}]
