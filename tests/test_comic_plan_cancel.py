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
