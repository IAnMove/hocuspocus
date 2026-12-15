"""Episode preparation uses the real planner, library edits and render gate. No generation services."""
from __future__ import annotations

from copy import deepcopy

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from routers.series_preparation import create_preparation_router
from services.series_episode_preparation import prepare_episode
from services.series_episode_staging import selection
from services.series_library import normalize_series_project
from services.series_native_render import (
    NativeRenderDeps,
    NativeRenderError,
    SeriesNativeRender,
)
from services.series_shot3d import wants_render
from services.series_templates import build_series

VOICE = {"provider": "local", "model": "qwen3_tts_customvoice", "voiceId": "vivian"}
ART = {"source": "/api/v1/file/actor.png?workspace=stage", "reviewState": "approved"}


def pilot(key="explainer", language="es"):
    series = build_series(key, "stage", language=language)
    kits = {}
    for actor in series["characters"]:
        kid = "kit-" + actor["id"]
        actor["voiceProfile"] = {"characterKitRef": {"id": kid, "workspace": "stage"}}
        kits[kid] = {"id": kid, "base": dict(ART), "voice": dict(VOICE), "mouth": {"closed": dict(ART)}}
    return series, next(iter(series["episodesById"].values())), kits


def first(report):
    return {row["id"]: row["choices"][0]["id"] for row in report["shots"] if row.get("choices")}


class Studio:
    def __init__(self, path, key="explainer", language="es"):
        self.series, self.episode, self.kits = pilot(key, language)
        self.writes = 0
        self.race = False
        self.root = str(path)
        app = FastAPI()
        app.include_router(create_preparation_router(self.change, self.read, lambda ws: self.kits, lambda ws: self.root))
        self.client = TestClient(app)
        self.url = f"/api/v1/series/{self.series['id']}/episodes/{self.episode['id']}/preparation"

    def read(self, ws):
        assert ws == "stage"
        return {"seriesById": {self.series["id"]: deepcopy(self.series)}}

    def change(self, ws, sid, edit):
        current = deepcopy(self.series)
        if self.race:
            current["revision"] += 1
        edit(current)
        current["revision"] += 1
        self.series = normalize_series_project(current, sid, ws)
        self.episode = self.series["episodesById"][self.episode["id"]]
        self.writes += 1
        return self.series

    def report(self, mixed=True, **options):
        response = self.client.get(self.url, params={"workspace": "stage", "mixed": mixed, "locale": "es", **options})
        assert response.status_code == 200, response.text
        return response.json()

    def stage(self, report, **fields):
        return self.client.post(self.url, json={"workspace": "stage", "mixed": True, "baseRevision": report["revision"],
                                                "locale": "es", "choices": first(report), **fields})

    def render(self):
        return SeriesNativeRender(NativeRenderDeps(call=lambda *_: pytest.fail("no tools"), workspace_dir=lambda _: self.root,
                                                  read_library=self.read, read_kits=lambda _: self.kits))


@pytest.mark.parametrize("language", ["en", "es"])
@pytest.mark.parametrize(("key", "cards"), [("explainer", 3), ("office-sitcom", 2), ("cutout-satire", 2)])
def test_starter_pilots_keep_title_cards_and_every_listener(tmp_path, language, key, cards):
    app = Studio(tmp_path, key, language)
    before = deepcopy(app.series)
    assert app.report(mixed=False)["suggested"] == 0
    report = app.report()
    assert report["total"] == 5 and not report["partial"]
    assert report["suggested"] == len(first(report)) == 5 - cards
    assert report == app.report() and app.writes == 0 and before == app.series
    assert list(tmp_path.iterdir()) == []
    for row in report["shots"]:
        if row.get("choices"):
            assert len({option["id"] for option in row["choices"]}) == len(row["choices"]) >= 2
            assert row["method"] == "animation_2d"
    reply = app.stage(report, stored=True)
    assert reply.status_code == 200, reply.text
    assert app.writes == 1 and reply.json()["revision"] == before["revision"] + 1
    assert reply.json()["series"] == app.series
    assert app.series["allowedProductionMethods"] == ["animation_2d", "generated_video", "animation_3d"]
    old = before["episodesById"][app.episode["id"]]["shots"]
    for shot, prior in zip(app.episode["shots"], old):
        assert wants_render(shot)
        assert shot["layout2d"] == prior["layout2d"] and shot["dialogueBeats"] == prior["dialogueBeats"]
        if prior["layout2d"].get("card"):
            assert shot == prior
        else:
            assert shot["productionMethod"] == "animation_3d"
            marks = shot["scene3d"]["cast"]
            assert [mark["characterId"] for mark in marks] == shot["visibleCharacterIds"]
            assert len({mark["objectId"] for mark in marks}) == len(marks)
    again = app.report()
    assert again["suggested"] == 0 and again["counts"] == {"ready": 5}
    assert sorted(again["changedShotIds"]) == sorted(app.render().stale_shots("stage", app.series["id"], app.episode["id"]))


def test_dialogue_camera_alternatives_stay_distinct_and_can_be_applied_one_at_a_time(tmp_path):
    app = Studio(tmp_path)
    report = app.report()
    row = report["shots"][1]
    choice = row["choices"][1]
    reply = app.stage(report, choices={row["id"]: choice["id"]})
    assert reply.status_code == 200 and reply.json()["shotIds"] == [row["id"]]
    assert "series" not in reply.json()
    assert app.episode["shots"][1]["scene3d"] == choice["patch"]["scene3d"]
    assert app.episode["shots"][3]["productionMethod"] == "animation_2d"
    assert app.report()["suggested"] == 1
    assert app.stage(report).status_code == 409


def test_rejects_stale_unknown_or_empty_selections_without_partial_writes(tmp_path):
    app = Studio(tmp_path)
    before = deepcopy(app.series)
    report = app.report()
    assert app.stage(report, choices={}).status_code == 422
    assert app.stage(report, choices={**first(report), "s01": "not-an-option"}).status_code == 422
    assert app.stage(report, choices={"s02": {"template": "two-shot"}}).status_code == 422
    assert app.stage(report, mixed=False).status_code == 422
    assert app.stage(report, baseRevision=True).status_code == 422
    assert app.stage(report, episodeId="other").status_code == 422
    app.race = True
    assert app.stage(report).status_code == 409
    assert app.writes == 0 and app.series == before
    assert app.client.get(app.url.replace(app.series["id"], "unknown"), params={"workspace": "stage"}).status_code == 404


@pytest.mark.parametrize("patch", [
    {"approvedAttemptId": "final"},
    *({"attempts": [{"id": "x", "status": state}]} for state in ("queued", "running", "cancelling", "completed")),
    {"productionMethod": "generated_video"}, {"productionMethod": "imported_video"},
    {"layout2d": {"camera": "pull", "framing": "close"}}, {"scene3d": {"template": "two-shot"}},
    {"dialogueBeats": [{"id": "d", "characterId": "host", "text": "Hi", "castIndex": 0}]},
    {"layout2d": {"cast": [{"characterId": "host"}, {"characterId": "host"}]}},
])
def test_keep_other_work_in_place(tmp_path, patch):
    app = Studio(tmp_path)
    app.episode["shots"][1].update(deepcopy(patch))
    assert "s02" not in first(app.report())


def test_explains_partial_coverage_before_saving_and_skips_no_configured_shot(tmp_path):
    app = Studio(tmp_path)
    for shot in app.episode["shots"][1:]:
        shot["productionMethod"] = "animation_3d"
    report = app.report(mixed=False)
    assert report["partial"] and report["readyShotIds"] == ["s01"]
    assert all(row["issues"] == ["missing_scene"] for row in report["shots"][1:])
    assert first(report)["s05"] == first(report)["s03"] == "card"
    assert app.stage(report, mixed=False).status_code == 200
    assert app.report()["readyShotIds"] == ["s01", "s02", "s03", "s04", "s05"]


def test_empty_cast_pin_voice_mouth_and_pose_have_different_fixes(tmp_path):
    app = Studio(tmp_path)
    app.kits.clear()
    result = app.report()
    assert result["readyShotIds"] == ["s01", "s03", "s05"]
    assert result["shots"][1]["cast"][0]["issues"] == ["missing_kit"]
    app.episode["kitPins"] = {"kit-host": 3}
    assert app.report()["shots"][1]["cast"][0]["issues"] == ["kit_revision_missing"]
    del app.episode["kitPins"]
    app.kits.update({"kit-host": {"base": ART}, "kit-guest": {"voice": VOICE}})
    host, guest = app.report()["shots"][1]["cast"]
    assert host["issues"] == ["no_voice", "mouths_not_ready"]
    assert guest["issues"] == ["pose_not_ready"]
    assert "source" not in str(host) and "voiceId" not in str(guest)


def test_review_and_manual_plans_are_preserved(tmp_path):
    app = Studio(tmp_path)
    app.episode["review"] = {"mode": "plan", "shots": {"s02": {"plan": "approved"}}}
    report = app.report()
    assert report["readyShotIds"] == ["s02"]
    assert report["shots"][0]["wait"] == "plan"
    assert "s02" not in first(report)
    app.episode["languageVersions"] = {"english": {"approvedAttemptIds": {"s04": "other"}}}
    assert first(app.report()) == {}


def test_voiceover_stays_off_screen_and_does_not_consume_a_mark(tmp_path):
    app = Studio(tmp_path)
    shot = app.episode["shots"][1]
    shot["dialogueBeats"].append({"id": "n", "characterId": "radio", "text": "Hola"})
    row = app.report()["shots"][1]
    assert row["cast"][-1]["role"] == "voiceover"
    assert len(row["choices"][0]["patch"]["scene3d"]["cast"]) == 2


def test_location_room_has_priority_over_generic_suggestions(tmp_path):
    app = Studio(tmp_path, "office-sitcom")
    room = app.series["locations"][0]
    room["set3d"] = {"mold": "office"}
    report = app.report()
    assert report["shots"][1]["reason"] == "room_limit"
    assert report["shots"][2]["reason"] == "room_pending"
    room["set3dBuilt"] = {"templates": {"ots_a": "user-a", "two_shot": "user-b", "close_1": "user-c"}}
    rows = app.report()["shots"]
    choices = rows[2]["choices"]
    assert [item["id"] for item in choices] == ["two_shot", "close_1"]
    assert all(item["room"] for item in choices)
    assert "ots_a" in [item["id"] for item in rows[3]["choices"]]


def test_solo_shot_never_points_at_the_empty_partner_or_repeats_a_choice(tmp_path):
    solo = Studio(tmp_path).report()["shots"][3]
    assert len({choice["id"] for choice in solo["choices"]}) == len(solo["choices"]) == 3
    for choice in solo["choices"]:
        scene = choice["patch"]["scene3d"]
        assert scene["roomCamera"] in ("close_1", "two_shot", "wide")
        assert scene["trimCast"] and choice["unusedMarks"] == ["subject_2"]
        assert [role["objectId"] for role in scene["cast"]] == ["subject_1"]


def test_group_blocking_uses_only_the_required_marks(tmp_path):
    group = Studio(tmp_path, "office-sitcom").report()["shots"][1]
    proposal = group["choices"][0]
    assert proposal["unusedMarks"] == ["person_4", "person_5"]
    assert proposal["patch"]["scene3d"]["trimCast"] is True


def test_language_readiness_uses_translation_and_the_version_voice(tmp_path):
    app = Studio(tmp_path)
    original_lines = {beat["id"]: beat["text"] for shot in app.episode["shots"] for beat in shot["dialogueBeats"]}
    app.episode["languageVersions"] = {"english": {"dialogue": {}, "cards": {}, "approvedAttemptIds": {}}}
    row = app.report(language="english")["shots"][1]
    assert row["issues"] == ["untranslated"] and not row.get("choices")
    assert row["cast"][0]["issues"] == ["no_voice"]
    app.episode["languageVersions"]["english"]["dialogue"] = original_lines
    for kit in app.kits.values():
        kit["voicesByLanguage"] = {"english": VOICE}
    assert app.report(language="english")["counts"] == {"ready": 5}


def test_do_not_suggest_rendering_a_face_decal_as_a_whole_3d_actor(tmp_path):
    app = Studio(tmp_path)
    kit = app.kits["kit-host"]
    kit["name"] = "Una cara"
    assert app.stage(app.report()).status_code == 200
    assert "s04" in app.report()["readyShotIds"]
    kit["provenance"] = [{"method": "blob-face", "traits": {}}]
    report = app.report()
    assert "s04" not in report["readyShotIds"]
    assert report["shots"][3]["cast"][0]["issues"] == ["face_without_body"]


def test_only_the_speaking_copy_needs_mouths(tmp_path):
    app = Studio(tmp_path)
    shot = app.episode["shots"][1]
    shot["layout2d"]["cast"] = [{"characterId": "host"}, {"characterId": "host"}]
    shot["dialogueBeats"] = [{"characterId": "host", "id": "test", "text": "Aquí.", "castIndex": 1}]
    app.kits["kit-host"].pop("mouth")
    silent, speaker = app.report()["shots"][1]["cast"]
    assert silent["role"] == "listener" and silent["issues"] == []
    assert speaker["role"] == "speaker" and speaker["issues"] == ["mouths_not_ready"]
    shot["dialogueBeats"][0].pop("castIndex")
    assert app.report()["shots"][1]["cast"][0] == speaker


def test_a_dub_is_not_a_completed_take_in_other_languages(tmp_path):
    app = Studio(tmp_path)
    shot = app.episode["shots"][1]
    shot["attempts"] = [{"id": "one", "status": "completed", "outputAssetIds": ["clip"]}]
    app.series["assets"] = {"clip": {"metadata": {"language": "spanish"}}}
    assert app.report()["shots"][1]["status"] == "review"
    original_lines = {beat["id"]: beat["text"] for beat in shot["dialogueBeats"]}
    app.episode["languageVersions"] = {"english": {"dialogue": original_lines, "cards": {}, "approvedAttemptIds": {}}}
    for kit in app.kits.values():
        kit["voicesByLanguage"] = {"english": VOICE}
    assert app.report(language="english")["shots"][1]["status"] == "ready"
    app.series["assets"]["clip"]["metadata"]["language"] = "english"
    assert app.report()["shots"][1]["status"] == "ready"
    assert app.report(language="english")["shots"][1]["status"] == "review"


def test_missing_kit_for_hidden_cast_or_blank_line_matches_render_preflight(tmp_path):
    app = Studio(tmp_path)
    shot = app.episode["shots"][1]
    shot["dialogueBeats"].append({"id": "blank", "text": "", "characterId": "narrator"})
    report = app.report()
    assert "s02" not in report["readyShotIds"]
    actor = report["shots"][1]["cast"][-1]
    assert actor["role"] == "reference" and actor["issues"] == ["missing_kit"]
    with pytest.raises(NativeRenderError) as failure:
        app.render().start("stage", app.series["id"], app.episode["id"], shot_ids=["s02"])
    assert failure.value.code == "missing_kits"


def test_incomplete_or_stale_checked_selection_cannot_start_a_job(tmp_path, monkeypatch):
    app = Studio(tmp_path)
    app.episode["shots"][1]["productionMethod"] = "animation_3d"
    native = app.render()
    launched = []
    monkeypatch.setattr(native, "_launch", lambda _, job: launched.append(job))
    args = ("stage", app.series["id"], app.episode["id"])
    for ids, revision, code in [([], 1, "empty_selection"), (["s01"], 100, "preparation_changed"),
                                 (["s01", "s02"], 1, "preparation_changed")]:
        with pytest.raises(NativeRenderError) as failure:
            native.start(*args, shot_ids=ids, base_revision=revision)
        assert failure.value.code == code
    assert launched == []
    report = app.report()
    job = native.start(*args, shot_ids=report["readyShotIds"], changed=True, base_revision=report["revision"])
    assert [row["shotId"] for row in job["items"]] == report["readyShotIds"]
    assert len(launched) == 1


def test_saved_source_that_disappeared_needs_attention(tmp_path):
    series, episode, kits = pilot()
    episode["shots"][1].update(productionMethod="animation_3d", scene3d={"scene": "lost.scene.json", "cast": []})
    row = prepare_episode(series, episode, kits, str(tmp_path))["shots"][1]
    assert row["status"] == "blocked" and "missing_scene_file" in row["issues"]


def test_large_cast_is_reported_instead_of_truncated(tmp_path):
    series, episode, _ = pilot()
    shot = episode["shots"][1]
    shot.update(productionMethod="animation_3d", visibleCharacterIds=[f"actor_{i}" for i in range(10)])
    assert prepare_episode(series, episode, {}, str(tmp_path))["shots"][1]["reason"] == "no_slots"
    with pytest.raises(ValueError):
        selection(series, episode, {"s02": "group-line-four"}, False, "en")
