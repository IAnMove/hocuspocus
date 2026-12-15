"""Review a rendered production or a local movie. Generate frame-indexed JSON and a shot sheet."""
from __future__ import annotations

import argparse
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "app")]

from scripts.film_review import coverage, detection, probe, sheets, timeline


def measure(movie, scene, report, *, include_text=False, detector="auto", check_faces=False):
    """Read the actual exported frames. Never use an existing HTML page or report as optical evidence."""
    meta = probe.probe(movie)
    frames = probe.analyze(movie)
    anchors = timeline.anchors(scene, report, meta, frames)
    marks = anchors[0]
    found = detection.detect(movie, frames, meta["seconds"], marks, detector)
    shots = list(timeline.cards(frames, meta, anchors, found, include_text))
    info = {"version": 1, "source": "camera" if marks is not None else "estimated",
            "media": {**meta, "frames": len(frames)}, "detection": found, "shots": shots}
    if check_faces:
        coverage.inspect(scene, info)
    return info


def review(source, out, *, strips=True, include_text=False, detector="auto", language="en", check_faces=False):
    if out.exists() or out.is_symlink():
        raise FileExistsError(out)
    movie, scene, report = timeline.inputs(source)
    info = measure(movie, scene, report, include_text=include_text, detector=detector, check_faces=check_faces)
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent) as tmp:
        folder = Path(tmp) / "review"
        folder.mkdir()
        if strips:
            sheets.strips(movie, folder, info)
        sheets.save(folder, info, language)
        if out.exists() or out.is_symlink():
            raise FileExistsError(out)
        folder.rename(out)
    return info


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Local movie or rendered production folder")
    parser.add_argument("--out", type=Path, required=True, help="A new folder for the shot review")
    parser.add_argument("--no-strips", action="store_true", help="Skip JPEGs for a text-only review")
    parser.add_argument("--include-text", action="store_true", help="Include the project's dialogue in the report")
    parser.add_argument("--check-faces", action="store_true", help="Check directed drawings for occluded eyes and lips")
    parser.add_argument("--detector", choices=("auto", "ffmpeg", "recast"), default="auto")
    parser.add_argument("--language", choices=("es", "en"), default="en", help="Language of the HTML report")
    args = parser.parse_args()
    try:
        info = review(args.source, args.out, strips=not args.no_strips, include_text=args.include_text,
                      detector=args.detector, language=args.language, check_faces=args.check_faces)
    except (OSError, KeyError, TypeError, ValueError, subprocess.TimeoutExpired) as exc:
        parser.exit(1, f"review_video: {exc}\n")
    print(f"{info['source']} · {len(info['shots'])} shots · {info['media']['frames']} frames · {args.out.resolve()}")


if __name__ == "__main__":
    main()
