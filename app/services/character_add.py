"""Add what is known about a person: make the character when it is new, complete it when it exists.

``characters.create`` answers with the saved character when the name exists and changes nothing, and the profile edit
replaces whole fields. An agent told «this photo is my aunt, she is so and so» needs neither: it needs to add. This is that
operation, for one person. ``character_import`` runs it for a whole folder. ``POST /api/v1/character-kits/add``, the MCP
tool ``characters.add``, the Wizard and the folder form of Character Creator all come here.

* Nothing the person has is lost. Photos, files and notes are added to the ones there are. A voice or a main 3D model goes
  in when that place is free; when it is taken, the new one is kept among the character's files and the answer says so.
  ``replace: true`` makes the voice, the models and the texts of this request take the place of the old ones.
* Sending the same again changes nothing: files are compared by content, texts by what they already say.
* A recording that cannot be used as a voice (too short, unreadable, no transcript) is kept as a file, with a warning.
"""
from __future__ import annotations

import re
import uuid
from dataclasses import dataclass, field
from typing import Any

from services.character_create import (
    CharacterCreateError, CreateContext, _apply_favorite, _audio_source, _edit_voice, _kit, _name, _notes, _person_kind, _photos,
    _style, _voice, _workspace, existing_character, new_character_id, prepare_voice_recording,
)
from services.character_files import MAX_FILES, MAX_PHOTOS, ContentIndex, character_files, file_kind, local_path, now
from services.character_grouping import person_key
from services.character_kit_library import CharacterKitRevisionConflict, patch_character_kit, read_character_kit_library
from services.character_models3d import SLOTS, character_models3d, model_url

TEXTS = ("lookNotes", "personality")
_KEYS = {"workspace", "name", "kitId", "personKind", "style", "lookNotes", "personality", "photos", "photoTags", "favoritePicture",
         "models3d", "voice", "files", "replace", "makeActive"}
_TRIES = 5


@dataclass
class Prepared:
    """What this request brings, checked and staged before the library is touched."""
    photos: list[str] = field(default_factory=list)
    tags: dict[str, dict] = field(default_factory=dict)
    files: list[dict[str, str]] = field(default_factory=list)
    models: dict[str, str] = field(default_factory=dict)
    voice: dict[str, Any] | None = None
    voice_report: dict[str, Any] | None = None
    warnings: list[dict[str, str]] = field(default_factory=list)
    names: dict[str, str] = field(default_factory=dict)   # what the user called each URL


@dataclass
class Added:
    photos: int = 0
    files: int = 0
    models3d: list[str] = field(default_factory=list)
    texts: list[str] = field(default_factory=list)
    voice: bool = False
    favorite: bool = False
    kind: bool = False

    def any(self) -> bool:
        return any(vars(self).values())


def _warning(code: str, message: str) -> dict[str, str]:
    return {"code": code, "message": message}


def find_person(library: dict[str, Any], name: str) -> dict[str, Any] | None:
    """The character with this name; else the only one whose name differs just in accents or underscores."""
    exact = existing_character(library, name)
    if exact:
        return exact
    near = [kit for kit in library.get("kits", {}).values() if person_key(str(kit.get("name") or "")) == person_key(name)]
    return near[0] if len(near) == 1 else None


def _target(library: dict[str, Any], request: dict[str, Any], name: str) -> dict[str, Any] | None:
    kit_id = request.get("kitId")
    if not kit_id:
        return find_person(library, name)
    if not isinstance(kit_id, str) or kit_id not in library["kits"]:
        raise CharacterCreateError("Character not found", 404)
    return library["kits"][kit_id]


def _resolver(ctx: CreateContext):
    return lambda url: local_path(url, ctx.workspace_dir, ctx.workspace_names, ctx.uploads_dir)


def _file_entries(value: Any, ctx: CreateContext) -> list[dict[str, str]]:
    if not isinstance(value, list) or len(value) > MAX_FILES:
        raise CharacterCreateError(f"files is a list of at most {MAX_FILES} files")
    entries = []
    for item in value:
        item = {"url": item} if isinstance(item, str) else item
        if not isinstance(item, dict) or not isinstance(item.get("url"), str) or set(item) - {"url", "name", "note"}:
            raise CharacterCreateError("Each file is a URL or {url, name?, note?}")
        kind = file_kind(item["url"])
        if kind is None:
            raise CharacterCreateError(f"File type not supported: {item.get('name') or item['url']}")
        try:
            _resolver(ctx)(item["url"])
        except FileNotFoundError as exc:
            raise CharacterCreateError(f"File not found: {item['url']}", 404) from exc
        except ValueError as exc:
            raise CharacterCreateError(f"File {item['url']}: {exc}") from exc
        entries.append({key: item[key] for key in ("url", "name", "note") if item.get(key)} | {"kind": kind, "addedAt": now()})
    return entries


def _models(value: Any, workspace: str, ctx: CreateContext) -> dict[str, str]:
    if value in (None, {}):
        return {}
    if not isinstance(value, dict) or set(value) - set(SLOTS) or not all(isinstance(url, str) and url for url in value.values()):
        raise CharacterCreateError('models3d names "bust" and/or "body", each a GLB URL')
    try:
        return {slot: model_url(url, workspace, ctx.workspace_dir, ctx.workspace_names, ctx.uploads_dir) for slot, url in value.items()}
    except FileNotFoundError as exc:
        raise CharacterCreateError(f"3D model not found: {exc}", 404) from exc
    except ValueError as exc:
        raise CharacterCreateError(str(exc)) from exc


def _voice_kept(name: str) -> dict[str, str]:
    return _warning("voice_kept", f"{name} already has a voice, so the new recording is kept among the files. "
                                  "Send replace: true to make it the voice.")


def _merge_voice(kit: dict[str, Any], request: dict[str, Any], ready: Prepared, ctx: CreateContext, added: Added) -> list[dict[str, str]]:
    """The voice goes to its empty place. One saved while this recording was being transcribed wins, unless ``replace``."""
    current = kit.get("voice") or {}
    if not ready.voice or ready.voice == current:
        return []
    recording = current.get("referenceAudio")
    if current and not request.get("replace"):
        if recording != ready.voice["referenceAudio"]:
            _add_files(kit, _named(_file_entries([request["voice"]["audio"]], ctx), ready), ctx, added)
            return [_voice_kept(str(kit["name"]))]
        return []
    kit["voice"], added.voice = ready.voice, True
    if recording and recording != ready.voice["referenceAudio"]:   # the replaced recording stays with the person
        _add_files(kit, [{"url": recording, "kind": "audio", "addedAt": now()}], ctx, added)
    return []


def _named(entries: list[dict[str, str]], ready: Prepared) -> list[dict[str, str]]:
    return [{"name": ready.names[entry["url"]], **entry} if entry["url"] in ready.names else entry for entry in entries]


def _prepare_voice(request: dict[str, Any], current: dict[str, Any] | None, name: str, ctx: CreateContext, ready: Prepared) -> None:
    """The recording as the person's voice, or as one more file when it cannot be it."""
    value = request.get("voice")
    if value in (None, ""):
        return
    if not isinstance(value, dict) or not isinstance(value.get("audio"), str):
        raise CharacterCreateError("voice is {audio: URL, transcript?, language?}")
    source = _audio_source(value["audio"], ctx)   # a missing or foreign file is the caller's mistake, so it is refused
    saved = (current or {}).get("voice") or {}
    try:
        if saved and not (request.get("replace") and value.get("transcript")):
            url, _path, _seconds = prepare_voice_recording(source, ctx.uploads_dir, may_cut=not value.get("transcript"))
            if url == saved.get("referenceAudio"):
                return   # the same recording: its transcript may have been corrected by hand
        if saved and not request.get("replace"):
            ready.warnings.append(_voice_kept(name))
        else:
            ready.voice, ready.voice_report, warnings = _voice(value, name, ctx)
            ready.warnings.extend(warnings)
            if ready.voice:
                return
    except CharacterCreateError as exc:
        ready.warnings.append(_warning("voice_unusable", f"{exc} The recording is kept among the character's files."))
    ready.files.extend(_file_entries([value["audio"]], ctx))


def _prepare(request: dict[str, Any], current: dict[str, Any] | None, workspace: str, name: str, ctx: CreateContext) -> Prepared:
    unknown = set(request) - _KEYS
    if unknown:
        raise CharacterCreateError(f"Unknown fields: {', '.join(sorted(unknown))}")
    for key in ("replace", "makeActive"):
        if not isinstance(request.get(key, False), bool):
            raise CharacterCreateError(f"{key} must be boolean")
    _person_kind(request)
    _style(request)
    for key in TEXTS:
        _notes(request, key)
    ready = Prepared(models=_models(request.get("models3d"), workspace, ctx), files=_file_entries(request.get("files", []), ctx))
    ready.photos, ready.tags = _photos(request.get("photos", []), request.get("photoTags", []), ctx)
    _prepare_voice(request, current, name, ctx, ready)
    return ready


# ---------------------------------------------------------------- onto the kit

def _add_photos(kit: dict[str, Any], ready: Prepared, ctx: CreateContext, added: Added) -> dict[str, str]:
    """Append the new photos. Returns where each photo of the request ended up, for its tags and the favorite."""
    photos = list(kit.get("portraitPhotos") or [])
    index, landed = ContentIndex(photos, _resolver(ctx)), {}
    for url in ready.photos:
        held = index.find(url)
        landed[url] = held or url
        if not held:
            photos.append(url)
            index.add(url)
            added.photos += 1
    if len(photos) > MAX_PHOTOS:
        raise CharacterCreateError(f"A character has at most {MAX_PHOTOS} photos; keep the rest under files")
    if photos:
        kit["portraitPhotos"] = photos
    tags = dict(kit.get("portraitTags") or {})
    for url, label in ready.tags.items():
        tags[landed[url]] = {**tags.get(landed[url], {}), **label}
    if tags:
        kit["portraitTags"] = tags
    return landed


def _add_models(kit: dict[str, Any], ready: Prepared, replace: bool, ctx: CreateContext, added: Added) -> list[dict[str, str]]:
    models, extra = character_models3d(kit), []
    for slot, url in ready.models.items():
        current = models.get(slot)
        if current and ContentIndex([current], _resolver(ctx)).find(url):
            continue
        if current and not replace:
            extra.append({"url": url, "kind": "model3d", "addedAt": now()})
            continue
        if current:   # the replaced model stays with the person
            extra.append({"url": current, "kind": "model3d", "addedAt": now()})
        models[slot] = url
        added.models3d.append(slot)
    if models:
        kit["models3d"] = models
    return extra


def _add_files(kit: dict[str, Any], entries: list[dict[str, str]], ctx: CreateContext, added: Added) -> None:
    files = character_files(kit)
    index = ContentIndex([entry["url"] for entry in files], _resolver(ctx))
    for entry in entries:
        if not index.find(entry["url"]):
            files.append(entry)
            index.add(entry["url"])
            added.files += 1
    if len(files) > MAX_FILES:
        raise CharacterCreateError(f"A character has at most {MAX_FILES} files")
    if files:
        kit["files"] = files


def says(current: str, text: str) -> bool:
    """``current`` already has these words, as whole words."""
    return bool(re.search(rf"(?<!\w){re.escape(text)}(?!\w)", current, re.I))


def _add_texts(kit: dict[str, Any], request: dict[str, Any], replace: bool, added: Added) -> list[dict[str, str]]:
    warnings = []
    for key in TEXTS:
        text, current = _notes(request, key), kit.get(key) or ""
        if not text or text == current or (not replace and says(current, text)):
            continue
        joined = text if replace or not current else f"{current.rstrip()}{'' if current.rstrip()[-1:] in '.!?…' else '.'} {text}"
        if len(joined) > 4000:
            warnings.append(_warning("text_too_long", f"{key} is full (4000 characters), so the new text was not added."))
            continue
        kit[key] = joined
        added.texts.append(key)
    return warnings


def _merge(kit: dict[str, Any], request: dict[str, Any], ready: Prepared, workspace: str, ctx: CreateContext) -> tuple[Added, list[dict[str, str]]]:
    replace, added = bool(request.get("replace")), Added()
    landed = _add_photos(kit, ready, ctx, added)
    extra = _add_models(kit, ready, replace, ctx, added)
    warnings = [_warning("model_kept", "The character already has this 3D model, so the new one is kept among the files. "
                                       "Send replace: true to change it.")] if extra and not replace else []
    _add_files(kit, _named([*ready.files, *extra], ready), ctx, added)
    warnings += _add_texts(kit, request, replace, added)
    kind = _person_kind(request)
    if kind and kind != kit.get("personKind") and (replace or not kit.get("personKind")):
        kit["personKind"], added.kind = kind, True
    warnings += _merge_voice(kit, request, ready, ctx, added)
    favorite = request.get("favoritePicture")
    if favorite:
        before = kit.get("favoritePicture")
        _apply_favorite(kit, {**request, "favoritePicture": landed.get(favorite, favorite)}, workspace, ctx)
        added.favorite = kit.get("favoritePicture") != before
    return added, warnings


def _same_voice_text(request: dict[str, Any], kit: dict[str, Any], ctx: CreateContext) -> bool:
    """``voice`` naming the saved recording corrects its transcript or language, like the profile form does."""
    value, saved = request.get("voice"), kit.get("voice") or {}
    if not isinstance(value, dict) or not saved.get("referenceAudio") or value.get("audio") != saved["referenceAudio"]:
        return False
    _edit_voice(kit, value, ctx)
    return kit["voice"] != saved


def _new_kit(name: str, library: dict[str, Any], request: dict[str, Any], identity: str) -> dict[str, Any]:
    return {**_kit(new_character_id(name, library["kits"]), name, {"style": _style(request)}, [], None), "identityId": identity}


def add_to_character(request: dict[str, Any], ctx: CreateContext, names: dict[str, str] | None = None) -> dict[str, Any]:
    """Make the person or complete it. See the module text for what «add» means for each field. ``names`` gives the
    original file name of an upload, for a recording or a model that ends up among the files."""
    if not isinstance(request, dict):
        raise CharacterCreateError("The body must be a JSON object")
    workspace = _workspace(request, ctx)
    folder = ctx.workspace_dir(workspace)
    library = read_character_kit_library(folder)
    name = _name(request) if request.get("name") or not request.get("kitId") else ""
    current = _target(library, request, name)
    ready = _prepare(request, current, workspace, name or str((current or {}).get("name") or ""), ctx)
    ready.names = names or {}
    identity = uuid.uuid4().hex
    for _attempt in range(_TRIES):
        library = read_character_kit_library(folder)
        current = _target(library, request, name)
        kit = dict(current) if current else _new_kit(name, library, request, identity)
        added, warnings = _merge(kit, request, ready, workspace, ctx)
        added.voice = added.voice or bool(current and _same_voice_text(request, kit, ctx))
        if current and not added.any():
            return _answer(workspace, library["revision"], current, added, ready, warnings, created=False)
        kit["updatedAt"] = now()
        try:
            saved = patch_character_kit(folder, kit["id"], kit, base_revision=library["revision"], make_active=bool(request.get("makeActive", False)))
        except CharacterKitRevisionConflict:
            continue
        except ValueError as exc:
            raise CharacterCreateError(str(exc)) from exc
        return _answer(workspace, saved["revision"], saved["kits"][kit["id"]], added, ready, warnings, created=not current)
    raise CharacterCreateError("The character library kept changing; try again", 409)


def _answer(workspace: str, revision: int, kit: dict[str, Any], added: Added, ready: Prepared, warnings: list, *, created: bool) -> dict[str, Any]:
    return {"created": created, "updated": not created and added.any(), "workspace": workspace, "revision": revision, "character": kit,
            "added": vars(added), "voice": ready.voice_report, "warnings": [*ready.warnings, *warnings]}
