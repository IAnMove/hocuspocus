"""A repeated MiniMax start with the same intent returns the job already paid for."""
from __future__ import annotations

from routers import comics


def _job(job_id, intent, prompt="a kite", status="queued", workspace="one"):
    return {"jobId": job_id, "intent_id": intent, "workspace": workspace, "status": status,
            "request": {"prompt": prompt}}


def test_the_same_intent_is_one_job(monkeypatch):
    monkeypatch.setattr(comics, "_minimax_image_jobs", {})
    assert comics._claim_minimax_image_job(_job("a", "i1")) is None
    assert comics._claim_minimax_image_job(_job("b", "i1"))["jobId"] == "a"
    assert comics._claim_minimax_image_job(_job("c", "i2")) is None
    assert comics._claim_minimax_image_job(_job("d", "i1", prompt="other")) is None
    assert comics._claim_minimax_image_job(_job("e", "i1", workspace="two")) is None
    assert comics._claim_minimax_image_job(_job("f", "")) is None
    assert comics._claim_minimax_image_job(_job("g", "")) is None
    assert sorted(comics._minimax_image_jobs) == ["a", "c", "d", "e", "f", "g"]


def test_a_failed_job_may_be_started_again(monkeypatch):
    monkeypatch.setattr(comics, "_minimax_image_jobs", {})
    comics._claim_minimax_image_job(_job("a", "i1", status="failed"))
    assert comics._claim_minimax_image_job(_job("b", "i1")) is None
