"""Create a character, or a real person, in one go: a name, photos and a voice recording.

One operation behind every door: the Character Creator form, the MCP tool ``characters.create`` (so an agent on
the CLI can say «these photos and this recording are Juanito») and the Wizard. All of them post the same body to
``POST /api/v1/character-kits/create``.

* Photos are picture URLs of the uploads folder or of a workspace. Each one becomes an upload named by its content,
  the form a Character Kit keeps in ``portraitPhotos`` (500 at most, a sanity cap). A photo is never sent as bytes here: a client
  uploads it first (``/api/v1/upload`` or the MCP ``assets.upload``).
* The voice is an audio URL. The server makes it the reference recording every voice model reads: mono, 24 kHz,
  16-bit WAV of 3 to 30 seconds. Without a transcript, Whisper (CPU) writes one and the answer returns it, so the
  person can correct it. A longer recording without a transcript is cut to its first 30 seconds before that.
  When no transcript can be made, the character is still created, without the voice, with a ``transcript_needed``
  warning.
* A name that already exists in the workspace returns that character (``created: false``), so a retry never makes
  a second one.
"""
from __future__ import annotations

import hashlib
import os
import re
import shutil
import subprocess
import uuid
import wave
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any
from urllib.parse import parse_qs, unquote, urlparse

from services.character_files import MAX_PHOTOS
from services.character_models3d import apply_models3d, model_url
from services.character_kit_library import (
    PERSON_KINDS,
    CharacterKitRevisionConflict,
    kit_revision,
    patch_character_kit,
    read_character_kit_library,
)
from services.character_reference_tags import reference_tags
from services.character_references import character_pictures, stage_character_picture
from services.character_speech_definition import CHARACTER_VOICE_LANGUAGES

MIN_VOICE_SECONDS = 3.0
MAX_VOICE_SECONDS = 30.0
VOICE_RATE = 24000
VOICE_MODEL = "voxcpm2_base"
STYLES = ("cutout", "children-illustration", "anime-2d")
_AUDIO_EXTENSIONS = {".wav", ".mp3", ".m4a", ".aac", ".flac", ".ogg", ".opus", ".webm"}
_WORKSPACE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]*$")
# Whisper speaks ISO 639-1; a Character Kit voice names its language.
LANGUAGE_CODES = {"spanish": "es", "english": "en", "french": "fr", "german": "de", "italian": "it",
                  "portuguese": "pt", "russian": "ru", "japanese": "ja", "korean": "ko", "chinese": "zh"}

Transcriber = Callable[[str, "str | None"], "tuple[str, str]"]


class CharacterCreateError(ValueError):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


@dataclass(frozen=True)
class CreateContext:
    workspace_dir: Callable[[str], str]
    workspace_names: Iterable[str]
    uploads_dir: str
    transcribe: Transcriber | None = None


# ---------------------------------------------------------------- request fields

def _workspace(request: dict[str, Any], ctx: CreateContext) -> str:
    name = request.get("workspace")
    if not isinstance(name, str):
        raise CharacterCreateError("workspace must be a string")
    if not (name == "default" or _WORKSPACE.fullmatch(name)) or name not in set(ctx.workspace_names):
        raise CharacterCreateError(f"Unknown workspace: {name}. Create it first, in the app or with workspaces.create", 404)
    return name


def _name(request: dict[str, Any]) -> str:
    if not isinstance(request.get("name"), str):
        raise CharacterCreateError("Give the character a name")
    name = " ".join(request["name"].split())
    if not name or len(name) > 240:
        raise CharacterCreateError("Give the character a name (at most 240 characters)")
    return name


def _person_kind(request: dict[str, Any]) -> str | None:
    kind = request.get("personKind")
    if kind in (None, ""):
        return None
    if not isinstance(kind, str) or kind not in PERSON_KINDS:
        raise CharacterCreateError("personKind must be fictional, real or inspired")
    return str(kind)


def _style(request: dict[str, Any]) -> str:
    style = request.get("style", "cutout")
    if style not in STYLES:
        raise CharacterCreateError(f"style must be one of {', '.join(STYLES)}")
    return style


def _notes(request: dict[str, Any], field: str = "lookNotes") -> str:
    if not isinstance(request.get(field, ""), str):
        raise CharacterCreateError(f"{field} must be text")
    notes = " ".join(request.get(field, "").split())  # a kit keeps its notes in one line
    if len(notes) > 4000:
        raise CharacterCreateError(f"{field} has at most 4000 characters")
    return notes


def _stage_photo(url: object, ctx: CreateContext) -> str:
    if not isinstance(url, str):
        raise CharacterCreateError("Photo URLs must be strings")
    try:
        return stage_character_picture(url, ctx.workspace_dir, ctx.workspace_names, ctx.uploads_dir)["url"]
    except FileNotFoundError as exc:
        raise CharacterCreateError(f"Photo not found: {url}", 404) from exc
    except ValueError as exc:
        raise CharacterCreateError(f"Photo {url}: {exc}") from exc


def _photos(value: Any, tags: Any, ctx: CreateContext) -> tuple[list[str], dict]:
    if not isinstance(value, list) or len(value) > MAX_PHOTOS:
        raise CharacterCreateError(f"photos is a list of at most {MAX_PHOTOS} picture URLs")
    photos: list[str] = []
    if not isinstance(tags, list) or (tags and len(tags) != len(value)):
        raise CharacterCreateError("Provide one photoTags entry per photo")
    try:
        labels = [reference_tags(item) for item in tags] if tags else [{} for _ in value]
    except ValueError as exc:
        raise CharacterCreateError(str(exc)) from exc
    keyed = {}
    for url, label in zip(value, labels):
        source = _stage_photo(url, ctx)
        if source not in photos:
            photos.append(source)
        if label:
            if source in keyed and keyed[source] != label:
                raise CharacterCreateError("Duplicate photo has conflicting tags")
            keyed[source] = label
    return photos, keyed


def _apply_favorite(kit: dict[str, Any], request: dict[str, Any], workspace: str, ctx: CreateContext) -> None:
    """``favoritePicture``: one of the kit's pictures after this edit, or empty to clear it. A photo of this same request
    may be named as it was sent; it is matched to the upload it became. A favorite whose picture left drops out."""
    urls = {picture["url"] for picture in character_pictures(kit, workspace)}
    wanted = request.get("favoritePicture", kit.get("favoritePicture"))
    if not wanted:
        kit.pop("favoritePicture", None)
        return
    if not isinstance(wanted, str):
        raise CharacterCreateError("favoritePicture must be a picture URL, or empty to clear it")
    if wanted not in urls and wanted in (request.get("photos") or []):
        wanted = _stage_photo(wanted, ctx)
    if wanted in urls:
        kit["favoritePicture"] = wanted
    elif "favoritePicture" in request:
        raise CharacterCreateError("favoritePicture must be one of the character's own pictures")
    else:
        kit.pop("favoritePicture", None)


def _apply_models3d(kit: dict[str, Any], request: dict[str, Any], workspace: str, ctx: CreateContext) -> None:
    """``models3d``: the character's bust and body GLB, each set to a model URL or removed with ``""``."""
    if "models3d" not in request:
        return
    try:
        apply_models3d(kit, request["models3d"],
                       lambda url: model_url(url, workspace, ctx.workspace_dir, ctx.workspace_names, ctx.uploads_dir))
    except FileNotFoundError as exc:
        raise CharacterCreateError(f"3D model not found: {exc}", 404) from exc
    except ValueError as exc:
        raise CharacterCreateError(str(exc)) from exc


def same_name(name: str) -> str:
    return " ".join(name.split()).casefold()


def existing_character(library: dict[str, Any], name: str) -> dict[str, Any] | None:
    wanted = same_name(name)
    return next((kit for kit in library.get("kits", {}).values() if same_name(str(kit.get("name") or "")) == wanted), None)


def new_character_id(name: str, taken: Iterable[str]) -> str:
    """A slug of the name, like the app's nextCharacterKitId; a random suffix only when the slug is taken."""
    base = re.sub(r"[^a-z0-9]+", "-", _ascii(name).lower()).strip("-")[:100] or "character"
    used = set(taken)
    candidate = base
    while candidate in used:
        candidate = f"{base}-{uuid.uuid4().hex[:8]}"
    return candidate


def _ascii(text: str) -> str:
    import unicodedata
    return unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")


# ---------------------------------------------------------------- the voice recording

def _audio_source(url: str, ctx: CreateContext) -> str:
    try:
        parsed = urlparse(url)
    except ValueError as exc:
        raise CharacterCreateError("Invalid voice URL") from exc
    if parsed.scheme or parsed.netloc:
        raise CharacterCreateError("The voice must be an audio file of the uploads folder or of a workspace")
    if parsed.path.startswith("/api/v1/uploads/"):
        root, name = ctx.uploads_dir, unquote(parsed.path[len("/api/v1/uploads/"):])
    elif parsed.path.startswith("/api/v1/file/"):
        owner = (parse_qs(parsed.query).get("workspace") or [""])[0]
        if owner not in set(ctx.workspace_names):
            raise CharacterCreateError("The voice must name its workspace (?workspace=…)")
        root, name = ctx.workspace_dir(owner), unquote(parsed.path[len("/api/v1/file/"):])
    else:
        raise CharacterCreateError("The voice must be an audio file of the uploads folder or of a workspace")
    return _recording_path(root, name)


def _recording_path(root: str, name: str) -> str:
    if not name or "\x00" in name or name.startswith("/") or ".." in name.replace("\\", "/").split("/"):
        raise CharacterCreateError("Invalid voice file name")
    if os.path.splitext(name)[1].lower() not in _AUDIO_EXTENSIONS:
        raise CharacterCreateError("The voice must be WAV, MP3, M4A, AAC, FLAC, OGG, Opus or WebM audio")
    root = os.path.realpath(root)
    source = os.path.realpath(os.path.join(root, name))
    if os.path.commonpath((root, source)) != root or not os.path.isfile(source):
        raise CharacterCreateError("Voice file not found", 404)
    return source


def _decode(source: str, destination: str) -> None:
    """Any audio (or the sound of a video) to mono 24 kHz 16-bit WAV."""
    try:
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", source, "-t", str(MAX_VOICE_SECONDS + 0.1),
                        "-vn", "-ac", "1", "-ar", str(VOICE_RATE),
                        "-c:a", "pcm_s16le", destination], check=True, capture_output=True)
    except (OSError, subprocess.CalledProcessError) as exc:
        detail = getattr(exc, "stderr", b"") or b""
        raise CharacterCreateError(f"Could not read the voice recording: {detail.decode('utf-8', 'ignore')[:300] or exc}") from exc


def _cut(path: str, seconds: float) -> None:
    with wave.open(path, "rb") as reader:
        params = reader.getparams()
        frames = reader.readframes(int(seconds * reader.getframerate()))
    with wave.open(path, "wb") as writer:
        writer.setparams(params)
        writer.writeframes(frames)


def _seconds(path: str) -> float:
    with wave.open(path, "rb") as reader:
        return reader.getnframes() / float(reader.getframerate() or 1)


def prepare_voice_recording(source: str, uploads_dir: str, *, may_cut: bool) -> tuple[str, str, float]:
    """The recording as an upload every voice model reads. Returns (url, path, seconds)."""
    os.makedirs(uploads_dir, exist_ok=True)
    temporary = os.path.join(uploads_dir, f".voice-{uuid.uuid4().hex}.wav")
    try:
        _decode(source, temporary)
        seconds = _seconds(temporary)
        if seconds > MAX_VOICE_SECONDS + 0.05:
            if not may_cut:
                raise CharacterCreateError("The voice recording is longer than 30 seconds; send a shorter one with its transcript, "
                                           "or send it without a transcript and its first 30 seconds are used")
            _cut(temporary, MAX_VOICE_SECONDS)
            seconds = _seconds(temporary)
        if seconds < MIN_VOICE_SECONDS:
            raise CharacterCreateError("The voice recording needs at least 3 seconds of speech")
        with open(temporary, "rb") as handle:
            name = f"{hashlib.sha256(handle.read()).hexdigest()[:32]}.wav"
        target = os.path.join(uploads_dir, name)
        if not os.path.isfile(target):
            shutil.move(temporary, target)
        return f"/api/v1/uploads/{name}", target, round(seconds, 2)
    finally:
        if os.path.isfile(temporary):
            os.remove(temporary)


def whisper_transcribe(path: str, language: str | None) -> tuple[str, str]:
    """Whisper small on the CPU (the model speech QA uses). Returns (text, detected ISO 639-1 language)."""
    from services.speech_qa import transcribe_file
    return transcribe_file(path, language)


def _language_name(code: str) -> str | None:
    return next((name for name, known in LANGUAGE_CODES.items() if known == code), None)


def _voice_language(value: Any) -> str | None:
    if value in (None, "", "auto"):
        return None
    if not isinstance(value, str) or value not in CHARACTER_VOICE_LANGUAGES:
        raise CharacterCreateError(f"voice.language must be one of {', '.join(sorted(LANGUAGE_CODES))}")
    return str(value)


def _transcript(path: str, language: str | None, ctx: CreateContext) -> tuple[str, str | None]:
    """(text, language name) from Whisper, or ("", None) when it cannot run."""
    transcribe = ctx.transcribe or whisper_transcribe
    try:
        text, detected = transcribe(path, LANGUAGE_CODES.get(language or ""))
    except Exception:  # noqa: BLE001 - a missing model or a decode error must not lose the character
        return "", None
    return " ".join(str(text or "").split()), language or _language_name(str(detected or ""))


def _voice(value: Any, name: str, ctx: CreateContext) -> tuple[dict[str, Any] | None, dict[str, Any] | None, list[dict[str, str]]]:
    """(the kit voice, the report for the answer, warnings)."""
    if value in (None, ""):
        return None, None, []
    if not isinstance(value, dict) or not isinstance(value.get("audio"), str):
        raise CharacterCreateError("voice is {audio: URL, transcript?, language?}")
    if not isinstance(value.get("transcript", ""), str):
        raise CharacterCreateError("voice.transcript must be text")
    transcript = " ".join(value.get("transcript", "").split())
    if len(transcript) > 4000:
        raise CharacterCreateError("voice.transcript has at most 4000 characters")
    language = _voice_language(value.get("language"))
    url, path, seconds = prepare_voice_recording(_audio_source(value["audio"], ctx), ctx.uploads_dir, may_cut=not transcript)
    report = {"audio": url, "seconds": seconds, "transcribed": False}
    if not transcript:
        transcript, language = _transcript(path, language, ctx)
        if not transcript:
            warning = {"code": "transcript_needed",
                       "message": "No transcript could be made for the voice recording, so the character has no voice yet. "
                                  "Add it in Character Creator with the words it says."}
            return None, {**report, "transcript": ""}, [warning]
        report["transcribed"] = True
    voice = {"provider": "local", "model": VOICE_MODEL, "voiceId": "reference", "name": name[:120],
             "referenceAudio": url, "transcript": transcript, "language": language or "auto"}
    return voice, {**report, "transcript": transcript, "language": voice["language"]}, []


# ---------------------------------------------------------------- the operation

def _kit(kit_id: str, name: str, request: dict[str, Any], photos: list[str], voice: dict[str, Any] | None) -> dict[str, Any]:
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    kit: dict[str, Any] = {"id": kit_id, "name": name, "style": _style(request), "poses": {}, "mouth": {}, "eyes": {},
                           "anchors": {}, "createdAt": now, "updatedAt": now,
                           "provenance": [{"method": "character-create", "at": now, "photos": len(photos), "voice": bool(voice)}]}
    kind, notes = _person_kind(request), _notes(request)
    if kind:
        kit["personKind"] = kind
    if notes:
        kit["lookNotes"] = notes
    if personality := _notes(request, "personality"):
        kit["personality"] = personality
    if photos:
        kit["portraitPhotos"] = photos
    if voice:
        kit["voice"] = voice
    return kit


def _existing_answer(workspace: str, library: dict[str, Any], kit: dict[str, Any]) -> dict[str, Any]:
    return {"created": False, "workspace": workspace, "revision": library["revision"], "character": kit,
            "warnings": [{"code": "exists", "message": f"{kit['name']} already exists in {workspace}; nothing was changed. "
                                                       "Change it in Character Creator (or with characters.save)."}]}


def create_character(request: dict[str, Any], ctx: CreateContext) -> dict[str, Any]:
    """Validate everything, prepare the photos and the voice, then save one new Character Kit."""
    if not isinstance(request, dict):
        raise CharacterCreateError("The body must be a JSON object")
    workspace, name = _workspace(request, ctx), _name(request)
    folder = ctx.workspace_dir(workspace)
    library = read_character_kit_library(folder)
    found = existing_character(library, name)
    if found:
        return _existing_answer(workspace, library, found)
    # Refuse a bad field before any file work.
    _person_kind(request)
    _style(request)
    _notes(request)
    _notes(request, "personality")
    if not isinstance(request.get("makeActive", True), bool):
        raise CharacterCreateError("makeActive must be boolean")
    photos, tags = _photos(request.get("photos", []), request.get("photoTags", []), ctx)
    models: dict[str, Any] = {}
    _apply_models3d(models, request, workspace, ctx)
    identity = uuid.uuid4().hex
    voice, voice_report, warnings = _voice(request.get("voice"), name, ctx)
    for _attempt in range(3):
        library = read_character_kit_library(folder)
        found = existing_character(library, name)
        if found:
            return _existing_answer(workspace, library, found)
        kit = _kit(new_character_id(name, library["kits"]), name, request, photos, voice)
        kit["identityId"] = identity
        if tags:
            kit["portraitTags"] = tags
        _apply_favorite(kit, request, workspace, ctx)
        kit.update(models)
        try:
            saved = patch_character_kit(folder, kit["id"], kit, base_revision=library["revision"],
                                        make_active=bool(request.get("makeActive", True)))
        except CharacterKitRevisionConflict:
            continue
        except ValueError as exc:
            raise CharacterCreateError(str(exc)) from exc
        return {"created": True, "workspace": workspace, "revision": saved["revision"], "character": saved["kits"][kit["id"]],
                "voice": voice_report, "warnings": warnings}
    raise CharacterCreateError("The character library kept changing; try again", 409)


def _edit_voice(kit: dict, value: Any, ctx: CreateContext) -> dict | None:
    if value is None:
        kit.pop("voice", None)
        return None
    old = kit.get("voice", {})
    if isinstance(value, dict) and old.get("referenceAudio") and value.get("audio") == old["referenceAudio"]:
        transcript = value.get("transcript", old.get("transcript"))
        if not isinstance(transcript, str) or not transcript.strip() or len(transcript) > 4000:
            raise CharacterCreateError("The reference voice needs a transcript of up to 4000 characters")
        language = _voice_language(value.get("language", old.get("language")))
        kit["voice"] = {**old, "transcript": transcript.strip(), "language": language or "auto"}
        return None
    voice, report, warnings = _voice(value, kit["name"], ctx)
    if warnings or not voice:
        raise CharacterCreateError("Could not transcribe the audio. Enter the transcript and save again.")
    kit["voice"] = voice
    return report


def _profile_revision(request: dict[str, Any], library: dict[str, Any], kit: dict[str, Any]) -> int:
    """The library revision to save on. The edit is current when the library is the one it read, or when this character
    is (``kitRevision``): saving another character or tool of the page must not refuse this one."""
    base, own = request.get("baseRevision"), request.get("kitRevision")
    if type(base) is int and (base == library["revision"] or (type(own) is int and own == kit_revision(kit))):
        return int(library["revision"])
    raise CharacterCreateError("The library changed. Reload the character before saving.", 409)


def update_character(kit_id: str, request: dict[str, Any], ctx: CreateContext) -> dict[str, Any]:
    """Apply only profile fields to an existing kit. Never retry a stale edit on a newer library."""
    workspace = _workspace(request, ctx)
    folder = ctx.workspace_dir(workspace)
    library = read_character_kit_library(folder)
    if kit_id not in library["kits"]:
        raise CharacterCreateError("Character not found", 404)
    kit = dict(library["kits"][kit_id])
    revision = _profile_revision(request, library, kit)
    if "name" in request:
        kit["name"] = _name(request)
        if any(key != kit_id and same_name(other["name"]) == same_name(kit["name"])
               for key, other in library["kits"].items()):
            raise CharacterCreateError("Another character already has this name", 409)
    for field in ("lookNotes", "personality"):
        if field in request:
            kit[field] = _notes(request, field)
    if "personKind" in request:
        kit["personKind"] = _person_kind(request)
    if "photos" in request:
        kit["portraitPhotos"], kit["portraitTags"] = _photos(request["photos"], request.get("photoTags", []), ctx)
    _apply_favorite(kit, request, workspace, ctx)
    _apply_models3d(kit, request, workspace, ctx)
    if "files" in request:
        kit["files"] = request["files"]   # the whole list: what is left out leaves the character, never the disk
    report = _edit_voice(kit, request["voice"], ctx) if "voice" in request else None
    kit["updatedAt"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    try:
        saved = patch_character_kit(folder, kit_id, kit, base_revision=revision, make_active=False)
    except CharacterKitRevisionConflict as exc:
        raise CharacterCreateError("The library changed. Reload the character before saving.", 409) from exc
    except ValueError as exc:
        raise CharacterCreateError(str(exc)) from exc
    return {"created": False, "updated": True, "workspace": workspace, "revision": saved["revision"],
            "character": saved["kits"][kit_id], "voice": report, "warnings": []}
