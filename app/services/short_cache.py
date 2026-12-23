"""A small single-flight cache for reports that are slow to build and fine to reuse for a moment."""
from __future__ import annotations

import threading
import time
from typing import Any, Callable, Hashable


class ShortCache:
    """One value per key, kept for ``ttl`` seconds. Failures are never cached."""

    def __init__(self, ttl: float, clock: Callable[[], float] = time.monotonic) -> None:
        self.ttl = ttl
        self._clock = clock
        self._build_lock = threading.Lock()
        self._lock = threading.Lock()
        self._entries: dict[Hashable, tuple[float, Any]] = {}
        self._generation = 0

    def get(self, key: Hashable, build: Callable[[], Any], *, refresh: bool = False) -> Any:
        """The cached value, or ``build()``. ``refresh`` always builds a new one."""
        with self._build_lock:
            with self._lock:
                entry = self._entries.get(key)
                generation = self._generation
            if entry and not refresh and self._clock() - entry[0] < self.ttl:
                return entry[1]
            value = build()
            with self._lock:
                # An invalidation while building means the value may already be out of date.
                if generation == self._generation:
                    self._entries[key] = (self._clock(), value)
            return value

    def invalidate(self) -> None:
        """Forget everything. Does not wait for a build in progress."""
        with self._lock:
            self._generation += 1
            self._entries.clear()
