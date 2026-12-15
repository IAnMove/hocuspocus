"""Package the Video 2D painter and mixed audio in a standalone HTML file."""
from __future__ import annotations

import base64
import hashlib
import html
import json
import re
import subprocess
import tempfile
from pathlib import Path

from services.audio_mix import duck_db, mix_audio_only
from services.cel_artwork import embed_art

ROOT = Path(__file__).resolve().parents[2]
UI = ROOT / "ui"
SCRIPTS = UI / "scripts"
SCENE_FIELDS = ("version", "name", "width", "height", "fps", "duration", "motionStep", "stopMotionJitter",
                "sfx", "texts", "lyrics", "finish", "rhythm")
LAYER_FIELDS = ("id", "type", "name", "visible", "source", "z", "transform", "animation", "cel", "focus",
                "parallax", "parallaxZoom", "relationship", "effects", "strip", "beatPulse", "fill")


def _pick(value: dict, keys: tuple[str, ...]) -> dict:
    return {key: value[key] for key in keys if key in value}


def _layer(layer: dict, aliases: dict) -> dict:
    # Preserve the exact track-id / filename pairing. A replaced or detached take must stay silent.
    result = _pick(layer, LAYER_FIELDS)
    if "animation" in result:
        result["animation"] = {key: val for key, val in result["animation"].items() if key != "events"}
    cel = layer.get("cel", {})
    if cel.get("speech"):
        voices = [{**voice, "trackId": alias, "filename": alias}
                  for voice in cel["speech"] if (alias := aliases.get((voice["trackId"], voice["filename"])))]
        result["cel"] = {**cel, "speech": voices}
        if not voices:
            result["cel"].pop("cues", None)
    return result


def playback_document(scene: dict, captions: bool = False) -> dict:
    """Leave voice filenames, copilot history, model prompts and provenance out of the player."""
    result = _pick(scene, SCENE_FIELDS)
    if scene.get("lyrics"):
        result["lyrics"] = _pick(scene["lyrics"], ("mode", "lines", "style"))
    aliases, tracks = {}, []
    for index, track in enumerate(scene.get("audioTracks", [])):
        alias = f"take-{index}"
        aliases[(track.get("id"), track["filename"])] = alias
        public = {**_pick(track, ("kind", "startTime", "volume")), "id": alias, "filename": alias, "name": alias}
        if captions and track.get("kind") == "speech" and track.get("volume", 1) > 0 and track.get("prompt"):
            public["prompt"] = track["prompt"]
        tracks.append(public)
    result["audioTracks"] = tracks
    result["layers"] = [_layer(layer, aliases) for layer in scene["layers"]]
    return result


def _build(*args: Path | str, payload: dict | None = None) -> str:
    process = subprocess.run(
        ["node", str(SCRIPTS / "buildCelPlayer.mjs"), *map(str, args)], cwd=UI,
        input=json.dumps(payload) if payload else "", capture_output=True, timeout=180, encoding="utf-8", check=False,
    )
    if process.returncode:
        raise RuntimeError(f"Could not package the player. Check ui/node_modules and Chromium for sound cues. {process.stderr[:800]}")
    return process.stdout


def mix_soundtrack(scene: dict, folder: Path, destination: Path) -> Path | None:
    """Render the portable player's complete mix, including optional screen effects."""
    with tempfile.TemporaryDirectory() as work:
        root = Path(work)
        effects = []
        if any(cue.get("sound") and cue.get("volume", .25) > 0 for cue in scene.get("sfx", [])):
            effects.append(root / "fx.wav")
            _build("--synthesize", effects[0], payload=_pick(scene, ("duration", "sfx")))
        duck = duck_db(scene) if "duckDb" in (scene.get("audioMix") or {}) else None
        return mix_audio_only(destination, scene.get("audioTracks", []), folder, scene["duration"],
                              extras=effects, duck=duck)


def _soundtrack(scene: dict, folder: Path) -> str:
    with tempfile.TemporaryDirectory() as work:
        mixed = mix_soundtrack(scene, folder, Path(work) / "track.m4a")
        return base64.b64encode(mixed.read_bytes()).decode("ascii") if mixed else ""


def _digest(code: str) -> str:
    return base64.b64encode(hashlib.sha256(code.encode("utf-8")).digest()).decode("ascii")


def _font_roles(scene: dict) -> set[str]:
    roles = {text.get("font", "sans") for text in scene.get("texts") or []}
    style = (scene.get("lyrics") or {}).get("style") or {}
    roles.add(style.get("font", "sans"))
    return roles


def _font_credits(faces: list[dict], directory: Path) -> str:
    credits = [f'{face["source"]}. {face["copyright"]} {face["license"]}.' for face in faces]
    if any(entry["license"].startswith("SIL ") for entry in faces):
        credits.append((directory / "CourierPrime-OFL.txt").read_text(encoding="utf-8").split("\n", 1)[1])
    if any(entry["license"].startswith("Apache ") for entry in faces):
        credits.append((directory / "PermanentMarker-LICENSE.txt").read_text(encoding="utf-8"))
    return "\n".join(credits)


def _fonts(clips: list[dict]) -> tuple[str, str]:
    """Include just the local kinetic faces in use, with the native weights and Unicode ranges."""
    catalog = json.loads((ROOT / "app" / "shared" / "fonts.json").read_text(encoding="utf-8"))
    roles = set().union(*(_font_roles(clip["scene"]) for clip in clips))
    faces = [entry for entry in catalog["entries"]
             if "kineticRole" in entry and entry["kineticRole"] in roles and entry["files"]]
    if not faces:
        return "", ""
    rules = (UI / "src" / "lib" / "kineticText" / "fonts.css").read_text(encoding="utf-8")
    blocks = re.findall(r"@font-face\s*\{[^}]+\}", rules)
    directory = UI / "public" / "fonts"
    css = []
    for face in faces:
        for path in face["files"]:
            # Only the repository catalog can select a file. Never interpret a document value as a path.
            rule = next(rule for rule in blocks if path in rule)
            data = base64.b64encode((directory / Path(path).name).read_bytes()).decode("ascii")
            css.append(rule.replace(path, f"data:font/woff2;base64,{data}"))
    return "\n".join(css), _font_credits(faces, directory)


def _camera_board(board: dict) -> dict:
    """The offline editor computes the reviews again. Omit transcripts, provenance and layer sources."""
    public = _pick(board, ("fps", "frames", "revision", "style", "scenery", "crossingLines"))
    fields = ("shot", "startFrame", "endFrame", "line", "lines", "stage", "set", "actors",
              "beat", "view", "angle", "motion", "reason", "gestureCue")
    public["shots"] = [_pick(shot, fields) for shot in board["shots"]]
    return public


def _clips(episodes, captions, camera):
    if camera and len(episodes) != 1:
        raise ValueError("A camera editor needs a single episode")
    for scene, root in episodes:
        # Keep the original framing for reversible edits. The mix and the artwork come from the final cut.
        drawing = {**scene, "layers": camera["layers"]} if camera else scene
        public = playback_document(drawing, captions)
        art = embed_art(public, root)
        clip = {"scene": public, "audio": _soundtrack(scene, root)}
        if art:
            clip["art"] = art
        if camera:
            clip["board"] = _camera_board(camera["board"])
            clip["defaults"] = camera["defaults"]
        yield clip


def write_player(episodes: list[tuple[dict, Path]], destination: Path, *, captions: bool = False,
                 camera: dict | None = None) -> None:
    """Takes validated cel scenes and local audio directories. All user data stays in inert JSON."""
    screens = any(scene.get("sfx") for scene, _ in episodes)
    flags = ["--effects"] if screens else []
    if camera:
        flags.append("--edit-camera")
    player = _build(*flags)
    if "</script" in player.lower():
        raise ValueError("Unexpected closing script tag in player bundle")
    clips = list(_clips(episodes, captions, camera))
    data = json.dumps(clips, ensure_ascii=True, allow_nan=False, separators=(",", ":")).replace("<", "\\u003c")
    licenses = [ROOT / "LICENSE", ROOT / "app" / "LICENSE.txt"]
    if screens:
        licenses.append(UI / "node_modules" / "three" / "LICENSE")
    license_text = "\n\n".join(path.read_text(encoding="utf-8") for path in licenses)
    fonts, credits = _fonts(clips)
    shell = (SCRIPTS / "celPlayer.html").read_text(encoding="utf-8").replace("/*##FACES##*/", fonts)
    page = shell.replace("##HASH##", _digest(player)).replace("##NOTICE##", html.escape(license_text + "\n\n" + credits))
    header, footer = page.split("##CLIPS##")
    with destination.open("xb") as target:
        target.write((header + data + footer.replace("##PLAYER##", player)).encode("utf-8"))
