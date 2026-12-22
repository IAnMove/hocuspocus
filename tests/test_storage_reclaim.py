"""Reclaim deletes for good, so it compares the whole files, not three samples."""
from __future__ import annotations

import asyncio
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "app"))

from services import storage_tools  # noqa: E402

SIZE = 5 * 1024 * 1024
UNSAMPLED = 3 * 512 * 1024  # between the head sample and the middle one


class _Request:
    def __init__(self, path: Path) -> None:
        self.body = {"path": str(path)}

    async def json(self):
        return self.body


def _setup(tmp_path: Path, monkeypatch, linked_bytes: bytes) -> tuple[Path, Path]:
    primary, linked = tmp_path / "primary", tmp_path / "linked"
    primary.mkdir()
    linked.mkdir()
    (primary / "w.safetensors").write_bytes(bytes(SIZE))
    (linked / "w.safetensors").write_bytes(linked_bytes)
    monkeypatch.setattr(storage_tools, "wgp", SimpleNamespace(fl=SimpleNamespace(is_protected_path=lambda p: False)))
    monkeypatch.setattr(storage_tools, "_storage_roots", lambda: {"lora": (str(primary), [str(linked)])})
    return primary / "w.safetensors", linked / "w.safetensors"


def test_reclaim_refuses_a_file_that_differs_outside_the_samples(tmp_path, monkeypatch):
    other = bytearray(SIZE)
    other[UNSAMPLED] = 1
    mine, theirs = _setup(tmp_path, monkeypatch, bytes(other))
    assert storage_tools._files_probably_identical(str(mine), str(theirs), SIZE), "the samples must miss this byte"

    with pytest.raises(HTTPException) as refused:
        asyncio.run(storage_tools.storage_reclaim(_Request(mine)))

    assert refused.value.status_code == 409
    assert mine.exists()


def test_reclaim_still_deletes_a_true_copy(tmp_path, monkeypatch):
    mine, theirs = _setup(tmp_path, monkeypatch, bytes(SIZE))
    result = asyncio.run(storage_tools.storage_reclaim(_Request(mine)))
    assert result["status"] == "ok"
    assert not mine.exists() and theirs.exists()
