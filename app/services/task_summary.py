"""The task list a polling screen needs, without what no client reads.

``GET /api/v1/tasks`` stays complete by default. ``?view=summary`` drops empty
fields, all-zero token usage and the metadata that only the server uses. One
task in full is still ``GET /api/v1/tasks/{task_id}``.
"""
from __future__ import annotations

# Bookkeeping of admission, cancellation and candidates. No client reads these from a task.
INTERNAL_METADATA = frozenset({
    "idempotency_key", "safe_boundary", "cancel_mode", "generation_id",
    "candidate_id", "workflow_id", "run_id",
})


def _empty(value: object) -> bool:
    return value is None or value == ""


def summarize_task(task: dict) -> dict:
    summary = {key: value for key, value in task.items() if not _empty(value)}
    usage = summary.get("token_usage")
    if isinstance(usage, dict) and not any(usage.values()):
        del summary["token_usage"]
    metadata = summary.get("metadata")
    if isinstance(metadata, dict):
        summary["metadata"] = {
            key: value for key, value in metadata.items()
            if key not in INTERNAL_METADATA and not _empty(value)
        }
    return summary
