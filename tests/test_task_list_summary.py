"""The task list is complete by default and lighter when a polling client asks for the summary."""
from __future__ import annotations

from fastapi import FastAPI
from fastapi.testclient import TestClient

from routers.canonical_tasks import create_canonical_tasks_router
from services.task_manager import TaskRegistry

# Every metadata key a client reads from a listed task must survive the summary.
READ_BY_CLIENTS = {
    "adapter", "tool", "actor", "capability", "command_id", "generation_details",
    "display_prompt", "reference_images", "performance", "inference_started_at",
    "inference_start_step", "targets", "operations", "intent_id", "receipt",
}


def _client(tmp_path):
    registry = TaskRegistry(str(tmp_path), interrupt_stale=False)
    registry.create(
        id="task-synthetic", kind="generation", workflow="studio", title="Synthetic",
        status="completed", phase="completed", message="Done", result_refs=["a.png"],
        metadata={**{key: "x" for key in READ_BY_CLIENTS}, "idempotency_key": "k",
                  "safe_boundary": "s", "run_id": None},
    )
    app = FastAPI()
    app.include_router(create_canonical_tasks_router(
        get_active_workspace=lambda: "default", validate_workspace=lambda _w: None,
        registry_for_workspace=lambda _w: registry, sync_tasks=lambda _w: None,
        task_status=str, upsert_task=lambda *a, **k: {}, control_task=lambda *a: None,
    ))
    return TestClient(app)


def test_summary_is_opt_in_and_keeps_what_clients_read(tmp_path) -> None:
    client = _client(tmp_path)
    full = client.get("/api/v1/tasks?status=all").json()["tasks"][0]
    short = client.get("/api/v1/tasks?status=all&view=summary").json()["tasks"][0]
    assert full["metadata"]["idempotency_key"] == "k" and "parent_id" in full
    assert set(short["metadata"]) == READ_BY_CLIENTS
    assert "parent_id" not in short and "token_usage" not in short
    for key in ("id", "root_id", "status", "phase", "message", "progress", "updated_at", "result_refs", "cancelable"):
        assert short[key] == full[key]
    assert client.get("/api/v1/tasks/task-synthetic").json()["task"]["metadata"]["idempotency_key"] == "k"
    assert client.get("/api/v1/tasks?view=other").status_code == 422


def test_only_a_long_quiet_running_generation_is_marked() -> None:
    from services.task_idle import NOTICE_AFTER_SECONDS, mark_idle

    base = {"status": "running", "cancelable": True, "metadata": {"adapter": "generation"}, "updated_at": 1000.0}
    tasks = [
        dict(base),
        dict(base, updated_at=1000.0 + NOTICE_AFTER_SECONDS),
        dict(base, status="queued"),
        dict(base, cancelable=False),
        dict(base, metadata={"adapter": "director"}),
    ]
    mark_idle(tasks, now=1000.0 + NOTICE_AFTER_SECONDS)
    assert [task.get("idle_seconds") for task in tasks] == [NOTICE_AFTER_SECONDS, None, None, None, None]
    assert all(task["status"] in {"running", "queued"} for task in tasks)


def test_the_list_route_reports_the_quiet_time(tmp_path, monkeypatch) -> None:
    import time

    client = _client(tmp_path)
    registry = TaskRegistry(str(tmp_path), interrupt_stale=False)
    registry.create(id="task-quiet", kind="generation", workflow="studio", title="Quiet", status="running",
                    phase="inference", message="Generating", cancelable=True, metadata={"adapter": "generation"})
    later = time.time() + 3600
    monkeypatch.setattr("services.task_idle.time.time", lambda: later)
    tasks = client.get("/api/v1/tasks?view=summary").json()["tasks"]
    assert tasks[0]["idle_seconds"] >= 3500
    assert registry.get("task-quiet")["status"] == "running"
