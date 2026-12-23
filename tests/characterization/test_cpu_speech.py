"""A voice on the processor in the full server: the ordinary route, job and task, with the graphics card's queue full.

Run alone like the rest of this package: ``python -m pytest tests/characterization -p no:cacheprovider``.
"""
from __future__ import annotations

import importlib
import json
from pathlib import Path
import sys
import time
import types
import wave

import pytest

from tests.support.fake_wgp import catalog_attributes

FAKE = '''
import json, sys, wave
request = json.load(open(sys.argv[1], encoding="utf-8"))
json.dump(request, open(__file__ + ".json", "w"))
print(json.dumps({"loaded": True}), flush=True)
with wave.open(request["output"], "wb") as sound:
    sound.setnchannels(1); sound.setsampwidth(2); sound.setframerate(48000); sound.writeframes(b"\\0\\0" * 480)
'''


def voxcpm2_model_def(model: str) -> dict:
    """Load the VoxCPM2 handler without models/TTS/__init__, which imports every voice handler (and gradio)."""
    alias = "_cpu_speech_test_tts"
    if alias not in sys.modules:
        package = types.ModuleType(alias)
        package.__path__ = [str(Path(__file__).resolve().parents[2] / "app/models/TTS")]
        sys.modules[alias] = package
    return importlib.import_module(f"{alias}.voxcpm2_handler").get_voxcpm2_model_def(model)


MODEL = "voxcpm2_voicedesign"
CLONE = "voxcpm2_base"
COMMAND = {"version": 2, "operation": "generation.speech", "intent_id": "vo01-a", "output_name": "vo01", "input": {"workspace": "default", "params": {
    "model_type": MODEL, "prompt": "Every window has gone dark.", "alt_prompt": "a calm voice", "resolution": "1x1", "speech_device": "cpu"}}}


@pytest.fixture
def voice(server, monkeypatch, tmp_path):
    from services import cpu_speech, resource_scheduler

    script = tmp_path / "fake.py"
    script.write_text(FAKE)
    monkeypatch.setattr(cpu_speech, "weights_folder", lambda: "/weights/voxcpm2")
    monkeypatch.setattr(cpu_speech, "WORKER", script)
    attributes = catalog_attributes()
    definition = {model: {"name": "VoxCPM2", "architecture": model, "audio_only": True, **voxcpm2_model_def(model)} for model in (MODEL, CLONE)}
    attributes.update(get_model_def=lambda model: dict(definition[model]) if model in definition else None, get_lora_search_dirs=lambda _model: [], primary_settings={})
    for name, value in attributes.items():
        monkeypatch.setattr(server.wgp, name, value, raising=False)
    launch = sys.modules["_launch_runtime"]
    monkeypatch.setitem(launch.__dict__, "_check_model_downloaded", lambda *_args, **_kwargs: True)
    coordinator = resource_scheduler.coordinator
    jobs, lanes = set(launch._jobs), set(coordinator._state)
    yield server
    # The job registry and the resource lanes are shared by the whole package: leave them as they were.
    for job_id in set(launch._jobs) - jobs:
        launch._jobs.pop(job_id, None)
    with coordinator._guard:
        for key in set(coordinator._state) - lanes:
            coordinator._state.pop(key, None)
            coordinator._slots.pop(key, None)


def finished(server, body: dict) -> tuple[str, dict]:
    job_id, until = body.get("job_id") or body["receipt"]["result"]["job_id"], time.time() + 15
    while (status := server.client.get(f"/api/v1/status/{job_id}").json())["status"] not in {"completed", "failed", "cancelled"}:
        assert time.time() < until, status
        time.sleep(.05)
    return job_id, status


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
        job_id, status = finished(server, response.json())
    finally:
        request_cancel(ahead)
    assert status["status"] == "completed" and status["output_files"] == ["vo01.wav"], status
    assert (server.outputs / "vo01.wav").is_file()
    assert "_generation_queue_token" not in launch._jobs[job_id], "it never entered the graphics card's queue"
    task = next(item for item in server.client.get("/api/v1/tasks", params={"workspace": "default", "status": "all"}).json()["tasks"]
                if item["backend_job_id"] == job_id)
    assert task["status"] == "completed" and task["resource_requirements"] == ["local_cpu:speech"]


def test_a_voice_copied_from_a_workspace_file_reaches_the_process_as_a_real_path(voice, tmp_path):
    with wave.open(str(voice.outputs / "vo01.wav"), "wb") as sound:
        sound.setnchannels(1), sound.setsampwidth(2), sound.setframerate(48000), sound.writeframes(b"\0\0" * 48000)
    response = voice.client.post("/api/v1/generation/commands", json={**COMMAND, "intent_id": "vo02-a", "output_name": "vo02", "input": {
        "workspace": "default", "params": {"model_type": CLONE, "prompt": "Every window except one.", "audio_prompt_type": "A", "resolution": "1x1",
                                           "audio_guide": "/api/v1/file/vo01.wav?workspace=default", "alt_prompt": "Every window has gone dark.", "speech_device": "cpu"}}})
    assert response.status_code in (200, 202), response.text
    _job_id, status = finished(voice, response.json())
    assert status["output_files"] == ["vo02.wav"], status
    request = json.loads((tmp_path / "fake.py.json").read_text())
    assert Path(request["audio_guide"]).is_absolute() and Path(request["audio_guide"]).samefile(voice.outputs / "vo01.wav")
    assert request["options"]["seed"] >= 0 and request["options"]["audio_prompt_type"] == "A" and request["options"]["sampling_steps"] == 10
