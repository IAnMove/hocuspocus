"""Inspect the cast a native Series shot will actually use, without generating a line or an image."""
from __future__ import annotations

from services.series_directional import uses_direction
from services.series_episode_staging import speakers, visible_cast
from services.series_scene_inputs import scene_source_document
from services.series_sets import inherit_shot
from services.series_shot3d import bound_face, normalize_scene3d, scene3d_problems
from services.series_shot_plan import kit_ref, voice_for
from services.world3d_talk import TalkError, pose_facts, require_model_mouths
from services.world3d_template_catalog import builtin_card


def _scene(series: dict, shot: dict, root: str, issues: list[str]) -> tuple[dict, dict]:
    """Resolve the same location and source that Series will use. Never return the document to a caller."""
    config = normalize_scene3d(shot.get("scene3d"))
    if not config:
        issues.append("missing_scene")
        return {}, {}
    try:
        config = inherit_shot(series, shot)["scene3d"]
    except ValueError:
        issues.append("room_pending")
        return config, {}
    if config.get("roomSet") and len(config.get("cast") or []) > 2:
        issues.append("room_limit")
    if scene3d_problems(config, root):
        issues.append("invalid_objects")
    try:
        document = scene_source_document(config, root)
    except (OSError, ValueError):
        issues.append("missing_scene_file")
        return config, {}
    if document is None:
        card = builtin_card(config.get("template") or "")
        if not card:
            issues.append("unknown_template")
        return config, {"pending": (card or {}).get("required") or []}
    slots = document.get("slots") or []
    ids = {slot.get("id") for slot in slots} | {item["objectId"] for item in config.get("objects") or [] if item.get("add")}
    if any(entry["objectId"] not in ids for entry in config.get("cast") or []):
        issues.append("missing_mark")
    return config, {"document": document, "pending": [slot for slot in slots if not slot.get("sourceUrl")]}


def _screen_cast(series: dict, shot: dict, root: str, issues: list[str]) -> tuple[list[dict], dict]:
    if shot.get("productionMethod") != "animation_3d":
        entries = (shot.get("layout2d") or {}).get("cast") or [{"characterId": cid} for cid in visible_cast(shot)]
        return entries, {}
    config, scene = _scene(series, shot, root, issues)
    if not config:
        return [{"characterId": cid} for cid in visible_cast(shot)], {}
    pending = {item.get("id") for item in scene.get("pending", [])}
    for obj in config.get("objects") or []:
        if obj.get("file"):
            pending.discard(obj["objectId"])
        if obj.get("hold"):
            pending.discard(obj["hold"]["carrier"])
    entries = []
    for mark in config.get("cast", []):
        needs_pose = config.get("roomSet") or config.get("roomBox") or uses_direction(mark) or mark["objectId"] in pending
        entries.append({**mark, "placed": not needs_pose})
    return entries, scene


def _art(kit: dict, role: dict, entry: dict, face: dict | None) -> None:
    speaking = role["role"] == "speaker"
    if not speaking and entry.get("placed"):
        return
    pose = entry.get("poseId") or (face or {}).get("pose") or "base"
    role["pose"] = pose
    facts = pose_facts(kit, pose)
    if not facts["approved"]:
        role["issues"].append("pose_not_ready")
    elif speaking and not facts["mouths"]:
        role["issues"].append("mouths_not_ready")
    elif speaking and facts["missingSounds"]:
        role["notes"].append("mouth_coverage")
    if facts.get("alphaStatus") == "opaque" and not face:
        role["notes"].append("opaque_cutout")
    if speaking and face is not None:
        if face.get("kitId") != role["kitId"]:
            role["issues"].append("speaker_face_mismatch")
        try:
            require_model_mouths(kit)
        except TalkError as exc:
            if exc.code not in role["issues"]:
                role["issues"].append(exc.code)


def _check_role(role: dict, entry: dict, scene: dict, kit: dict, language: str, original: bool) -> None:
    if role["role"] != "listener":
        voice = voice_for(kit, language) if original else (kit.get("voicesByLanguage") or {}).get(language)
        role["voice"] = bool(voice)
        if not voice:
            role["issues"].append("no_voice")
    if role["role"] != "voiceover":
        face = bound_face(scene, entry) if entry.get("objectId") else None
        _art(kit, role, entry, face)


def inspect_cast(series: dict, episode: dict, shot: dict, kits: dict, language: str, original: bool, root: str) -> tuple[list, list]:
    """Keep character IDs, names, pose and readiness. Exclude audio, photo paths and voice settings."""
    issues, cast = [], []
    entries, scene = _screen_cast(series, shot, root, issues)
    on_screen = {entry["characterId"] for entry in entries}
    spoken = speakers(shot)
    names = {item["id"]: item.get("name") or item["id"] for item in series.get("characters") or []}
    for entry in [*entries, *({"characterId": cid} for cid in spoken if cid not in on_screen)]:
        cid = entry["characterId"]
        kit_id = (kit_ref(series, cid) or {}).get("id")
        part = "voiceover" if cid not in on_screen else "speaker" if cid in spoken else "listener"
        role = {"id": cid, "name": names.get(cid, cid), "role": part, "kitId": kit_id, "issues": [], "notes": []}
        if kit_id not in kits:
            role["issues"].append("kit_revision_missing" if kit_id in (episode.get("kitPins") or {}) else "missing_kit")
        else:
            _check_role(role, entry, scene, kits[kit_id], language, original)
        cast.append(role)
    return cast, issues
