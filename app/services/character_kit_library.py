"""Durable, workspace-scoped Character Kit storage.

Character kits are reusable production assets rather than scene-local browser
state.  This library uses the same atomic compare-and-swap contract as Story
Lab so two browser tabs cannot silently overwrite one another.
"""

from __future__ import annotations

import json
import os
import re
import threading
import uuid
from typing import Any

from .character_animations import CharacterAnimationError, normalize_kit_animations
from .character_face_patch import normalize_character_face_patch
from .character_files import MAX_PHOTOS, stored_files
from .character_models3d import stored_models3d
from .character_reference_tags import portrait_tags, reference_tags
from .character_speech_definition import normalize_speech3d, normalize_character_voice, normalize_character_voices_by_language
from .pose_facing import normalize_facing


CHARACTER_KIT_LIBRARY_FILENAME = ".character-kit-library-v1.json"
LIPS_CREATOR_LIBRARY_FILENAME = ".lips-creator-library-v1.json"
MAX_CHARACTER_KITS = 100
MAX_LIBRARY_BYTES = 20 * 1024 * 1024
# Snapshots of earlier revisions kept next to the library (one file per save).
HISTORY_REVISIONS = 10
# Per-kit documents (series_kit_pins). Each library has its own folder, so a lips pack never shares a kit's id space.
_KIT_HISTORY = {CHARACTER_KIT_LIBRARY_FILENAME: ".character-kit-revisions", LIPS_CREATOR_LIBRARY_FILENAME: ".lips-creator-revisions"}
_LOCK = threading.RLock()
_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$")
_STYLES = {"cutout", "children-illustration", "anime-2d"}
_REVIEW_STATES = {"pending", "approved", "rejected"}
# Who the character is: invented, a real person, or a character inspired by a real person.
PERSON_KINDS = {"fictional", "real", "inspired"}
_ALPHA_STATES = {"unknown", "transparent", "opaque"}
_MOUTH_STATES = {"closed", "small", "wide", "round", "pressed", "medium", "pucker", "bite", "tongue"}
_MOUTH_SOUNDS = {"rest", "M", "A", "E", "I", "O", "U", "F", "L"}


class CharacterKitRevisionConflict(ValueError):
    def __init__(self, expected: int, current: int):
        super().__init__(f"Character Kit library revision conflict: expected {expected}, current {current}")
        self.expected = expected
        self.current = current


def empty_character_kit_library() -> dict[str, Any]:
    return {"version": 1, "revision": 0, "activeId": "", "kits": {}}


def _token(value: Any, label: str) -> str:
    token = str(value or "").strip()
    if not _ID.fullmatch(token):
        raise ValueError(f"{label} has an invalid id")
    return token


def _text(value: Any, label: str, maximum: int, *, required: bool = False) -> str:
    text = str(value or "").strip()
    if required and not text:
        raise ValueError(f"{label} is required")
    if len(text) > maximum or any(ord(char) < 32 for char in text):
        raise ValueError(f"{label} is invalid")
    return text


def _portrait_photos(value: Any) -> list[str]:
    """The first local upload is the active portrait. Never accept arbitrary URLs."""
    if not isinstance(value, list) or len(value) > MAX_PHOTOS:
        raise ValueError(f"Character portrait photos must be a list of at most {MAX_PHOTOS} uploads")
    for source in value:
        if not isinstance(source, str) or not re.fullmatch(
            r"/api/v1/uploads/[a-f0-9]{32}\.(?:jpe?g|png|webp)", source
        ):
            raise ValueError("Character portrait photos require local PNG, JPEG or WebP uploads")
    if len(set(value)) != len(value):
        raise ValueError("Duplicate character portrait photo")
    return value.copy()


def _asset_dimensions(value: dict[str, Any], label: str) -> dict[str, int]:
    result: dict[str, int] = {}
    if "width" in value or "height" in value:
        for dimension in ("width", "height"):
            number = value.get(dimension)
            if isinstance(number, bool) or not isinstance(number, int) or not 1 <= number <= 65536:
                raise ValueError(f"{label} {dimension} must be a positive pixel dimension")
            result[dimension] = number
    return result


def _asset(value: Any, label: str) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise ValueError(f"{label} must be an object")
    source = _text(value.get("source"), f"{label} source", 1200, required=True)
    if source.startswith("blob:"):
        raise ValueError(f"{label} must use a persistent source, not a browser blob URL")
    alpha_status = str(value.get("alphaStatus") or "unknown")
    review_state = str(value.get("reviewState") or "pending")
    if alpha_status not in _ALPHA_STATES:
        raise ValueError(f"{label} has an invalid alpha status")
    if review_state not in _REVIEW_STATES:
        raise ValueError(f"{label} has an invalid review state")
    kind = "overlay" if value.get("kind") == "overlay" else "image"
    if "facePatch" in value and kind != "overlay":
        raise ValueError(f"{label} facePatch is only valid for overlay assets")
    face_patch = (
        normalize_character_face_patch(value["facePatch"])
        if "facePatch" in value
        else None
    )
    result = {
        "id": _token(value.get("id"), label),
        "name": _text(value.get("name"), f"{label} name", 240, required=True),
        "source": source,
        "kind": kind,
        "alphaStatus": alpha_status,
        "reviewState": review_state,
    }
    if "referenceTags" in value:
        result["referenceTags"] = reference_tags(value["referenceTags"])
    if face_patch is not None:
        result["facePatch"] = face_patch
    # Which way the figure looks (left, right or front): set by hand or by the flat rig, used for look room.
    facing = normalize_facing(value.get("facing"), f"{label} facing")
    if facing:
        result["facing"] = facing
    result.update(_asset_dimensions(value, label))
    for key, maximum in (("prompt", 4000), ("model", 240), ("workspace", 120)):
        text = _text(value.get(key), f"{label} {key}", maximum)
        if text:
            result[key] = text
    return result


def _copy_mouth_candidates(value: dict[str, Any], into: dict[str, Any]) -> None:
    raw = value.get("mouthCandidates")
    if raw is None:
        return
    if not isinstance(raw, dict) or any(key not in _MOUTH_STATES for key in raw):
        raise ValueError("Mouth candidates are invalid")
    into["mouthCandidates"] = {key: _asset(asset, f"Mouth candidate {key}") for key, asset in raw.items()}


def _copy_mouth_mapping(value: dict[str, Any], into: dict[str, Any]) -> None:
    raw = value.get("mouthMapping")
    if raw is None:
        return
    if not isinstance(raw, dict) or any(
        key not in _MOUTH_SOUNDS or not isinstance(state, str) or state not in _MOUTH_STATES
        for key, state in raw.items()
    ):
        raise ValueError("Mouth sound assignments are invalid")
    into["mouthMapping"] = dict(raw)


def _copy_mouth_prompts(value: dict[str, Any], into: dict[str, Any]) -> None:
    raw = value.get("mouthPrompts")
    if raw is None:
        return
    if not isinstance(raw, dict) or any(key not in _MOUTH_STATES for key in raw):
        raise ValueError("Mouth prompts are invalid")
    into["mouthPrompts"] = {key: _text(text, "Mouth prompt", 1500) for key, text in raw.items()}


def _copy_mouth_generation_mode(value: dict[str, Any], into: dict[str, Any]) -> None:
    raw = value.get("mouthGenerationMode")
    if raw is None:
        return
    if not isinstance(raw, str) or raw not in ("description", "reference"):
        raise ValueError("Mouth generation mode is invalid")
    into["mouthGenerationMode"] = raw


def _anchor(value: Any, label: str) -> dict[str, float]:
    if not isinstance(value, dict):
        raise ValueError(f"{label} must be an object")
    result: dict[str, float] = {}
    bounds = {"offsetX": (-200.0, 200.0), "offsetY": (-200.0, 200.0), "scale": (0.001, 20.0), "rotation": (-360.0, 360.0)}
    for key, (minimum, maximum) in bounds.items():
        raw = value.get(key, 1 if key == "scale" else 0)
        if isinstance(raw, bool) or not isinstance(raw, (int, float)):
            raise ValueError(f"{label} {key} must be numeric")
        number = float(raw)
        if not minimum <= number <= maximum:
            raise ValueError(f"{label} {key} is out of range")
        result[key] = number
    return result


_LAYER_NAME = re.compile(r"^[A-Za-z][A-Za-z0-9 ]{0,31}$")


def _pose_layer_sources(value: Any, pose_id: str) -> dict[str, str]:
    """See-through class PNGs for this pose, kept so a later edit can reopen them."""
    if not isinstance(value, dict) or not value or len(value) > 32:
        raise ValueError(f"Anchors for {pose_id} have invalid layers")
    sources: dict[str, str] = {}
    for name, raw in value.items():
        if not isinstance(name, str) or _LAYER_NAME.fullmatch(name) is None:
            raise ValueError(f"Anchors for {pose_id} have an invalid layer name")
        source = _text(raw, f"{pose_id} {name} layer", 1200, required=True)
        if source.lower().startswith(("blob:", "data:")):
            raise ValueError(f"{pose_id} {name} layer must be persistent, not a browser blob or data URL")
        sources[name] = source
    return sources


def _pose_mouth_sources(value: Any, pose_id: str) -> dict[str, str]:
    """A pose's own mouth drawings by state (flat-rig warp mouths, cut from that pose): they replace the kit's
    ``mouth`` sources on this pose and share their review state."""
    if not isinstance(value, dict) or not value or any(key not in _MOUTH_STATES for key in value):
        raise ValueError(f"Anchors for {pose_id} have invalid mouth sources")
    sources: dict[str, str] = {}
    for state, raw in value.items():
        source = _text(raw, f"{pose_id} mouth {state} source", 1200, required=True)
        if source.lower().startswith(("blob:", "data:")):
            raise ValueError(f"{pose_id} mouth {state} source must be persistent, not a browser blob or data URL")
        sources[state] = source
    return sources


def _placement_record(raw_group: dict[str, Any], pose_id: str) -> dict[str, Any]:
    """Where the flat rig placed the eyes and mouth, plus brow boxes. Absent keys stay absent."""
    found: dict[str, Any] = {}
    allowed = {"whites", "landmarks", "hint"}
    for key in ("eyesSource", "mouthSource"):
        value = raw_group.get(key)
        if value is None:
            continue
        if value not in allowed:
            raise ValueError(f"{pose_id} {key} must be whites, landmarks or hint")
        found[key] = value
    brows = raw_group.get("brows")
    if brows is None:
        return found
    if (not isinstance(brows, list) or len(brows) != 2
            or any(not isinstance(box, (list, tuple)) or len(box) != 4 for box in brows)):
        raise ValueError(f"{pose_id} brows must be two boxes")
    try:
        found["brows"] = [[int(round(float(value))) for value in box] for box in brows]
    except (TypeError, ValueError) as error:
        raise ValueError(f"{pose_id} brows must be numeric") from error
    return found


def _pose_anchors(anchors_raw: Any) -> dict[str, dict[str, Any]]:
    """Mouth, eye and blink anchors for each pose. Missing input is an empty set."""
    if not anchors_raw:
        anchors_raw = {}
    if not isinstance(anchors_raw, dict) or len(anchors_raw) > 32:
        raise ValueError("Character Kit anchors must be an object with at most 32 poses")
    anchors: dict[str, dict[str, Any]] = {}
    for raw_pose_id, raw_group in anchors_raw.items():
        pose_id = _token(raw_pose_id, "Anchor pose")
        if not isinstance(raw_group, dict) or "mouth" not in raw_group:
            raise ValueError(f"Anchors for {pose_id} need a mouth anchor")
        group = {"mouth": _anchor(raw_group["mouth"], f"{pose_id} mouth anchor")}
        mouth_states_raw = raw_group.get("mouthStates")
        if mouth_states_raw is not None:
            if not isinstance(mouth_states_raw, dict) or any(key not in _MOUTH_STATES for key in mouth_states_raw):
                raise ValueError(f"Anchors for {pose_id} have invalid mouth states")
            group["mouthStates"] = {
                key: _anchor(anchor, f"{pose_id} mouth {key} anchor")
                for key, anchor in mouth_states_raw.items()
            }
        if raw_group.get("mouthSources") is not None:
            group["mouthSources"] = _pose_mouth_sources(raw_group["mouthSources"], pose_id)
        if raw_group.get("eyes") is not None:
            group["eyes"] = _anchor(raw_group["eyes"], f"{pose_id} eyes anchor")
        # A pose whose eyes are hidden (sunglasses) keeps them still: no blink.
        if raw_group.get("blink") is False:
            group["blink"] = False
        elif raw_group.get("blinkSource") is not None:
            # The pose's own closed eyes (flat rig); without it the kit's blink is scaled onto the pose.
            source = _text(raw_group["blinkSource"], f"{pose_id} blink source", 1200, required=True)
            if source.startswith("blob:"):
                raise ValueError(f"{pose_id} blink source must be persistent, not a browser blob URL")
            group["blinkSource"] = source
        group.update(_placement_record(raw_group, pose_id))
        if raw_group.get("layers") is not None:
            group["layers"] = _pose_layer_sources(raw_group["layers"], pose_id)
        anchors[pose_id] = group
    return anchors


def _identity_fields(value: dict[str, Any]) -> dict[str, Any]:
    result = {}
    if "portraitPhotos" in value:
        photos = _portrait_photos(value["portraitPhotos"])
        if photos:
            result["portraitPhotos"] = photos
    if value.get("personality"):
        result["personality"] = _text(value["personality"], "Character personality", 4000)
    if value.get("lookNotes"):
        result["lookNotes"] = _text(value["lookNotes"], "Character look notes", 4000)
    if "portraitTags" in value:
        tags = portrait_tags(value["portraitTags"], result.get("portraitPhotos", []))
        result["portraitTags"] = tags
    if "identityId" in value:
        if not isinstance(value["identityId"], str) or not re.fullmatch(r"[a-f0-9]{32}", value["identityId"]):
            raise ValueError("Invalid character identity")
        result["identityId"] = value["identityId"]
    if value.get("personKind") is not None:
        if not isinstance(value["personKind"], str) or value["personKind"] not in PERSON_KINDS:
            raise ValueError("Character personKind must be fictional, real or inspired")
        result["personKind"] = value["personKind"]
    if value.get("favoritePicture"):
        result["favoritePicture"] = favorite_picture(value["favoritePicture"])
    if value.get("models3d"):
        result["models3d"] = stored_models3d(value["models3d"])
    if value.get("files"):
        result["files"] = stored_files(value["files"])
    return result


def favorite_picture(value: Any) -> str:
    """The kit's favorite picture: the URL the character index gives one of its pictures (never an outside address).
    Whether it still is one of them is decided where it is read, so a removed picture never breaks a save."""
    if not isinstance(value, str) or len(value) > 2000 or not value.startswith(("/api/v1/uploads/", "/api/v1/file/")):
        raise ValueError("A favorite picture must be one of the character's pictures")
    return value


def normalize_character_kit(value: Any, fallback_id: str = "") -> dict[str, Any]:
    if not isinstance(value, dict):
        raise ValueError("Character Kit must be a JSON object")
    kit_id = _token(value.get("id") or fallback_id, "Character Kit")
    style = str(value.get("style") or "cutout")
    if style not in _STYLES:
        raise ValueError("Character Kit style is invalid")

    poses_raw = value.get("poses") or {}
    if not isinstance(poses_raw, dict) or len(poses_raw) > 32:
        raise ValueError("Character Kit poses must be an object with at most 32 entries")
    poses = {_token(key, "Pose"): _asset(asset, f"Pose {key}") for key, asset in poses_raw.items()}

    mouth_raw = value.get("mouth") or {}
    if not isinstance(mouth_raw, dict) or any(key not in _MOUTH_STATES for key in mouth_raw):
        raise ValueError("Character Kit mouth states are invalid")
    mouth = {key: _asset(asset, f"Mouth {key}") for key, asset in mouth_raw.items()}
    lips_fields: dict[str, Any] = {}
    _copy_mouth_candidates(value, lips_fields)

    eyes_raw = value.get("eyes") or {}
    if not isinstance(eyes_raw, dict) or any(key not in {"open", "blink"} for key in eyes_raw):
        raise ValueError("Character Kit eye states are invalid")
    eyes = {key: _asset(asset, f"Eyes {key}") for key, asset in eyes_raw.items()}

    anchors = _pose_anchors(value.get("anchors"))

    result: dict[str, Any] = {
        "version": 1,
        "id": kit_id,
        "name": _text(value.get("name"), "Character Kit name", 240, required=True),
        "style": style,
        "poses": poses,
        "mouth": mouth,
        "eyes": eyes,
        "anchors": anchors,
        "provenance": value.get("provenance") if isinstance(value.get("provenance"), list) else [],
    }
    if len(result["provenance"]) > 500 or any(not isinstance(item, dict) for item in result["provenance"]):
        raise ValueError("Character Kit provenance must contain at most 500 objects")
    _copy_mouth_mapping(value, lips_fields)
    _copy_mouth_prompts(value, lips_fields)
    _copy_mouth_generation_mode(value, lips_fields)
    result.update(lips_fields)
    if value.get("speech3d") is not None:
        result["speech3d"] = normalize_speech3d(value["speech3d"])
    if value.get("voice") is not None:
        result["voice"] = normalize_character_voice(value["voice"])
    if value.get("voicesByLanguage"):
        voices = normalize_character_voices_by_language(value["voicesByLanguage"])
        if voices:
            result["voicesByLanguage"] = voices
    if value.get("animations"):
        try:
            result["animations"] = normalize_kit_animations(value["animations"])
        except CharacterAnimationError as exc:
            raise ValueError(str(exc)) from exc
    result.update(_identity_fields(value))
    if value.get("asymmetric") is True:
        result["asymmetric"] = True  # a badge or a scar on one side: mirroring a sheet flips it (the engine warns ``mirror_flips_detail``)
    if value.get("restPose") is not None:
        rest = value["restPose"]
        if not isinstance(rest, dict):
            raise ValueError("Character rest pose must be an object")
        result["restPose"] = {"asset": _asset(rest.get("asset"), "Character rest pose"),
                              "fingerprint": _text(rest.get("fingerprint"), "Rest pose fingerprint", 8000, required=True)}
    # Per-kit counter (series_kit_pins). Absent on kits saved before pinning; readers treat that as 0.
    # A client cannot choose it: patch_character_kit overwrites it after normalize.
    revision = value.get("revision")
    if isinstance(revision, int) and not isinstance(revision, bool) and revision >= 0:
        result["revision"] = revision
    for key in ("identityReference", "base"):
        if value.get(key) is not None:
            result[key] = _asset(value[key], f"Character Kit {key}")
    for key in ("createdAt", "updatedAt"):
        text = _text(value.get(key), f"Character Kit {key}", 80)
        if text:
            result[key] = text
    return result


def normalize_character_kit_library(value: Any) -> dict[str, Any]:
    if not isinstance(value, dict) or not isinstance(value.get("kits"), dict):
        raise ValueError("Character Kit library must contain a kits object")
    if len(value["kits"]) > MAX_CHARACTER_KITS:
        raise ValueError(f"Character Kit library is limited to {MAX_CHARACTER_KITS} kits")
    kits = {kit_id: normalize_character_kit(kit, str(kit_id)) for kit_id, kit in value["kits"].items()}
    if any(kit_id != kit["id"] for kit_id, kit in kits.items()):
        raise ValueError("Character Kit key does not match its id")
    revision = value.get("revision", 0)
    if isinstance(revision, bool) or not isinstance(revision, int) or revision < 0:
        raise ValueError("Character Kit library revision must be a non-negative integer")
    active_id = str(value.get("activeId") or "")
    if active_id not in kits:
        active_id = next(iter(kits), "")
    return {"version": 1, "revision": revision, "activeId": active_id, "kits": kits}


def character_kit_library_path(workspace_dir: str, library_filename: str = CHARACTER_KIT_LIBRARY_FILENAME) -> str:
    if library_filename not in {CHARACTER_KIT_LIBRARY_FILENAME, LIPS_CREATOR_LIBRARY_FILENAME}:
        raise ValueError("Unknown character asset library")
    return os.path.join(workspace_dir, library_filename)


def read_character_kit_library(workspace_dir: str, *, library_filename: str = CHARACTER_KIT_LIBRARY_FILENAME) -> dict[str, Any]:
    with _LOCK:
        path = character_kit_library_path(workspace_dir, library_filename)
        if not os.path.isfile(path):
            return empty_character_kit_library()
        with open(path, "r", encoding="utf-8") as handle:
            return normalize_character_kit_library(json.load(handle))


def _revision(value: Any) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ValueError("baseRevision must be a non-negative integer")
    return value


def kit_revision(kit: Any) -> int:
    """The kit's own revision. A kit saved before per-kit history has none, which is revision 0."""
    if not isinstance(kit, dict):
        return 0
    value = kit.get("revision", 0)
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        return 0
    return value


def kit_revision_path(workspace_dir: str, kit_id: str, revision: int, library_filename: str = CHARACTER_KIT_LIBRARY_FILENAME) -> str:
    return os.path.join(workspace_dir, _KIT_HISTORY[library_filename], f"{kit_id}.v{revision}.json")


def read_kit_revision(workspace_dir: str, kit_id: str, revision: int) -> dict[str, Any] | None:
    """One stored kit document. Missing history is absence, not the live kit."""
    if not isinstance(kit_id, str) or not _ID.fullmatch(kit_id) or type(revision) is not int or revision < 0:
        return None
    path = kit_revision_path(workspace_dir, kit_id, revision)
    if not os.path.isfile(path):
        return None
    with open(path, encoding="utf-8") as handle:
        document = json.load(handle)
    return document if isinstance(document, dict) and document.get("id") == kit_id and kit_revision(document) == revision else None


def _highest_kept(workspace_dir: str, kit_id: str, library_filename: str) -> int:
    """The highest revision of ``kit_id`` in the history, or -1 when none is kept."""
    folder = os.path.join(workspace_dir, _KIT_HISTORY[library_filename])
    pattern = re.compile(re.escape(kit_id) + r"\.v(\d+)\.json")
    try:
        names = os.listdir(folder)
    except FileNotFoundError:
        return -1
    return max((int(match.group(1)) for match in map(pattern.fullmatch, names) if match), default=-1)


def _remember_kit(workspace_dir: str, kit: dict[str, Any], library_filename: str = CHARACTER_KIT_LIBRARY_FILENAME) -> None:
    """Store this kit document before a newer one replaces it or it is deleted.

    The write is a temp file plus replace. Image files named by the kit stay
    where they are: a revision points at them, and this function never deletes
    a pose, a mouth or a blink. A revision already kept as another document is
    refused, so a pin never finds a document it was not made with.
    """
    path = kit_revision_path(workspace_dir, str(kit.get("id") or ""), kit_revision(kit), library_filename)
    if os.path.exists(path):
        with open(path, encoding="utf-8") as handle:
            if json.load(handle) == json.loads(json.dumps(kit, ensure_ascii=False, allow_nan=False)):
                return
        raise ValueError(f"Character Kit {kit.get('id')} revision {kit_revision(kit)} is already kept as another document")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    temporary = f"{path}.{uuid.uuid4().hex}.tmp"
    try:
        with open(temporary, "w", encoding="utf-8") as handle:
            json.dump(kit, handle, ensure_ascii=False, allow_nan=False)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    finally:
        try:
            if os.path.isfile(temporary):
                os.remove(temporary)
        except OSError:
            pass


def _stamp_kit_revision(workspace_dir: str, current: dict[str, Any], token: str, candidate: dict[str, Any],
                        library_filename: str = CHARACTER_KIT_LIBRARY_FILENAME) -> None:
    """Bump this kit only. characters.save, a re-rig and a voice edit all arrive here.

    The number goes on after the highest kept revision too, so a kit made again with a deleted kit's id never
    takes a number that a pin to the deleted kit still means."""
    previous = (current.get("kits") or {}).get(token)
    if isinstance(previous, dict):
        _remember_kit(workspace_dir, previous, library_filename)
    latest = kit_revision(previous) if isinstance(previous, dict) else 0
    candidate["revision"] = max(latest, _highest_kept(workspace_dir, token, library_filename)) + 1


def _prune_history(path: str, keep: int = HISTORY_REVISIONS) -> None:
    """Drop the oldest ``<library>.v<N>.json`` snapshots beyond the last ``keep`` revisions."""
    folder, base = os.path.dirname(path) or ".", os.path.basename(path)
    pattern = re.compile(re.escape(base) + r"\.v(\d+)\.json$")
    found = []
    for name in os.listdir(folder):
        match = pattern.fullmatch(name)
        if match:
            found.append((int(match.group(1)), name))
    for _revision, name in sorted(found)[:-keep] if keep > 0 else sorted(found):
        try:
            os.remove(os.path.join(folder, name))
        except OSError:
            pass


def write_character_kit_library(workspace_dir: str, value: Any, *, base_revision: int, library_filename: str = CHARACTER_KIT_LIBRARY_FILENAME) -> dict[str, Any]:
    expected = _revision(base_revision)
    library = normalize_character_kit_library(value)
    with _LOCK:
        current = read_character_kit_library(workspace_dir, library_filename=library_filename)
        if expected != current["revision"]:
            raise CharacterKitRevisionConflict(expected, int(current["revision"]))
        # A partial editor or a style change cannot replace the original identity.
        for key, kit in library["kits"].items():
            old = current["kits"].get(key, {})
            if old.get("identityId"):
                kit["identityId"] = old["identityId"]
            if "portraitTags" not in value["kits"][key] and old.get("portraitTags"):
                kept = portrait_tags(old["portraitTags"], kit.get("portraitPhotos", []))
                if kept:
                    kit["portraitTags"] = kept
        library["revision"] = int(current["revision"]) + 1
        encoded = json.dumps(library, ensure_ascii=False, separators=(",", ":"))
        if len(encoded.encode("utf-8")) > MAX_LIBRARY_BYTES:
            raise ValueError("Character Kit library is too large to save")
        os.makedirs(workspace_dir, exist_ok=True)
        path = character_kit_library_path(workspace_dir, library_filename)
        temporary = f"{path}.{uuid.uuid4().hex}.tmp"
        # Keep the previous authored revisions (the last HISTORY_REVISIONS); calibration is never lost silently.
        if current["revision"] > 0:
            history = f"{path}.v{current['revision']}.json"
            if not os.path.exists(history):
                with open(history, "x", encoding="utf-8") as handle:
                    json.dump(current, handle, ensure_ascii=False, allow_nan=False)
            _prune_history(path)
        try:
            with open(temporary, "w", encoding="utf-8") as handle:
                handle.write(encoded)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temporary, path)
        finally:
            try:
                if os.path.isfile(temporary):
                    os.remove(temporary)
            except OSError:
                pass
        return library


def patch_character_kit(workspace_dir: str, kit_id: str, kit: Any, *, base_revision: int, make_active: bool = True, library_filename: str = CHARACTER_KIT_LIBRARY_FILENAME) -> dict[str, Any]:
    token = _token(kit_id, "Character Kit")
    candidate = normalize_character_kit(kit, token)
    if candidate["id"] != token:
        raise ValueError("Character Kit id does not match the request path")
    with _LOCK:
        current = read_character_kit_library(workspace_dir, library_filename=library_filename)
        expected = _revision(base_revision)
        if expected != current["revision"]:
            raise CharacterKitRevisionConflict(expected, int(current["revision"]))
        _stamp_kit_revision(workspace_dir, current, token, candidate, library_filename)
        next_library = {**current, "kits": {**current["kits"], token: candidate}}
        if make_active or not current.get("activeId"):
            next_library["activeId"] = token
        return write_character_kit_library(workspace_dir, next_library, base_revision=expected, library_filename=library_filename)


def delete_character_kit(workspace_dir: str, kit_id: str, *, base_revision: int, library_filename: str = CHARACTER_KIT_LIBRARY_FILENAME) -> dict[str, Any]:
    token = _token(kit_id, "Character Kit")
    with _LOCK:
        current = read_character_kit_library(workspace_dir, library_filename=library_filename)
        expected = _revision(base_revision)
        if expected != current["revision"]:
            raise CharacterKitRevisionConflict(expected, int(current["revision"]))
        if token not in current["kits"]:
            raise KeyError(token)
        # A pin to the deleted kit's last revision still finds its document.
        _remember_kit(workspace_dir, current["kits"][token], library_filename)
        kits = dict(current["kits"])
        del kits[token]
        next_library = {**current, "kits": kits, "activeId": current["activeId"] if current.get("activeId") in kits else next(iter(kits), "")}
        return write_character_kit_library(workspace_dir, next_library, base_revision=expected, library_filename=library_filename)
