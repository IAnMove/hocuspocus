"""Compose a Video 2D cel scene. Optionally save a live HTML player, a contact sheet or an MP4."""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "app"))

from fastapi import HTTPException
from services import video2d_compile, video2d_preview
from services.cel_artwork import artwork, image_name
from services.cel_player import write_player
from services.scene2d_export import (
    AUDIO_EXTENSIONS,
    QUALITIES,
    Scene2DExportService,
    validated_document,
)
from services.task_manager import TaskRegistry

WORKSPACE = "cel-render"
INTENT = "offline-cel"


def compose(request: dict, audio_dir: Path | None = None) -> dict:
    """Accept the exact MCP envelope with an operation, its input, or an already compiled cel scene."""
    if not isinstance(request, dict):
        raise TypeError("Expected a cel direction object or a Video 2D scene")
    if request.get("version") == 1 and "layers" in request:
        document = request
    else:
        command = request if "operation" in request else {"version": 1, "operation": "scenes.cels.compose", "input": request}
        if command["operation"] != "scenes.cels.compose" or not isinstance(command.get("input"), dict):
            raise ValueError("Use scenes.cels.compose")
        full = {**command, "input": {**command["input"], "full": True, "workspace": WORKSPACE}}
        resolve = (lambda _: str(audio_dir)) if audio_dir is not None else None
        result = video2d_compile.execute(full, workspace_dir=resolve)["result"]
        for warning in result["warnings"]:
            print(f"Video 2D {warning}", file=sys.stderr)
        document = result["document"]
    scene = validated_document(document)
    for layer in scene["layers"]:
        if "sequence" in layer or layer["type"] not in ("cel", "camera", "image"):
            raise ValueError("Only camera, cel and local still layers are supported offline")
        if layer["type"] == "image":
            image_name(layer.get("source", ""))
        elif layer.get("source"):
            raise ValueError("Camera and cel layers must not reference files")
    return scene


def audio_files(document: dict, directory: Path) -> dict[str, Path]:
    files = {}
    for track in document.get("audioTracks", []):
        name = track["filename"]
        path = directory / name
        if (path.name != name or "\\" in name or ":" in name or path.suffix.lower() not in AUDIO_EXTENSIONS
                or path.is_symlink() or not path.is_file()):
            raise ValueError(f"Expected a local audio file in {directory}: {name}")
        files[name] = path
    return files


def preview_times(request: dict, duration: float) -> list[float]:
    """One representative time per shot, or eight evenly spaced samples for longer cuts and saved scenes."""
    shots = request.get("input", request).get("shots")
    limit = video2d_preview.MAX_TIMES
    if not shots or len(shots) > limit:
        return [duration * (i + .5) / limit for i in range(limit)]
    starts = sorted(shot["start"] for shot in shots)
    return [(left + right) / 2 for left, right in zip(starts, starts[1:] + [duration])]


def wait_for_movie(service: Scene2DExportService) -> str:
    last = -1
    while True:
        task = service.receipt(WORKSPACE, INTENT)["task"]
        if task["status"] == "completed":
            return task["metadata"]["output"]["name"]
        if task["status"] in ("failed", "cancelled"):
            raise RuntimeError(task.get("error") or task.get("message") or task["status"])
        current = task.get("current", 0)
        if current != last:
            last = current
            print(f"Video 2D {current}/{task.get('total', 0)}", file=sys.stderr, flush=True)
        time.sleep(.5)


def export_movie(document: dict, folder: Path, files: dict[str, Path], quality: str) -> None:
    stills = artwork(document, folder)
    with tempfile.TemporaryDirectory(dir=folder) as temp, video2d_preview.local_render_origin(stills) as url:
        root = Path(temp)
        for name, source in files.items():
            shutil.copyfile(source, root / name)
        registry = TaskRegistry(str(root), interrupt_stale=False)
        service = Scene2DExportService(workspace_dir=lambda _: str(root), registry_for=lambda _: registry, app_url=url)
        service.submit({"version": 1, "operation": service.operation, "intent_id": INTENT,
                        "input": {"document": document, "workspace": WORKSPACE, "quality": quality, "shutter": 0}})
        try:
            name = wait_for_movie(service)
        except KeyboardInterrupt:
            service.cancel(WORKSPACE, INTENT)
            raise
        finally:
            while service.live_jobs():
                time.sleep(.1)
        (root / name).rename(folder / "movie.mp4")


def episode(source: Path, audio_dir: Path | None) -> tuple[dict, Path]:
    directory = audio_dir or source.parent
    document = compose(json.loads(source.read_text(encoding="utf-8-sig")), directory)
    audio_files(document, directory)
    return document, directory


def produce(source: Path, folder: Path, *, sheet=False, mp4=False, quality="draft", audio_dir=None,
            html=False, captions=False, episodes=(), camera=None) -> None:
    if (episodes or captions or camera) and not html:
        raise ValueError("Episode lists, camera controls and player captions require --html")
    if folder.exists():
        raise FileExistsError(folder)
    request = json.loads(source.read_text(encoding="utf-8-sig"))
    document = compose(request, audio_dir or source.parent)
    art = artwork(document, audio_dir or source.parent)
    files = {**art, **audio_files(document, audio_dir or source.parent)}
    folder.mkdir(parents=True, exist_ok=False)
    (folder / "clip.maestro-scene.json").write_text(json.dumps(document, indent=2, ensure_ascii=False), encoding="utf-8")
    for name, path in files.items():
        shutil.copyfile(path, folder / name)
    if html:
        playlist = [(document, folder)] + [episode(path, audio_dir) for path in episodes]
        write_player(playlist, folder / "player.html", captions=captions, camera=camera)
    if sheet:
        times = preview_times(request, document["duration"])
        size = video2d_preview.preview_frame_size(document)
        (folder / "sheet.png").write_bytes(video2d_preview.paint_contact_sheet(document, times, size, stills=art))
    if mp4:
        export_movie(document, folder, files, quality)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Direction JSON or a saved cel-only Video 2D scene")
    parser.add_argument("--out", type=Path, required=True, help="New folder for the editable scene and its local audio")
    parser.add_argument("--audio-dir", type=Path, help="Directory holding the WAV or other local tracks, defaults to the JSON folder")
    parser.add_argument("--sheet", action="store_true", help="Render a PNG with up to eight panels")
    parser.add_argument("--html", action="store_true", help="Draw live from a portable player.html with optional mixed audio")
    parser.add_argument("--episode", type=Path, action="append", default=[], help="Append a scene to the HTML only. Repeatable")
    parser.add_argument("--captions", action="store_true", help="Include speech prompts as optional HTML subtitles")
    parser.add_argument("--mp4", action="store_true", help="Export movie.mp4 with the native renderer and audio mixer")
    parser.add_argument("--quality", choices=QUALITIES, default="draft")
    args = parser.parse_args()
    os.environ.setdefault("HOCUS_SCENE_RENDER_DEVICE", "cpu")
    try:
        produce(args.source, args.out, sheet=args.sheet, mp4=args.mp4, quality=args.quality, audio_dir=args.audio_dir,
                html=args.html, episodes=args.episode, captions=args.captions)
    except (HTTPException, OSError, ValueError, TypeError, LookupError, RuntimeError, subprocess.SubprocessError) as error:
        parser.exit(1, f"compose_cels: {getattr(error, 'detail', error)}\n")
    print(args.out.resolve())


if __name__ == "__main__":
    main()
