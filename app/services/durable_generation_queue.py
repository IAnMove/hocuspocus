"""Crash-safe persistence for Maestro's ordinary GPU generation queue.

The running model state itself cannot be checkpointed generically, but the
original request can.  On the next launch the API presents these records as a
recovery choice instead of silently starting expensive GPU work.
"""

from __future__ import annotations

import copy
import hashlib
import json
import math
import os
import threading
import time
import uuid
from typing import Any, Iterable


class DurableGenerationQueue:
    """Store serialisable generation requests using atomic file replacement."""

    VERSION = 1

    def __init__(self, path: str):
        self.path = os.path.realpath(path)
        self._lock = threading.RLock()
        self.warning: dict | None = None

    @staticmethod
    def _valid_record(record: Any) -> bool:
        if not isinstance(record, dict) or not isinstance(record.get("id"), str) or not record["id"].strip():
            return False
        if not isinstance(record.get("params", {}), dict):
            return False
        try:
            return math.isfinite(float(record.get("created_at", 0)))
        except (ValueError, TypeError, OverflowError):
            return False

    def _protect_original(self, raw: bytes) -> None:
        # Keep the source in place until the atomic replacement. Repeated
        # inspections of the same damage share one private, byte-exact copy.
        filename = self.path + ".damaged-" + hashlib.sha256(raw).hexdigest()[:20]
        try:
            fd = os.open(filename, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        except FileExistsError:
            with open(filename, "rb") as handle:
                if handle.read() != raw:
                    raise OSError("Queue backup differs from the original")
        else:
            try:
                with os.fdopen(fd, "wb") as handle:
                    handle.write(raw)
                    handle.flush()
                    os.fsync(handle.fileno())
            except OSError:
                # A short write must not block a retry after space is freed.
                os.unlink(filename)
                raise
        self.warning = {"code": "damaged_queue", "backup": os.path.basename(filename)}

    def _load_records(self, raw: bytes) -> list[dict]:
        try:
            payload = json.loads(raw.decode("utf-8"))
        except (ValueError, RecursionError):
            payload = None
        if not isinstance(payload, dict) or not isinstance(payload.get("jobs"), list):
            self._protect_original(raw)
            return []
        if payload.get("version", self.VERSION) != self.VERSION:
            raise OSError("Unsupported generation queue version")
        records = [job for job in payload["jobs"] if self._valid_record(job)]
        if len(records) != len(payload["jobs"]):
            self._protect_original(raw)
        else:
            self._restore_warning(payload.get("recovery_backup"))
        return records

    def _restore_warning(self, name) -> None:
        if not isinstance(name, str) or os.path.basename(name) != name:
            return
        if name.startswith(os.path.basename(self.path) + ".damaged-") and os.path.isfile(
            os.path.join(os.path.dirname(self.path), name)
        ):
            self.warning = {"code": "damaged_queue", "backup": name}

    def _read_unlocked(self, *, inspect_only: bool = False) -> list[dict]:
        self.warning = None
        try:
            try:
                with open(self.path, "rb") as handle:
                    raw = handle.read()
            except FileNotFoundError:
                return []
            return self._load_records(raw)
        except OSError:
            # An unreadable file or failed backup must never become an
            # empty queue on the next upsert, removal or discard.
            self.warning = {"code": "unreadable_queue"}
            if not inspect_only:
                raise
            return []

    def _write_unlocked(self, jobs: list[dict[str, Any]]) -> None:
        parent = os.path.dirname(self.path)
        os.makedirs(parent, exist_ok=True)
        payload = {
            "version": self.VERSION,
            "updated_at": time.time(),
            "jobs": jobs,
        }
        if self.warning and self.warning.get("backup"):
            payload["recovery_backup"] = self.warning["backup"]
        temporary = f"{self.path}.{uuid.uuid4().hex}.tmp"
        try:
            with open(temporary, "w", encoding="utf-8") as handle:
                json.dump(payload, handle, ensure_ascii=False, indent=2)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temporary, self.path)
            # Make the rename durable as well on filesystems that support
            # directory fsync. Windows does not expose O_DIRECTORY.
            if hasattr(os, "O_DIRECTORY"):
                directory_fd = os.open(parent, os.O_RDONLY | os.O_DIRECTORY)
                try:
                    os.fsync(directory_fd)
                finally:
                    os.close(directory_fd)
        finally:
            try:
                if os.path.exists(temporary):
                    os.remove(temporary)
            except OSError:
                pass

    def list(self, *, exclude_ids: Iterable[str] = ()) -> list[dict[str, Any]]:
        excluded = set(exclude_ids)
        with self._lock:
            jobs = [
                copy.deepcopy(job)
                for job in self._read_unlocked(inspect_only=True)
                if str(job.get("id")) not in excluded
            ]
        jobs.sort(key=lambda job: float(job.get("created_at") or 0))
        return jobs

    def upsert(self, record: dict[str, Any]) -> None:
        job_id = str(record.get("id") or "").strip()
        if not self._valid_record(record):
            raise ValueError("A durable generation record needs a valid id, timestamp and parameters")
        # Round-trip now so non-serialisable runtime objects never corrupt the
        # existing queue file.
        clean = json.loads(json.dumps(record, ensure_ascii=False))
        with self._lock:
            jobs = self._read_unlocked()
            replaced = False
            for index, existing in enumerate(jobs):
                if str(existing.get("id")) == job_id:
                    jobs[index] = clean
                    replaced = True
                    break
            if not replaced:
                jobs.append(clean)
            jobs.sort(key=lambda job: float(job.get("created_at") or 0))
            self._write_unlocked(jobs)

    def remove(self, job_id: str) -> bool:
        with self._lock:
            jobs = self._read_unlocked()
            remaining = [job for job in jobs if str(job.get("id")) != str(job_id)]
            if len(remaining) == len(jobs):
                return False
            self._write_unlocked(remaining)
            return True

    def discard(self, *, exclude_ids: Iterable[str] = ()) -> int:
        """Discard recovery candidates while preserving live in-process jobs."""
        excluded = set(exclude_ids)
        with self._lock:
            jobs = self._read_unlocked()
            remaining = [job for job in jobs if str(job.get("id")) in excluded]
            removed = len(jobs) - len(remaining)
            if removed:
                self._write_unlocked(remaining)
            return removed
