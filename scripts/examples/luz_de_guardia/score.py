"""A short original score in 6/8, stereo harbour ambience, effects and a Spanish film mix."""

import json
import os
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt

lab, ep = Path(os.environ["LAB"]), Path(os.environ["EP"])
shots = json.loads((lab / "plan.json").read_text())
marks = {s["name"]: s["at"] for s in shots}
sr = 48000
length = round(sum(s["duration"] for s in shots) * sr)
clock = np.arange(length) / sr
bed, fx, speech = [np.zeros((length, 2)) for _ in range(3)]
duck = np.ones(length)
rng = np.random.default_rng(26596)
tau = 2 * np.pi


def add(bus, start, samples, gain, pan=0):
    i = round(sr * start)
    n = min(len(samples), length - i)
    if n > 0:
        y = samples[:n] * gain
        bus[i : i + n, 0] += y * np.sqrt(1 - pan)
        bus[i : i + n, 1] += y * np.sqrt(1 + pan)


def tone(start, note, dur=2.4, vol=0.033, pan=0, kind="key", bus=bed):
    t = np.arange(round(sr * dur)) / sr
    f = 440 * 2 ** ((note - 69) / 12)
    p = tau * t * f
    if kind == "air":
        amp = (1 - np.exp(-6 * t)) * (1 - np.exp(-4 * (dur - t)))
        sample = 0.63 * np.sin(p) + 0.31 * np.sin(p * 1.003) + 0.125 * np.sin(p * 2.001)
    elif kind == "chime":
        amp = (1 - np.exp(-230 * t)) * np.exp(-3.4 * t / dur)
        sample = (
            np.sin(p) + 0.43 * np.sin(p * 2.005) * np.exp(-3 * t) + 0.18 * np.sin(p * 4.09) * np.exp(-8 * t)
        )
    else:
        amp = (1 - np.exp(-175 * t)) * np.exp(-4.2 * t / dur)
        sample = (
            np.sin(p)
            + 0.3 * np.sin(2.001 * p) * np.exp(-3 * t)
            + 0.23 * np.sin(3.008 * p) * np.exp(-6 * t)
            + 0.052 * np.sin(p * 6) * np.exp(-30 * t)
        )
    sample *= amp * np.minimum(1, (dur - t) * 12)
    add(bus, start, sample, vol, pan)
    if kind != "air":
        add(bus, start + 0.206, sample, vol * 0.16, -pan)
        add(bus, start + 0.388, sample, vol * 0.074, pan * 0.2)


def noise(seconds, low, high):
    samples = rng.standard_normal(round(seconds * sr))
    samples = sosfilt(butter(2, [low, high], btype="bandpass", fs=sr, output="sos"), samples)
    return samples / samples.std()


def gust(start, dur, level, low, high, pan, sharp=False):
    x = noise(dur, low, high)
    t = np.linspace(0, 1, len(x))
    env = np.sin(t * np.pi) ** 1.6 if not sharp else (1 - np.exp(-180 * t)) * (1 - t) ** 4
    add(fx, start, x * env, level, pan)


for channel in range(2):
    wave = (0.5 + 0.5 * np.sin(clock * 1.27 + 0.38 * channel + np.sin(clock * 0.84))) ** 2
    for low, high, level in [(80, 400, 0.004), (480, 2900, 0.0026), (2800, 6400, 0.001)]:
        fx[:, channel] += noise(length / sr, low, high) * level * (0.65 + wave)
# The lighthouse call and its inverted answer.
chords = [
    (38, 57, 62, 66, 69, 76),
    (35, 54, 59, 62, 66, 73),
    (31, 55, 59, 62, 69, 74),
    (33, 52, 57, 61, 64, 71),
]
for bar in range(27):
    start = 0.12 + bar * 2.5
    if 39 < start < 47 or start > 63:
        continue
    bass, *notes = chords[(bar if bar < 16 else bar + 1) % 4]
    tone(start, bass, 3.54, 0.034, -0.06, "air")
    for j, key in enumerate(notes[:3]):
        tone(start + 0.05 * j, key, 3.12, 0.012, (-1) ** j * 0.39, "air")
    pattern = [0, 2, 3, 1, 2, 4] if bar % 2 == 0 else [1, 2, 3, 2, 1, 2]
    for j, pick in enumerate(pattern):
        if j in (1, 4) and bar % 3:
            continue
        tone(start + j * 2.5 / 6, notes[pick], 1.69, 0.035 if j == 0 else 0.024, 0.42 * np.sin(j * 1.13))
for start, melody in [
    (0.52, [74, 78, 81, 76, 74]),
    (26.45, [81, 78, 74]),
    (48.98, [69, 73, 76, 81]),
    (62.92, [81, 78, 74, 69, 74]),
]:
    for j, key in enumerate(melody):
        tone(start + j * 0.51, key, 2.18, 0.042, 0.26 * np.sin(j), "chime")
for note in [38, 50, 57, 62, 66, 76]:
    tone(64.93, note, 3.72, 0.026, 0.26 * np.cos(note), "air")
for j, note in enumerate([74, 78, 81]):
    tone(marks["water"] + (j + 0.5) * shots[3]["duration"] / 3, note, 1.3, 0.049, 0, "chime", fx)
for j, note in enumerate([74, 78, 81, 86, 85, 81, 78, 81, 86]):
    tone(
        marks["sky"] + (0.145 + j * 0.058) * shots[16]["duration"],
        note,
        2.46,
        0.049,
        (j - 4) * 0.154,
        "chime",
        fx,
    )
for j in range(4):
    gust(marks["dive"] + 0.39 + 0.312 * j, 0.3, 0.016, 245, 980, 0.1 - j * 0.07)
gust(marks["dive"] + 0.94, 1.35, 0.028, 130, 670, 0)
for start in [marks["dive"] + 2.10, marks["rise"] + 0.05]:
    gust(start, 1.26, 0.089, 145, 1110, 0.12, True)
    gust(start + 0.033, 1.41, 0.039, 900, 5700, -0.18, True)
    for j in range(26):
        t = np.arange(3800) / sr
        drop = np.sin(tau * rng.uniform(300, 1000) * (t + 5 * t**2)) * np.sin(t * np.pi / t[-1]) ** 2
        add(fx, start + rng.uniform(0.17, 0.95), drop, 0.009, rng.uniform(-0.63, 0.63))
tone(marks["rise"] + 0.76, 86, 2.36, 0.035, 0, "chime", fx)
tone(marks["pause"] + 1.85, 50, 1.24, 0.025, -0.35, "key", fx)
# A single rubbery hiccup, just after the punchline.
t = np.arange(11040) / sr
add(
    fx,
    marks["joke"] + 1.86,
    np.sin(tau * (435 * t + 1250 * t**2)) * np.sin(t * np.pi / t[-1]) ** 3,
    0.033,
    0.25,
)


def stamp(t):
    ms = round(1000 * t)
    return f"00:{ms // 60000:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


subs = []
for shot in shots:
    for line in shot["lines"]:
        at = shot["at"] + line["start"]
        end = shot["at"] + line["end"]
        x, rate = sf.read(lab / "audio" / line["file"])
        x = resample_poly(x, sr // rate, 1)
        x = sosfilt(butter(2, 89, btype="highpass", fs=sr, output="sos"), x)
        gain = 0.139 / np.sqrt(np.mean(x[np.abs(x) > 0.018] ** 2))
        x = 0.86 * np.tanh(x * gain / 0.86)
        pan = {"nilo": -0.1, "pipa": 0.12, "luma": 0.015}[line["who"]]
        add(speech, at, x, 1, pan)
        for delay, vol, side in [
            (0.033, 0.064, -0.6),
            (0.053, 0.046, 0.64),
            (0.088, 0.032, -0.3),
            (0.137, 0.016, 0.3),
        ]:
            add(speech, at + delay, x, vol, side)
        duck = np.minimum(duck, np.interp(clock, [at - 0.31, at, end, end + 0.47], [1, 0.42, 0.42, 1]))
        subs.append(f"{len(subs) + 1}\n{stamp(at - 0.071)} --> {stamp(end + 0.18)}\n{line['text']}\n")
(ep / "Luz-de-guardia.srt").write_text("\n".join(subs), encoding="utf-8")
master = speech + bed * duck[:, None] + fx
master *= np.minimum(np.clip(clock / 0.30, 0, 1), np.clip((length / sr - clock) / 1.07, 0, 1))[:, None]
master = 0.90 * np.tanh(master * 1.3 / 0.90)
print("Peak", np.abs(master).max(), "RMS", np.sqrt(np.mean(master**2)))
sf.write(ep / "La-respuesta.wav", master, sr)
