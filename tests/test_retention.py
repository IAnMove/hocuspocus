"""Old finished work leaves the job list and the task database; anything still needed stays."""
from __future__ import annotations

from services.kernel.job_retention import evict_finished_jobs
from services.task_manager import TaskRegistry
from services.task_retention import apply_retention

DAY = 24 * 60 * 60


def _job(status: str, finished_at: float | None = None, owner: str = "") -> dict:
    return {"status": status, "finished_at": finished_at, "params": {"_director_pipeline_id": owner}}


def test_only_old_finished_jobs_beyond_the_newest_leave() -> None:
    now = 100 * DAY
    jobs = {
        "queued": _job("queued"), "running": _job("running", owner="film"),
        "interrupted": _job("interrupted", 1.0), "review": _job("awaiting_review", 1.0),
        "no-end": _job("completed"), "of-open-film": _job("completed", 2.0, owner="film"),
        "old": _job("completed", 3.0), "older-failure": _job("failed", 2.5),
        "recent": _job("completed", now - DAY), "newest": _job("completed", now - 1),
    }
    assert evict_finished_jobs(jobs, now=now, keep=2) == 2
    assert set(jobs) == {"queued", "running", "interrupted", "review", "no-end", "of-open-film", "recent", "newest"}
    assert evict_finished_jobs(jobs, now=now, keep=100) == 0


def test_the_task_database_keeps_what_may_be_looked_up(tmp_path) -> None:
    registry = TaskRegistry(str(tmp_path), interrupt_stale=False)

    def add(task_id: str, status: str = "completed", adapter: str = "generation", **fields) -> None:
        registry.create(id=task_id, kind="generation", workflow="studio", title=task_id, status=status,
                        phase=fields.pop("phase", status), metadata={"adapter": adapter}, **fields)

    add("old")
    add("old-cancelled", "cancelled")
    add("failed", "failed")
    add("interrupted", "interrupted")
    add("running", "running")
    add("resumable", resumable=True)
    add("review", phase="awaiting_review")
    add("series", adapter="series-render")
    add("parent", "running", adapter="director")
    add("child", root_id="parent", parent_id="parent")
    add("receipted")
    with registry._connect() as connection:
        connection.execute("PRAGMA foreign_keys=OFF")
        columns = [row[1] for row in connection.execute("PRAGMA table_info(task_command_admissions)")]
        values = ["receipted" if name == "task_id" else "1" for name in columns]
        connection.execute(f"INSERT INTO task_command_admissions VALUES ({','.join('?' * len(values))})", values)
        connection.commit()

    import time
    later = time.time() + 90 * DAY
    assert apply_retention(registry, now=later, keep=0)["tasks"] == 2
    left = {task["id"] for task in registry.list(limit=100)}
    assert left == {"failed", "interrupted", "running", "resumable", "review", "series", "parent", "child", "receipted"}
    assert registry.is_dismissed("old")
    assert registry.events("running") and registry.events("interrupted")
    assert [event["type"] for event in registry.events("old")] == ["task.deleted"]
    assert registry.cursor_requires_resync(1)


def test_recent_and_newest_tasks_stay(tmp_path) -> None:
    registry = TaskRegistry(str(tmp_path), interrupt_stale=False)
    for index in range(3):
        registry.create(id=f"t{index}", kind="generation", workflow="studio", title="t", status="completed",
                        metadata={"adapter": "generation"})
    assert apply_retention(registry, keep=0) == {"tasks": 0, "events": 0}
    import time
    assert apply_retention(registry, now=time.time() + 90 * DAY, keep=2)["tasks"] == 1


def _task(registry, task_id: str, **fields) -> None:
    registry.create(id=task_id, kind="generation", workflow="studio", title=task_id,
                    status=fields.pop("status", "completed"), metadata={"adapter": "generation"}, **fields)


def test_a_dismissal_that_was_undone_does_not_come_back_after_a_pass(tmp_path) -> None:
    import time

    registry = TaskRegistry(str(tmp_path), interrupt_stale=False)
    _task(registry, "card", status="running")
    registry.update("card", status="completed")
    assert registry.delete("card")
    _task(registry, "card")
    assert not registry.is_dismissed("card")
    apply_retention(registry, now=time.time() + 90 * DAY, keep=10)
    assert registry.get("card") and not registry.is_dismissed("card")
    # A task dismissed and never recreated stays dismissed.
    _task(registry, "gone")
    assert registry.delete("gone")
    apply_retention(registry, now=time.time() + 90 * DAY, keep=0)
    assert registry.is_dismissed("gone")


def test_a_parent_of_a_kept_newest_task_stays(tmp_path) -> None:
    import time

    registry = TaskRegistry(str(tmp_path), interrupt_stale=False)
    _task(registry, "parent")
    time.sleep(0.01)
    _task(registry, "other")
    time.sleep(0.01)
    _task(registry, "child", root_id="parent", parent_id="parent")
    assert apply_retention(registry, now=time.time() + 90 * DAY, keep=1)["tasks"] == 1
    assert {task["id"] for task in registry.list(limit=10)} == {"parent", "child"}
