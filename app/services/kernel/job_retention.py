"""Keep the in-memory job list from growing for as long as the server runs.

Only finished jobs leave, only when they are old and there are already many
newer finished ones. Queued, running, interrupted, paused and review states are
never touched, and neither are the jobs of an owner that still has work open.
"""
from __future__ import annotations

import time

FINISHED = frozenset({"completed", "failed", "cancelled"})
MAX_AGE_SECONDS = 7 * 24 * 60 * 60
KEEP_FINISHED = 1000


def _owner(job: dict) -> str:
    params = job.get("params")
    return str(params.get("_director_pipeline_id") or "") if isinstance(params, dict) else ""


def evict_finished_jobs(registry: dict, *, now: float | None = None,
                        keep: int = KEEP_FINISHED, max_age: float = MAX_AGE_SECONDS) -> int:
    """Remove old finished jobs beyond the newest ``keep``. Returns how many left."""
    if len(registry) <= keep:
        return 0
    moment = time.time() if now is None else now
    entries = list(registry.items())
    open_owners = {_owner(job) for _, job in entries if job.get("status") not in FINISHED} - {""}
    finished = sorted(
        (
            (float(job["finished_at"]), job_id, _owner(job)) for job_id, job in entries
            if job.get("status") in FINISHED and job.get("finished_at")
        ),
        reverse=True,
    )
    removed = 0
    for finished_at, job_id, owner in finished[keep:]:
        if moment - finished_at < max_age or owner in open_owners:
            continue
        registry.pop(job_id, None)
        removed += 1
    return removed
