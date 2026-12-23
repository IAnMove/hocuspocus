"""The storage report is reused for a short time and scanned again on request or after a reclaim."""
from __future__ import annotations

import asyncio

from fastapi import FastAPI
from fastapi.testclient import TestClient

from services import storage_tools, storage_usage
from services.short_cache import ShortCache


class _Engine:
    server_config = {"save_path": "outputs-synthetic"}
    displayed_model_types: list = []


def _bind(monkeypatch, scans: list) -> None:
    def workspaces():
        scans.append(1)
        return []

    monkeypatch.setattr(storage_usage, "wgp", _Engine(), raising=False)
    monkeypatch.setattr(storage_usage, "_list_workspaces", workspaces, raising=False)
    monkeypatch.setattr(storage_usage, "_resolve_lora_root", lambda: None, raising=False)
    monkeypatch.setattr(storage_usage, "_linked_lora_roots", lambda: [], raising=False)
    storage_usage.usage_cache.invalidate()


def test_the_route_scans_once_until_refresh_is_asked(monkeypatch) -> None:
    from routers.workspace_outputs import create_storage_usage_router

    scans: list = []
    _bind(monkeypatch, scans)
    app = FastAPI()
    app.include_router(create_storage_usage_router())
    client = TestClient(app)
    client.get("/api/v1/storage/usage")
    first = len(scans)
    client.get("/api/v1/storage/usage")
    assert len(scans) == first
    client.get("/api/v1/storage/usage?refresh=true")
    assert len(scans) == first * 2


def test_a_reclaim_invalidates_the_report(monkeypatch, tmp_path) -> None:
    scans: list = []
    _bind(monkeypatch, scans)
    primary, linked = tmp_path / "primary", tmp_path / "linked"
    for root in (primary, linked):
        root.mkdir()
        (root / "weights.safetensors").write_bytes(b"synthetic")

    class _Files:
        @staticmethod
        def is_protected_path(path):
            return False

    monkeypatch.setattr(storage_tools, "wgp", type("E", (), {"fl": _Files()})(), raising=False)
    monkeypatch.setattr(storage_tools, "_storage_roots", lambda: {"lora": (str(primary), [str(linked)])})

    class _Request:
        async def json(self):
            return {"path": str(primary / "weights.safetensors")}

    storage_usage.cached_storage_usage()
    before = len(scans)
    asyncio.run(storage_tools.storage_reclaim(_Request()))
    storage_usage.cached_storage_usage()
    assert len(scans) > before


def test_entries_expire_failures_are_not_kept_and_a_stale_build_is_dropped() -> None:
    now = [0.0]
    cache = ShortCache(ttl=10, clock=lambda: now[0])
    values = iter(range(10))
    assert cache.get("k", lambda: next(values)) == 0
    now[0] = 9
    assert cache.get("k", lambda: next(values)) == 0
    now[0] = 11
    assert cache.get("k", lambda: next(values)) == 1

    def fail():
        raise OSError("synthetic")

    try:
        cache.get("other", fail)
    except OSError:
        pass
    assert cache.get("other", lambda: "ok") == "ok"

    def invalidated_midway():
        cache.invalidate()
        return "old"

    assert cache.get("race", invalidated_midway) == "old"
    assert cache.get("race", lambda: "new") == "new"
