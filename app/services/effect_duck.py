"""Short-window dialogue protection for the combined Video 2D effects bus.

FFmpeg reports levels for each 20 ms of the timeline.
The return trip is one gain value per millisecond, at most 2.4 MB for 600 s.
"""
from __future__ import annotations

import math
import struct
import subprocess
from pathlib import Path

Track = tuple[Path, float, float, str]
DEFAULT_DB = 12.0
BLOCK_MS = 20
ATTACK_MS, RELEASE_MS = 120, 400
EDGE_MS, EDGE_DB, SILENCE_DB = 300, -36, -52


def track_filter(index: int, start: float, volume: float) -> str:
    """The meter and final mix must have the same gain, channel layout and delay."""
    delay = round(start * 1000)
    return (f"[{index}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,"
            f"volume={volume:.4f},adelay={delay}|{delay}")


def _measure(tracks: list[Track], duration: float) -> str:
    command = ["ffmpeg", "-v", "error", "-nostdin"]
    parts = []
    buses: dict[str, list[str]] = {"speech": [], "sfx": []}
    for index, (source, start, volume, kind) in enumerate(tracks):
        command.extend(["-i", str(source)])
        parts.append(f"{track_filter(index, start, volume)}[a{index}]")
        buses[kind].append(f"[a{index}]")
    for kind, labels in buses.items():
        parts.append(f"{''.join(labels)}amix=inputs={len(labels)}:normalize=0,apad[{kind}]")
    # Equal stereo layouts keep their order in amerge: channels 1/2 are speech, 3/4 effects.
    parts.append(f"[speech][sfx]amerge=inputs=2,atrim=0:{duration:.4f},asetnsamples=n={48 * BLOCK_MS}:p=1,"
                 "astats=metadata=1:reset=1:measure_perchannel=RMS_level+Peak_level:measure_overall=none,"
                 "ametadata=mode=print:file=-[levels]")
    command.extend(["-filter_complex", ";".join(parts), "-map", "[levels]", "-f", "null", "-"])
    result = subprocess.run(command, capture_output=True, text=True, errors="replace", timeout=300, check=False)
    if result.returncode:
        raise RuntimeError(f"Effect level measurement failed: {result.stderr[-600:]}")
    return result.stdout


def _levels(report: str) -> list[tuple[float, float]]:
    levels = []
    for block in report.split("frame:")[1:]:
        values = {}
        for line in block.splitlines():
            if line.startswith("lavfi.astats."):
                key, value = line.removeprefix("lavfi.astats.").split("=", 1)
                values[key] = float(value)
        voice = max(values["1.RMS_level"], values["2.RMS_level"])
        fx = max(values["3.RMS_level"], values["4.RMS_level"])
        peak = max(values["3.Peak_level"], values["4.Peak_level"])
        levels.append((voice, max(fx, peak + 20 * math.log10(0.35))))
    if not levels:
        raise RuntimeError("No audio levels returned by ffmpeg.")
    return levels


def _curve(report: str, depth: float) -> bytes:
    pairs = _levels(report)
    active = [voice >= SILENCE_DB for voice, _ in pairs]
    pad = EDGE_MS // BLOCK_MS
    levels = [1.0]
    for i, (voice, fx) in enumerate(pairs):
        # A loud hit just before the first syllable can mask it. Use a quiet speech reference in nearby gaps.
        if not active[i] and any(active[max(0, i - pad):i + pad + 1]):
            voice = EDGE_DB
        # Smooth in square-root gain so small gaps between syllables cannot cause a steep jump in volume.
        gain = 1.0 if voice < SILENCE_DB else 10 ** (-(depth + max(0.0, fx - voice)) / 40)
        levels[-1] = min(levels[-1], gain)
        levels.append(gain)
    for i in range(len(levels) - 2, -1, -1):
        levels[i] = min(levels[i], levels[i + 1] + BLOCK_MS / ATTACK_MS)
    for i in range(1, len(levels)):
        levels[i] = min(levels[i], levels[i - 1] + BLOCK_MS / RELEASE_MS)
    levels = [value * value for value in levels]
    # Supply a continuous envelope over stdin. Avoid an unbounded filter expression or temporary audio files.
    step = struct.Struct(f"<{BLOCK_MS}f")
    return b"".join(step.pack(*(a + (b - a) * i / BLOCK_MS for i in range(BLOCK_MS)))
                    for a, b in zip(levels, levels[1:]))


def effect_control(tracks: list[Track], duration: float, depth: float | None) -> bytes | None:
    selected = [track for track in tracks if track[2] > 0 and track[3] in ("sfx", "speech")]
    if depth == 0 or {track[3] for track in selected} != {"sfx", "speech"}:
        return None
    return _curve(_measure(selected, duration), DEFAULT_DB if depth is None else depth)
