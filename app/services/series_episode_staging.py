"""Propose 3D blocking for the editable shots of a Series episode. No assets or jobs are created."""
from __future__ import annotations

from functools import lru_cache

from services.series_review import shot_entry
from services.series_shot3d import normalize_scene3d
from services.series_shot_plan import frame_size
from services.series_templates import SeriesTemplateError, build_series
from services.world3d_stage_cards import stage_card
from services.world3d_template_places import stage_camera_shots
from services.world3d_template_plan import plan_templates
from services.world3d_template_plan_input import MAX_SHOTS


def speakers(shot: dict) -> list[str]:
    return list(dict.fromkeys(beat["characterId"] for beat in shot.get("dialogueBeats") or []
                              if beat.get("characterId") and str(beat.get("text") or "").strip()))


def visible_cast(shot: dict) -> list[str]:
    """Off-screen voices stay off screen. Keep the order of the original marks, then any other listeners."""
    layout = shot.get("layout2d") or {}
    marks = [item["characterId"] for item in layout.get("cast") or [] if item.get("characterId")]
    return list(dict.fromkeys([*marks, *(shot.get("visibleCharacterIds") or [])]))


def take_state(shot: dict) -> str:
    states = {attempt.get("status") for attempt in shot.get("attempts") or []}
    if states & {"queued", "running", "cancelling"}:
        return "busy"
    if shot.get("approvedAttemptId"):
        return "approved"
    return "review" if "completed" in states else "missing"


def _locked(episode: dict, shot: dict) -> bool:
    entry = shot_entry(episode, shot["id"])
    if take_state(shot) != "missing" or entry["plan"] == "approved" or entry["preview"] == "approved":
        return True
    versions = episode.get("languageVersions") or {}
    return any((value.get("approvedAttemptIds") or {}).get(shot["id"]) for value in versions.values())


@lru_cache(maxsize=12)
def _pilot(template: str, language: str) -> dict:
    """Only turn an authored 2D composition into an option when it is still the starter layout."""
    try:
        project = build_series(template, "preview", language=language)
    except SeriesTemplateError:
        return {}
    episode = next(iter(project["episodesById"].values()), {})
    return {shot["id"]: shot.get("layout2d") for shot in episode.get("shots", [])}


def _custom(shot: dict, pilot: dict) -> bool:
    layout = shot.get("layout2d") or {}
    if shot.get("framing") or shot.get("camera") or shot.get("referenceManifest"):
        return True
    if not layout or layout == pilot.get(shot["id"]):
        return False
    return set(layout) != {"cast"} or any(set(row) != {"characterId"} for row in layout["cast"])


def _candidate(episode: dict, shot: dict, pilot: dict, mixed: bool) -> str:
    method = shot.get("productionMethod")
    if method not in ("animation_2d", "animation_3d") or _locked(episode, shot):
        return "protected"
    if shot.get("scene3d") or shot.get("set"):
        return "composed"
    layout = shot.get("layout2d") or {}
    if layout.get("framing") == "title" or layout.get("card"):
        return "restore_card" if method == "animation_3d" else "card"
    if method == "animation_2d":
        if not mixed:
            return "keep"
        if _custom(shot, pilot):
            return "composed"
    return _blocking(shot, layout)


def _blocking(shot: dict, layout: dict) -> str:
    """A 3D mark identifies a person, not a particular 2D copy."""
    marks = [row.get("characterId") for row in layout.get("cast") or []]
    if len(set(marks)) != len(marks) or any("castIndex" in line for line in shot.get("dialogueBeats") or []):
        return "copy"
    return "stage" if visible_cast(shot) else "no_cast"


def _assign_roles(shot: dict, cast: list[str], slots: list[str]) -> list[dict]:
    marks = {entry.get("characterId"): entry for entry in (shot.get("layout2d") or {}).get("cast") or []}
    return [{"characterId": cid, "objectId": slot, "poseId": marks.get(cid, {}).get("poseId")}
            for cid, slot in zip(cast, slots)]


def _choice(shot: dict, card: dict) -> dict | None:
    cast, slots = visible_cast(shot), card.get("castSlots") or []
    if len(cast) > len(slots) or len(set(slots)) != len(slots):
        return None
    roles = _assign_roles(shot, cast, slots)
    unused = slots[len(cast):]
    scene = normalize_scene3d({**card["scene3d"], "cast": roles, "trimCast": bool(unused)})
    if not scene or len(scene["cast"]) != len(cast):
        return None
    patch = {"id": shot["id"], "productionMethod": "animation_3d", "scene3d": scene}
    fields = {k: card[k] for k in ("title", "shot", "format", "adapted", "room") if card.get(k)}
    if unused:
        fields["unusedMarks"] = unused
    camera = scene.get("roomCamera")
    key = f"{card['id']}/{camera}" if camera and not card.get("room") else card["id"]
    return {**fields, "id": key, "patch": patch}


def _room(shot: dict, location: dict) -> dict:
    """An existing room wins over a library stage. Its own cameras are the only compatible choices."""
    if len(visible_cast(shot)) > 2:
        return {"reason": "room_limit"}
    cameras = (location.get("set3dBuilt") or {}).get("templates") or {}
    if not cameras:
        return {"reason": "room_pending"}
    choices = []
    available = _cameras_for_cast(cameras, len(visible_cast(shot)))
    for camera in sorted(available, key=lambda key: key != "two_shot")[:3]:
        choice = _choice(shot, {"id": camera, "title": location.get("name"), "room": True,
                                "castSlots": ["subject_1", "subject_2"],
                                "scene3d": {"template": "two-shot", "roomCamera": camera}})
        if choice:
            choices.append(choice)
    return {"choices": choices, "reason": "room" if choices else "no_slots"}


def _need(key: str, shot: dict, location: dict) -> dict:
    place = str(location.get("name") or "")[:120]
    cast = visible_cast(shot)
    return {"key": key, "text": str(shot.get("action") or place)[:400], "place": place,
            "cast_size": len(cast), "speakers": min(4, len(set(speakers(shot)).intersection(cast)))}


def _cameras_for_cast(cameras, count: int) -> list[str]:
    """With a single performer only mark 1 is occupied. No reverse angle from a missing partner."""
    return [key for key in cameras if count > 1 or key in ("close_1", "two_shot", "wide")]


def _framing(card: dict, count: int, used: set[str]) -> dict | None:
    scene = card["scene3d"]
    if count > 1 or not scene.get("roomCamera"):
        return card
    stage = stage_card(card["id"])
    if not stage:
        return card
    available = _cameras_for_cast(stage["cameras"], count)
    for camera in (scene["roomCamera"], "close_1", "wide", "two_shot"):
        if camera in available and f"{card['id']}/{camera}" not in used:
            return {**card, "scene3d": {**scene, "roomCamera": camera},
                    "shot": stage_camera_shots(card["id"]).get(camera)}
    return None


def _matches(shot: dict, step: dict) -> dict:
    choices = []
    used: set[str] = set()
    for proposed in [step["primary"], *step["alternates"]]:
        card = _framing(proposed, len(visible_cast(shot)), used) if proposed else None
        choice = _choice(shot, card) if card else None
        if choice and choice["id"] not in used:
            used.add(choice["id"])
            choices.append(choice)
    warnings = list(dict.fromkeys(note.split(":", 1)[0] for note in step["warnings"] if ":" in note))
    return {"reason": "templates" if choices else "no_slots", "choices": choices, "warnings": warnings}


def staging_options(series: dict, episode: dict, shots: list[dict], mixed: bool, locale: str) -> dict[str, dict]:
    """Batched in story order so the existing planner can follow a place and vary the camera."""
    template = series.get("template") or {}
    pilot = _pilot(template["id"], template.get("language", "en")) if template.get("id") else {}
    locations = {item["id"]: item for item in series.get("locations") or []}
    needs, result = [], {}
    for index, shot in enumerate(shots):
        reason = _candidate(episode, shot, pilot, mixed)
        result[shot["id"]] = {"reason": reason}
        if reason == "restore_card":
            patch = {"id": shot["id"], "productionMethod": "animation_2d"}
            result[shot["id"]]["choices"] = [{"id": "card", "patch": patch}]
        if reason != "stage":
            continue
        location = locations.get(shot.get("locationId"), {})
        if location.get("set3d"):
            result[shot["id"]] = _room(shot, location)
        elif len(visible_cast(shot)) > 8:
            result[shot["id"]] = {"reason": "no_slots"}
        else:
            needs.append(_need(str(index), shot, location))
    width, height = frame_size(series)
    for start in range(0, len(needs), MAX_SHOTS):
        planned = plan_templates({"shots": needs[start:start + MAX_SHOTS], "per_shot": 3,
                                  "language": locale, "format": "portrait" if height > width else "landscape"})
        for step in planned["plan"]:
            shot = shots[int(step["key"])]
            result[shot["id"]] = _matches(shot, step)
    return result


def selection(series: dict, episode: dict, choices: dict[str, str], mixed: bool, locale: str) -> list[dict]:
    """Accept only choices reproducible from this snapshot. No client-supplied assets or arbitrary patches."""
    shots = sorted(episode.get("shots") or [], key=lambda item: item["order"])
    options = staging_options(series, episode, shots, mixed, locale)
    patches = []
    for sid, option in options.items():
        if sid in choices:
            item = next((choice for choice in option.get("choices", []) if choice["id"] == choices[sid]), None)
            if item:
                patches.append(item["patch"])
    if not patches or len(patches) != len(choices):
        raise ValueError("An option is no longer available. Review the episode again.")
    return patches
