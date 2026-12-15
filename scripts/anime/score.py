"""An original, quiet instrumental underscore timed to the edit. Offline NumPy synthesis."""
from __future__ import annotations

import hashlib
import json
import wave
from pathlib import Path

RATE = 24000
THEMES = {
    # seconds per pulse, tonic, four harmonies (bass, upper voices), fragments of the theme
    "tide": (.73, 50, [(0, 7, 15, 26), (-4, 8, 15, 19), (-5, 7, 15, 22), (-2, 5, 14, 19)],
             [(19, 26, 22), (20, 19, 15), (22, 27, 24), (26, 22, 19)]),
    "august": (.67, 53, [(0, 7, 11, 16), (-3, 4, 9, 12), (-7, 5, 9, 16), (-5, 2, 9, 14)],
               [(19, 16, 21), (19, 16, 14), (16, 12, 9), (14, 11, 7)]),
    "glass": (.71, 50, [(0, 7, 14, 16), (-3, 5, 9, 14), (2, 9, 12, 16), (-5, 4, 9, 14)],
              [(19, 21, 28), (26, 21, 17), (16, 21, 24), (16, 14, 19)]),
    "rail": (.515, 52, [(0, 7, 11, 16), (4, 7, 12, 19), (-3, 4, 9, 16), (-5, 6, 9, 14)],
             [(19, 23, 26), (24, 19, 16), (16, 19, 21), (18, 19, 14)]),
    "dusk": (.805, 48, [(0, 7, 11, 16), (-3, 4, 7, 12), (5, 9, 12, 19), (-5, 5, 9, 14)],
             [(16, 19, 26), (24, 19, 16), (21, 24, 19), (17, 16, 14)]),
}


class _Orchestra:
    def __init__(self, duration, seed):
        import numpy as np

        self.rng = np.random.default_rng(seed)
        self.samples = np.zeros((round(RATE * duration), 2), dtype=np.float32)

    def add(self, tone, time, pan):
        start = round(time * RATE)
        if start < 0 or start >= len(self.samples):
            return
        dest = self.samples[start:start + len(tone)]
        dest[:, 0] += tone[:len(dest)] * ((1 - pan) / 2) ** .5
        dest[:, 1] += tone[:len(dest)] * ((1 + pan) / 2) ** .5

    def strike(self, key, time, gain, length=3.6):
        import numpy as np

        t = np.arange(round(RATE * length), dtype=np.float32) / RATE
        pitch = 440 * 2 ** ((key - 69) / 12)
        phase = 2 * np.pi * pitch * t
        tone = np.zeros_like(t)
        for h, amp in enumerate((1, .41, .18, .055, .029, .012), 1):
            partial = phase * h * (1 + .000145 * h * h)
            wave_a = np.sin(partial) + .64 * np.sin(partial * 1.0016)
            tone += amp * wave_a * np.exp(-t * (2.9 + h * .88) / length)
        onset = 1 - np.exp(-t * 118)
        release = np.minimum(1, (length - t) / .31)
        self.add(tone * onset * release * gain, time, self.rng.uniform(-.45, .45))

    def swell(self, key, time, length, gain):
        import numpy as np

        t = np.arange(round(RATE * length), dtype=np.float32) / RATE
        tone = np.zeros_like(t)
        pitch = 440 * 2 ** ((key - 69) / 12)
        for spread in (.9983, 1, 1.002):
            phase = 2 * np.pi * pitch * t * spread + .065 * np.sin(t * 27.1) + self.rng.random()
            tone += np.sin(phase) + .22 * np.sin(2 * phase) + .058 * np.sin(3 * phase)
        envelope = np.sin(t * np.pi / length) ** 2
        self.add(gain * tone * envelope, time, self.rng.uniform(-.5, .5))

    def finish(self):
        import numpy as np

        audio = self.samples
        for delay in (.081, .134, .201, .32, .551):
            n = round(delay * RATE)
            if n < len(audio):
                audio[n:] += .152 * audio[:-n, ::-1]
        attack = min(len(audio), int(.14 * RATE))
        release = min(len(audio), int(1.69 * RATE))
        audio[:attack] *= np.linspace(0, 1, attack)[:, None]
        audio[-release:] *= np.linspace(1, 0, release)[:, None] ** 2
        peak = float(np.max(np.abs(audio)))
        rms = float(np.sqrt(np.mean(audio ** 2)))
        audio *= min(.26 / max(peak, .001), .042 / max(rms, .001))
        return np.rint(audio * 32767).astype("<i2")


def _call(band, start, base, gain, pan):
    """A low bowed glissando with a delayed answer. Always on the ducked music bus."""
    import numpy as np

    t = np.arange(round(RATE * 2.85)) / RATE
    phase = t / 2.85
    glide = np.interp(phase, [0, .13, .52, .68, 1], [.62, .83, 1.12, 1.11, .56])
    frequency = base * (glide + .012 * np.sin(t * 15) + .007 * np.sin(t * 4.1))
    angle = np.cumsum(frequency) * (2 * np.pi / RATE)
    tone = np.sin(angle) + .52 * np.sin(2 * angle + .1) + .29 * np.sin(3 * angle)
    tone += .13 * np.sin(4 * angle + .78) + .052 * np.sin(7 * angle) * glide ** 2
    voice = gain * tone * np.sin(phase * np.pi) ** 1.8
    band.add(voice, start, pan)
    band.add(voice * .36, start + .46, -pan)


def _tide(band, timeline):
    _call(band, .03, 147, .126, -.2)
    # Echo at the insert and in the gap after the first wide sky shot.
    for shot, base in (("detail", 165), ("sky", 112)):
        row = next((r for r in timeline if r["shot"] == shot), None)
        if row:
            _call(band, row["end"] - .62, base, .155, .31)
    _call(band, timeline[-1]["end"] + .08, 196, .151, -.3)


def _strings(band, key, start, beat, melody, chord, measure):
    # A quiet, bowed answer. Leave a measure of space between each statement.
    if measure % 2:
        band.swell(key + chord[-1], start, 8.7 * beat, .024)
        return
    for i, step in enumerate(melody):
        band.swell(key + step, start + beat * (1.7 + 1.52 * i), 3.5 * beat, .044)


def perform(duration, timeline, seed, theme):
    beat, key, chords, phrases = THEMES[theme]
    band = _Orchestra(duration, seed)
    start, measure = .075, 0
    while start < duration - 2.8:
        chord = chords[measure % 4]
        band.swell(key + chord[0] - 12, start, 10.4 * beat, .085)
        for i, step in enumerate(chord):
            band.strike(key + step, start + beat * (i * .66) + band.rng.uniform(0, .023), .32 / (1 + i * .12))
        if theme == "august":
            _strings(band, key, start, beat, phrases[measure % 4], chord, measure)
        elif measure % 2 == 0 or theme == "rail":
            for j, step in enumerate(phrases[measure % 4]):
                band.strike(key + step, start + (3.4 + j * 1.31) * beat, .155, 2.64)
        start += 8 * beat
        measure += 1
    # Reserve the brightest note for the insert and resolve when the last voice finishes.
    for row in timeline:
        if row["shot"] == "detail":
            band.strike(key + 31, row["start"], .17, 4.1)
    end = timeline[-1]["end"] - .33
    for i, tone in enumerate((0, 7, 16, 24)):
        band.strike(key + tone, end + .12 * i, .23, 3.5)
    if theme == "august":
        band.swell(key + 7, end - 1.5, 5.2, .043)
        for i, tone in enumerate((19, 21, 28, 31, 24)):
            band.strike(key + tone, end + .94 + .38 * i, .13, 2.6)
    if theme == "tide":
        _tide(band, timeline)
    return band.finish()


def music_track(timeline, seed, theme, duration):
    data = json.dumps([timeline, seed, theme, duration], sort_keys=True).encode()
    name = "theme-" + hashlib.sha256(data).hexdigest()[:16] + ".wav"
    return {"id": "theme", "name": theme, "kind": "music", "startTime": 0, "volume": .86, "filename": name}


def attach(scene, timeline, seed, theme, folder: Path):
    track = music_track(timeline, seed, theme, scene["duration"])
    audio = perform(scene["duration"], timeline, seed, theme)
    with (folder / track["filename"]).open("xb") as file, wave.open(file, "wb") as stream:
        stream.setparams((2, 2, RATE, 0, "NONE", "not compressed"))
        stream.writeframes(audio.tobytes())
    scene.setdefault("audioTracks", []).append(track)
    scene["audioMix"] = {"duckDb": 12}
