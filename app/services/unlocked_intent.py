"""Run a long mutation once per ``intent_id`` without holding the scene lock.

The same intent sent again while it runs waits for it and gets its stored
result, so a retry never starts a second render. Other commands are not held.
"""
from __future__ import annotations

import threading
from collections.abc import Callable
from pathlib import Path

from services.mcp_intent import IntentConflict, load_intent, store_intent
from services.world3d_scene_lock import SCENE_LOCK

_RUNNING: dict[tuple[str, str, str], tuple[str, threading.Event]] = {}


def run_unlocked(root: Path, name: str, intent: str, digest: str, effect: Callable[[], dict]) -> tuple[dict, bool]:
    """``(result, replayed)``. ``effect`` takes ``SCENE_LOCK`` itself around its writes."""
    key = (str(root), name, intent)
    while True:
        with SCENE_LOCK:
            prior = load_intent(root, name, intent, digest)
            if prior is not None:
                return prior, True
            running = _RUNNING.get(key)
            if running is None:
                done = threading.Event()
                _RUNNING[key] = (digest, done)
                break
        if running[0] != digest:
            raise IntentConflict("intent_id was already used with different parameters")
        running[1].wait()
    try:
        result = effect()
        with SCENE_LOCK:
            store_intent(root, name, intent, digest, result)
    finally:
        with SCENE_LOCK:
            _RUNNING.pop(key, None)
        done.set()
    return result, False
