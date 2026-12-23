"""How long a running generation has gone without reporting anything new.

It is only information for the person looking at the queue. Nothing here stops a
job: a long model load or a slow step can be quiet for a long time.
"""
from __future__ import annotations

import time

NOTICE_AFTER_SECONDS = 15 * 60


def mark_idle(tasks: list[dict], *, now: float | None = None) -> list[dict]:
    """Add ``idle_seconds`` to running, cancelable generations that have been quiet for long.

    The age is computed here so that a client with a different clock reads it right.
    """
    moment = time.time() if now is None else now
    for task in tasks:
        metadata = task.get("metadata") or {}
        if task.get("status") != "running" or not task.get("cancelable") or metadata.get("adapter") != "generation":
            continue
        idle = moment - float(task.get("updated_at") or moment)
        if idle >= NOTICE_AFTER_SECONDS:
            task["idle_seconds"] = int(idle)
    return tasks
