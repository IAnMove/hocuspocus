"""Lightweight amplitude timing only when neither optional speech recognizer is installed."""
from __future__ import annotations

import io
import wave


def installed_analyzer():
    from services import phoneme_runtime, scene3d_speech

    if scene3d_speech.rhubarb_executable() or phoneme_runtime.capabilities()["installed"]:
        return None  # shared auto policy, including all actual analysis errors
    return energy


def _shape(level):
    if level <= .04:
        return "rest"
    if level <= .17:
        return "M"
    if level <= .48:
        return "E"
    return "A"


def energy(data, **_):
    """Measure the bounded 16 kHz mono window in 1/12 s steps. Never time a take from its text."""
    import numpy as np
    from services.scene3d_speech import validate_voice_wav

    validate_voice_wav(data)
    with wave.open(io.BytesIO(data), "rb") as wav:
        rate = wav.getframerate()
        samples = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2").astype(np.float32)
    width = round(rate / 12)
    full = np.pad(samples, (0, (-len(samples)) % width)).reshape(-1, width)
    rms = np.sqrt(np.mean(full ** 2, axis=1))
    peak = float(np.max(rms, initial=0))
    if peak < 25:
        raise ValueError("This voice recording is silent")
    cues = []
    for i, level in enumerate(rms / peak):
        end = min((i + 1) * width, len(samples)) / rate
        shape = _shape(level)
        if cues and shape == cues[-1]["viseme"]:
            cues[-1]["end"] = end
        else:
            cues.append({"start": i * width / rate, "end": end, "viseme": shape})
    return {"mouthCues": cues, "recognizer": "energy", "fallbackReason": "using_audio_energy"}
