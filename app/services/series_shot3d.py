"""Video 3D shots with dialogue in the server render (``animation_3d`` + ``shot.scene3d``).

A talking character in a 3D set used to take seven tools per language by hand. A shot now says
where and who::

    shot.scene3d = {"template": "user-moon-base",             # or "scene": "<saved>.world3d.scene.json"
                    "cast": [{"characterId": "robot", "objectId": "robot", "poseId": "wave"}],
                    "objects": [{"objectId": "ship", "file": "ship.glb", "clip": "Fly", "add": True, "grounded": False,
                                 "position": [0, 2, -6], "motion": {"to": [4, 2, -6], "faceTravel": True}},
                                {"objectId": "guard", "file": "guard.glb", "add": True, "grounded": True,
                                 "clips": [{"clip": "Idle", "start": 0}, {"clip": "Aim", "start": 1.5, "fade": 0.4}]},
                                {"objectId": "rifle", "file": "rifle.glb", "add": True, "scale": 0.16,
                                 "hold": {"carrier": "guard", "hand": "right", "offset": [-0.146, 0.013, -0.038],
                                          "rotation": [-1.65, 0.11, 2.76]},       # muzzle (+X) along the Aim
                                 "appearance": {"start": 1.5}}],
                    "renderLook": "toon",                       # models drawn as cel anime with ink
                    "quality": "final"}

and the render records its lines like any 2D shot, instantiates the scene,
stretches the template's own effects to the shot's length, places the objects
(3D models with their animation clip or a clip sequence, or image cutouts; ``add`` puts one the
template lacks; ``hold`` carries one in a model's hand), animates each speaker's existing model face or Character Kit cutout
(``world3d.scene.talk``, the line audio joins the soundtrack), publishes,
exports with ``scenes.world3d.export`` and imports the MP4 as the shot's take.
"""
from __future__ import annotations

import hashlib
import math
import re
from pathlib import Path
from typing import Any, Callable
from urllib.parse import quote

from services.model_animation import glb_clip_names
from services.series_scene_inputs import audio_content, document_digest, scene_source_digest, spare_cast_bindings
from services.series_stop_motion import KEYS as STOP_MOTION_KEYS, read_fields

QUALITIES = ("draft", "final")
OBJECT_MEDIA = ("model3d", "image")
MAX_OBJECTS = 12
MAX_CAST = 8
_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,159}$")
_SCENE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,200}\.scene\.json$")


def normalize_scene3d(value: Any) -> dict[str, Any] | None:
    """Exactly one of template or scene, and a cast of characters bound to scene objects."""
    if not isinstance(value, dict):
        return None
    source = {key: value[key] for key in ("template", "scene") if isinstance(value.get(key), str)
              and (_ID if key == "template" else _SCENE).match(value[key])}
    if len(source) != 1:
        return None
    cast = value.get("cast") if isinstance(value.get("cast"), list) else []
    return {**source, "cast": [entry for item in cast if (entry := _cast_entry(item))][:MAX_CAST],
            **_extras(value), "quality": value.get("quality") if value.get("quality") in QUALITIES else "draft"}


def _extras(value: dict[str, Any]) -> dict[str, Any]:
    """Objects when there are any, and ``retime: false`` only when the shot keeps the template's seconds."""
    extras: dict[str, Any] = {}
    objects = [entry for entry in (_object_entry(item) for item in value.get("objects") or []) if entry] \
        if isinstance(value.get("objects"), list) else []
    if objects:
        extras["objects"] = objects[:MAX_OBJECTS]
    if value.get("trimCast") is True:
        extras["trimCast"] = True
    if value.get("retime") is False:
        extras["retime"] = False
    if "backdrop" in value:
        from services.series_plate_checks import stored_backdrop
        kept = stored_backdrop(value.get("backdrop"))
        if kept is not None:
            extras["backdrop"] = kept
    extras.update(_room_extras(value))
    extras.update(_look(value))
    return extras


def _room_extras(value: dict[str, Any]) -> dict[str, Any]:
    from services.series_set_items import hidden_items

    extras = dict(hidden_items(value))
    extras.update({key: value[key] for key in ("roomCamera", "roomSet", "roomFingerprint") if key in value})
    if isinstance(value.get("roomBox"), dict):
        extras["roomBox"] = value["roomBox"]
    if camera := _camera_move(value.get("camera")):
        extras["camera"] = camera
    return extras


def _camera_move(value: Any) -> dict[str, Any]:
    """``camera`` of a shot in a plate room: ``{shift: {x, y, z} metres, yaw, pitch degrees}``, the numbers that are numbers."""
    if not isinstance(value, dict):
        return {}
    move: dict[str, Any] = {}
    shift = value.get("shift") if isinstance(value.get("shift"), dict) else {}
    moved = {axis: _number(shift.get(axis), -5, 5) for axis in "xyz"}
    if any(item is not None for item in moved.values()):
        move["shift"] = {axis: item for axis, item in moved.items() if item is not None}
    for key in ("yaw", "pitch"):
        angle = _number(value.get(key), -90, 90)
        if angle is not None:
            move[key] = angle
    return move


def _look(value: dict[str, Any]) -> dict[str, Any]:
    """``renderLook`` (``toon`` draws the 3D models as cel anime with ink, ``n64``, ``none``) and its ``toon`` settings."""
    from services.world3d_look import RENDER_LOOKS, normalize_toon
    look: dict[str, Any] = {"renderLook": value["renderLook"]} if value.get("renderLook") in (*RENDER_LOOKS, "none") else {}
    try:
        toon = normalize_toon(value["toon"]) if "toon" in value else {}
    except ValueError:
        toon = {}
    return {**look, **({"toon": toon} if toon else {})}


def _valid_id(value: Any) -> bool:
    return isinstance(value, str) and bool(_ID.match(value))


def _cast_entry(entry: Any) -> dict[str, Any] | None:
    if not isinstance(entry, dict) or not (_valid_id(entry.get("characterId")) and _valid_id(entry.get("objectId"))):
        return None
    return {"characterId": entry["characterId"], "objectId": entry["objectId"], **({"mark": entry["mark"]} if _valid_id(entry.get("mark")) else {}), **({"poseId": entry["poseId"]} if _valid_id(entry.get("poseId")) else {}), **_placed(entry)}


def _placed(entry: dict[str, Any]) -> dict[str, Any]:
    """Where a person stands in a box room, how tall, and where it looks and walks (``series_directional``), when the shot named them."""
    kept: dict[str, Any] = {}
    at = entry.get("at")
    if at in ("near", "mid", "far"):
        kept["at"] = at
    elif isinstance(at, dict):
        x, z = _number(at.get("x"), -100, 100), _number(at.get("z"), -100, 100)
        if x is not None and z is not None:
            kept["at"] = {"x": x, "z": z}
    height = _number(entry.get("heightM"), 0.3, 3.0)
    if height is not None:
        kept["heightM"] = height
    from services.series_directional import cast_fields
    kept.update(cast_fields(entry))
    return kept


def cast_problems(config: dict) -> list[str]:
    """Report input that normalization would drop, or that would overwrite a face or play a line twice."""
    cast = config.get("cast", [])
    if not isinstance(cast, list):
        return ["scene3d.cast must be a list of {characterId, objectId, poseId?}"]
    problems = [f"scene3d.cast has {len(cast)} entries, maximum {MAX_CAST}"] if len(cast) > MAX_CAST else []
    seen = {"objectId": set(), "characterId": set()}
    for index, raw in enumerate(cast):
        entry = _cast_entry(raw)
        if not entry:
            problems.append(f"scene3d.cast[{index}] needs a valid characterId and objectId")
            continue
        if raw.get("poseId") is not None and "poseId" not in entry:
            problems.append(f"scene3d.cast[{index}] has an invalid poseId")
        for key, used in seen.items():
            if entry[key] in used:
                problems.append(f"scene3d.cast[{index}] repeats {key} {entry[key]}")
            used.add(entry[key])
    return problems


def _number(value: Any, low: float, high: float) -> float | None:
    return float(value) if type(value) in (int, float) and math.isfinite(value) and low <= value <= high else None


def _vec3(value: Any) -> list[float] | None:
    if not isinstance(value, (list, tuple)) or len(value) != 3:
        return None
    numbers = [_number(item, -1000, 1000) for item in value]
    return None if None in numbers else numbers


def _file(value: Any) -> str | None:
    """A workspace-relative file: no absolute path, no parent segment."""
    if not isinstance(value, str) or not 0 < len(value) <= 240 or value.startswith(("/", "~")) or "\\" in value:
        return None
    return value if all(part not in ("", ".", "..") for part in value.split("/")) and not re.search(r"[?#:]", value) else None


def _clip(value: Any) -> str | dict[str, Any] | None:
    if isinstance(value, str) and 0 < len(value) <= 200:
        return value
    if isinstance(value, dict) and type(value.get("index")) is int and value["index"] >= 0 \
            and isinstance(value.get("name"), str) and 0 < len(value["name"]) <= 200:
        return {"index": value["index"], "name": value["name"]}
    return None


def _motion(value: Any) -> dict[str, Any] | None:
    if not isinstance(value, dict) or _vec3(value.get("to")) is None:
        return None
    motion: dict[str, Any] = {"to": _vec3(value["to"])}
    if _vec3(value.get("via")) is not None:
        motion["via"] = _vec3(value["via"])
    points = [_vec3(item) for item in value.get("points") or []] if isinstance(value.get("points"), list) else []
    if points and None not in points:
        motion["points"] = points[:16]
    if isinstance(value.get("faceTravel"), bool):
        motion["faceTravel"] = value["faceTravel"]
    for key, low, high in (("turnTo", -100, 100), ("headingOffset", -6.3, 6.3)):
        if _number(value.get(key), low, high) is not None:
            motion[key] = _number(value[key], low, high)
    if value.get("easing") in ("linear", "smooth"):
        motion["easing"] = value["easing"]
    motion.update(_motion_window(value))
    return motion


def _motion_window(value: dict[str, Any]) -> dict[str, float]:
    """``start`` and/or ``end`` of a move, in scene seconds: either alone is fine, both must come in order."""
    start, end = _number(value.get("start"), 0, 600), _number(value.get("end"), 0, 600)
    if start is not None and end is not None and start >= end:
        return {}
    return {key: item for key, item in (("start", start), ("end", end)) if item is not None}


def _object_entry(entry: Any) -> dict[str, Any] | None:
    """A non-speaking object of the shot: a model (with its clip) or an image, on a template object or added."""
    if not isinstance(entry, dict) or not _valid_id(entry.get("objectId")):
        return None
    media = entry.get("media") or "model3d"
    if media not in OBJECT_MEDIA:
        return None
    result: dict[str, Any] = {"objectId": entry["objectId"], "media": media}
    if _file(entry.get("file")):
        result["file"] = entry["file"]
    if entry.get("add") is True:
        if "file" not in result:
            return None
        result["add"] = True
    if media == "model3d":
        result.update(_clip_fields(entry))
    result.update(_slot_fields(entry, media))
    checks = {"position": _vec3, "motion": _motion, "rotationY": lambda value: _number(value, -20, 20),
              "rotationX": lambda value: _number(value, -20, 20), "rotationZ": lambda value: _number(value, -20, 20),
              "scale": lambda value: _number(value, 0.01, 100)}
    result.update({key: checked for key, check in checks.items() if (checked := check(entry.get(key))) is not None})
    if isinstance(entry.get("grounded"), bool):
        result["grounded"] = entry["grounded"]
    for key in ("setItem", "imageLook", "billboard"):
        if key in entry:
            result[key] = entry[key]
    if isinstance(result.get("setItem"), dict) and "scale" in result:
        result["setItem"] = {**result["setItem"], "heightM": result["scale"] * (2 if media == "image" else 1.7)}
    return result if len(result) > 2 else None


SLOT_FIELDS = ("clips", "hold", "appearance")


def _slot_field_check(key: str, entry: dict[str, Any], media: str) -> Callable[[Any], Any]:
    """The check of a clip sequence (clips by name or {index, name}), a hand hold or an appearance."""
    from services import world3d_slot_fields as fields
    if key == "hold":
        return lambda value: fields.hold(value, entry["objectId"])
    if key == "appearance":
        return fields.appearance
    if media != "model3d":
        raise ValueError("clips plays on a 3D model (media model3d)")
    return lambda value: fields.clip_cues(value, named=True)


def _slot_fields(entry: dict[str, Any], media: str) -> dict[str, Any]:
    """The well-formed ``clips``, ``hold`` and ``appearance`` of an object; ``scene3d_problems`` names the others."""
    kept: dict[str, Any] = {}
    for key in SLOT_FIELDS:
        try:
            if entry.get(key) is not None:
                kept[key] = _slot_field_check(key, entry, media)(entry[key])
        except ValueError:
            continue
    return kept


def scene3d_problems(value: Any, root: str | None = None) -> list[str]:
    """What a shot's ``scene3d.objects`` asks that cannot be drawn, for ``series.episode.from_script``: a malformed clip
    sequence, hold or appearance, a hold on itself or on an image, and (with the workspace ``root``) a missing model file
    or a clip name the model does not have. A carrier from the template or the cast is checked at render."""
    raw = value.get("objects") if isinstance(value, dict) and isinstance(value.get("objects"), list) else []
    entries = [entry for entry in raw if isinstance(entry, dict) and _valid_id(entry.get("objectId"))]
    images = {entry["objectId"] for entry in entries if entry.get("media") == "image"}
    problems = [f"scene3d object {entry['objectId']}: {problem}" for entry in entries for problem in _entry_problems(entry, images, root)]
    if isinstance(value, dict) and "backdrop" in value:
        from services.series_plate_checks import backdrop_problem
        found = backdrop_problem(value.get("backdrop"))
        if found:
            problems.append(found)
    return problems


def _entry_problems(entry: dict[str, Any], images: set[str], root: str | None) -> list[str]:
    problems: list[str] = []
    if entry.get("clip") is not None:
        if entry.get("media") == "image":
            problems.append("clip plays on a 3D model (media model3d)")
        elif _clip(entry["clip"]) is None:
            problems.append("clip must be a name or {index, name}")
    for key in SLOT_FIELDS:
        try:
            if entry.get(key) is not None:
                _slot_field_check(key, entry, entry.get("media") or "model3d")(entry[key])
        except ValueError as error:
            problems.append(str(error))
    carrier = entry["hold"].get("carrier") if isinstance(entry.get("hold"), dict) else None
    if carrier in images:
        problems.append(f"hold.carrier {carrier} is an image cutout; only a 3D model has hands")
    return problems + _model_problems(root, entry)


def _model_problems(root: str | None, entry: dict[str, Any]) -> list[str]:
    """A model file that is not in the workspace, or clip names (``clip`` and the cues of ``clips``) it lacks."""
    normalized = _object_entry(entry)
    if not root or not normalized or not normalized.get("file"):
        return []
    base = Path(root).resolve()
    path = (base / normalized["file"]).resolve()
    if not path.is_relative_to(base) or not path.is_file():
        return [f"file {normalized['file']} is not in the workspace"]
    resolve = _clip_resolver(root, normalized, lambda _code, message, _status: ValueError(message.split(": ", 1)[-1]))
    problems = []
    for clip in [normalized.get("clip"), *[cue["clip"] for cue in normalized.get("clips") or []]]:
        try:
            if clip is not None:
                resolve(clip)
        except ValueError as error:
            problems.append(str(error))
    return list(dict.fromkeys(problems))


def _clip_fields(entry: dict[str, Any]) -> dict[str, Any]:
    fields: dict[str, Any] = {"clip": _clip(entry.get("clip"))} if _clip(entry.get("clip")) is not None else {}
    playback = entry.get("clipPlayback") if isinstance(entry.get("clipPlayback"), dict) else {}
    kept = {key: number for key, low, high in (("speed", 0.05, 8), ("start", 0, 600))
            if (number := _number(playback.get(key), low, high)) is not None}
    if isinstance(playback.get("loop"), bool):
        kept["loop"] = playback["loop"]
    return {**fields, **({"clipPlayback": kept} if kept else {})}


def _model_clip_names(root: str | None, entry: dict[str, Any]) -> list[str]:
    if not (root and entry.get("file")):
        return []
    base = Path(root).resolve()
    path = (base / entry["file"]).resolve()
    return glb_clip_names(path) if path.is_relative_to(base) and path.is_file() else []


def _clip_resolver(root: str | None, entry: dict[str, Any], error: Callable[..., Exception]) -> Callable[[Any], dict[str, Any]]:
    """A clip named by its name gets its index from the GLB, so a re-exported model does not silently play another clip.
    The model is read once, for the first clip given by name."""
    names: list[str] | None = None

    def resolve(clip: Any) -> dict[str, Any]:
        nonlocal names
        # An editor can open an offline scene by index. The script check separately reports missing files.
        if isinstance(clip, dict) and not (root and entry.get("file") and (Path(root) / entry["file"]).is_file()):
            return clip
        if names is None:
            names = _model_clip_names(root, entry)
        if isinstance(clip, dict):
            index = clip["index"]
            if index >= len(names) or names[index] != clip["name"]:
                raise error("unknown_clip", f"{entry['objectId']}: clip {index} is not {clip['name']!r} in "
                            f"{entry['file']} (clips: {', '.join(names) or 'none'})", 400)
            return clip
        if clip not in names:
            where = entry.get("file") or "its model (give the object its file, or the clip as {index, name})"
            raise error("unknown_clip", f"{entry['objectId']}: no clip {clip!r} in {where} (clips: {', '.join(names) or 'none'})", 400)
        if names.count(clip) > 1:
            raise error("ambiguous_clip", f"{entry['objectId']}: multiple clips named {clip!r}, give {{index, name}}", 400)
        return {"index": names.index(clip), "name": clip}
    return resolve


def _object_binding(workspace: str, root: str | None, entry: dict[str, Any], error: Callable[..., Exception]) -> dict[str, Any]:
    binding: dict[str, Any] = {"object_id": entry["objectId"], "media": entry["media"], **({"add": True} if entry.get("add") else {})}
    if entry.get("file"):
        binding["source_url"] = f"/api/v1/file/{quote(entry['file'])}?workspace={quote(workspace)}"
    resolve = _clip_resolver(root, entry, error)
    if "clip" in entry:
        binding["clip"] = resolve(entry["clip"])
    if "clips" in entry:
        binding["clips"] = [{**cue, "clip": resolve(cue["clip"])} for cue in entry["clips"]]
    for key in ("setItem", "imageLook", "billboard", "clipPlayback", "position", "rotationX", "rotationY", "rotationZ", "scale", "motion", "grounded", "hold", "appearance"):
        if key in entry:
            binding[key] = entry[key]
    return binding


def _talking(config: dict[str, Any], lines: list[dict[str, Any]], series_characters: dict[str, str]) -> set[str]:
    """The cast objects that speak in the shot, with a bound model face or as cutouts."""
    speakers = {line["characterId"] for line in lines}
    return {entry["objectId"] for entry in config.get("cast") or []
            if entry["characterId"] in speakers and series_characters.get(entry["characterId"])}


def _shot_media(config: dict[str, Any], document: Any) -> tuple[dict[str, str], bool]:
    """What each object of the shot is (model3d, image...) and whether the template's own objects are known."""
    slots = document.get("slots") if isinstance(document, dict) else None
    known = isinstance(slots, list)
    media = {slot.get("id"): slot.get("media") or "model3d" for slot in slots if isinstance(slot, dict)} if known else {}
    media.update({entry["objectId"]: entry["media"] for entry in config.get("objects") or []})
    return media, known


def _check_carriers(config: dict[str, Any], scene: dict, talking: set[str], error: Callable[..., Exception]) -> None:
    """A speaking actor can still carry props if the scene keeps its prepared model."""
    media, known = _shot_media(config, scene.get("document"))
    cutouts = talking.difference(entry["objectId"] for entry in config.get("cast") or []
                                 if entry["objectId"] in talking and bound_face(scene, entry) is not None)
    for entry in (item for item in config.get("objects") or [] if "hold" in item):
        carrier = entry["hold"]["carrier"]
        if carrier in cutouts:
            raise error("carrier_is_cutout", f"{entry['objectId']}: {carrier} uses a talking cutout, which has no hands. "
                        "Choose a 3D model or bind its face with world3d.scene.face first.", 400)
        if media.get(carrier, None if known else "model3d") != "model3d":
            models = sorted(str(key) for key, kind in media.items() if kind == "model3d" and key not in {*cutouts, entry["objectId"]})
            raise error("unknown_carrier", f"{entry['objectId']}: hold.carrier {carrier!r} is not a 3D model object of the shot "
                        f"(models: {', '.join(models) or 'none'})", 400)


def _voice_over(workspace: str, lines: list[dict[str, Any]], config: dict[str, Any]) -> dict[str, Any]:
    """Lines of characters with no object in the cast are heard over the shot (a narrator, a voice on the radio)."""
    cast = {entry["characterId"] for entry in config.get("cast") or []}
    heard = [{"start": line["start"], "audio": f"/api/v1/file/{quote(line['filename'])}?workspace={quote(workspace)}"}
             for line in lines if line["characterId"] not in cast]
    return {"voiceOver": heard} if heard else {}


def _shot_effects(screen_fx: list[dict[str, Any]] | None) -> list[dict[str, Any]]:
    """The shot's screen effects under ``shot-`` ids, which the scene patch replaces on every render. A beam's ``from``
    in the frame is kept; one on a cast member's pose is dropped (a 3D shot has no cutout to follow), so that beam is
    drawn across its x/y as one without ``from``."""
    effects = []
    for cue in screen_fx or []:
        origin = cue.get("from") if isinstance(cue.get("from"), dict) else {}
        effect = {**{key: value for key, value in cue.items() if key != "from"}, "id": f"shot-{cue['id']}"}
        if "cast" not in origin and isinstance(origin.get("point"), list):
            effect["from"] = {"x": origin["point"][0], "y": origin["point"][1]}
        effects.append(effect)
    return effects


shot_effects = _shot_effects


def _setup(workspace: str, root: str | None, config: dict[str, Any], sound: list[dict[str, Any]],
           error: Callable[..., Exception], effects: list[dict[str, Any]]) -> dict[str, Any]:
    """What the length patch also sets: retiming, the look, the scene's sound, the screen effects and the objects."""
    setup: dict[str, Any] = {"retime": True} if config.get("retime", True) else {}
    setup.update({key: config[key] for key in ("renderLook", "toon") if key in config})
    from services.world3d_stage_documents import stage_camera
    if config.get("roomBox"):
        from services.series_room_box import box_camera, refresh_box_room
        config = refresh_box_room(config, root)
        setup["camera"] = box_camera(config["roomBox"], config.get("camera"))
        if config["roomBox"].get("plate"):
            setup["look"] = {"toneMapping": "none", "exposure": 0}   # the plate carries its own light: no grade may repaint it
    elif stage_camera(config):
        setup["camera"] = stage_camera(config)
    if effects:
        setup["screenFx"] = effects
    if sound:
        setup["soundtrack"] = sound
    from services.series_sets import room_cast_bindings
    from services.series_room_box import box_cast_bindings
    placed = box_cast_bindings(config) if config.get("roomBox") else room_cast_bindings(config)
    objects = [*placed, *[_object_binding(workspace, root, entry, error) for entry in config.get("objects") or []]]
    if objects:
        setup["bindings"] = objects
    return setup


def wants_render(shot: dict[str, Any]) -> bool:
    """A shot the server render makes: every 2D shot, and 3D shots that say their scene."""
    method = shot.get("productionMethod")
    return method == "animation_2d" or (method == "animation_3d" and normalize_scene3d(shot.get("scene3d")) is not None)


def _ok(result: dict, label: str, error: Callable[..., Exception]) -> dict:
    if not isinstance(result, dict) or result.get("_is_error"):
        detail = (result or {}).get("error") if isinstance(result, dict) else None
        raise error("tool_failed", f"{label}: {(detail or {}).get('message') if isinstance(detail, dict) else result}"[:400], 502)
    return result.get("result") if isinstance(result.get("result"), dict) else result


def _template(call: Callable, workspace: str, config: dict[str, Any], error: Callable[..., Exception]) -> str:
    """Each saved scene revision gets an immutable personal template, safe to replay after another edit."""
    if "template" in config:
        return config["template"]
    document = _ok(call("scenes.document.get", {"version": 1, "input": {"workspace": workspace, "file": config["scene"]}}), "read 3D scene", error)
    stem = config["scene"][: -len(".scene.json")]
    template_id = f"user-{hashlib.sha1(stem.encode()).hexdigest()[:12]}-{document_digest(document['document'])}"
    _ok(call("world3d.templates.user.put", {"version": 1, "intent_id": f"tpl-{template_id}", "input": {
        "workspace": workspace, "id": template_id, "title": stem[:80], "document": document["document"]}}), "register 3D scene", error)
    return template_id


def _direct(call: Callable, workspace: str, stem: str, scene_id: str, revision: int, bindings: list[dict[str, Any]],
            error: Callable[..., Exception]) -> int:
    """The sheets, heading and walk of the cast members that turn to the camera (``series_directional``), after their voices; the new revision."""
    if not bindings:
        return revision
    return _ok(call("world3d.scene.patch", {"version": 1, "intent_id": f"{stem}-directional-{revision}", "input": {
        "workspace": workspace, "scene_id": scene_id, "base_revision": revision, "bindings": bindings}}), "set the directions of the cast", error)["scene"]["revision"]


def bound_face(scene: dict, entry: dict) -> dict | None:
    """Keep a prepared character's body. Markers and directional sprites still use cutouts."""
    from services.series_directional import uses_direction

    object_id = entry["objectId"]
    if uses_direction(entry) or any(row.get("id") == object_id for row in scene.get("pending") or []):
        return None
    slots = (scene.get("document") or {}).get("slots") or []
    slot = next((row for row in slots if row.get("id") == object_id), {})
    face = slot.get("faceDecal")
    if slot.get("media") != "model3d" or not slot.get("sourceUrl") or not isinstance(face, dict):
        return None
    return face


def _talk(call: Callable, workspace: str, stem: str, scene: dict, revision: int, entry: dict[str, str], kit_id: str,
          spoken: list[dict[str, Any]], error: Callable[..., Exception], kit_revision: int | None = None) -> int:
    """One cast object speaks its lines as its Character Kit; returns the new scene revision."""
    payload = [{"start": line["start"], "cues": line.get("cues") or [], "audio": f"/api/v1/file/{quote(line['filename'])}?workspace={quote(workspace)}"}
               for line in spoken]
    scene_id = scene["sceneId"]
    face = bound_face(scene, entry)
    if face is not None and face.get("kitId") != kit_id:
        raise error("speaker_face_mismatch", f"{entry['objectId']}: the model's face does not match Character Kit {kit_id}. "
                    "Bind the cast member's face with world3d.scene.face or choose the matching kit.", 400)
    if face is None:
        from services.series_room_box import cutout_scale
        revision = _ok(call("world3d.scene.patch", {"version": 1, "intent_id": f"{stem}-image-{entry['objectId']}", "input": {
            "workspace": workspace, "scene_id": scene_id, "base_revision": revision,
            "bindings": [{"object_id": entry["objectId"], "media": "image", **cutout_scale(entry)}]}}), f"prepare {entry['objectId']}", error)["scene"]["revision"]
    talked = _ok(call("world3d.scene.talk", {"version": 1, "intent_id": f"{stem}-talk-{entry['objectId']}", "input": {
        "workspace": workspace, "scene_id": scene_id, "base_revision": revision, "object_id": entry["objectId"], "kit_id": kit_id,
        **({"kit_revision": kit_revision} if kit_revision is not None else {}),
        "pose": entry.get("poseId") or (face or {}).get("pose") or "base", "lines": payload}}), f"make {entry['characterId']} talk", error)
    return talked["scene"]["revision"]


def scene_sound(workspace: str, tracks: list[dict[str, Any]] | None) -> list[dict[str, Any]]:
    """A shot's ambience, stinger and music (``series_shot_plan.sound_tracks``) as the scene's own ``scene-*`` tracks."""
    return [{"id": f"scene-{track['id']}", "audio": f"/api/v1/file/{quote(str(track['filename']))}?workspace={quote(workspace)}",
             "start": round(float(track.get("startTime") or 0), 3), "gain": round(max(0.0, min(1.0, float(track.get("volume", 1)))), 3)}
            for track in tracks or []]


def open_shot_scene(call: Callable, workspace: str, stem: str, shot: dict[str, Any], duration: float, error: Callable[..., Exception], *,
                    root: str | None = None, sound: list[dict[str, Any]] | None = None, effects: list[dict[str, Any]] | None = None,
                    lines: list[dict[str, Any]] | None = None, talking: set[str] | None = None,
                    template_id: str | None = None, plate: str | None = None) -> dict[str, Any]:
    """The shot's scene before anyone talks: its template (or saved scene) instantiated, with the shot's length, look,
    sound, screen effects, objects and voice-over. Returns the working scene (``sceneId``, ``revision``, ``document``);
    ``stem`` names the intents, so the same request replays."""
    config = normalize_scene3d(shot.get("scene3d")) or {}
    if template_id is None:
        template_id = _template(call, workspace, config, error)
        source = scene_source_digest(config, root)
        identity = hashlib.sha1(repr((template_id, source)).encode()).hexdigest()[:10]
        stem = f"{stem}-{identity}"
    scene = _ok(call("world3d.scene.instantiate", {"version": 1, "intent_id": f"{stem}-new", "input": {
        "workspace": workspace, "template_id": template_id}}), "instantiate 3D scene", error)["scene"]
    _check_carriers(config, scene, talking or set(), error)
    setup = _setup(workspace, root, config, sound or [], error, effects or [])
    from services.series_plate_checks import backdrop_bindings
    added = backdrop_bindings(scene.get("document"), plate)
    added.extend(spare_cast_bindings(config, scene.get("document")))
    if added:
        setup["bindings"] = [*added, *(setup.get("bindings") or [])]
    return _ok(call("world3d.scene.patch", {"version": 1, "intent_id": f"{stem}-length", "input": {
        "workspace": workspace, "scene_id": scene["sceneId"], "base_revision": scene["revision"], "duration": round(duration, 3),
        **setup, **_voice_over(workspace, lines or [], config), **_held(shot, scene.get("document"))}}),
        "set 3D length", error)["scene"]


def _held(shot: dict[str, Any], document: Any) -> dict[str, Any]:
    """The shot's stop-motion (``layout2d.motionStep``, ``stopMotionJitter``), saved in the scene so its file keeps it.
    One the source scene has and the shot does not is removed (0). A shot and a scene without any send nothing, so
    their patch stays the one earlier renders asked for."""
    held = read_fields(shot)
    stale = [key for key in STOP_MOTION_KEYS if key not in held and isinstance(document, dict) and document.get(key)]
    return {**held, **dict.fromkeys(stale, 0)}


def build_scene(call: Callable, workspace: str, job_id: str, shot: dict[str, Any], lines: list[dict[str, Any]], duration: float,
                kits: dict[str, Any], series_characters: dict[str, str], error: Callable[..., Exception],
                tracks: list[dict[str, Any]] | None = None, root: str | None = None,
                screen_fx: list[dict[str, Any]] | None = None, plate: str | None = None,
                speech: dict[str, list[list[float]]] | None = None) -> dict[str, Any]:
    """Instantiate, set the length, sound and objects, make every cast object talk and publish; returns the published scene.

    ``tracks`` are the shot's ambience, stinger and music (``series_shot_plan.sound_tracks``); they join the scene
    soundtrack, where the page ducks them under the dialogue like it does in a 2D shot. ``root`` is the workspace
    folder, where a clip named by name is looked up in its model. ``screen_fx`` are the shot's timed screen effects
    (``series_shot_extras.fx_cues``), drawn over the 3D frame like over a 2D one. ``speech`` is when each character speaks
    (``series_directional.speech_windows``): a figure that turns and walks stands still and shows its talking pose meanwhile.
    """
    config = normalize_scene3d(shot.get("scene3d")) or {}
    from services.series_directional import directional_bindings
    directed = directional_bindings(config, kits, series_characters, speech or {}, workspace)
    from services.character_kit_library import kit_revision
    revisions = {kid: kit_revision(kits[kid]) for entry in config.get("cast") or []
                 if (kid := series_characters.get(entry["characterId"])) in kits}
    sound = scene_sound(workspace, tracks)
    # Intents carry a digest of what was asked: a resumed job replays them, a changed take gets new ones.
    effects = _shot_effects(screen_fx)
    template_id = _template(call, workspace, config, error)
    source = scene_source_digest(config, root)
    audio = audio_content(root, (line["filename"] for line in [*lines, *(tracks or [])]))
    held = read_fields(shot)
    talking = _talking(config, lines, series_characters)
    asked = (config, template_id, source, round(duration, 3), lines, audio, sound, effects, *[extra for extra in (plate, directed, revisions) if extra])
    if talking:
        asked += ("speaker-face-v1",)  # A resumed pre-fix job may have already replaced a model.
    digest = hashlib.sha1(repr((*asked, tuple(sorted(held.items()))) if held else asked).encode()).hexdigest()[:10]
    stem = f"{job_id}-{shot['id']}-{digest}"
    scene = open_shot_scene(call, workspace, stem, shot, duration, error, root=root, sound=sound, effects=effects, lines=lines,
                            talking=talking, template_id=template_id, plate=plate)
    from services.series_sets import bind_silent_cast
    scene = bind_silent_cast(call, workspace, stem, scene, config, lines, kits, series_characters)
    scene_id, revision = scene["sceneId"], scene["revision"]
    for entry in config.get("cast") or []:
        spoken = [line for line in lines if line["characterId"] == entry["characterId"]]
        kit_id = series_characters.get(entry["characterId"])
        if spoken and kit_id:
            revision = _talk(call, workspace, stem, scene, revision, entry, kit_id, spoken, error, revisions.get(kit_id))
    revision = _direct(call, workspace, stem, scene_id, revision, directed, error)
    published = _ok(call("world3d.scene.publish", {"version": 1, "intent_id": f"{stem}-publish-{revision}", "input": {
        "workspace": workspace, "scene_id": scene_id}}), "publish 3D scene", error)["scene"]
    return {**published, "renderDigest": digest}


def series_frame_document(series: dict[str, Any], document: dict[str, Any]) -> dict[str, Any]:
    """A Series 3D export uses the episode frame, so the cut does not conform the clip.

    Templates are often 1280x720 at 30 fps. The episode is 1920x1080, or 1080x1920 when
    ``provider.videoSettings.orientation`` is portrait, at 24 fps (``series_shot_plan.frame_size``).
    """
    from services.series_shot_plan import FPS, frame_size
    width, height = frame_size(series if isinstance(series, dict) else {})
    return {**(document or {}), "width": width, "height": height, "fps": FPS}
