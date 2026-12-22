"""A voice on the processor: its own process and lane, the same job, and no graphics card."""
import json
from pathlib import Path
import subprocess
import sys
import threading
import time
import wave

import pytest

from services import cpu_speech, resource_scheduler
from services.job_lifecycle import request_cancel

FAKE = '''
import json, os, sys, time, wave
request = json.load(open(sys.argv[1], encoding="utf-8"))
say = lambda **fields: print(json.dumps(fields), flush=True)
say(loaded=True)
print("a library that prints")
if request["text"] == "fail":
    sys.exit("RuntimeError: out of memory")
for step in range(1, 4):
    say(step=step, steps=4096, label="")
    time.sleep(5 if request["text"] == "slow" else 0)
with wave.open(request["output"], "wb") as sound:
    sound.setnchannels(1); sound.setsampwidth(2); sound.setframerate(48000); sound.writeframes(b"\\0\\0" * 480)
'''


@pytest.fixture
def bench(tmp_path, monkeypatch):
    monkeypatch.setattr(cpu_speech, "weights_folder", lambda: "/weights/voxcpm2")
    script, seen = tmp_path / "fake.py", {}
    script.write_text(FAKE)

    def spawn(request, log):
        seen["request"] = json.loads(Path(request).read_text())
        seen["process"] = subprocess.Popen([sys.executable, str(script), str(request)], stdout=subprocess.PIPE, stderr=log, text=True)
        return seen["process"]

    def run(text="hello", **params):
        job = {"id": "job-1", "task_id": "task-1", "status": "queued", "out_dir": str(tmp_path / "out"),
               "params": {"model_type": "voxcpm2_voicedesign", "prompt": text, "speech_device": "cpu", **params}}
        seen["job"], seen["sidecars"], seen["removed"] = job, [], []
        done = cpu_speech.run_cpu_speech_job(job, publish_sidecar=lambda *row: seen["sidecars"].append(row), remove_persisted=seen["removed"].append, spawn=spawn)
        return done, job
    return run, seen, tmp_path / "out"


def test_the_take_is_published_like_any_voice_and_never_overwrites(bench):
    run, seen, out = bench
    done, job = run(output_filename="vo01", alt_prompt="a calm voice", seed=7)
    assert done and job["status"] == "completed" and job["output_files"] == ["vo01.wav"]
    assert wave.open(str(out / "vo01.wav")).getframerate() == 48000
    assert job["acquired_resources"] == ["local_cpu:speech"]
    assert seen["request"]["options"] == {"alt_prompt": "a calm voice", "seed": 7, "sampling_steps": 10, "guide_scale": 2.0}
    assert seen["sidecars"][0][2]["params"]["seed"] == 7 and seen["sidecars"][0][2]["output_filename"] == "vo01.wav" and seen["removed"] == [job]
    _, again = run(output_filename="vo01", seed=-1)
    assert seen["sidecars"][0][2]["params"]["seed"] == seen["request"]["options"]["seed"] >= 0, "a random take keeps the seed it used"
    assert again["output_files"] == ["vo01-2.wav"] and sorted(path.name for path in out.iterdir()) == ["vo01-2.wav", "vo01.wav"]


def test_a_failed_process_fails_the_job_with_its_last_words_and_leaves_no_file(bench):
    run, _seen, out = bench
    done, job = run("fail")
    assert not done and job["status"] == "failed" and "out of memory" in job["error"] and not list(out.iterdir())


def test_cancel_stops_the_process(bench):
    run, seen, out = bench
    worker = threading.Thread(target=run, args=("slow",))
    worker.start()
    until = time.time() + 10
    while time.time() < until and "s of speech" not in str(seen.get("job", {}).get("message")):
        time.sleep(.02)
    request_cancel(seen["job"])
    worker.join(8)
    assert not worker.is_alive() and seen["job"]["status"] == "cancelled"
    assert seen["process"].poll() is not None and not list(out.iterdir())


def test_the_real_process_cannot_see_the_graphics_card_or_the_network(monkeypatch, tmp_path):
    started = {}
    monkeypatch.setattr(cpu_speech.subprocess, "Popen", lambda command, **options: started.update(options, command=command))
    cpu_speech._spawn(tmp_path / "request.json", None)
    assert started["env"]["CUDA_VISIBLE_DEVICES"] == "-1" and started["env"]["HF_HUB_OFFLINE"] == "1"
    assert started["command"][1] == str(cpu_speech.WORKER) and cpu_speech.WORKER.is_file()
    assert cpu_speech.LANE.key != resource_scheduler.local_gpu_lane().key and cpu_speech.threads(16) == 8 and cpu_speech.threads(1) == 1


@pytest.mark.parametrize("params, said", [
    ({"model_type": "qwen3_tts_base"}, "voxcpm2_base"), ({"model_type": "voxcpm2_base", "tts_dynaudnorm": True}, "Smooth"),
    ({"model_type": "voxcpm2_base", "repeat_generation": 3}, "one take"), ({"model_type": "voxcpm2_base", "voice_clone_enabled": True}, "SeedVC"),
])
def test_what_the_processor_cannot_do_is_refused_before_a_job_exists(monkeypatch, params, said):
    monkeypatch.setattr(cpu_speech, "weights_folder", lambda: "/weights")
    with pytest.raises(ValueError, match=said):
        cpu_speech.check_cpu_speech({"speech_device": "cpu", **params})


def test_missing_weights_say_what_to_do_and_the_graphics_card_stays_the_default(monkeypatch):
    monkeypatch.setattr(cpu_speech, "weights_folder", lambda: None)
    with pytest.raises(ValueError, match="not installed"):
        cpu_speech.check_cpu_speech({"speech_device": "cpu", "model_type": "voxcpm2_base"})
    params = {"speech_device": "gpu", "model_type": "qwen3_tts_base"}
    cpu_speech.check_cpu_speech(params)
    assert "speech_device" not in params and not cpu_speech.is_cpu_speech_params(params)
