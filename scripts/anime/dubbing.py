"""Local dialogue review. Compare words, keep every take and replace only on improvement."""
from __future__ import annotations

import sys
from copy import deepcopy
from io import BytesIO
from pathlib import Path

from services.anime_script import plan

from scripts.anime import media


def checkpoint(root: Path):
    """Use only a complete local model. Never resolve a model name or fetch a tokenizer."""
    snapshots = root / "whisper" / "models--Systran--faster-whisper-small" / "snapshots"
    candidates = sorted(snapshots.iterdir()) if snapshots.is_dir() else []
    for path in [root, *candidates]:
        if all((path / name).is_file() for name in ("model.bin", "config.json", "tokenizer.json")):
            return path
    raise ValueError("--check-voices needs a local faster-whisper model folder or an installed small model under ckpts")


def validate(args, spec):
    supplied = spec.get("assets", {}).get("takes")
    if args.retakes and (not args.check_voices or args.voices != "cpu" or supplied):
        raise ValueError("--retakes needs --check-voices and --voices cpu without pre-recorded takes")
    if args.check_voices:
        if not supplied and args.voices == "none":
            raise ValueError("Provide assets.takes or use --voices cpu with --check-voices")
        checkpoint(args.check_voices)


def _recognizer(root, language):
    from faster_whisper import WhisperModel
    from services.speech_file_commands import _probe_duration, _window_wav

    model = WhisperModel(str(checkpoint(root)), device="cpu", compute_type="int8",
                         cpu_threads=4, local_files_only=True)

    def transcript(path):
        duration = _probe_duration(path)
        if duration > 90:
            raise ValueError("Use recordings up to 90 seconds")
        wav = _window_wav(path, 0, duration)
        segments, _ = model.transcribe(BytesIO(wav), language=language, beam_size=4, max_new_tokens=192,
                                       word_timestamps=True, temperature=0, condition_on_previous_text=False)
        parts = list(segments)
        words = [word for part in parts for word in part.words or ()]
        span = (float(words[0].start), float(words[-1].end)) if words else None
        return " ".join(segment.text.strip() for segment in parts).strip(), duration, span
    return transcript


def _timing(duration, span):
    # A perfect transcript can conceal a long laugh or an unrelated sound.
    # Preserve breathing room. Never cut the recording to the ASR timestamps.
    if not span:
        return {"checkTiming": False}
    lead, tail = max(0., span[0]), max(0., duration - span[1])
    return {"beforeWords": round(lead, 3), "afterWords": round(tail, 3),
            "checkTiming": max(lead, tail) >= max(.9, .28 * duration)}


def _metrics(text, heard, duration, language, names, span=None, *, strict=False):
    from services.speech_qa import PACE_RANGE, compare_transcript, words
    from services.speech_text_es import merge_names

    error, raw, threshold = compare_transcript(text, heard, language, names)
    if strict:
        threshold = 0.0
    expected = words(text, language)
    pace = len(expected) / max(.1, duration)
    pace_warning = len(expected) >= 5 and not PACE_RANGE[0] <= pace <= PACE_RANGE[1]
    mismatch = not heard or error > threshold
    boundaries = False
    if mismatch and language == "es" and heard:
        # "Adonde" vs "a dónde" still merits an ear check, but recording the
        # very same sounds again won't solve a difference in word boundaries.
        original = "".join(merge_names(expected, names))
        boundaries = bool(original) and original == "".join(merge_names(words(heard, language), names))
    timing = _timing(duration, span)
    delivery = pace_warning or timing["checkTiming"]
    return {**timing, "transcript": heard, "wer": round(error, 4), "werRaw": round(raw, 4),
            "threshold": round(threshold, 4), "wordsPerSecond": round(pace, 2),
            "checkPace": pace_warning, "sameSounds": boundaries,
            "review": mismatch or delivery, "retry": (mismatch and not boundaries) or delivery}


def _measure(rows, indices, files, read, cache, source, *, strict):
    cast = [role["name"] for role in source["cast"].values()]
    result = {}
    for i in indices:
        name = files[i]
        if name not in cache:
            cache[name] = read(name)
        heard, duration, span = cache[name]
        metrics = _metrics(rows[i]["text"], heard, duration, source["language"], cast, span, strict=strict)
        result[i] = {"take": rows[i].get("take", 1), "file": name, **metrics}
    return result


def _rank(item):
    from services.speech_qa import PACE_RANGE

    # Keep an earlier good performance. If every take needs review, break a tie by
    # distance to the acceptable range without favouring a particular tempo inside it.
    pace = item["wordsPerSecond"]
    gap = max(PACE_RANGE[0] - pace, pace - PACE_RANGE[1], 0.) if item["checkPace"] else 0.
    return (0 if item["sameSounds"] else item["wer"], item["checkTiming"], item["checkPace"], item["wer"], gap)


def _next(spec, current):
    rows = spec["story"]["lines"]
    indices = [i for i, best in current.items() if best["retry"] and rows[i].get("take", 1) < 1000]
    for i in indices:
        rows[i]["take"] = int(rows[i].get("take", 1)) + 1
    return indices


def review(spec, ready, report, args):
    source = plan(spec)
    record = _recognizer(args.check_voices, source["language"])
    work = deepcopy(spec)
    def read(name):
        return record(args.out / "media" / name)

    files = list(ready["assets"]["takes"])
    cache = {}
    rows = work["story"]["lines"]
    best = _measure(rows, range(len(rows)), files, read, cache, source, strict=args.strict_voices)
    choices = [[item] for item in best.values()]
    for _ in range(args.retakes):
        indices = _next(work, best)
        if not indices:
            break
        keys = [f"voice-{i+1:02}" for i in indices]
        recordings, batch = media.retake(work, keys, cache, args)
        report.append(batch)
        for i, key in zip(indices, keys):
            files[i] = recordings[key]
        for i, item in _measure(rows, indices, files, read, cache, source, strict=args.strict_voices).items():
            choices[i].append(item)
            if _rank(item) < _rank(best[i]):
                best[i] = item
    script = deepcopy(spec)
    for i, item in best.items():
        if item["take"] != script["story"]["lines"][i].get("take", 1):
            script["story"]["lines"][i]["take"] = item["take"]
    result = {**ready, "story": script["story"],
              "assets": {**ready["assets"], "takes": [item["file"] for item in best.values()]}}
    checks = [{"line": i + 1, "selected": item["file"], "review": item["review"], "attempts": choices[i]}
              for i, item in best.items()]
    flagged = [str(check["line"]) for check in checks if check["review"]]
    if flagged:
        print("Review dialogue by ear on lines " + ", ".join(flagged) + " (voice-review.json)", file=sys.stderr)
    return script, result, checks
