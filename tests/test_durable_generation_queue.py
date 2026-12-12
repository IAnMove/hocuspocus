from __future__ import annotations

import json
from pathlib import Path

from app.services.durable_generation_queue import DurableGenerationQueue


def _record(job_id: str, created_at: float, status: str = "queued") -> dict:
    return {
        "id": job_id,
        "status": status,
        "created_at": created_at,
        "workspace": "default",
        "params": {
            "model_type": "test-model",
            "generation_mode": "video",
            "prompt": f"line one for {job_id}\nline two",
        },
    }


def test_queue_survives_reinstantiation_and_preserves_order(tmp_path: Path):
    path = tmp_path / "outputs" / ".maestro_generation_queue.json"
    queue = DurableGenerationQueue(str(path))
    queue.upsert(_record("later", 20))
    queue.upsert(_record("earlier", 10, "running"))

    recovered = DurableGenerationQueue(str(path)).list()

    assert [job["id"] for job in recovered] == ["earlier", "later"]
    assert recovered[0]["status"] == "running"
    assert recovered[0]["params"]["prompt"].endswith("\nline two")
    assert json.loads(path.read_text(encoding="utf-8"))["version"] == 1
    assert not list(path.parent.glob("*.tmp"))


def test_upsert_replaces_state_and_remove_is_terminal(tmp_path: Path):
    path = tmp_path / "queue.json"
    queue = DurableGenerationQueue(str(path))
    queue.upsert(_record("job", 10))
    queue.upsert(_record("job", 10, "running"))

    assert len(queue.list()) == 1
    assert queue.list()[0]["status"] == "running"
    assert queue.remove("job") is True
    assert queue.remove("job") is False
    assert queue.list() == []


def test_discard_preserves_live_job_ids(tmp_path: Path):
    queue = DurableGenerationQueue(str(tmp_path / "queue.json"))
    queue.upsert(_record("live", 10, "running"))
    queue.upsert(_record("crashed", 20, "queued"))

    removed = queue.discard(exclude_ids={"live"})

    assert removed == 1
    assert [job["id"] for job in queue.list()] == ["live"]


def test_invalid_queue_is_preserved_byte_for_byte_before_a_new_write(tmp_path):
    path = tmp_path / "queue.json"
    queue = DurableGenerationQueue(str(path))
    for raw in (b'{"jobs":[{"id":"previous"}]', b"[]", b"\\xff", b'{"jobs":{}}'):
        path.write_bytes(raw)
        assert queue.list() == []
        assert path.read_bytes() == raw
        backup = tmp_path / queue.warning["backup"]
        assert backup.read_bytes() == raw
        queue.upsert(_record("new", 1))
        assert backup.read_bytes() == raw
        reopened = DurableGenerationQueue(str(path))
        assert reopened.list() == [_record("new", 1)]
        assert reopened.warning == {"code": "damaged_queue", "backup": backup.name}
        backup.unlink()
        reopened.list()
        assert reopened.warning is None


def test_bad_records_are_isolated_and_not_resumed(tmp_path):
    from services.job_leftovers import JobLeftovers

    path = tmp_path / "queue.json"
    queue = DurableGenerationQueue(str(path))
    raw = json.dumps({"jobs": [_record("ok", 1), _record("bad", "tomorrow"),
                               _record("infinite", "inf"), 5, {"id": []}]}).encode()
    path.write_bytes(raw)
    result = JobLeftovers(queue=queue, jobs={}).list_response()["result"]
    assert [job["job_id"] for job in result["jobs"]] == ["ok"]
    assert result["warning"]["code"] == "damaged_queue"
    assert queue.discard() == 1
    assert (tmp_path / result["warning"]["backup"]).read_bytes() == raw


def test_io_error_or_failed_backup_never_overwrites_queue(tmp_path, monkeypatch):
    import pytest
    path = tmp_path / "queue.json"
    queue = DurableGenerationQueue(str(path))
    path.mkdir()
    assert queue.list() == [] and queue.warning["code"] == "unreadable_queue"
    with pytest.raises(OSError):
        queue.upsert(_record("new", 1))
    path.rmdir()
    path.write_bytes(b"{")
    def no_space(raw):
        raise OSError("no space")
    monkeypatch.setattr(queue, "_protect_original", no_space)
    for mutation in (lambda: queue.upsert(_record("new", 1)), lambda: queue.remove("old"), queue.discard):
        with pytest.raises(OSError):
            mutation()
        assert path.read_bytes() == b"{"
