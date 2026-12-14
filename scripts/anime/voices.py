"""CPU-only Qwen3 CustomVoice. The parent starts this worker once per recording session."""
from __future__ import annotations

from pathlib import Path
import random

WEIGHTS = "qwen3_tts_12hz_1b7_customvoice_quanto_bf16_int8.safetensors"


def _prepare(wave, rate):
    """Leave a short natural breath around the line. Match dialogue levels without clipping."""
    import numpy as np

    pcm = np.asarray(wave, dtype=np.float32).reshape(-1)
    if rate < 8000 or not .1 * rate <= len(pcm) <= 25.1 * rate or not np.isfinite(pcm).all():
        raise ValueError("Invalid voice recording")
    peak = float(np.max(np.abs(pcm)))
    if peak < .002:
        raise ValueError("Empty voice recording")
    window = max(1, round(rate * .01))
    blocks = np.pad(pcm, (0, (-len(pcm)) % window)).reshape(-1, window)
    energy = np.sqrt(np.mean(blocks ** 2, axis=1))
    active = np.flatnonzero(energy >= max(.0004, peak * .008))
    if not len(active):
        raise ValueError("No speech in voice recording")
    start = max(0, (active[0] - 8) * window)
    end = (active[-1] + 14) * window
    clean = pcm[start:end].copy()
    rms = float(np.sqrt(np.mean(energy[active] ** 2)))
    clean *= min(.88 / peak, .112 / rms, 6)
    fade = min(round(rate * .006), len(clean) // 2)
    clean[:fade] *= np.linspace(0, 1, fade)
    clean[-fade:] *= np.linspace(1, 0, fade)
    return clean


def _load(root: Path):
    import torch

    from shared.utils import files_locator
    from models.TTS.qwen3.pipeline import Qwen3TTSPipeline

    files_locator.set_checkpoints_paths([str(root)])
    model = root / WEIGHTS
    if not model.is_file():
        raise FileNotFoundError(f"Install Qwen3 CustomVoice 1.7B or set --voice-dir. Missing {model.name}")
    return Qwen3TTSPipeline(str(model), "qwen3_tts_customvoice", ckpt_root=root, device=torch.device("cpu"))


def record(root: Path, language: str, jobs):
    import numpy as np
    import soundfile as sf
    import torch

    pipeline = _load(root)
    with torch.inference_mode():
        for key, params, dest in jobs:
            print(f"Qwen3-TTS · {key}", flush=True)
            seed = params["seed"]
            random.seed(seed)
            np.random.seed(seed)
            torch.manual_seed(seed)
            # Pass literal strings straight to the tokenizer. The generic file-or-text
            # loader must never try to open a filename suggested by a writer.
            waves, rate = pipeline.tts.generate_custom_voice(
                text=params["prompt"], speaker=params["model_mode"], instruct=params["alt_prompt"],
                language="spanish" if language == "es" else "english", temperature=params["temperature"],
                max_new_tokens=round(params["duration_seconds"] * 12.5),
            )
            sf.write(dest, _prepare(waves[0], rate), rate, subtype="PCM_16", format="WAV")
