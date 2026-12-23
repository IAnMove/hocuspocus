"""Activity can cancel a comic plan, and the cancelled run cannot come back on its own."""
from __future__ import annotations

import pytest
from fastapi import HTTPException

from services import canonical_task_sync, director_comic_jobs as jobs

JOB = "comic-plan-job-0123456789ab"


@pytest.fixture
def planning(tmp_path, monkeypatch):
    published: list = []
    monkeypatch.setattr(jobs, "_workspace_dir", lambda _name: str(tmp_path))
    monkeypatch.setattr(jobs, "_publish_generic_legacy_task", lambda record, adapter: published.append(record))
    monkeypatch.setattr(jobs, "_comic_plan_jobs", {JOB: {"jobId": JOB, "workspace": "film", "status": "planning"}})
    return published


def _cancel():
    task = {"metadata": {"adapter": "comic-plan"}, "backend_job_id": JOB, "workspace": "film"}
    return canonical_task_sync._control_canonical_task(task, "cancel")


def test_cancel_from_activity_marks_the_job_and_drops_the_late_answer(planning):
    assert _cancel() == {"jobId": JOB, "status": "cancelled"}
    jobs._comic_plan_job_update(JOB, status="failed")  # the run giving up is ignored
    jobs._comic_plan_job_update(JOB, planningCheckpoint={"pages": [1]}, message="Checkpoint saved.")
    assert jobs._comic_plan_jobs[JOB]["planningCheckpoint"] == {"pages": [1]}
    assert jobs._comic_plan_jobs[JOB]["message"] == "Comic planning cancelled."
    with pytest.raises(jobs.ComicPlanCancelled):
        jobs._comic_plan_job_update(JOB, status="completed", result={"plan": {}})
    assert jobs._comic_plan_jobs[JOB]["status"] == "cancelled"
    assert "result" not in jobs._comic_plan_jobs[JOB]
    assert planning[-1]["status"] == "cancelled"
    jobs._comic_plan_job_update(JOB, status="queued")  # Resume
    assert jobs._comic_plan_jobs[JOB]["status"] == "queued"


def test_a_finished_plan_is_not_cancelled(planning):
    jobs._comic_plan_jobs[JOB]["status"] = "completed"
    with pytest.raises(HTTPException) as error:
        _cancel()
    assert error.value.status_code == 409
    assert jobs._comic_plan_jobs[JOB]["status"] == "completed"


def test_a_cancelled_run_stops_before_its_next_model_call(planning, monkeypatch):
    calls: list = []

    def planner(_body, job_id):
        calls.append("bible")
        _cancel()  # pressed while the first call is out
        jobs._comic_plan_job_update(job_id, planningCheckpoint={"pages": []})
        jobs._comic_plan_job_update(job_id, status="planning_page")
        calls.append("page")

    monkeypatch.setattr(jobs, "director_comic_plan", planner)
    monkeypatch.setattr(jobs, "wgp", type("W", (), {"server_config": {"services": {}}}))
    monkeypatch.setattr(jobs, "_effective_llm_routing", lambda _services: ("remote", "m", ""))
    jobs._run_comic_plan_job_inner(JOB, {"writingProvider": "minimax"})
    assert calls == ["bible"]
    assert jobs._comic_plan_jobs[JOB]["status"] == "cancelled"
    assert jobs._comic_plan_jobs[JOB]["planningCheckpoint"] == {"pages": []}
