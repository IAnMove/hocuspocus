"""Script warnings that do not block, plus the voice and castIndex errors that do.

``from_script`` returns ``warnings`` in the same grouped shape as a script error:
``code``, ``subject``, ``shots`` and ``message``. A speaker who is not in the
shot is ``speaker_not_on_screen``. A place used by several scenes, or a shot
location that is not its scene's, is ``location_differs_from_scene``. A 3D
template whose backdrop is another location's image is
``template_backdrop_other_location``. The shot checks group theirs the same way
(``group_warning``): a document too long to read is ``document_text_too_long``
by its title, video shots past ``videoBudget.maxShots`` are ``video_budget``, and video shots on
a series that does not allow ``imported_video`` are ``imported_video_not_allowed`` (writing the script allows it).
None of them stops ``check``. A line in the episode language whose kit has no voice
(``voicesByLanguage`` or ``kit.voice``) is an error, because the render would
fail; a video or generated shot is not voiced, so it is not checked. ``castIndex`` must point at the shot's cast.
"""
from __future__ import annotations

from typing import Any

from services.series_shot_plan import language_key, voice_for
from services.series_video_foley import VIDEO_METHODS

_LISTED = 2


def finish_check(episode: Any) -> None:
    """Store grouped warnings after those the shot checks already noted (a document too long), then raise when the
    check found errors."""
    episode.warnings = [*(getattr(episode, "warnings", None) or []), *script_warnings(episode)]
    _missing_voices(episode)
    _cast_indexes(episode)
    if episode.checker.problems:
        from services.series_script import ScriptError
        error = ScriptError(episode.checker.problems)
        error.warnings = episode.warnings
        raise error


def script_warnings(episode: Any) -> list[dict[str, Any]]:
    """Grouped warnings for one checked script. Order is first appearance."""
    from services.series_plate_checks import backdrop_warnings
    return [*_speaker_warnings(episode), *_art_warnings(episode), *_location_warnings(episode), *backdrop_warnings(episode)]


def _cast_ids(shot: dict[str, Any]) -> list[str]:
    from services.series_script import _cast_entry
    found = []
    for raw in shot.get("cast") or []:
        entry = _cast_entry(raw)
        cid = str(entry.get("characterId") or "")
        if cid:
            found.append(cid)
    return found


def _listener_slots(shot: dict) -> set[str]:
    """Only known empty slots need listener art. Saved scenes can contain their own performers."""
    from services.series_shot3d import normalize_scene3d
    from services.world3d_template_catalog import builtin_card
    config = normalize_scene3d(shot.get("scene3d")) or {}
    card = builtin_card(config["template"]) if "template" in config else None
    pending = {slot["id"] for slot in (card or {}).get("required") or [] if slot.get("id")}
    for obj in config.get("objects") or []:
        if obj.get("file"):
            pending.discard(obj["objectId"])
        if obj.get("hold"):
            pending.discard(obj["hold"]["carrier"])
    return pending


def _art_warnings(episode: Any) -> list[dict]:
    """Check only the visible pose, and only ask for mouth drawings on the copy delivering the line."""
    warnings = []
    for index, shot in enumerate(episode.script.get("shots") or []):
        if not isinstance(shot, dict) or shot.get("kind") not in (None, "2d", "3d"):
            continue
        cast = episode.screen_cast(shot)
        ids = [str(entry.get("characterId") or "") for entry in cast]
        speakers = {ids.index(line["who"]) if shot.get("kind") == "3d" else line.get("castIndex", ids.index(line["who"]))
                    for line in shot.get("lines") or []
                    if isinstance(line, dict) and line.get("who") in ids and type(line.get("castIndex", 0)) is int}
        standalone = shot.get("kind") == "3d" and not episode._room_location(shot).get("set3d")
        listeners = _listener_slots(shot) if standalone else set()
        shot_id = episode.shot_id(index)
        for position, entry in enumerate(cast):
            cid, pose = ids[position], str(entry.get("poseId") or "base")
            kit = episode.checker.kits.get(_kit_id(episode, cid)) or {}
            # A silent 3D slot may already contain an animated model.
            if standalone and position not in speakers and entry.get("objectId") not in listeners:
                continue
            _pose_warnings(warnings, shot_id, kit, cid, pose, position in speakers)
    return warnings


def _pose_warnings(warnings, shot_id, kit, cid, pose, speaking):
    from services.world3d_talk import pose_facts

    asset = kit.get("base") if pose == "base" else (kit.get("poses") or {}).get(pose)
    subject = f"{cid}/{pose}"
    if not asset:
        if pose == "base" and (kit.get("version") or kit.get("speech3d")):
            group_warning(warnings, "pose_not_ready", subject, shot_id, "missing base cutout, choose an approved pose")
        return
    facts = pose_facts(kit, pose)
    if not facts["approved"]:
        group_warning(warnings, "pose_not_ready", subject, shot_id, "review and approve this pose before rendering")
        return
    if facts.get("alphaStatus") == "opaque":
        group_warning(warnings, "opaque_cutout", subject, shot_id, "remove the opaque background before layering this character")
    if not speaking:
        return
    if not facts["mouths"]:
        group_warning(warnings, "mouths_not_ready", subject, shot_id, "prepare and approve mouths for this pose before dialogue")
    elif facts["missingSounds"]:
        group_warning(warnings, "mouth_coverage", subject, shot_id, "missing mouth sounds " + ", ".join(facts["missingSounds"]))
    if facts["mouths"] and not facts["mouthAnchor"]:
        group_warning(warnings, "mouth_anchor_default", subject, shot_id, "preview the default mouth position and calibrate it")


def _kit_id(episode: Any, character_id: str) -> str:
    character = episode.checker.characters.get(character_id) or {}
    ref = (character.get("voiceProfile") or {}).get("characterKitRef") or {}
    return str(ref.get("id") or "")


def _suggestion(who: str, cast: list[str], episode: Any) -> str:
    """A cast member of the same character: an id prefixed by ``who``, or a kit of that base."""
    prefixed = [cid for cid in cast if cid.startswith(f"{who}-")]
    if prefixed:
        return prefixed[0]
    base = _kit_id(episode, who)
    if not base:
        return ""
    for cid in cast:
        other = _kit_id(episode, cid)
        if other and (other.startswith(f"{base}-") or base.startswith(f"{other}-")):
            return cid
    return ""


def _speaker_warnings(episode: Any) -> list[dict[str, Any]]:
    buckets: dict[tuple[str, str], dict[str, Any]] = {}
    order: list[tuple[str, str]] = []
    for index, shot in enumerate(episode.script.get("shots") or []):
        if not isinstance(shot, dict):
            continue
        cast = [entry.get("characterId") for entry in episode.screen_cast(shot) if isinstance(entry.get("characterId"), str)]
        shot_id = episode.shot_id(index)
        for line in shot.get("lines") or []:
            who = str(line.get("who") or "") if isinstance(line, dict) else ""
            if not who or who in cast or who not in episode.checker.characters:
                continue
            hint = _suggestion(who, cast, episode)
            key = (who, hint)
            bucket = buckets.get(key)
            if bucket is None:
                bucket = {"who": who, "hint": hint, "shots": []}
                buckets[key] = bucket
                order.append(key)
            if shot_id not in bucket["shots"]:
                bucket["shots"].append(shot_id)
    return [_speaker_group(buckets[key]) for key in order]


def _speaker_group(bucket: dict[str, Any]) -> dict[str, Any]:
    who, hint, shots = bucket["who"], bucket["hint"], bucket["shots"]
    if hint:
        text = f"{who}: did you mean {hint}? The line is voice-over and the cutout won't move its mouth"
    else:
        text = f"{who}: not on screen"
    return {"code": "speaker_not_on_screen", "subject": who, "shots": shots,
            "message": f"{text} {listed_shots(shots)}"}


def _variant(scene_id: str, place: str) -> bool:
    return place == scene_id or place.startswith(scene_id) or scene_id.startswith(place)


def _location_rows(episode: Any) -> list[tuple[str, str, str, str | None]]:
    """(scene, place, shot id, the scene's own place when the shot moved elsewhere) for each placed shot."""
    rows: list[tuple[str, str, str, str | None]] = []
    for index, shot in enumerate(episode.script.get("shots") or []):
        scene = episode.scenes.get(str(shot.get("scene"))) if isinstance(shot, dict) else None
        if not isinstance(scene, dict):
            continue
        scene_place = str(scene.get("location") or "")
        own_place = str(shot["location"]) if shot.get("location") not in (None, "") else ""
        place = own_place or scene_place
        if place:
            # None: the shot inherits the scene. A shot location equal to the scene is the same.
            rows.append((str(shot.get("scene")), place, episode.shot_id(index),
                         scene_place if own_place and own_place != scene_place else None))
    return rows


def _location_warnings(episode: Any) -> list[dict[str, Any]]:
    rows = _location_rows(episode)
    # The scenes shown in their own location. A shot that moves elsewhere warns on its own and shares nothing.
    users: dict[str, dict[str, None]] = {}
    for scene_id, place, _shot, instead in rows:
        if instead is None:
            users.setdefault(place, {})[scene_id] = None
    grouped: dict[tuple[str, str, str | None], list[str]] = {}
    for scene_id, place, shot_id, instead in rows:
        shared = len(users.get(place, ())) > 1 and not _variant(scene_id, place)
        if instead is not None or shared:
            grouped.setdefault((scene_id, place, instead), []).append(shot_id)
    return [_location_group(key, shots, [other for other in users.get(key[1], {}) if other != key[0]])
            for key, shots in grouped.items()]


def _location_group(key: tuple[str, str, str | None], shots: list[str], others: list[str]) -> dict[str, Any]:
    """A shot moved to another place than its scene's, or a scene whose place other scenes show too."""
    scene_id, place, explicit = key
    if explicit:
        count = f"{len(shots)} shot uses" if len(shots) == 1 else f"{len(shots)} shots use"
        text = f"{scene_id}: {count} {place} instead of {explicit}"
    else:
        text = f"{scene_id}: {place} is also the location of {', '.join(others)}"
    return {"code": "location_differs_from_scene", "subject": scene_id, "shots": shots, "message": f"{text} {listed_shots(shots)}"}


def listed_shots(shots: list[str]) -> str:
    if len(shots) <= 6:
        listed = ", ".join(shots)
    else:
        listed = f"{', '.join(shots[:_LISTED])} … {len(shots)} shots"
    return f"(shots {listed})"


def group_warning(warnings: list[dict[str, Any]], code: str, subject: str, shot_id: str, text: str) -> None:
    """Add a shot to the warning with this code and subject, or start that warning, in the grouped shape."""
    found = next((item for item in warnings if item.get("code") == code and item.get("subject") == subject), None)
    if found is None:
        found = {"code": code, "subject": subject, "shots": []}
        warnings.append(found)
    if shot_id not in found["shots"]:
        found["shots"].append(shot_id)
    found["message"] = f"{subject}: {text} {listed_shots(found['shots'])}"


def _missing_voices(episode: Any) -> None:
    """A video or generated take carries its lines in the clip: the render voices none of them (``_drawn``)."""
    from services.series_script import METHODS, _line_text
    language = language_key(episode.series)
    problems = episode.checker.problems
    for index, shot in enumerate(episode.script.get("shots") or []):
        if not isinstance(shot, dict) or METHODS.get(shot.get("kind")) in VIDEO_METHODS:
            continue
        where = f"shot {index} ({episode.shot_id(index)})"
        for who in _voiceless_speakers(episode, shot, language, _line_text):
            problem = f"{where}: {who} has no {language} voice"
            if problem not in problems:
                problems.append(problem)


def _voiceless_speakers(episode: Any, shot: dict, language: str, line_text: Any) -> list[str]:
    """Speakers of this shot's lines whose kit has no voice in the episode language."""
    found = []
    for line in shot.get("lines") or []:
        who = str(line.get("who") or "") if isinstance(line, dict) else ""
        if not who or who not in episode.checker.characters or not line_text(line, language):
            continue
        kit_id = _kit_id(episode, who)
        kit = episode.checker.kits.get(kit_id) if kit_id else None
        if kit and not voice_for(kit, language):
            found.append(who)
    return found


def _cast_indexes(episode: Any) -> None:
    problems = episode.checker.problems
    for index, shot in enumerate(episode.script.get("shots") or []):
        if not isinstance(shot, dict):
            continue
        cast = _cast_ids(shot)
        is_3d = shot.get("kind") == "3d"
        if is_3d and not cast:
            cast = [entry["characterId"] for entry in episode.screen_cast(shot)]
        where = f"shot {index} ({episode.shot_id(index)})"
        for line_index, line in enumerate(shot.get("lines") or []):
            if not isinstance(line, dict) or "castIndex" not in line:
                continue
            value = line.get("castIndex")
            if type(value) is not int or not 0 <= value < len(cast):
                problems.append(f"{where}: line {line_index} castIndex is not in the cast")
            elif cast[value] != line.get("who"):
                problems.append(f"{where}: line {line_index} castIndex {value} selects {cast[value]}, not {line.get('who')}")
            elif is_3d:
                group_warning(episode.warnings, "legacy_cast_index", line["who"], episode.shot_id(index),
                              "3D dialogue uses who in scene3d.cast. Remove the redundant 2D castIndex.")
