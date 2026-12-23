"""Speech on the processor: ``generation.speech`` with ``speech_device: "cpu"``.

The same job, task, receipt, cancel and recovery as any voice, but it never waits for the graphics card or uses it: a
separate process with the card hidden makes the take, one at a time. It is slow (about ten seconds of work per second of
speech on a desktop processor), so it says how far it is and has no time limit. VoxCPM2 only: the default voice, and the
one whose code runs without a graphics card.
"""
from __future__ import annotations

from collections.abc import Callable, Mapping
import json
import os
from pathlib import Path
import queue
import random
import subprocess
import sys
import tempfile
import threading
import time
import traceback
from typing import Any

from services import execution_mode, resource_scheduler
from services.job_lifecycle import acknowledge_cancel, finish_job, is_cancel_requested, record_job_outputs, try_start, update_job
from services.voxcpm2_speech_contract import DEFAULT_GUIDANCE, DEFAULT_STEPS, VOXCPM2_MODELS

WORKER = Path(__file__).with_name("cpu_speech_worker.py")
APP = Path(__file__).resolve().parents[1]
LANE = resource_scheduler.cpu_lane("speech")
WEIGHTS = ("config.json", "model.safetensors", "audiovae.pth", "tokenizer.json", "tokenizer_config.json", "special_tokens_map.json")
_OPTIONS = ("alt_prompt", "seed", "audio_prompt_type", "duration_seconds", "pause_seconds", "custom_settings")
_WAITING = "Waiting for another voice on the processor"
MISSING = "The VoxCPM2 voice is not installed yet. Download it from the model list (or make one voice on the graphics card) and try again."


def supports_cpu(model_type: Any) -> bool:
    return model_type in VOXCPM2_MODELS


def is_cpu_speech_params(params: Any) -> bool:
    return isinstance(params, Mapping) and params.get("speech_device") == "cpu" and supports_cpu(params.get("model_type"))


def weights_folder() -> str | None:
    from shared.utils import files_locator
    folder = files_locator.locate_folder("voxcpm2", error_if_none=False, required_files=list(WEIGHTS))
    return folder if folder and all(os.path.isfile(os.path.join(folder, name)) for name in WEIGHTS) else None


def check_cpu_speech(params: dict[str, Any]) -> None:
    """Refuse at the door what the processor cannot do, before a job exists."""
    if params.get("speech_device") != "cpu":
        params.pop("speech_device", None)
        return
    if not supports_cpu(params.get("model_type")):
        raise ValueError(f"speech_device cpu works with {' and '.join(sorted(VOXCPM2_MODELS))}")
    if params.get("tts_dynaudnorm"):
        raise ValueError("Smooth speaker volumes is not available for a voice made on the processor")
    if params.get("voice_clone_enabled"):
        raise ValueError("Voice conversion (SeedVC) needs the graphics card: turn it off for a voice made on the processor")
    if int(params.get("repeat_generation") or 1) != 1:
        raise ValueError("A voice made on the processor is one take per job")
    if not execution_mode.policy().simulated and weights_folder() is None:
        raise ValueError(MISSING)


def threads(cores: int | None = None) -> int:
    """Half the logical processors: about the real ones, and the computer stays usable."""
    return max(1, (cores or os.cpu_count() or 2) // 2)


def _target(folder: Path, params: Mapping[str, Any], job: Mapping[str, Any]) -> Path:
    stem = Path(str(params.get("output_filename") or "")).stem or f"voice-{str(job.get('id') or time.time_ns())[:12]}"
    target, number = folder / f"{stem}.wav", 2
    while target.exists():
        target, number = folder / f"{stem}-{number}.wav", number + 1
    return target


def _absolute(path: Any) -> str | None:
    return os.path.abspath(path) if path else None


def _with_seed(params: Mapping[str, Any]) -> dict[str, Any]:
    """A random take gets its seed here, so the saved settings make the same voice again."""
    seed = params.get("seed")
    return {**params, "seed": random.randrange(2**31) if seed is None or int(seed) < 0 else int(seed)}


def _request(params: Mapping[str, Any], output: Path) -> dict[str, Any]:
    weights = weights_folder()
    if weights is None:
        raise RuntimeError(MISSING)
    return {
        # The worker runs in another folder: every path it gets is absolute.
        "app": str(APP), "weights": os.path.abspath(weights), "model_type": params["model_type"], "threads": threads(), "output": str(output),
        "text": str(params.get("prompt") or ""), "audio_guide": _absolute(params.get("audio_guide")),
        "options": {**{key: params[key] for key in _OPTIONS if params.get(key) not in (None, "")},
                    **({"audio_guide2": second} if (second := _absolute(params.get("audio_guide2"))) else {}),
                    "sampling_steps": int(params.get("num_inference_steps") or DEFAULT_STEPS),
                    "guide_scale": float(params.get("guidance_scale") or DEFAULT_GUIDANCE)},
    }


def _spawn(request: Path, log) -> subprocess.Popen:
    environment = {**os.environ, "CUDA_VISIBLE_DEVICES": "-1", "HF_HUB_OFFLINE": "1", "TRANSFORMERS_OFFLINE": "1", "PYTHONIOENCODING": "utf-8"}
    return subprocess.Popen([sys.executable, str(WORKER), str(request)], cwd=str(APP), env=environment, stdin=subprocess.DEVNULL,
                            stdout=subprocess.PIPE, stderr=log, text=True, encoding="utf-8", errors="replace",
                            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0)


def _read(process: subprocess.Popen, lines: queue.Queue) -> None:
    for line in process.stdout or ():
        try:
            lines.put(json.loads(line))
        except ValueError:
            continue
    lines.put(None)


def _follow(process: subprocess.Popen, job: dict[str, Any]) -> bool:
    """Show the progress until the process ends. False when the user cancelled; there is no time limit."""
    lines: queue.Queue = queue.Queue()
    threading.Thread(target=_read, args=(process, lines), daemon=True).start()
    while True:
        if is_cancel_requested(job):
            return False
        try:
            line = lines.get(timeout=.3)
        except queue.Empty:
            continue
        if line is None:
            return True
        if line.get("loaded"):
            update_job(job, phase="Speaking", progress=10, message="Making the voice on the processor…")
        elif "step" in line:
            # The model decides when the line ends, so its steps are speech made so far, not a share of a known total.
            seconds = line["step"] / 6.25
            label = f" · {line['label']}" if line.get("label") else ""
            update_job(job, step=line["step"], total_steps=0, progress=min(90, 10 + int(seconds * 4)),
                       message=f"Making the voice on the processor: {seconds:.1f} s of speech{label}")


def _stop(process: subprocess.Popen) -> None:
    if process.poll() is None:
        process.terminate()
        try:
            process.wait(5)
        except subprocess.TimeoutExpired:
            process.kill()
    process.wait()


def _last_words(log: Path) -> str:
    words = [line.strip() for line in log.read_text(encoding="utf-8", errors="replace").splitlines() if line.strip()]
    return words[-1][:400] if words else "the voice process stopped without a message"


def _make(job: dict[str, Any], params: Mapping[str, Any], spawn: Callable[..., subprocess.Popen]) -> Path | None:
    folder = Path(str(job["out_dir"]))
    folder.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="hocus-voice-") as scratch:
        take, request, log = (Path(scratch) / name for name in ("take.wav", "request.json", "worker.log"))
        request.write_text(json.dumps(_request(params, take), ensure_ascii=False), encoding="utf-8")
        with log.open("wb") as stream:
            process = spawn(request, stream)
            try:
                if not _follow(process, job):
                    return None
                code = process.wait()
            finally:
                _stop(process)
        if code or not take.is_file():
            raise RuntimeError(f"The voice could not be made on the processor: {_last_words(log)}")
        target = _target(folder, params, job)
        partial = target.with_name(f".{target.name}.part")
        partial.write_bytes(take.read_bytes())
        os.replace(partial, target)
        return target


def _sidecar(job: Mapping[str, Any], params: Mapping[str, Any], name: str, started: float) -> dict[str, Any]:
    guides = {key: os.path.basename(str(params[key])) for key in ("audio_guide", "audio_guide2") if params.get(key)}
    owner = params.get("_director_pipeline_id")
    return {**({"director_pipeline_id": owner} if owner else {}), "params": dict(params), "upload_filenames": guides, "generation_mode": params.get("generation_mode") or "audio",
            "job_id": job.get("id"), "task_id": job.get("task_id"), "root_task_id": job.get("root_task_id") or job.get("task_id"),
            "output_filename": name, "generation_time": round(time.time() - started), "created_at": time.time()}


def _speak(job: dict[str, Any], params: Mapping[str, Any], publish_sidecar, spawn) -> bool:
    if not try_start(job, phase="Loading", progress=2, step=0, total_steps=0, acquired_resources=[LANE.key],
                     message="Loading the voice on the processor (the graphics card is not used)…"):
        return False
    started = time.time()
    made = _make(job, params, spawn)
    if made is None:
        return False
    record_job_outputs(job, [made.name])
    publish_sidecar(job, str(made), _sidecar(job, params, made.name, started))
    return finish_job(job, "completed", progress=100, step=0, total_steps=0, phase="", message="Done")


def run_cpu_speech_job(job: dict[str, Any], *, publish_sidecar: Callable[..., Any], remove_persisted: Callable[[dict[str, Any]], Any],
                       spawn: Callable[..., subprocess.Popen] = _spawn) -> bool:
    """Wait for the voice lane, make the take, settle the job. True when it completed."""
    job["message"] = _WAITING
    try:
        with resource_scheduler.coordinator.acquire(LANE, task_id=str(job.get("task_id") or job.get("id")), description="Voice on the processor",
                                                     cancelled=lambda: is_cancel_requested(job)):
            return bool(_speak(job, _with_seed(job.get("params") or {}), publish_sidecar, spawn))
    except resource_scheduler.ResourceAcquireCancelled:
        return False
    except Exception as error:
        traceback.print_exc()
        finish_job(job, "failed", error=str(error), message=f"Error: {error}")
        return False
    finally:
        acknowledge_cancel(job)
        remove_persisted(job)
