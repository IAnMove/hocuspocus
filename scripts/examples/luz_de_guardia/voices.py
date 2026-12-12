"""Spanish dialogue. Render only changed lines, trim by energy, keep a short breath at both ends."""

import hashlib
import json
import os
from pathlib import Path

import numpy as np
import onnxruntime as ort
import soundfile as sf
from kokoro_onnx import Kokoro
from scipy.signal import resample_poly

lab = Path(os.environ["LAB"])
voices = {"nilo": ("em_alex", 0.95, 0.965), "pipa": ("ef_dora", 1.025, 1.055), "luma": ("ef_dora", 0.88, 1.175)}
opts = ort.SessionOptions()
opts.intra_op_num_threads = 4
opts.inter_op_num_threads = 1
session = ort.InferenceSession(str(lab / "kokoro.onnx"), sess_options=opts, providers=["CPUExecutionProvider"])
k = Kokoro.from_session(session, str(lab / "voices.bin"))
shots = []
start = 0
for name, mood, pad, rows in json.load(open("story.json")):
    cursor = pad * 0.42
    lines = []
    for person, text in rows:
        voice, speed, pitch = voices[person]
        key = hashlib.sha256(str((voice, speed, pitch, text)).encode()).hexdigest()[:14]
        path = lab / "audio" / f"{key}.wav"
        if not path.exists():
            x, rate = k.create(text, voice=voice, speed=speed, lang="es")
            x = resample_poly(x, 1000, round(pitch * 1000))
            nz = np.flatnonzero(abs(x) > 0.008)
            x = x[max(0, nz[0] - 1400) : nz[-1] + 2200]
            x = x / max(0.02, float(np.max(abs(x)))) * 0.87
            sf.write(path, x, rate)
        x, rate = sf.read(path)
        # 48 Hz energy track drives the animation between the phonetic cues.
        amp = [round(float(np.sqrt(np.mean(f**2))), 4) for f in np.array_split(x, round(len(x) * 48 / rate))]
        end = cursor + len(x) / rate
        lines.append(
            dict(who=person, text=text, start=round(cursor, 4), end=round(end, 4), file=path.name, amp=amp)
        )
        cursor = end + 0.48
    duration = round((pad if not rows else cursor - 0.48 + pad * 0.58) * 24) / 24
    shots.append(dict(name=name, mood=mood, at=start, duration=duration, lines=lines))
    print(name, round(duration, 2), [l["file"] for l in lines], flush=True)
    start += duration
(lab / "timeline.json").write_text(json.dumps(shots, ensure_ascii=False))
print("seconds", start)
