"""An episode from a compact bilingual script, then rendered and cut in every language with one call."""
import time

import pytest

from services.series_produce import ProduceDeps, ProduceError, SeriesProduce
from services.series_script import ScriptError, apply_script
from services.series_stop_motion import read_fields

FILES = {"mus-theme-es.wav", "mus-theme-en.wav", "sfx-pen.wav", "prop-key.png", "mars.world3d.scene.json"}


def project():
    character = lambda cid: {"id": cid, "name": cid.title(), "voiceProfile": {"characterKitRef": {"id": f"kit-{cid}"}}}
    return {"id": "uv", "revision": 4, "spokenLanguage": "Español de España",
            "characters": [character("kevin"), character("gary"), character("elon"), {"id": "nokit"}],
            "locations": [{"id": "garage", "variants": [{"id": "night"}]}, {"id": "mars", "variants": []}],
            "episodesById": {"ep1": {"id": "ep1", "number": 1, "shots": [{"id": "e1s00"}]}}}


VOICE = {"model": "qwen3_tts_customvoice", "voiceId": "ryan"}
EN = {"voice": VOICE, "voicesByLanguage": {"english": VOICE}}
KITS = {"kit-kevin": {"poses": {"panic": {}}, **EN}, "kit-gary": {"poses": {}, **EN}, "kit-elon": {"poses": {"phone": {}}, **EN}}

SCRIPT = {
    "title": {"es": "El vecino", "en": "The Neighbour"}, "premise": {"es": "Llega Mark."},
    "scenes": [{"id": "cold_open", "location": "garage", "variant": "night", "purpose": "Kevin oye un camión"},
               {"id": "mars", "location": "mars"}],
    "shots": [
        {"scene": "cold_open", "framing": "title", "duration": 6, "music": {"file": "mus-theme-es.wav", "en": "mus-theme-en.wav", "volume": 0.9},
         "card": {"kind": "title", "es": ["VALLE", "Episodio 3"], "en": ["VALLEY", "Episode 3"]}},
        {"scene": "cold_open", "framing": "two", "camera": "push",
         "cast": [["kevin", "panic", 30, {"enterFrom": "left"}], {"characterId": "gary", "x": 70}],
         "lines": [{"who": "kevin", "es": "¿Oyes eso?", "en": "Hear that?"},
                   {"who": "gary", "es": "...No.", "en": "...No.", "pauseBefore": 1.2}],
         "sfx": [{"file": "sfx-pen.wav", "line": 1, "anchor": "end"}], "fx": [{"kind": "confetti", "line": 1}],
         "props": [{"file": "prop-key.png", "x": 12, "y": 74}], "timing": {"intro": 1.0}},
        {"scene": "mars", "kind": "3d", "framing": "medium", "lines": [{"who": "elon", "es": "Marte.", "en": "Mars."}],
         "scene3d": {"scene": "mars.world3d.scene.json", "cast": [{"characterId": "elon", "objectId": "elon", "poseId": "phone"}]}},
    ],
}


class Series:
    """The series tools as LocalMcp returns them, over an in-memory project."""

    def __init__(self):
        self.series, self.calls = project(), []

    def read(self):
        return self.series

    def episode_patch(self):
        """The ``input`` of the ``series.episode.update`` call (a script that adds a method to the series calls ``series.update`` first)."""
        return next(data for tool, data in self.calls if tool == "series.episode.update")

    def __call__(self, tool, arguments):
        data = arguments["input"]
        self.calls.append((tool, data))
        if tool == "series.episode.create":
            self.series["episodesById"]["ep2"] = {"id": "ep2", "number": 2, "shots": [], **data["episode"]}
            self.series["revision"] += 1
            return {"version": 1, "status": "completed", "result": {"episode": {"id": "ep2"}}}
        if tool == "series.episode.update":
            assert data["base_revision"] == self.series["revision"]
            return {"result": {"episode": {"id": data["episode_id"]}}}
        if tool == "series.episode.language_version.set":
            return {"result": {"missingLines": []}}
        if tool == "series.update":
            assert data["base_revision"] == self.series["revision"]
            self.series.update(data["series"])
            self.series["revision"] += 1
            return {"result": {"series": {"id": self.series["id"], "revision": self.series["revision"]}}}
        raise AssertionError(tool)


def test_a_script_becomes_an_episode_with_its_ids_layout_and_language_versions():
    tools = Series()
    result = apply_script(tools, tools.read, KITS, FILES, "cast", SCRIPT)
    assert result["episodeId"] == "ep2" and result["shots"] == ["e2s00", "e2s01", "e2s02"]
    assert result["languages"] == ["spanish", "english"] and result["missingLines"] == {"english": []}
    created = tools.calls[0][1]["episode"]
    assert created == {"title": "El vecino", "premise": "Llega Mark."}
    episode = tools.calls[1][1]["episode"]
    assert [scene["id"] for scene in episode["script"]] == ["e2_cold_open", "e2_mars"]
    assert episode["script"][0]["participatingCharacterIds"] == ["gary", "kevin"]
    card, talk, mars = episode["shots"]
    assert card["durationSeconds"] == 6.0 and card["locationVariantId"] == "night"
    assert card["layout2d"]["card"] == {"kind": "title", "title": "VALLE", "body": "Episodio 3"}
    assert card["layout2d"]["music"] == {"file": "mus-theme-es.wav", "volume": 0.9, "start": 0}
    assert talk["layout2d"]["cast"][0] == {"characterId": "kevin", "poseId": "panic", "x": 30, "enterFrom": "left"}
    assert talk["dialogueBeats"][1] == {"id": "e2s01_b1", "characterId": "gary", "emotion": "", "delivery": "", "text": "...No.", "pauseBefore": 1.2}
    assert talk["speakingCharacterIds"] == ["gary", "kevin"] and "durationSeconds" not in talk, "a spoken shot takes its take's length"
    assert talk["layout2d"]["timing"] == {"intro": 1.0} and talk["layout2d"]["fx"] == [{"kind": "confetti", "line": 1}]
    assert mars["productionMethod"] == "animation_3d" and mars["scene3d"]["cast"][0]["objectId"] == "elon"
    english = tools.calls[2][1]
    assert english["language"] == "english" and english["title"] == "The Neighbour"
    assert english["dialogue"] == {"e2s01_b0": "Hear that?", "e2s01_b1": "...No.", "e2s02_b0": "Mars."}
    assert english["cards"] == {"e2s00": {"title": "VALLEY", "body": "Episode 3"}} and english["music"] == {"e2s00": "mus-theme-en.wav"}


def test_every_problem_is_listed_before_anything_is_written():
    tools = Series()
    bad = {"scenes": [{"id": "a", "location": "garage", "variant": "dawn"}], "shots": [
        {"scene": "a", "framing": "dutch", "cast": [["kevin", "dance"], ["nokit"], ["ghost"]],
         "lines": [{"who": "kevin", "en": "Only English."}, {"who": "ghost", "es": "Bu."}],
         "music": {"file": "missing.wav"}, "sfx": [{"file": "nope.wav"}], "fx": [{"kind": "sparkle-unicorn"}],
         "card": {"kind": "poster"}},
        {"scene": "b", "kind": "3d", "scene3d": {"template": "user-mars"}},
        {"scene": "a", "kind": "3d", "scene3d": {"scene": "gone.world3d.scene.json"}}]}
    with pytest.raises(ScriptError) as raised:
        apply_script(tools, tools.read, KITS, FILES, "cast", bad)
    problems = raised.value.problems
    expected = ["location garage has no variant dawn", "framing must be one of", "kevin has no pose dance (poses: base, panic)",
                "nokit has no Character Kit", "unknown character ghost", "line 0 has no spanish text", "line 1 has an unknown speaker ghost",
                "file missing.wav is not in the workspace", "file nope.wav is not in the workspace", "unknown effect sparkle-unicorn",
                "card kind must be one of", "shot 1 (e2s01): unknown scene b", "file gone.world3d.scene.json is not in the workspace"]
    for text in expected:
        assert any(text in problem for problem in problems), (text, problems)
    assert tools.calls == [], "nothing is written while the script has problems"


def test_a_document_card_is_stored_and_a_long_one_warns_without_blocking():
    tools = Series()
    script = {"scenes": [{"id": "a", "location": "garage"}], "shots": [
        {"scene": "a", "duration": 4, "lines": [{"who": "kevin", "es": "Leo.", "en": "I read."}],
         "card": {"kind": "document", "style": "letter", "reveal": "typewriter",
                  "date": "8 de octubre", "signature": "Ana",
                  "es": ["Carta", "Hoy el río iba alto."], "en": ["Letter", "The river was high."]}},
        {"scene": "a", "duration": 4, "card": {"kind": "document", "style": "file",
                                               "es": ["Expediente", ("palabra " * 200)[:1200]]}},
        {"scene": "a", "duration": 3, "card": {"kind": "document", "style": "file", "reveal": "pan",
                                               "es": ["Expediente", ("palabra " * 200)[:1200]]}},
    ]}
    checked = apply_script(tools, tools.read, KITS, FILES, "cast", script, check_only=True)
    # Other script warnings (a speaker not on screen) may sit beside it: the long document is the one this checks.
    # The grouped shape of every script warning: one per document title, with its shots.
    assert {"code": "document_text_too_long", "subject": "Expediente", "shots": ["e2s01", "e2s02"],
            "message": "Expediente: the document does not fit at the minimum readable size (shots e2s01, e2s02)"} in checked["warnings"]
    assert all({"code", "subject", "shots", "message"} <= set(item) and isinstance(item["shots"], list) for item in checked["warnings"])
    assert tools.calls == []
    apply_script(tools, tools.read, KITS, FILES, "cast", script)
    card = tools.calls[1][1]["episode"]["shots"][0]["layout2d"]["card"]
    assert card == {"kind": "document", "style": "letter", "reveal": "typewriter", "title": "Carta",
                    "body": "Hoy el río iba alto.", "date": "8 de octubre", "signature": "Ana"}
    english = tools.calls[2][1]["cards"]["e2s00"]
    assert english == {"title": "Letter", "body": "The river was high."}


def test_a_document_style_must_be_one_of_the_five():
    tools = Series()
    script = {"scenes": [{"id": "a", "location": "garage"}], "shots": [
        {"scene": "a", "card": {"kind": "document", "style": "poster", "es": ["A", "B"]}}]}
    with pytest.raises(ScriptError) as raised:
        apply_script(tools, tools.read, KITS, FILES, "cast", script)
    assert any("card style must be letter, typed, newspaper, telegram or file" in problem for problem in raised.value.problems)
    assert tools.calls == []


def test_a_shot_hears_and_a_bad_hearing_writes_nothing():
    tools = Series()
    script = {"scenes": [{"id": "a", "location": "garage"}], "shots": [
        {"scene": "a", "duration": 3, "hearing": "muffled", "lines": [{"who": "kevin", "es": "Leo.", "en": "I read."}]},
        {"scene": "a", "duration": 3, "hearing": "deaf", "sfx": [{"file": "sfx-pen.wav", "keepInDeaf": True}]},
        {"scene": "a", "duration": 3, "hearing": "normal"},
    ]}
    apply_script(tools, tools.read, KITS, FILES, "cast", script)
    stored = tools.calls[1][1]["episode"]["shots"]
    assert stored[0]["layout2d"]["hearing"] == "muffled"
    assert stored[1]["layout2d"]["hearing"] == "deaf" and stored[1]["layout2d"]["sfx"][0]["keepInDeaf"] is True
    assert "hearing" not in stored[2]["layout2d"]
    refused = Series()
    bad = {"scenes": [{"id": "a", "location": "garage"}], "shots": [{"scene": "a", "hearing": "loud"}]}
    with pytest.raises(ScriptError) as raised:
        apply_script(refused, refused.read, KITS, FILES, "cast", bad)
    assert any("hearing must be one of" in problem for problem in raised.value.problems)
    assert refused.calls == []


def test_check_only_and_rewriting_an_existing_episode():
    tools = Series()
    checked = apply_script(tools, tools.read, KITS, FILES, "cast", SCRIPT, check_only=True)
    estimate = checked.pop("estimate")
    assert checked == {"checked": True, "number": 2, "shots": ["e2s00", "e2s01", "e2s02"], "original": "spanish",
                       "languages": ["spanish", "english"], "warnings": []} and tools.calls == []
    assert estimate["method"] == "default_rate" and [item["id"] for item in estimate["perShot"]] == checked["shots"]
    assert estimate["perShot"][0]["seconds"] == 6.0, "a title card keeps the length the script asked for"
    rewritten = apply_script(tools, tools.read, KITS, FILES, "cast", {**SCRIPT, "shots": SCRIPT["shots"][:1]}, episode_id="ep1")
    assert rewritten["shots"] == ["e1s00"] and [tool for tool, _ in tools.calls][0] == "series.episode.update"
    with pytest.raises(ScriptError):
        apply_script(tools, tools.read, KITS, FILES, "cast", SCRIPT, episode_id="ep9")


class Production:
    """render_native and assembly as the produce job sees them; the first English render fails a shot once."""

    def __init__(self, fail_english=1, stopped=()):
        self.calls, self.fail_english, self.jobs, self.stopped = [], fail_english, {}, set(stopped)

    def __call__(self, tool, arguments):
        data = arguments["input"]
        self.calls.append((tool, data))
        if tool == "series.episode.render_native":
            language = data.get("language", "spanish")
            job_id = f"native-{language}"
            self.jobs[job_id] = "cancelled" if language in self.stopped else "failed" if language == "english" and self.fail_english else "completed"
            return {"result": {"job": {"jobId": job_id, "status": "queued"}}}
        if tool == "series.episode.render_native.status":
            status = self.jobs[data["job_id"]]
            items = [{"shotId": "e2s01", "status": "failed", "error": "export crashed"}] if status == "failed" else []
            return {"result": {"job": {"jobId": data["job_id"], "status": status, "items": items, "message": status}}}
        if tool == "series.episode.render_native.resume":
            if data["job_id"] == "native-english":
                self.fail_english = max(0, self.fail_english - 1)
            self.jobs[data["job_id"]] = "failed" if data["job_id"] == "native-english" and self.fail_english else "completed"
            return {"result": {"job": {"status": "queued"}}}
        if tool == "series.assembly.start":
            return {"result": {"job": {"jobId": f"cut-{data.get('language', 'spanish')}", "status": "queued"}}}
        if tool == "series.assembly.status":
            language = data["job_id"].split("-", 1)[1]
            return {"result": {"job": {"status": "completed", "assetId": f"asset-{language}", "filename": f"{language}.mp4"}}}
        raise AssertionError(tool)


def producer(tmp_path, tools):
    series = project()
    series["episodesById"]["ep2"] = {"id": "ep2", "languageVersions": {"english": {}}}
    series["assets"] = {"asset-spanish": {"metadata": {"subtitles": {"file": "spanish.subtitled.mp4", "srt": "spanish.srt"},
                                                       "loudness": {"after": {"lufs": -16.0}}}}}
    return SeriesProduce(ProduceDeps(call=tools, workspace_dir=lambda _ws: str(tmp_path), read_library=lambda _ws: {"seriesById": {"uv": series}},
                                     sleep=lambda _s: None, poll_seconds=0))


def finished(service, job_id):
    for _ in range(200):
        job = service.status("cast", job_id)
        if job["status"] not in ("queued", "running", "cancelling"):
            return job
        time.sleep(0.02)
    raise AssertionError(service.status("cast", job_id))


def test_produce_renders_every_language_then_cuts_each_one(tmp_path):
    tools = Production()
    service = producer(tmp_path, tools)
    job = service.start("cast", "uv", "ep2")
    assert [(step["kind"], step["language"]) for step in job["steps"]] == [
        ("render", "spanish"), ("render", "english"), ("assemble", "spanish"), ("assemble", "english")]
    done = finished(service, job["jobId"])
    assert done["status"] == "completed", done
    renders = [data for tool, data in tools.calls if tool == "series.episode.render_native"]
    assert renders[0] == {"workspace": "cast", "series_id": "uv", "episode_id": "ep2", "approve": True}
    assert renders[1]["language"] == "english"
    assert [tool for tool, _ in tools.calls].count("series.episode.render_native.resume") == 1, "a failed shot is retried once"
    cuts = [data for tool, data in tools.calls if tool == "series.assembly.start"]
    assert cuts[0]["burn_subtitles"] is True and "language" not in cuts[0] and cuts[1]["language"] == "english"
    assert done["chapters"]["spanish"] == {"assetId": "asset-spanish", "file": "spanish.mp4", "subtitledFile": "spanish.subtitled.mp4",
                                           "srt": "spanish.srt", "loudness": {"lufs": -16.0}}
    assert done["chapters"]["english"]["file"] == "english.mp4"


def test_a_render_that_keeps_failing_stops_before_cutting_and_resumes(tmp_path):
    tools = Production(fail_english=3)
    service = producer(tmp_path, tools)
    failed = finished(service, service.start("cast", "uv", "ep2")["jobId"])
    assert failed["status"] == "failed" and "e2s01: export crashed" in failed["steps"][1]["error"]
    assert not any(tool == "series.assembly.start" for tool, _ in tools.calls)
    tools.fail_english = 1
    resumed = finished(service, service.resume("cast", failed["jobId"])["jobId"])
    assert resumed["status"] == "completed" and sorted(resumed["chapters"]) == ["english", "spanish"]
    assert [tool for tool, _ in tools.calls].count("series.episode.render_native") == 2, "resume reuses the render job"


def test_resuming_a_cancelled_production_resumes_its_stopped_render(tmp_path):
    tools = Production(fail_english=0, stopped={"spanish"})
    service = producer(tmp_path, tools)
    done = finished(service, service.start("cast", "uv", "ep2", languages=["spanish"])["jobId"])
    assert done["status"] == "completed", done
    assert [tool for tool, _ in tools.calls].count("series.episode.render_native.resume") == 1, "the stopped render goes on"


def test_producing_again_renders_only_out_of_date_shots_and_rerender_renders_them_all(tmp_path):
    tools, stale = Production(fail_english=0), {"spanish": ["e2s03"], "english": []}
    base = producer(tmp_path, tools)
    service = SeriesProduce(ProduceDeps(call=tools, workspace_dir=base.deps.workspace_dir, read_library=base.deps.read_library,
                                        stale_shots=lambda _ws, _series, _episode, language: stale[language],
                                        sleep=lambda _s: None, poll_seconds=0))
    done = finished(service, service.start("cast", "uv", "ep2")["jobId"])
    assert done["status"] == "completed", done
    renders = [data for tool, data in tools.calls if tool == "series.episode.render_native"]
    assert renders == [{"workspace": "cast", "series_id": "uv", "episode_id": "ep2", "approve": True, "shot_ids": ["e2s03"]}]
    assert done["steps"][1]["progress"].startswith("Every shot already has"), "nothing to render in English: straight to the cut"
    assert done["steps"][1]["progressCount"] == {"done": 0, "total": 0}
    assert sorted(done["chapters"]) == ["english", "spanish"]
    tools.calls.clear()
    again = finished(service, service.start("cast", "uv", "ep2", rerender=True)["jobId"])
    assert again["status"] == "completed" and again["rerender"] is True
    assert [("shot_ids" in data) for tool, data in tools.calls if tool == "series.episode.render_native"] == [False, False]


def test_produce_refuses_a_language_without_a_version(tmp_path):
    service = producer(tmp_path, Production())
    with pytest.raises(ProduceError) as raised:
        service.start("cast", "uv", "ep2", languages=["spanish", "french"])
    assert raised.value.code == "no_version"
    with pytest.raises(ProduceError):
        service.start("cast", "uv", "nope")


def test_produce_is_refused_while_a_line_of_the_episode_is_recording(tmp_path):
    from services.series_native_render import recording_episode
    service = producer(tmp_path, Production())
    service.deps.voice_jobs = lambda _workspace: [{"jobId": "voice-1", "episodeId": "ep2", "status": "running"}]
    with pytest.raises(ProduceError) as raised:
        service.start("cast", "uv", "ep2", languages=["spanish"])
    assert (raised.value.code, raised.value.status) == ("voice_running", 409)
    assert not recording_episode([{"jobId": "voice-1", "episodeId": "ep1", "status": "running"}], "ep2")


def test_a_production_cut_by_a_restart_is_interrupted_and_resumes(tmp_path):
    from services.series_jobs import SeriesJobStore
    tools = Production(fail_english=0)
    service = producer(tmp_path, tools)
    store = SeriesJobStore(str(tmp_path), "produce")
    store.save({"jobId": "produce-orphan", "workspace": "cast", "seriesId": "uv", "episodeId": "ep2", "original": "spanish",
                "languages": ["spanish"], "burnSubtitles": True, "status": "running", "createdAt": time.time(), "message": "Render spanish",
                "steps": [{"kind": "render", "language": "spanish", "status": "running", "jobId": "native-gone"},
                          {"kind": "assemble", "language": "spanish", "status": "queued"}], "chapters": {}})
    seen = service.status("cast", "produce-orphan")
    assert seen["status"] == "interrupted" and "restarted" in seen["message"] and seen["steps"][0]["status"] == "queued"
    started = service.start("cast", "uv", "ep2", languages=["spanish"])
    assert finished(service, started["jobId"])["status"] == "completed", "the orphan does not block a new production"
    # The render the orphan was waiting for is gone with the old server: resuming asks for a new one.
    tools.jobs["native-gone"] = None

    class Gone(Production):
        pass
    original_call = tools.__call__

    def call(tool, arguments):
        if tool == "series.episode.render_native.status" and arguments["input"]["job_id"] == "native-gone":
            return {"_is_error": True, "error": {"code": "not_found", "status": 404, "message": "Render job not found"}}
        return original_call(tool, arguments)
    service.deps.call = call
    done = finished(service, service.resume("cast", "produce-orphan")["jobId"])
    assert done["status"] == "completed", done
    assert done["steps"][0]["jobId"] == "native-spanish", "a new render replaced the one the server forgot"


@pytest.mark.parametrize("terminal", ["completed", "failed", "cancelled", "waiting"])
def test_a_finished_production_is_not_overwritten_by_a_stale_running_read(tmp_path, terminal):
    import threading
    from services.series_jobs import SeriesJobStore

    service = producer(tmp_path, Production(fail_english=0))
    store = SeriesJobStore(str(tmp_path), "produce")
    running = {"jobId": "produce-race", "status": "running", "chapters": {},
               "steps": [{"kind": "assemble", "language": "spanish", "status": "running"}]}
    store.save(running)
    stale = store.load("produce-race")
    finished_job = {**running, "kind": "produce", "status": terminal, "chapters": {"spanish": {"file": "chapter.mp4"}},
                    "steps": [{**running["steps"][0], "status": "done"}], "message": "Worker finished"}
    worker = threading.Thread(target=lambda: store.save(finished_job))
    service._threads["produce-race"] = worker
    worker.start()
    worker.join()

    assert service._reconcile("cast", stale) == finished_job
    assert store.load("produce-race") == finished_job


def test_produce_counts_finished_shots_then_clips(tmp_path):
    """A 5-shot render reports 0/5 while the first shot runs, then 1/5 … 5/5. progress stays the child's message (text)."""
    seen = []
    polls = {"render": 0, "cut": 0}

    def call(tool, arguments):
        if tool == "series.episode.render_native":
            return {"result": {"job": {"jobId": "native-spanish", "status": "queued"}}}
        if tool == "series.episode.render_native.status":
            polls["render"] += 1
            index = polls["render"]
            if index <= 5:
                return {"result": {"job": {"status": "running", "current": index - 1, "total": 5, "message": f"Shot e1s0{index - 1}"}}}
            return {"result": {"job": {"status": "completed", "current": 5, "total": 5, "message": "5 of 5 shots rendered"}}}
        if tool == "series.assembly.start":
            return {"result": {"job": {"jobId": "cut-spanish", "status": "queued"}}}
        if tool == "series.assembly.status":
            polls["cut"] += 1
            if polls["cut"] == 1:
                return {"result": {"job": {"status": "running", "current": 2, "total": 5, "message": "Cutting 2 of 5"}}}
            return {"result": {"job": {"status": "completed", "current": 5, "total": 5, "message": "Cut",
                                      "assetId": "asset-spanish", "filename": "es.mp4"}}}
        raise AssertionError(tool)

    box = {}

    def sleep(_seconds):
        job = box["service"].jobs("cast")[0]
        seen.append({**job["progressCount"], "label": job["progress"]})

    base = producer(tmp_path, call)
    service = SeriesProduce(ProduceDeps(call=call, workspace_dir=base.deps.workspace_dir, read_library=base.deps.read_library,
                                        sleep=sleep, poll_seconds=0))
    box["service"] = service
    done = finished(service, service.start("cast", "uv", "ep2", languages=["spanish"])["jobId"])
    assert done["status"] == "completed" and done["message"].startswith("Rendered and cut")
    assert done["steps"][0]["progress"] == "5 of 5 shots rendered"
    assert done["steps"][0]["progressCount"] == {"done": 5, "total": 5}
    assert done["steps"][1]["progress"] == "Cut" and done["steps"][1]["progressCount"] == {"done": 5, "total": 5}
    assert [item["done"] for item in seen if item["label"].startswith("Shot")] == [0, 1, 2, 3, 4]
    assert {"done": 2, "total": 5, "label": "Cutting 2 of 5"} in seen
    assert done["progress"] == "Cut" and done["progressCount"] == {"done": 5, "total": 5}


def test_from_script_uses_a_free_number_and_refuses_a_taken_one(tmp_path):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from services.series_library import EpisodeNumberTaken
    from routers.series_produce import create_series_produce_router

    tools = Series()
    checked = apply_script(tools, tools.read, KITS, FILES, "cast", SCRIPT, number=3, check_only=True)
    assert checked["number"] == 3 and checked["shots"] == ["e3s00", "e3s01", "e3s02"] and tools.calls == []
    written = apply_script(tools, tools.read, KITS, FILES, "cast", SCRIPT, number=3)
    assert written["shots"][0] == "e3s00" and tools.calls[0][1]["episode"]["number"] == 3
    rewrite = apply_script(tools, tools.read, KITS, FILES, "cast", SCRIPT, episode_id="ep1", number=3)
    assert rewrite["number"] == 1 and rewrite["shots"][0] == "e1s00"
    assert [name for name, _data in tools.calls].count("series.episode.create") == 1
    with pytest.raises(EpisodeNumberTaken) as taken:
        apply_script(tools, tools.read, KITS, FILES, "cast", SCRIPT, number=1, check_only=True)
    assert taken.value.holder_id == "ep1" and taken.value.code == "episode_number_taken"

    app = FastAPI()
    app.include_router(create_series_produce_router(
        SeriesProduce(ProduceDeps(call=lambda *_args: {}, workspace_dir=lambda _name: str(tmp_path), read_library=lambda _name: {})),
        call=lambda *_args: {}, bind_loop=lambda _loop: None, read_library=lambda _name: {"seriesById": {"uv": project()}},
        read_kits=lambda _name: KITS, workspace_dir=lambda _name: str(tmp_path)))
    client = TestClient(app)
    response = client.post("/api/v1/series/uv/episodes/from-script",
                           json={"workspace": "cast", "script": SCRIPT, "number": 1, "check": True})
    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "episode_number_taken"
    assert response.json()["detail"]["episodeId"] == "ep1"


def test_a_failed_cut_is_made_again_on_resume(tmp_path):
    class Cuts(Production):
        """Every cut gets its own job; the first two stay failed, like a real failed assembly does."""

        def __init__(self):
            super().__init__(fail_english=0)
            self.failures, self.cuts, self.bad = 2, 0, set()

        def __call__(self, tool, arguments):
            data = arguments["input"]
            if tool == "series.assembly.start":
                self.calls.append((tool, data))
                self.cuts += 1
                job_id = f"cut-{self.cuts}"
                if self.failures:
                    self.failures -= 1
                    self.bad.add(job_id)
                return {"result": {"job": {"jobId": job_id, "status": "queued"}}}
            if tool == "series.assembly.status":
                self.calls.append((tool, data))
                if data["job_id"] in self.bad:
                    return {"result": {"job": {"status": "failed", "error": "ffmpeg exited 1"}}}
                return {"result": {"job": {"status": "completed", "assetId": "asset-spanish", "filename": "spanish.mp4"}}}
            return super().__call__(tool, arguments)

    tools = Cuts()
    service = producer(tmp_path, tools)
    failed = finished(service, service.start("cast", "uv", "ep2", languages=["spanish"])["jobId"])
    assert failed["status"] == "failed" and "ffmpeg exited 1" in failed["steps"][1]["error"]
    assert [tool for tool, _ in tools.calls].count("series.assembly.start") == 2, "the cut was tried again once in that run"
    resumed = finished(service, service.resume("cast", failed["jobId"])["jobId"])
    assert resumed["status"] == "completed" and resumed["chapters"]["spanish"]["file"] == "spanish.mp4"
    assert [tool for tool, _ in tools.calls].count("series.assembly.start") == 3, "resume starts a new cut, not the failed one"


def test_rewriting_an_episode_replaces_its_shots():
    tools = Series()
    tools.series["episodesById"]["ep1"]["shots"] = [{"id": "e1s00"}, {"id": "e1s01"}, {"id": "e1s02"}]
    rewritten = apply_script(tools, tools.read, KITS, FILES, "cast", {**SCRIPT, "shots": SCRIPT["shots"][:1]}, episode_id="ep1")
    update = next(data for tool, data in tools.calls if tool == "series.episode.update")
    assert update["episode"]["replaceShots"] is True and [shot["id"] for shot in update["episode"]["shots"]] == ["e1s00"]
    assert rewritten["removedShots"] == ["e1s01", "e1s02"]


def test_a_language_version_needs_a_voice_designed_for_that_language():
    """The default voice has the series' accent; an English line spoken with it is wrong, so the check says so first."""
    tools = Series()
    kits = {**KITS, "kit-gary": {"poses": {}, "voice": VOICE}}
    with pytest.raises(ScriptError) as raised:
        apply_script(tools, tools.read, kits, FILES, "cast", SCRIPT, check_only=True)
    assert raised.value.problems == ["gary has no english voice (voicesByLanguage); design one in the Character Kit"]
    assert tools.calls == []
    # A file in a subfolder is a workspace file too.
    script = {**SCRIPT, "shots": [{**SCRIPT["shots"][0], "music": {"file": "music/theme-es.wav", "en": "music/theme-en.wav"}}]}
    checked = apply_script(tools, tools.read, KITS, FILES | {"music/theme-es.wav", "music/theme-en.wav"}, "cast", script, check_only=True)
    assert checked["checked"] is True
    with pytest.raises(ScriptError, match="music/../secret.wav is not in the workspace"):
        apply_script(tools, tools.read, KITS, FILES, "cast", {**SCRIPT, "shots": [{**SCRIPT["shots"][0], "music": {"file": "music/../secret.wav"}}]}, check_only=True)


def test_workspace_files_lists_one_folder_down_and_skips_hidden_ones(tmp_path):
    from routers.series_produce import workspace_files
    (tmp_path / "theme.wav").write_bytes(b"x")
    (tmp_path / "music").mkdir(); (tmp_path / "music" / "theme.wav").write_bytes(b"x")
    (tmp_path / "music" / "stems").mkdir(); (tmp_path / "music" / "stems" / "deep.wav").write_bytes(b"x")
    (tmp_path / ".series-jobs-v1").mkdir(); (tmp_path / ".series-jobs-v1" / "job.json").write_text("{}")
    assert workspace_files(str(tmp_path)) == {"theme.wav", "music/theme.wav"}


def test_a_3d_shot_names_its_objects_models_clips_and_carriers_before_any_render(tmp_path):
    import json as _json
    import struct as _struct
    body = _json.dumps({"asset": {"version": "2.0"}, "animations": [{"name": "Idle"}, {"name": "Aim"}]}).encode()
    body += b" " * (-len(body) % 4)
    (tmp_path / "guard.glb").write_bytes(b"glTF" + _struct.pack("<II", 2, 20 + len(body)) + _struct.pack("<I4s", len(body), b"JSON") + body)
    objects = [{"objectId": "guard", "file": "guard.glb", "add": True, "clips": [{"clip": "Idle", "start": 0}, {"clip": "Aimm", "start": 1}]},
               {"objectId": "rifle", "file": "rifle.glb", "add": True, "hold": {"carrier": "guard", "hand": "middle"}},
               {"objectId": "flag", "media": "image", "file": "flag.png", "add": True},
               {"objectId": "cup", "file": "guard.glb", "add": True, "hold": {"carrier": "flag", "hand": "left"}, "appearance": {"start": 1, "color": "red"}}]
    script = {**SCRIPT, "shots": [{**SCRIPT["shots"][2], "scene3d": {**SCRIPT["shots"][2]["scene3d"], "objects": objects}}]}
    tools = Series()
    with pytest.raises(ScriptError) as raised:
        apply_script(tools, tools.read, KITS, FILES, "cast", script, root=str(tmp_path))
    problems = raised.value.problems
    expected = ["scene3d object guard: no clip 'Aimm' in guard.glb (clips: Idle, Aim)", "scene3d object rifle: hold.hand must be left or right",
                "scene3d object rifle: file rifle.glb is not in the workspace", "scene3d object flag: file flag.png is not in the workspace",
                "scene3d object cup: hold.carrier flag is an image cutout", "scene3d object cup: appearance.color must be #rrggbb"]
    for text in expected:
        assert any(text in problem for problem in problems), (text, problems)
    assert tools.calls == []


def test_stop_motion_is_optional_and_a_bad_step_writes_nothing():
    tools = Series()
    shots = [dict(SCRIPT["shots"][0]), {**SCRIPT["shots"][1], "motionStep": 2, "stopMotionJitter": 1.25}, dict(SCRIPT["shots"][2])]
    apply_script(tools, tools.read, KITS, FILES, "cast", {**SCRIPT, "shots": shots})
    episode = tools.calls[1][1]["episode"]
    assert "motionStep" not in episode["shots"][0]["layout2d"]
    assert "stopMotionJitter" not in episode["shots"][0]["layout2d"]
    assert episode["shots"][1]["layout2d"]["motionStep"] == 2
    assert episode["shots"][1]["layout2d"]["stopMotionJitter"] == 1.25
    # series.episode.update stores the shot through the library's normalization, which keeps both.
    from services.series_library import _normalize_shot
    stored = _normalize_shot(episode["shots"][1], 1)["layout2d"]
    assert (stored["motionStep"], stored["stopMotionJitter"]) == (2, 1.25)
    quiet = Series()
    apply_script(quiet, quiet.read, KITS, FILES, "cast", {**SCRIPT, "shots": [{**SCRIPT["shots"][0], "stopMotionJitter": 0}]})
    assert "stopMotionJitter" not in quiet.calls[1][1]["episode"]["shots"][0]["layout2d"]
    assert read_fields({"layout2d": {"motionStep": 2}}) == {"motionStep": 2}
    assert read_fields({"layout2d": {"motionStep": 9}}) == {}
    assert read_fields({}) == {}
    refused = Series()
    with pytest.raises(ScriptError, match="motionStep must be 2, 3 or 4"):
        apply_script(refused, refused.read, KITS, FILES, "cast", {**SCRIPT, "shots": [{**SCRIPT["shots"][0], "motionStep": 5}]})
    assert refused.calls == []


def test_video_shots_keep_their_kind_clip_sound_and_cue_parts():
    """kind video / generated make imported and H3 takes; their sfx (with a part of a file), music and clip audio
    are written on layout2d for the cut, and an unknown kind is refused."""
    tools = Series()
    script = {"scenes": [{"id": "a", "location": "garage"}], "shots": [
        {"scene": "a", "kind": "video", "duration": 6, "clipAudio": "drop", "clipFit": "contain",
         "sfx": [{"file": "sfx-pen.wav", "at": 1.5, "in": 0.4, "length": 0.3}]},
        {"scene": "a", "kind": "generated", "duration": 5, "clipVolume": 0.5}]}
    result = apply_script(tools, tools.read, KITS, FILES, "cast", script)
    imported, generated = tools.calls[1][1]["episode"]["shots"]
    assert result["shots"] == ["e2s00", "e2s01"]
    assert imported["productionMethod"] == "imported_video" and generated["productionMethod"] == "generated_video"
    assert imported["layout2d"]["clipAudio"] == "drop" and imported["layout2d"]["clipFit"] == "contain"
    assert imported["layout2d"]["sfx"] == [{"file": "sfx-pen.wav", "at": 1.5, "in": 0.4, "length": 0.3}]
    assert generated["layout2d"]["clipVolume"] == 0.5 and generated["durationSeconds"] == 5.0
    with pytest.raises(ScriptError, match="kind must be 2d"):
        apply_script(Series(), Series().read, KITS, FILES, "cast", {**script, "shots": [{"scene": "a", "kind": "movie"}]})


def test_a_speaker_off_the_shot_names_the_body_kit_and_a_shared_place_warns():
    """Warnings do not block. A body kit of the same character is suggested; a place used by one scene is not."""
    tools = Series()
    tools.series["characters"].extend([
        {"id": "bolivar", "name": "Bolivar", "voiceProfile": {"characterKitRef": {"id": "kit-bolivar"}}},
        {"id": "bolivar-c", "name": "Bolivar", "voiceProfile": {"characterKitRef": {"id": "kit-bolivar-c"}}},
        {"id": "ana", "name": "Ana", "voiceProfile": {"characterKitRef": {"id": "mp-ana"}}},
        {"id": "cuerpo", "name": "Ana", "voiceProfile": {"characterKitRef": {"id": "mp-ana-c"}}},
    ])
    tools.series["locations"].extend([
        {"id": "sky", "variants": []}, {"id": "bridge", "variants": []},
        {"id": "town1787", "variants": []}, {"id": "dock", "variants": []}, {"id": "plaza", "variants": []},
    ])
    kits = {**KITS, "kit-bolivar": {**EN}, "kit-bolivar-c": {**EN}, "mp-ana": {**EN}, "mp-ana-c": {**EN}}
    script = {"scenes": [
        {"id": "street", "location": "plaza"}, {"id": "battle", "location": "sky"}, {"id": "prayer", "location": "sky"},
        {"id": "course", "location": "bridge"}, {"id": "town", "location": "town1787"}, {"id": "yard", "location": "garage"},
    ], "shots": [
        {"scene": "street", "cast": [["bolivar-c", "base", 40]], "lines": [{"who": "bolivar", "es": "Norte."}]},
        {"scene": "street", "cast": [["cuerpo", "base", 40]], "lines": [{"who": "ana", "es": "Sur."}]},
        {"scene": "battle", "duration": 2}, {"scene": "battle", "duration": 2}, {"scene": "prayer", "duration": 2},
        {"scene": "course", "duration": 2}, {"scene": "town", "duration": 2},
        {"scene": "yard", "location": "garage", "duration": 2}, {"scene": "yard", "location": "dock", "duration": 2},
    ]}
    checked = apply_script(tools, tools.read, kits, FILES, "cast", script, check_only=True)
    speakers = [item for item in checked["warnings"] if item["code"] == "speaker_not_on_screen"]
    places = [item for item in checked["warnings"] if item["code"] == "location_differs_from_scene"]
    assert speakers[0]["subject"] == "bolivar" and speakers[0]["shots"] == ["e2s00"]
    assert "did you mean bolivar-c? The line is voice-over and the cutout won't move its mouth" in speakers[0]["message"]
    assert speakers[1]["subject"] == "ana" and "did you mean cuerpo?" in speakers[1]["message"]
    assert [(item["subject"], item["shots"]) for item in places] == [
        ("battle", ["e2s02", "e2s03"]), ("prayer", ["e2s04"]), ("yard", ["e2s08"])]
    # sky is battle's own location: the warning says who else shows it, not that battle left it.
    assert places[0]["message"] == "battle: sky is also the location of prayer (shots e2s02, e2s03)"
    assert places[1]["message"] == "prayer: sky is also the location of battle (shots e2s04)"
    assert places[2]["message"] == "yard: 1 shot uses dock instead of garage (shots e2s08)"
    assert tools.calls == []


def test_a_shot_moved_to_another_scene_place_warns_alone():
    """A shot set in another scene's place says so; that scene does not share its place because of it."""
    tools = Series()
    tools.series["locations"].extend([{"id": "bridge", "variants": []}, {"id": "plaza", "variants": []}])
    script = {"scenes": [{"id": "street", "location": "plaza"}, {"id": "course", "location": "bridge"}], "shots": [
        {"scene": "street", "duration": 2}, {"scene": "street", "location": "bridge", "duration": 2},
        {"scene": "course", "duration": 2}, {"scene": "course", "location": "bridge", "duration": 2}]}
    checked = apply_script(tools, tools.read, KITS, FILES, "cast", script, check_only=True)
    places = [item for item in checked["warnings"] if item["code"] == "location_differs_from_scene"]
    assert places == [{"code": "location_differs_from_scene", "subject": "street", "shots": ["e2s01"],
                       "message": "street: 1 shot uses bridge instead of plaza (shots e2s01)"}]


def test_a_video_shot_line_needs_no_voice():
    """The render voices no line of a video or generated take (its lines are in the clip), so the check does not ask."""
    tools = Series()
    kits = {**KITS, "kit-kevin": {"poses": {"panic": {}}}}
    script = {"scenes": [{"id": "a", "location": "garage"}], "shots": [
        {"scene": "a", "kind": "video", "duration": 5, "cast": [["kevin", "base", 40]], "lines": [{"who": "kevin", "es": "Hola."}]},
        {"scene": "a", "kind": "generated", "duration": 5, "cast": [["kevin", "base", 40]], "lines": [{"who": "kevin", "es": "Adiós."}]}]}
    checked = apply_script(tools, tools.read, kits, FILES, "cast", script, check_only=True)
    assert checked["checked"] is True and checked["shots"] == ["e2s00", "e2s01"]
    drawn = {**script, "shots": [*script["shots"], {"scene": "a", "cast": [["kevin", "base", 40]], "lines": [{"who": "kevin", "es": "Yo sí."}]}]}
    with pytest.raises(ScriptError) as raised:
        apply_script(tools, tools.read, kits, FILES, "cast", drawn, check_only=True)
    assert [problem for problem in raised.value.problems if "voice" in problem] == ["shot 2 (e2s02): kevin has no spanish voice"]


def test_a_kit_without_a_voice_fails_the_check():
    tools = Series()
    kits = {**KITS, "kit-kevin": {"poses": {"panic": {}}}}
    with pytest.raises(ScriptError) as raised:
        apply_script(tools, tools.read, kits, FILES, "cast", SCRIPT, check_only=True)
    assert any(problem.endswith("kevin has no spanish voice") for problem in raised.value.problems)
    assert any(group["code"] == "no_voice" and group["subject"] == "kevin" for group in raised.value.groups)
    assert tools.calls == []


def test_a_drama3_kit_voice_counts_for_the_script_check():
    """from_script only asks that a voice exists for the language. Drama 3 is one."""
    tools = Series()
    clone = {"provider": "local", "model": "drama3_base", "voiceId": "reference", "name": "Kevin",
             "referenceAudio": "/api/v1/uploads/kevin.wav", "transcript": "Hola.", "language": "spanish"}
    design = {"provider": "local", "model": "drama3_voicedesign", "voiceId": "design", "name": "Kevin EN", "language": "english"}
    kits = {**KITS, "kit-kevin": {"poses": {"panic": {}}, "voice": clone, "voicesByLanguage": {"english": design}}}
    checked = apply_script(tools, tools.read, kits, FILES, "cast", SCRIPT, check_only=True)
    assert checked["checked"] is True
    assert not any("kevin has no" in problem for problem in checked.get("problems") or [])


def test_cast_index_is_stored_on_the_beat_and_must_point_at_the_cast():
    from services.series_script import EpisodeScript
    tools = Series()
    base = {"scene": "cold_open", "cast": [["kevin", "base", 30], ["kevin", "panic", 70]]}
    scenes = [{"id": "cold_open", "location": "garage"}]
    bad = {"scenes": scenes, "shots": [{**base, "lines": [{"who": "kevin", "es": "Uno.", "castIndex": True}]}]}
    with pytest.raises(ScriptError) as raised:
        apply_script(tools, tools.read, KITS, FILES, "cast", bad, check_only=True)
    assert any("castIndex is not in the cast" in problem for problem in raised.value.problems)
    good = {"scenes": scenes, "shots": [{**base, "lines": [
        {"who": "kevin", "es": "Uno.", "castIndex": 1}, {"who": "kevin", "es": "Dos."}]}]}
    built = EpisodeScript(tools.series, good, 2, KITS, FILES)
    built.check()
    first, second = built.shots()[0]["dialogueBeats"]
    assert first["castIndex"] == 1 and "castIndex" not in second


def test_a_failing_check_still_returns_the_warnings(tmp_path):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from routers.series_produce import create_series_produce_router
    from services.series_produce import ProduceDeps, SeriesProduce
    tools = Series()
    tools.series["characters"].append({"id": "bolivar", "name": "Bolivar", "voiceProfile": {"characterKitRef": {"id": "kit-bolivar"}}})
    tools.series["characters"].append({"id": "bolivar-c", "name": "Bolivar", "voiceProfile": {"characterKitRef": {"id": "kit-bolivar-c"}}})
    kits = {**KITS, "kit-bolivar": {**EN}, "kit-bolivar-c": {**EN}}
    script = {"scenes": [{"id": "street", "location": "garage"}], "shots": [{
        "scene": "street", "framing": "dutch", "cast": [["bolivar-c", "base", 40]],
        "lines": [{"who": "bolivar", "es": "Norte."}]}]}
    with pytest.raises(ScriptError) as raised:
        apply_script(tools, tools.read, kits, FILES, "cast", script, check_only=True)
    assert raised.value.warnings[0]["code"] == "speaker_not_on_screen"
    app = FastAPI()
    app.include_router(create_series_produce_router(
        SeriesProduce(ProduceDeps(call=tools, workspace_dir=lambda _name: str(tmp_path), read_library=lambda _w: {})),
        call=tools, bind_loop=lambda _loop: None, read_library=lambda _w: {"seriesById": {"uv": tools.series}},
        read_kits=lambda _w: kits, workspace_dir=lambda _name: str(tmp_path)))
    reply = TestClient(app).post("/api/v1/series/uv/episodes/from-script", json={"workspace": "cast", "script": script, "check": True})
    assert reply.status_code == 400
    assert reply.json()["detail"]["warnings"][0]["subject"] == "bolivar"
    assert any("framing must be" in problem for problem in reply.json()["detail"]["problems"])


def test_the_estimate_uses_an_approved_pace_and_counts_a_card():
    """Four words in 2.0 s of speech is 2.0 words/s. Two words are then 1.0 s, and the planner's frame is 1.7917 s."""
    from services.series_duration_estimate import estimate_episode
    approved = {"id": "old", "approvedAttemptId": "a", "durationSeconds": 2.8,
                "dialogueBeats": [{"characterId": "kevin", "text": "one two three four"}]}
    series = {"spokenLanguage": "Español de España", "episodesById": {"ep1": {"shots": [approved]}}}
    card = {"id": "card", "durationSeconds": 3, "dialogueBeats": []}
    spoken = {"id": "line", "dialogueBeats": [{"characterId": "kevin", "text": "one two"}]}
    estimate = estimate_episode(series, [card, spoken])
    assert estimate["method"] == "approved_takes"
    assert estimate["perShot"] == [{"id": "card", "seconds": 3.0}, {"id": "line", "seconds": 1.792}]
    assert estimate["seconds"] == 4.8
    english = estimate_episode({"spokenLanguage": "English"}, [
        {"id": "s", "dialogueBeats": [{"characterId": "gary", "text": "one two three four five six seven"}]}])
    assert english["method"] == "default_rate" and english["perShot"][0]["seconds"] == 3.292 and english["seconds"] == 3.3


def test_a_template_backdrop_from_another_location_warns(tmp_path):
    import json
    (tmp_path / "world3d-user-templates.json").write_text(json.dumps({"version": 1, "templates": [{"id": "user-street", "document": {"slots": [
        {"id": "background", "slot": "background", "surface": "environment", "sourceUrl": "/api/v1/file/assets/uv/madrid.png?workspace=cast",
         "sourceRef": {"assetId": "asset_madrid"}}]}}]}), encoding="utf-8")
    tools = Series()
    tools.series["locations"].extend([{"id": "plaza", "variants": []}, {"id": "madrid", "variants": []}])
    tools.series["assets"] = {"asset_madrid": {"id": "asset_madrid", "ownerType": "location", "ownerId": "madrid",
                                               "kind": "image", "uri": "assets/uv/madrid.png"}}
    script = {"scenes": [{"id": "yard", "location": "plaza"}], "shots": [
        {"scene": "yard", "kind": "3d", "duration": 4, "scene3d": {"template": "user-street", "cast": []}}]}
    checked = apply_script(tools, tools.read, KITS, FILES, "cast", script, check_only=True, root=str(tmp_path))
    groups = [item for item in checked["warnings"] if item["code"] == "template_backdrop_other_location"]
    assert groups == [{"code": "template_backdrop_other_location", "subject": "madrid", "shots": ["e2s00"],
                       "message": "madrid: the template backdrop is this location's image (shots e2s00)"}]
    assert tools.calls == []
    home = {"scenes": [{"id": "yard", "location": "madrid"}], "shots": script["shots"]}
    same = apply_script(tools, tools.read, KITS, FILES, "cast", home, check_only=True, root=str(tmp_path))
    assert not any(item["code"] == "template_backdrop_other_location" for item in same["warnings"])
    chosen = {"scenes": script["scenes"], "shots": [{**script["shots"][0], "scene3d": {**script["shots"][0]["scene3d"], "backdrop": "location"}}]}
    picked = apply_script(tools, tools.read, KITS, FILES, "cast", chosen, check_only=True, root=str(tmp_path))
    assert not any(item["code"] == "template_backdrop_other_location" for item in picked["warnings"])


def test_transition_in_is_checked_and_a_missing_one_is_sent_as_null():
    tools = Series()
    script = {**SCRIPT, "shots": [{**SCRIPT["shots"][0], "transitionIn": {"kind": "dissolve", "seconds": 0.6}},
                                  *SCRIPT["shots"][1:]]}
    apply_script(tools, tools.read, KITS, FILES, "cast", script)
    shots = tools.calls[1][1]["episode"]["shots"]
    assert shots[0]["transitionIn"] == {"kind": "dissolve", "seconds": 0.6}
    assert shots[1]["transitionIn"] is None and shots[2]["transitionIn"] is None
    bad = {**SCRIPT, "shots": [{**SCRIPT["shots"][0], "transitionIn": {"kind": "wipe", "seconds": 0.5}}]}
    with pytest.raises(ScriptError, match="transitionIn.kind"):
        apply_script(Series(), Series().read, KITS, FILES, "cast", bad)
    short = {**SCRIPT, "shots": [{**SCRIPT["shots"][0], "transitionIn": {"kind": "fade_black", "seconds": 0.1}}]}
    with pytest.raises(ScriptError, match="transitionIn.seconds"):
        apply_script(Series(), Series().read, KITS, FILES, "cast", short)


def test_a_template_backdrop_belongs_to_the_asset_at_that_exact_path(tmp_path):
    """An asset id inside another file's name is not that file; an ``outputs/`` asset is served without the prefix."""
    import json
    def warned(url):
        (tmp_path / "world3d-user-templates.json").write_text(json.dumps({"version": 1, "templates": [{"id": "user-street", "document": {
            "slots": [{"id": "background", "slot": "background", "surface": "environment", "sourceUrl": url}]}}]}), encoding="utf-8")
        script = {"scenes": [{"id": "yard", "location": "plaza"}], "shots": [
            {"scene": "yard", "kind": "3d", "duration": 4, "scene3d": {"template": "user-street", "cast": []}}]}
        checked = apply_script(tools, tools.read, KITS, FILES, "cast", script, check_only=True, root=str(tmp_path))
        return [item["subject"] for item in checked["warnings"] if item["code"] == "template_backdrop_other_location"]
    tools = Series()
    tools.series["locations"].extend([{"id": "plaza", "variants": []}, {"id": "madrid", "variants": []}])
    tools.series["assets"] = {
        "asset_ma": {"id": "asset_ma", "ownerType": "location", "ownerId": "madrid", "kind": "image", "uri": "assets/uv/asset_ma.png"},
        "asset_old": {"id": "asset_old", "ownerType": "location", "ownerId": "madrid", "kind": "image", "uri": "outputs/uv/old.png"}}
    assert warned("/api/v1/file/assets/uv/asset_ma2.png?workspace=cast") == []
    assert warned("/api/v1/file/assets/uv/asset_ma.png?workspace=cast") == ["madrid"]
    assert warned("/api/v1/file/uv/old.png?workspace=cast") == ["madrid"]
    assert warned("/api/v1/file/uv/old.png.bak?workspace=cast") == []


# Kit animations in the script -----------------------------------------------------------

def sheet(state="approved"):
    return {"sheet": {"source": "/api/v1/file/walk-sheet.png?workspace=cast", "count": 4, "columns": 4, "rows": 1, "width": 1200, "height": 640,
                      "cell": {"width": 300, "height": 640}}, "frames": [], "fps": 4, "loop": "loop", "facing": "right", "reviewState": state}


def with_animations(**animations):
    return {**KITS, "kit-kevin": {**KITS["kit-kevin"], "animations": animations}}


def animated_script(entry, **shot):
    return {"scenes": [{"id": "a", "location": "garage"}], "shots": [{"scene": "a", "framing": "wide", "duration": 8, "cast": [entry], **shot}]}


def animation_check(kits, entry, **shot):
    tools = Series()
    return apply_script(tools, tools.read, kits, FILES, "cast", animated_script(entry, **shot), check_only=True)


def animation_problems(kits, entry, **shot):
    with pytest.raises(ScriptError) as raised:
        animation_check(kits, entry, **shot)
    return raised.value.problems


def test_a_cast_entry_plays_an_approved_animation_of_its_kit():
    kits = with_animations(wave=sheet(), walk=sheet())
    for animation in ("wave", {"id": "wave"}, {"id": "wave", "at": 2.5, "duration": 1.5, "loop": "pingpong"}, {"id": "walk", "loop": True}):
        assert animation_check(kits, {"characterId": "kevin", "x": 50, "animation": animation})["checked"] is True, animation


def test_an_animation_the_kit_does_not_have_or_has_not_approved_is_refused_with_the_way_out():
    kits = with_animations(wave=sheet(), angry=sheet("pending"), sad=sheet("rejected"))
    entry = lambda animation: {"characterId": "kevin", "animation": animation}
    assert "animation 'zoom' of 'kevin' is not in its Character Kit (approved animations: wave)" in animation_problems(kits, entry("zoom"))[0]
    assert "animation 'angry' of 'kevin' is pending approval: approve it in Characters › Animaciones" in animation_problems(kits, entry("angry"))[0]
    assert "animation 'sad' of 'kevin' was rejected: make it again in Characters › Animaciones" in animation_problems(kits, entry({"id": "sad"}))[0]
    assert "has no approved animations" in animation_problems(KITS, entry("wave"))[0]
    assert "shot 0 (e2s00)" in animation_problems(kits, entry("angry"))[0]


def test_a_bad_window_is_refused_and_every_problem_is_listed():
    kits = with_animations(wave=sheet(), walk=sheet())
    problems = animation_problems(kits, {"characterId": "kevin", "animation": {"id": "wave", "at": -1, "duration": 0, "loop": "forever"}})
    for text in ("animation at must be a number from 0 to 600", "animation duration must be a number from 0.1 to 600", "animation loop must be one of loop, pingpong, once"):
        assert any(text in problem for problem in problems), (text, problems)
    assert any("animation must be an animation id" in problem for problem in animation_problems(kits, {"characterId": "kevin", "animation": 3}))
    late = animation_problems(kits, {"characterId": "kevin", "animation": {"id": "wave", "at": 9}})
    assert "animation 'wave' of 'kevin' starts at 9 s, but the shot lasts 8 s" in late[0]


def test_a_walk_in_with_a_sheet_is_not_shared_with_another_animation():
    kits = with_animations(wave=sheet(), walk=sheet())
    walking = {"characterId": "kevin", "x": 60, "enterFrom": "left", "enterAt": 0.5, "enterDuration": 3, "enterGait": "walk"}
    problems = animation_problems(kits, {**walking, "animation": {"id": "wave", "at": 2}})
    assert "animation 'wave' of 'kevin' overlaps its walk-in (0.5-3.5 s): start it at 3.5 s or later" in problems[0]
    assert animation_check(kits, {**walking, "animation": {"id": "wave", "at": 3.5}})["warnings"] == []
    hopping = {**walking, "enterGait": "hop"}
    assert animation_check(kits, {**hopping, "animation": {"id": "wave", "at": 2}})["checked"] is True, "a hop has no sheet to share"
    assert animation_check(KITS, walking)["warnings"] == [], "no sheet at all: the walk is the bob it always was"


def test_a_walk_in_whose_sheet_is_not_approved_keeps_the_bob_and_says_so():
    walking = {"characterId": "kevin", "x": 60, "enterFrom": "left", "enterGait": "walk"}
    for state in ("pending", "rejected"):
        warned = [item for item in animation_check(with_animations(walk=sheet(state)), walking)["warnings"] if item["code"] == "walk_sheet_not_approved"]
        assert [(item["subject"], item["shots"]) for item in warned] == [("kevin", ["e2s00"])], state
        assert "bob" in warned[0]["message"] and "Characters › Animaciones" in warned[0]["message"]
    approved = animation_check(with_animations(walk=sheet()), walking)["warnings"]
    assert not any(item["code"] == "walk_sheet_not_approved" for item in approved)
    assert not any(item["code"] == "walk_sheet_not_approved" for item in animation_check(KITS, walking)["warnings"])


def test_a_walk_in_walks_with_the_approved_twelve_pose_sheet_before_the_four_pose_one():
    walking = {"characterId": "kevin", "x": 60, "enterFrom": "left", "enterAt": 0.5, "enterDuration": 3, "enterGait": "walk"}
    twelve = {**sheet(), "sheet": {**sheet()["sheet"], "count": 12}, "fps": 12}
    clash = {**walking, "animation": {"id": "wave", "at": 2}}
    for kits in (with_animations(wave=sheet(), **{"walk-12": twelve}), with_animations(wave=sheet(), walk=sheet(), **{"walk-12": twelve})):
        assert "overlaps its walk-in (0.5-3.5 s)" in animation_problems(kits, clash)[0], "the twelve-pose walk owns the entrance, with or without the old one"
        assert animation_check(kits, {**walking, "animation": {"id": "wave", "at": 3.5}})["warnings"] == []
    pending = {**twelve, "reviewState": "pending"}
    old_one = with_animations(wave=sheet(), walk=sheet(), **{"walk-12": pending})
    assert "overlaps its walk-in" in animation_problems(old_one, clash)[0], "a pending walk-12 is never played: the approved walk still is"
    assert not any(item["code"] == "walk_sheet_not_approved" for item in animation_check(old_one, walking)["warnings"])
    bob = [item for item in animation_check(with_animations(**{"walk-12": pending}), walking)["warnings"] if item["code"] == "walk_sheet_not_approved"]
    assert len(bob) == 1 and "walk-12 sheet that is not approved" in bob[0]["message"] and "bob" in bob[0]["message"]
    rejected = [item for item in animation_check(with_animations(walk=sheet("rejected")), walking)["warnings"] if item["code"] == "walk_sheet_not_approved"]
    assert "has a walk sheet that is not approved" in rejected[0]["message"], "a kit with only the four-pose walk is told as before"


def test_a_short_expression_warns_and_a_short_gesture_does_not():
    """An explicit expression under 1.5 s is a check warning. The duration is still accepted. A gesture of 1 s is not an expression."""
    kits = with_animations(angry=sheet(), wave=sheet(), **{"my-bust": sheet()})
    short = animation_check(kits, {"characterId": "kevin", "animation": {"id": "angry", "duration": 1}})
    assert short["checked"] is True
    warned = [item for item in short["warnings"] if item["code"] == "expression_too_short"]
    assert [(item["subject"], item["shots"]) for item in warned] == [("kevin", ["e2s00"])]
    assert "1.5" in warned[0]["message"]
    for animation in ({"id": "wave", "duration": 1}, {"id": "angry", "duration": 1.5}, "angry", {"id": "my-bust", "duration": 1}):
        codes = [item["code"] for item in animation_check(kits, {"characterId": "kevin", "animation": animation})["warnings"]]
        assert "expression_too_short" not in codes, animation
    stored = with_animations(**{"my-bust": {**sheet(), "group": "expression"}})
    assert any(item["code"] == "expression_too_short" for item in animation_check(
        stored, {"characterId": "kevin", "animation": {"id": "my-bust", "duration": 1.2}})["warnings"])


def test_a_written_script_keeps_the_animation_and_reads_back_the_same():
    from services.series_shot_plan import normalize_layout2d
    kits = with_animations(wave=sheet())
    script = animated_script({"characterId": "kevin", "x": 40, "animation": {"id": "wave", "at": 1, "duration": 2}})
    tools = Series()
    apply_script(tools, tools.read, kits, FILES, "cast", script)
    layout = tools.episode_patch()["episode"]["shots"][0]["layout2d"]
    assert layout["cast"] == [{"characterId": "kevin", "x": 40, "animation": {"id": "wave", "at": 1, "duration": 2}}]
    assert normalize_layout2d(layout)["cast"][0]["animation"] == {"id": "wave", "at": 1.0, "duration": 2.0}
    assert normalize_layout2d(normalize_layout2d(layout)) == normalize_layout2d(layout)


# A presence effect a script cuts short -----------------------------------------------------------------------------------

def short_presence(fx, **shot):
    checked = animation_check(KITS, {"characterId": "kevin"}, fx=fx, **shot)
    return [(item["subject"], item["shots"], item["message"]) for item in checked["warnings"] if item["code"] == "fx_presence_too_short"]


def test_a_presence_effect_given_under_two_seconds_in_a_long_shot_warns_and_the_script_still_checks():
    warned = short_presence([{"kind": "anime_aura", "at": 0, "duration": 1}, {"kind": "shield", "at": 1, "duration": 1.9}])
    assert [(subject, shots) for subject, shots, _ in warned] == [("anime_aura", ["e2s00"]), ("shield", ["e2s00"])]
    assert "1 s" in warned[0][2] and "8 s" in warned[0][2] and "presence" in warned[0][2] and "shot" in warned[0][2]
    assert animation_check(KITS, {"characterId": "kevin"}, fx=[{"kind": "anime_aura", "at": 0, "duration": 1}])["checked"] is True, "it does not block"


def test_the_warning_is_for_a_short_explicit_presence_in_a_long_shot_and_nothing_else():
    quiet = (
        [{"kind": "anime_aura", "at": 0}], [{"kind": "anime_aura", "at": 0, "duration": "shot"}],
        [{"kind": "anime_aura", "at": 0, "duration": 2}], [{"kind": "anime_aura", "at": 0, "duration": 6}],
        [{"kind": "explosion", "at": 0, "duration": 0.5}, {"kind": "impact_flash", "at": 0, "duration": 0.1}],
        [{"kind": "anime_aura", "at": 0, "duration": "soon"}],
    )
    for fx in quiet:
        assert short_presence(fx) == [], fx
    assert short_presence([{"kind": "anime_aura", "at": 0, "duration": 1}], duration=4) == [], "a shot of 4 s is not longer than 4"
    assert short_presence([{"kind": "anime_aura", "at": 0, "duration": 1}], duration=4.5) != []


def test_the_warning_reads_the_length_of_a_shot_that_has_lines():
    line = {"who": "kevin", "es": "uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce"}
    assert short_presence([{"kind": "fog", "at": 0, "duration": 1}], lines=[line], duration=None) != [], "14 words take about 5 s plus the intro and tail"
    assert short_presence([{"kind": "fog", "at": 0, "duration": 1}], lines=[{"who": "kevin", "es": "Hola"}], duration=None) == []


def test_allow_during_speech_is_kept_by_the_layout_and_must_be_a_boolean():
    """The opt-out of series_expression_silence: written as true, kept as true, absent otherwise; a text is refused by the check."""
    from services.series_shot_plan import normalize_layout2d
    kits = with_animations(angry=sheet())
    for flag, kept in ((True, {"id": "angry", "allowDuringSpeech": True}), (False, {"id": "angry"})):
        entry = {"characterId": "kevin", "x": 40, "animation": {"id": "angry", "allowDuringSpeech": flag}}
        assert animation_check(kits, entry)["checked"] is True
        assert normalize_layout2d({"cast": [entry]})["cast"][0]["animation"] == kept, flag
    assert any("animation allowDuringSpeech must be true or false" in problem for problem in animation_problems(
        kits, {"characterId": "kevin", "animation": {"id": "angry", "allowDuringSpeech": "yes"}}))
    from services.series_cast_animation import planned
    assert planned({"animation": {"id": "angry", "at": 1, "allowDuringSpeech": True}}, 6.0) == {"id": "angry", "at": 1.0, "allowDuringSpeech": True}
    assert planned({"animation": {"id": "angry", "at": 1}}, 6.0) == {"id": "angry", "at": 1.0}, "no flag, no key: as before"


# Ported from main (#1132): the same three behaviours as the Cursor fix, asserted against development's own reconcile.
def _stale_produce(tmp_path, status="running"):
    from services.series_jobs import SeriesJobStore
    job = {"jobId": "produce-stale1", "workspace": "cast", "seriesId": "uv", "episodeId": "ep2",
           "original": "spanish", "languages": ["spanish"], "burnSubtitles": True, "status": status,
           "steps": [{"kind": "render", "language": "spanish", "status": "running"}],
           "chapters": {}, "createdAt": time.time(), "message": "Producing"}
    SeriesJobStore(str(tmp_path), "produce").save(job)
    return job


def test_a_stale_produce_checkpoint_is_interrupted_and_does_not_block_a_new_start(tmp_path):
    stale = _stale_produce(tmp_path)
    fresh = producer(tmp_path, Production())
    started = fresh.start("cast", "uv", "ep2", languages=["spanish"])
    assert started["jobId"] != stale["jobId"]
    assert fresh.status("cast", stale["jobId"])["status"] == "interrupted"
    assert finished(fresh, started["jobId"])["status"] == "completed"


def test_resume_rewrites_a_stale_running_produce(tmp_path):
    tools = Production()
    service = producer(tmp_path, tools)
    stale = _stale_produce(tmp_path, status="cancelling")
    done = finished(service, service.resume("cast", stale["jobId"])["jobId"])
    assert done["status"] == "completed"
    assert [tool for tool, _ in tools.calls].count("series.episode.render_native") == 1


def test_produce_restarts_an_interrupted_assembly(tmp_path):
    class Cuts(Production):
        def __init__(self):
            super().__init__(fail_english=0)
            self.cuts = 0

        def __call__(self, tool, arguments):
            data = arguments["input"]
            if tool == "series.assembly.status":
                self.cuts += 1
                if self.cuts == 1:
                    return {"result": {"job": {"status": "interrupted", "message": "process died"}}}
                return {"result": {"job": {"status": "completed", "assetId": "asset-spanish", "filename": "spanish.mp4"}}}
            return super().__call__(tool, arguments)

    tools = Cuts()
    service = producer(tmp_path, tools)
    done = finished(service, service.start("cast", "uv", "ep2", languages=["spanish"])["jobId"])
    assert done["status"] == "completed" and done["chapters"]["spanish"]["file"] == "spanish.mp4"
    assert [tool for tool, _ in tools.calls].count("series.assembly.start") == 2


def test_3d_cast_is_visible_and_checked_even_without_a_2d_cast():
    project_tools = Series()
    scene = {"id": "a", "location": "garage"}
    shot = {"scene": "a", "kind": "3d", "scene3d": {"template": "two-shot", "cast": [
        {"characterId": "kevin", "objectId": "subject_1", "poseId": "panic"},
        {"characterId": "gary", "objectId": "subject_2"}]}}
    script = {"scenes": [scene], "shots": [shot]}
    apply_script(project_tools, project_tools.read, KITS, FILES, "cast", script)
    episode = project_tools.calls[1][1]["episode"]
    assert episode["shots"][0]["visibleCharacterIds"] == ["kevin", "gary"]
    assert episode["script"][0]["participatingCharacterIds"] == ["gary", "kevin"]
    bad = [None, "ana", {"characterId": "kevin"}, {"characterId": "unknown", "objectId": "subject_1"},
           {"characterId": "gary", "objectId": "subject_1", "poseId": "fake"},
           {"characterId": "gary", "objectId": "subject_2", "poseId": "bad pose"}]
    project_tools = Series()
    for cast, expected in [(bad, ["needs a valid", "unknown character unknown", "gary has no pose fake",
                                   "repeats objectId", "repeats characterId", "invalid poseId"]),
                           (75, ["must be a list"]), (bad * 2, ["maximum 8"])]:
        shot["scene3d"]["cast"] = cast
        with pytest.raises(ScriptError) as error:
            apply_script(project_tools, project_tools.read, KITS, FILES, "cast", script, check_only=True)
        for phrase in expected:
            assert any(phrase in problem for problem in error.value.problems)
    assert project_tools.calls == []


def test_art_warnings_follow_the_speaking_copy_and_skip_voiceover_and_video():
    tools = Series()
    asset = {"source": "base.png", "reviewState": "approved", "alphaStatus": "transparent"}
    kit = {**EN, "base": asset, "poses": {"panic": {**asset, "alphaStatus": "opaque"}, "draft": {"reviewState": "pending"}},
           "mouth": {"wide": {**asset, "source": "wide.png"}}, "anchors": {"base": {"mouthSources": {"wide": "wide.png"}}}}
    kits = {**KITS, "kit-kevin": kit}
    shot = {"scene": "a", "cast": [["kevin", "base"], ["kevin", "panic"]],
            "lines": [{"who": "kevin", "es": "Hola", "castIndex": 1}]}
    script = {"scenes": [{"id": "a", "location": "garage"}], "shots": [
        shot, shot, {"scene": "a", "cast": [["kevin", "draft"]]},
        {"scene": "a", "lines": [{"who": "kevin", "es": "Fuera"}]},
        {**shot, "kind": "video"}, {"scene": "a", "kind": "3d", "lines": [{"who": "kevin", "es": "Hola"}],
            "scene3d": {"template": "speech-portrait", "cast": [{"characterId": "kevin", "objectId": "subject_1"}]}}]}
    result = apply_script(tools, tools.read, kits, FILES, "cast", script, check_only=True)
    by_code = {item["code"]: item for item in result["warnings"]}
    assert by_code["mouths_not_ready"]["shots"] == by_code["opaque_cutout"]["shots"] == ["e2s00", "e2s01"]
    assert by_code["pose_not_ready"]["shots"] == ["e2s02"]
    assert by_code["speaker_not_on_screen"]["shots"] == ["e2s03"]
    assert by_code["mouth_coverage"]["shots"] == by_code["mouth_anchor_default"]["shots"] == ["e2s05"]
    assert tools.calls == []


def test_silent_listener_needs_an_approved_pose_only_for_an_empty_slot():
    tools = Series()
    kits = {**KITS, "kit-kevin": {**EN, "base": {"reviewState": "pending", "source": "hero.png"}}}
    config = {"template": "two-shot", "cast": [{"characterId": "kevin", "objectId": "subject_2"}]}
    bound = {**config, "objects": [{"objectId": "subject_2", "file": "hero.glb"}]}
    script = {"scenes": [{"id": "a", "location": "garage"}],
              "shots": [{"scene": "a", "kind": "3d", "scene3d": scene} for scene in (config, bound)]}
    result = apply_script(tools, tools.read, kits, FILES, "cast", script, check_only=True)
    assert [w["shots"] for w in result["warnings"] if w["code"] == "pose_not_ready"] == [["e2s00"]]


def test_cast_index_cannot_redirect_a_line_to_another_character():
    tools = Series()
    shot = {"scene": "a", "cast": [["kevin"], ["gary"]], "lines": [{"who": "kevin", "es": "Hola", "castIndex": 1}]}
    with pytest.raises(ScriptError, match="selects gary"):
        apply_script(tools, tools.read, KITS, FILES, "cast",
                     {"scenes": [{"id": "a", "location": "garage"}], "shots": [shot]}, check_only=True)
    assert tools.calls == []


def test_legacy_3d_cast_index_warns_and_dialogue_uses_the_named_speaker():
    tools = Series()
    shot = {"scene": "a", "kind": "3d", "cast": [["kevin"], ["gary"]],
            "scene3d": {"template": "two-shot", "cast": [
                {"characterId": "gary", "objectId": "subject_1"},
                {"characterId": "kevin", "objectId": "subject_2"}]},
            "lines": [{"who": "kevin", "es": "Hola", "castIndex": 0}]}
    script = {"scenes": [{"id": "a", "location": "garage"}], "shots": [shot]}
    result = apply_script(tools, tools.read, KITS, FILES, "cast", script)
    assert any(w["code"] == "legacy_cast_index" for w in result["warnings"])
    beat = tools.calls[1][1]["episode"]["shots"][0]["dialogueBeats"][0]
    assert beat["characterId"] == "kevin" and "castIndex" not in beat
    assert shot["lines"][0]["castIndex"] == 0


def test_inherited_two_slot_room_rejects_a_third_character_before_render():
    tools = Series()
    tools.series["locations"][0]["set3d"] = {"mold": "despacho"}
    shot = {"scene": "a", "kind": "3d", "cast": [["kevin"], ["gary"], ["elon"]]}
    script = {"scenes": [{"id": "a", "location": "garage"}], "shots": [shot]}
    with pytest.raises(ScriptError, match="two cast slots"):
        apply_script(tools, tools.read, KITS, FILES, "cast", script, check_only=True)
    assert tools.calls == []
