"""A voice on the processor in the full server: the ordinary route, job and task, with the graphics card's queue full.

Run alone like the rest of this package: ``python -m pytest tests/characterization -p no:cacheprovider``.
"""
from __future__ import annotations

import sys
import time

import pytest

from tests.support.fake_wgp import catalog_attributes

FAKE = '''
import json, sys, wave
request = json.load(open(sys.argv[1], encoding="utf-8"))
print(json.dumps({"loaded": True}), flush=True)
with wave.open(request["output"], "wb") as sound:
    sound.setnchannels(1); sound.setsampwidth(2); sound.setframerate(48000); sound.writeframes(b"\\0\\0" * 480)
'''


MODEL = "voxcpm2_voicedesign"
COMMAND = {"version": 2, "operation": "generation.speech", "intent_id": "vo01-a", "output_name": "vo01", "input": {"workspace": "default", "params": {
    "model_type": MODEL, "prompt": "Every window has gone dark.", "alt_prompt": "a calm voice", "resolution": "1x1", "speech_device": "cpu"}}}


@pytest.fixture
def voice(server, monkeypatch, tmp_path):
    from models.TTS.voxcpm2_handler import get_voxcpm2_model_def
    from services import cpu_speech

    script = tmp_path / "fake.py"
    script.write_text(FAKE)
    monkeypatch.setattr(cpu_speech, "weights_folder", lambda: "/weights/voxcpm2")
    monkeypatch.setattr(cpu_speech, "WORKER", script)
    attributes = catalog_attributes()
    definition = {"name": "VoxCPM2", "architecture": MODEL, "audio_only": True, **get_voxcpm2_model_def(MODEL)}
    attributes.update(get_model_def=lambda model: dict(definition) if model == MODEL else None, get_lora_search_dirs=lambda _model: [], primary_settings={})
    for name, value in attributes.items():
        monkeypatch.setattr(server.wgp, name, value, raising=False)
    monkeypatch.setitem(sys.modules["_launch_runtime"].__dict__, "_check_model_downloaded", lambda *_args, **_kwargs: True)
    return server


@pytest.mark.parametrize("door", ["command", "generate"])
def test_the_voice_finishes_while_a_local_job_holds_the_graphics_queue(voice, door):
    from services.job_lifecycle import register_generation_job, request_cancel

    server, launch = voice, sys.modules["_launch_runtime"]
    ahead = {"id": "local-holds-the-gpu-queue", "status": "queued", "params": {"model_type": "fake_t2v"}}
    register_generation_job(launch._gen_lock, ahead)
    try:
        if door == "command":
            response = server.client.post("/api/v1/generation/commands", json=COMMAND)
        else:
            response = server.client.post("/api/v1/generate", json={**COMMAND["input"]["params"], "generation_mode": "audio", "output_name": "vo01"})
        assert response.status_code in (200, 202), response.text
        body, until = response.json(), time.time() + 15
        job_id = body.get("job_id") or body["receipt"]["result"]["job_id"]
        while (status := server.client.get(f"/api/v1/status/{job_id}").json())["status"] not in {"completed", "failed", "cancelled"}:
            assert time.time() < until, status
            time.sleep(.05)
    finally:
        request_cancel(ahead)
    assert status["status"] == "completed" and status["output_files"] == ["vo01.wav"], status
    assert (server.outputs / "vo01.wav").is_file()
    assert "_generation_queue_token" not in launch._jobs[job_id], "it never entered the graphics card's queue"
    task = next(item for item in server.client.get("/api/v1/tasks", params={"workspace": "default", "status": "all"}).json()["tasks"]
                if item["backend_job_id"] == job_id)
    assert task["status"] == "completed" and task["resource_requirements"] == ["local_cpu:speech"]
