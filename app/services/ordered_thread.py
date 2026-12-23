"""Run blocking submission work off the event loop, one call at a time and in arrival order."""
from __future__ import annotations

import asyncio
import contextvars
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Callable

# One worker: submissions keep the order in which they arrived and stay serialized,
# as they were while they ran on the event loop.
_submissions = ThreadPoolExecutor(max_workers=1, thread_name_prefix="generation-submit")


async def run_submission(submit: Callable[[], Any]) -> Any:
    """``submit()`` on the submission thread, with the caller's context. Its errors reach the caller.

    A client that disconnects does not stop a submission that has started: it
    finishes, so a job is never left half admitted.
    """
    context = contextvars.copy_context()
    return await asyncio.get_running_loop().run_in_executor(_submissions, context.run, submit)
