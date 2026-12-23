"""Slow or writing work in async routes runs off the event loop, with the same results and errors."""
from __future__ import annotations

import asyncio
import contextvars
import json
import threading

import pytest
from fastapi import HTTPException

from routers import story_lab
from services import llm_service, output_ops, studio_generate, video_extra_info
from services.ordered_thread import run_submission


class _Request:
    def __init__(self, body):
        self._body = body

    async def json(self):
        return dict(self._body)


def _bind_studio(monkeypatch, threads: list, jobs: dict) -> None:
    class _Engine:
        @staticmethod
        def get_model_def(name):
            return {"name": name}

        @staticmethod
        def get_base_model_type(name):
            return name

    class _Mode:
        ExecutionModeError = RuntimeError

        @staticmethod
        def validate_generation(workspace):
            return None

        @staticmethod
        def policy():
            return type("P", (), {"mode": "local"})()

    def new_job(body, workspace, **_options):
        threads.append(threading.get_ident())
        return {"id": f"job-{len(jobs)}", "task_id": "task", "params": body, "workspace": workspace}

    bindings = {
        "wgp": _Engine(), "execution_mode": _Mode, "ensure_generation_priority": lambda body: None,
        "_get_active_workspace": lambda: "default", "_workspace_dir": lambda _w: "out",
        "_is_legacy_h3_model": lambda _m: False, "_is_minimax_h3_model": lambda _m: False,
        "_normalize_image_prompt_type": lambda body: None, "_normalize_video_prompt_type": lambda body: None, "_new_generation_job": new_job, "_jobs": jobs,
        "_persist_generation_job": lambda job: threads.append(threading.get_ident()),
        "_cancel_h3_idle_release": lambda: None, "_run_generation_with_preparation": lambda job_id: None,
        "_workspace_collection_registry": None, "_job_leftovers": None,
    }
    for name, value in bindings.items():
        monkeypatch.setattr(studio_generate, name, value)


def test_a_generation_is_written_off_the_loop_in_arrival_order(monkeypatch) -> None:
    threads: list = []
    jobs: dict = {}
    _bind_studio(monkeypatch, threads, jobs)
    from services import install_selection, library_media_paths, wangp_submission

    monkeypatch.setattr(install_selection, "require_mode", lambda _m: None)
    monkeypatch.setattr(wangp_submission, "prepare_generation_inputs", lambda *a, **k: None)
    monkeypatch.setattr(library_media_paths, "resolve_library_names", lambda *a, **k: None)

    async def submit():
        loop_thread = threading.get_ident()
        requests = [_Request({"model_type": "synthetic", "prompt": str(index)}) for index in range(3)]
        responses = await asyncio.gather(*(studio_generate.generate(item) for item in requests))
        return loop_thread, responses

    loop_thread, responses = asyncio.run(submit())
    assert threads and loop_thread not in threads
    assert [item["job_id"] for item in responses] == ["job-0", "job-1", "job-2"]
    assert [jobs[f"job-{index}"]["params"]["prompt"] for index in range(3)] == ["0", "1", "2"]


def test_submission_keeps_context_and_errors() -> None:
    actor = contextvars.ContextVar("actor", default="none")

    async def main():
        actor.set("wizard")
        assert await run_submission(actor.get) == "wizard"

        def fail():
            raise ValueError("synthetic")

        with pytest.raises(ValueError):
            await run_submission(fail)

    asyncio.run(main())


def test_lyrics_are_translated_off_the_loop_and_still_report_502(monkeypatch) -> None:
    seen: list = []
    monkeypatch.setattr(story_lab, "_comic_writing_llm", lambda _b: {"model": "m", "base_url": "u", "api_key": "k"})

    def write(**_kwargs):
        seen.append(threading.get_ident())
        return "letra"

    monkeypatch.setattr(llm_service, "generate_openai_compatible", write)
    body = {"lyrics": "song", "targetLanguage": "Spanish"}

    async def main():
        return threading.get_ident(), await story_lab.translate_story_lyrics(body)

    loop_thread, result = asyncio.run(main())
    assert result["lyrics"] == "letra" and seen[0] != loop_thread

    def broken(**_kwargs):
        raise RuntimeError("provider down")

    monkeypatch.setattr(llm_service, "generate_openai_compatible", broken)
    with pytest.raises(HTTPException) as error:
        asyncio.run(story_lab.translate_story_lyrics(body))
    assert error.value.status_code == 502


def test_output_extra_info_is_written_off_the_loop(monkeypatch, tmp_path) -> None:
    meta = tmp_path / "clip.meta.json"
    meta.write_text(json.dumps({"video_extra_info": {"es": {"title": "antes"}}}), encoding="utf-8")
    seen: list = []
    monkeypatch.setattr(output_ops, "_ensure_llm_loaded", lambda: seen.append(threading.get_ident()))
    monkeypatch.setattr(output_ops, "_saved_video_context_for_extra_info",
                        lambda _n: (str(meta), {}, {"source_fingerprint": "f"}, None))
    monkeypatch.setattr(video_extra_info, "generate_video_extra_info", lambda *_a: {"title": "after"})

    async def main():
        return threading.get_ident(), await output_ops.generate_output_extra_info("clip", _Request({"language": "en"}))

    loop_thread, result = asyncio.run(main())
    assert result["cached"] is False and seen[0] != loop_thread
    stored = json.loads(meta.read_text(encoding="utf-8"))["video_extra_info"]
    assert set(stored) == {"es", "en"}
