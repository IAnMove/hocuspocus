"""One VoxCPM2 take on the processor, in its own process: ``cpu_speech_worker.py request.json``.

The parent hides the graphics card before starting it, so nothing here can touch the VRAM another program is using.
Standard output carries one JSON object per line: ``{"loaded": true}``, ``{"step", "steps", "label"}``, ``{"done": seconds}``.
"""
import json
from pathlib import Path
import sys


def say(**fields) -> None:
    print(json.dumps(fields), file=PIPE, flush=True)


def on_processor(pipeline, torch) -> None:
    """The checkpoint is bfloat16, which most processors only emulate: float32 is several times faster and the same voice."""
    pipeline.model.config.dtype = "float32"
    pipeline.model.to(torch.float32)
    pipeline._cache_device = None          # its caches are made again in the new type


def main(path: str) -> None:
    request = json.loads(Path(path).read_text(encoding="utf-8"))
    sys.path.insert(0, request["app"])
    import numpy as np
    import soundfile
    import torch
    torch.set_num_threads(request["threads"])
    from models.TTS.voxcpm2.pipeline import VoxCPM2Pipeline

    pipeline = VoxCPM2Pipeline(request["weights"], request["model_type"], device="cpu")
    on_processor(pipeline, torch)
    say(loaded=True)

    def progress(step_idx=0, override_num_inference_steps=0, denoising_extra="", **_ignored):
        say(step=int(step_idx), steps=int(override_num_inference_steps), label=str(denoising_extra or ""))
    result = pipeline.generate(request["text"], None, request.get("audio_guide"), callback=progress, **request["options"])
    wave = np.asarray(result["x"], dtype=np.float32).reshape(-1)
    if not wave.size or not np.isfinite(wave).all():
        raise RuntimeError("The model returned no sound")
    soundfile.write(request["output"], wave, result["audio_sampling_rate"])
    say(done=wave.size / result["audio_sampling_rate"])


if __name__ == "__main__":
    PIPE, sys.stdout = sys.stdout, sys.stderr          # a library that prints must not break the protocol
    main(sys.argv[1])
