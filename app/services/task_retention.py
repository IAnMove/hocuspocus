"""Automatic, conservative retention for a workspace's task database.

``TaskRegistry.prune`` is the manual, budgeted tool. This runs by itself once
per process and only removes what nothing looks up again:

- tasks that completed or were cancelled long ago, beyond the newest ones, that
  cannot be resumed or recovered, have no command receipt and share their root
  only with tasks like them;
- the old event history of completed, cancelled or already removed tasks.

Failed, interrupted and active tasks, review states and dismissal marks stay.
"""
from __future__ import annotations

import os
import time
# Bound at import: code that swaps threading.Thread to watch its own workers must not see this one.
from threading import Thread

# Only the rows whose source cannot publish them again after removal.
REMOVABLE_ADAPTERS = frozenset({"generation", "frontend"})
DONE = ("completed", "cancelled")


def _setting(name: str, default: float) -> float:
    try:
        return max(0.0, float(os.environ.get(name, default)))
    except ValueError:
        return float(default)


def _removable(task: dict, cutoff: float, receipted: set[str]) -> bool:
    phase = str(task.get("phase") or "").lower()
    return (
        task.get("status") in DONE
        and float(task.get("updated_at") or 0) < cutoff
        and not task.get("resumable")
        and not task.get("recoverable")
        and "review" not in phase
        and "preview" not in phase
        and (task.get("metadata") or {}).get("adapter") in REMOVABLE_ADAPTERS
        and task["id"] not in receipted
    )


def _stale_tasks(registry, connection, cutoff: float, keep: int) -> list[dict]:
    rows = connection.execute("SELECT snapshot FROM tasks ORDER BY updated_at DESC, id ASC").fetchall()
    tasks = [task for row in rows if (task := registry._decode(row)) is not None]
    receipted = {row[0] for row in connection.execute("SELECT task_id FROM task_command_admissions")}
    blocked_roots = {task["root_id"] for task in tasks if not _removable(task, cutoff, receipted)}
    done = [task for task in tasks if task.get("status") in DONE]
    # A kept newest task keeps its whole family, so no child is left without its parent.
    blocked_roots |= {task["root_id"] for task in done[:keep]}
    return [task for task in done[keep:] if task["root_id"] not in blocked_roots]


def _remove_task(registry, connection, task: dict) -> None:
    registry._append_event(connection, task, "task.deleted", {
        "deleted": True, "tombstone": True, "task_id": task["id"], "root_id": task["root_id"],
        "status": task["status"], "deleted_at": time.time(),
    })
    connection.execute("DELETE FROM tasks WHERE id = ?", (task["id"],))


# A dismissal mark is spent once the task exists again or has later history. Left in
# place, removing that later history would make it the last word and hide a live task.
SPENT_MARK = (
    "type = 'task.deleted' AND (task_id IN (SELECT id FROM tasks) OR EXISTS "
    "(SELECT 1 FROM task_events AS later WHERE later.task_id = task_events.task_id "
    "AND later.event_id > task_events.event_id))"
)


def _delete_events(connection, condition: str, values: tuple = ()) -> tuple[int, int]:
    """Delete the matching events. Returns how many and the newest id among them."""
    newest = connection.execute(f"SELECT MAX(event_id) FROM task_events WHERE {condition}", values).fetchone()[0]
    if newest is None:
        return 0, 0
    return connection.execute(f"DELETE FROM task_events WHERE {condition}", values).rowcount, int(newest)


def _remove_old_events(registry, connection, cutoff: float) -> int:
    # First, while the later events that make a mark spent are still there.
    spent, newest_spent = _delete_events(connection, SPENT_MARK)
    condition = (
        "timestamp < ? AND type != 'task.deleted' AND task_id NOT IN "
        "(SELECT id FROM tasks WHERE status NOT IN ('completed', 'cancelled'))"
    )
    removed, newest = _delete_events(connection, condition, (cutoff,))
    newest = max(newest, newest_spent)
    if not newest:
        return 0
    # Clients holding an older cursor are told to read a fresh snapshot.
    previous = registry._meta_int(connection, "events_pruned_through")
    connection.execute(
        "INSERT INTO task_registry_meta(key, value) VALUES ('events_pruned_through', ?) "
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (str(max(previous, newest)),),
    )
    return spent + removed


def apply_retention(registry, *, now: float | None = None, keep: int | None = None,
                    max_age: float | None = None) -> dict:
    """Run one pass. Returns how many tasks and events were removed."""
    from services import task_manager as defaults

    if max_age is None:
        max_age = _setting(defaults.TASK_RETENTION_MAX_AGE_ENV, defaults.DEFAULT_TASK_RETENTION_MAX_AGE_SECONDS)
    if keep is None:
        keep = int(_setting(defaults.TASK_RETENTION_MAX_TERMINAL_ENV,
                            defaults.DEFAULT_TASK_RETENTION_MAX_TERMINAL_TASKS))
    cutoff = (time.time() if now is None else now) - max_age
    with registry._write_lock, registry._connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        stale = _stale_tasks(registry, connection, cutoff, keep)
        for task in stale:
            _remove_task(registry, connection, task)
        events = _remove_old_events(registry, connection, cutoff)
        connection.commit()
    if stale or events:
        registry._notify()
    return {"tasks": len(stale), "events": events}


def schedule_retention(registry) -> None:
    """One background pass for a registry just opened. A failure only costs disk space."""

    def run() -> None:
        try:
            removed = apply_retention(registry)
            if removed["tasks"] or removed["events"]:
                print(f"[Task registry] Retention removed {removed['tasks']} task(s), {removed['events']} event(s)")
        except Exception as error:  # never let housekeeping break the server
            print(f"[Task registry] Retention skipped: {error}")

    Thread(target=run, name="task-retention", daemon=True).start()
