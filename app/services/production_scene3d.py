"""Compile native Video 3D shots and export them through recoverable MCP.

The runner consumes their MP4s as clips. An export failure stops production;
it never substitutes a still or an H3 take for a 3D shot.
"""
from __future__ import annotations

import hashlib
import json
import math
import shutil
import subprocess
import time
from pathlib import Path
from urllib.parse import quote, unquote, urlparse, parse_qs

from services.production_scene_retry import receipt_action, _artifact_name
from services import production_rooms as rooms
from services.room_box import check_box
from services.world3d_grades import GRADE_NAMES
from services.world3d_look import check_document_look
from services.world3d_modifiers import GROUND_STYLES, LENS_NAMES, LIGHT_NAMES, check_camera_template
from services.world3d_stage_documents import resolve_production_stage

ROOT = Path(__file__).resolve().parents[2]
EXPORT = "scenes.world3d.export"
RECEIPT = "scenes.world3d.export.receipt"
CONFIG_KEYS = {"template", "document", "subject", "slots", "clip", "motion", "position", "scale", "rotationX", "rotationY", "rotationZ", "grounded",
               "camera", "atmos", "environment", "light", "dressing", "pixelWorld", "renderLook", "toon", "rhythm", "width", "height",
               "fps", "playbackSpeed", "cast", "background", "floor", "world", "frame", "roomCamera", "grade", "lens", "camera_template", "scroll"}
CAST_FIELDS = {"source", "clip", "clips", "motion", "position", "scale", "rotationX", "rotationY", "rotationZ", "grounded", "rhythm", "appearance", "add",
               "sources", "formation", "spacing", "imageLook", "setItem", "billboard", "inPlace"}
GROUP_FIELDS = {"sources", "formation", "spacing", "position", "rotationY"}
FRAMES = {"close": 0.6, "medium": 0.8, "wide": 1.35, "far": 1.8}     # the camera's distance to the subject, as a share of the template's
LIGHTS = LIGHT_NAMES     # app/shared/world3d_modifiers.json, the table the compiler and world3d.scene.patch read
FORMATIONS = ("line", "arc", "wedge", "circle", "scatter")
CAST_MEMBERS = 16
# Bump when the World3D renderer changes what a compiled document looks like (camera, light, staging): every 3D clip
# of a production is then exported again on its next run instead of reusing the stale file. 4: runners in place and
# the near layer kept off the cast. 5: the head a skin moves, not a former skeleton's loose head. 6: honest technique
# effects and three-shot cards, a picture in a model's place compiled as a grounded cutout, a head framed under the
# rig's crown mark, and the close pack cards re-aimed so the eyes end near the upper third. 9: set layers settle only
# under pieces standing just above the floor, bridging gaps and sloping at their ends, in the ground style's grain.
RENDER_RECIPE = 9
SURFACES = ("cutout", "environment", "wall", "floor")
# A ground style (grass, meadow, sand...) is a floor the scene draws itself; on a set it replaces the set's ground slab.
FLOOR_STYLES = ("backdrop", "none", "tiles", "mirror", "road", *GROUND_STYLES)
BACKGROUND_FIELDS = {"source", "surface", "houses", "ground", "layout", "layers", "key", "splat", "floorY", "scale"}
LAYER_DEPTHS = ("mid", "near")
MODEL_HEIGHT = 1.7      # the scene scales a model to this height times its scale


def validate_scene3d_shot(shot):
    config = resolve_production_stage(shot.get("scene3d"))
    if not isinstance(config, dict) or set(config) - CONFIG_KEYS:
        raise ValueError("scene3d needs a native template or document and supported overrides")
    if ("template" in config) == ("document" in config):
        raise ValueError("scene3d needs exactly one of template or document")
    if "template" in config and (not isinstance(config["template"], str) or not config["template"].strip()):
        raise ValueError("scene3d.template must be a native template id")
    if "document" in config and not isinstance(config["document"], dict):
        raise ValueError("scene3d.document must be an object")
    if "world" in config and (not isinstance(config["world"], str) or not config["world"].strip()):
        raise ValueError("scene3d.world is the id of the template whose place the shot plays in")
    _check_looks(config)
    _check_cast(config.get("cast"), CAST_MEMBERS if rooms.has_room(config) else 8)
    _check_background(config)
    _check_composition(config)
    if "template" in config and not (config.get("subject") or config.get("slots") or config.get("cast") or rooms.has_room(config) or _has_box(config)):
        raise ValueError("A template shot needs a subject GLB, a cast or explicit slots")
    if shot.get("sing"):
        raise ValueError("scene3d does not promise H3 lip-sync; use rigid object motion or authored GLB clips")


def _check_looks(config):
    """renderLook and toon, as overrides or inside a full document."""
    for looks in (config, config.get("document") or {}):
        try:
            check_document_look(looks)
        except ValueError as error:
            raise ValueError(f"scene3d: {error}") from error


def _source(value):
    return isinstance(value, str) and 0 < len(value) <= 2000


def _check_cast(cast, limit=8):
    """cast maps a template role (subject_1, subject_2, background...) or an object id to a model or picture, or a
    group of models (sources) placed in a formation."""
    if cast is None:
        return
    if not isinstance(cast, dict) or not 0 < len(cast) <= limit:
        raise ValueError(f"scene3d.cast maps 1-{limit} template roles or object ids to a GLB or picture")
    members = 0
    for key, value in cast.items():
        entry = value if isinstance(value, dict) else {"source": value}
        if not (isinstance(key, str) and 0 < len(key) <= 64) or set(entry) - CAST_FIELDS:
            raise ValueError(f"scene3d.cast.{key}: give a source (GLB or picture URL, workspace file or stills name) "
                             f"and only {', '.join(sorted(CAST_FIELDS - {'source'}))}")
        members += _check_group(key, entry) if "sources" in entry else _check_member(key, entry)
    if members > CAST_MEMBERS:
        raise ValueError(f"scene3d.cast: at most {CAST_MEMBERS} models and pictures in a shot, groups counted by member")


def _check_member(key, entry):
    if not _source(entry.get("source")):
        raise ValueError(f"scene3d.cast.{key}: give a source (GLB or picture URL, workspace file or stills name)")
    return 1


def _check_group(key, entry):
    """A group: 2-8 sources spread in a formation around a position, every member an added model."""
    sources = entry["sources"]
    if "source" in entry or not isinstance(sources, list) or not 2 <= len(sources) <= 8 or not all(_source(item) for item in sources):
        raise ValueError(f"scene3d.cast.{key}: a group lists 2-8 sources instead of a source")
    if entry.get("formation", "arc") not in FORMATIONS:
        raise ValueError(f"scene3d.cast.{key}.formation is one of {', '.join(FORMATIONS)}")
    if "spacing" in entry and not _measure(entry["spacing"], 0.3, 10):
        raise ValueError(f"scene3d.cast.{key}.spacing is metres between members, 0.3-10")
    return len(sources)


def _check_composition(config):
    """frame moves the template's camera nearer or farther; light, grade and lens may be named presets; camera_template
    is a camera card whose camera this shot takes."""
    frame = config.get("frame")
    if frame is not None and frame not in FRAMES and not _measure(frame, 0.25, 4):
        raise ValueError(f"scene3d.frame is {', '.join(FRAMES)} or the camera distance as a share of the template's (0.25-4)")
    light = config.get("light")
    if isinstance(light, str) and light not in LIGHTS:
        raise ValueError(f"scene3d.light is a light object or one of {', '.join(LIGHTS)}")
    for key, names, what in (("grade", GRADE_NAMES, "a colour grade"), ("lens", LENS_NAMES, "a full-frame lens")):
        if key in config and config[key] not in names:
            raise ValueError(f"scene3d.{key} is {what}: one of {', '.join(names)}")
    if "camera_template" in config:
        if not isinstance(config["camera_template"], str) or not config["camera_template"].strip():
            raise ValueError("scene3d.camera_template is the id of the camera card whose camera and framing the shot takes")
        check_camera_template(config["camera_template"])
    scroll = config.get("scroll")
    if scroll is not None and (isinstance(scroll, bool) or not isinstance(scroll, (int, float)) or not -10 <= scroll <= 10):
        raise ValueError("scene3d.scroll is the speed, in metres per second, at which a parallax set slides past a running cast (-10..10)")


def _has_box(config):
    background = config.get("background")
    return isinstance(background, dict) and "roomBox" in background


def _check_room_box_background(entry):
    """A box room is ``{roomBox: spec}`` plus the built GLB's ``file``. It is not a mold ``room``."""
    if set(entry) - {"roomBox", "file"}:
        raise ValueError("scene3d.background for a box room is {roomBox} and, once built, its file")
    spec = entry.get("roomBox")
    if not isinstance(spec, dict):
        raise ValueError("scene3d.background.roomBox is the box room spec")
    if entry.get("file") is not None and not _source(entry.get("file")):
        raise ValueError("scene3d.background.file is the room's GLB")
    why = check_box("background", spec if spec.get("kind") == "room" else {**spec, "kind": "room"})
    if why:
        raise ValueError(why.replace("sets.background: ", "scene3d.background.roomBox: ", 1))


def _check_background(config):
    if "background" in config and not rooms.check_background(config):
        entry = config["background"] if isinstance(config["background"], dict) else {"source": config["background"]}
        if isinstance(entry, dict) and "roomBox" in entry:
            _check_room_box_background(entry)
        elif isinstance(entry, dict) and "splat" in entry:
            from services.production_splat import check_background
            if entry.get("splat") is not True:
                raise ValueError("scene3d.background for a splat is {source, splat: true, floorY?, scale?}")
            check_background(entry)
        elif set(entry) - BACKGROUND_FIELDS or not _source(entry.get("source")) or entry.get("surface", "cutout") not in SURFACES:
            raise ValueError("scene3d.background is a picture (URL, workspace file, stills name or set) or "
                             "{source, surface: cutout|environment|wall|floor}")
        if "layers" in entry or "key" in entry:
            _check_parallax(entry)
        elif "houses" in entry or "ground" in entry:
            _check_diorama(entry)
        if entry.get("layout", "plaza") not in ("plaza", "open"):
            raise ValueError("scene3d.background.layout is plaza or open")
    if config.get("floor", "backdrop") not in FLOOR_STYLES:
        raise ValueError(f"scene3d.floor must be one of {', '.join(FLOOR_STYLES)}")


def _measure(value, low, high):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and low <= value <= high


def _check_diorama(entry):
    """A diorama set spelled out: the sky picture as source, house GLBs with their size in metres, a ground slab GLB."""
    houses, ground = entry.get("houses"), entry.get("ground")
    if not isinstance(houses, list) or not 0 < len(houses) <= 16 or not all(
            isinstance(house, dict) and set(house) == {"source", "width", "height"} and _source(house["source"])
            and _measure(house["width"], 0.5, 60) and _measure(house["height"], 0.5, 60) for house in houses):
        raise ValueError("scene3d.background.houses lists 1-16 {source, width, height} house models (metres)")
    styled = isinstance(ground, dict) and set(ground) == {"style"} and ground["style"] in GROUND_STYLES
    if ground is not None and not styled and not (isinstance(ground, dict) and set(ground) == {"source", "height", "size"}
                                                  and _source(ground["source"]) and _measure(ground["height"], 0.01, 5)
                                                  and _measure(ground["size"], 4, 1000)):
        raise ValueError("scene3d.background.ground is {source, height, size}: a ground slab model and its size in metres, "
                         f"or {{style}}: one of {', '.join(GROUND_STYLES)}")


def _check_parallax(entry):
    """A parallax set spelled out: the far picture as source, cutout layers at depths, the key colour, a ground slab."""
    layers, key = entry.get("layers"), entry.get("key", "#ff00ff")
    if not isinstance(layers, list) or not 0 < len(layers) <= 3 or not all(
            isinstance(layer, dict) and {"source", "depth"} <= set(layer) <= {"source", "depth", "foot"} and _source(layer["source"])
            and layer["depth"] in LAYER_DEPTHS and _measure(layer.get("foot", 0), 0, 0.9) for layer in layers):
        raise ValueError("scene3d.background.layers lists 1-3 {source, depth: mid|near, foot?} painted cutouts")
    if not (isinstance(key, str) and len(key) == 7 and key[0] == "#" and all(ch in "0123456789abcdefABCDEF" for ch in key[1:])):
        raise ValueError("scene3d.background.key is the layers' chroma-key colour, #rrggbb")
    if "houses" in entry:
        raise ValueError("scene3d.background is a diorama or a parallax set, not both")
    if entry.get("ground") is not None:
        _check_diorama({"houses": [{"source": "x", "width": 1, "height": 1}], "ground": entry["ground"]})


def _rig_labels():
    from services.rigging.catalog import ANIMATIONS
    return {item["id"]: item["label"] for item in ANIMATIONS}


def _clip_key(name):
    return "".join(ch for ch in str(name).lower() if ch.isalnum())


# A model whose humanoid rig was refused plays its procedural profile's nearest clip for a humanoid one.
_STILL_CLIPS = {"idle", "breathe", "talk", "nod", "look_around", "shrug", "point", "bow", "sit_down", "kneel_pray", "crouch"}
_DANCE_CLIPS = {"dance_bounce", "dance_side", "dance_arms"}


def _profile_clip(value, names):
    """The clip of a procedural profile that stands in for a humanoid one: dances wobble, stillness hovers or idles,
    anything else bounces; else the model's first clip."""
    wanted = ["wobble", "bounce"] if value in _DANCE_CLIPS else ["hover", "idle"] if value in _STILL_CLIPS else ["bounce", "jump"]
    labels = _rig_labels()
    keys = [_clip_key(name) for name in names]
    for clip in wanted:
        for key in (_clip_key(clip), _clip_key(labels.get(clip, clip))):
            if key in keys:
                return keys.index(key)
    return 0 if names else None


def resolve_media(config, *, stills, root, workspace, models=None, sets=None):
    """The shot's scene3d with every named picture or model as a URL, and clips named by name as {index, name}.

    A name is a production model (``spec.models``) or set (``spec.sets``), a stills entry, else a file in the
    workspace. URLs pass unchanged, so a spec that already gives URLs resolves to itself (and keeps its fingerprint).
    """
    from services.model_animation import glb_clip_names

    model_clips = {}

    def url(value):
        # A stage dressed before this workspace existed still names the library.
        # Copy that GLB once and point the shot at the workspace file.
        if isinstance(value, str) and "/api/v1/library/files/" in value:
            from services.cc0_props import bind_library_url
            bound = bind_library_url(value, Path(root), workspace)
            if bound != value:
                return bound
        if value.startswith(("/api/", "http://", "https://")):
            return value
        if (models or {}).get(value, {}).get("file"):
            return f"/api/v1/file/{quote(models[value]['file'])}?workspace={quote(workspace)}"
        if (sets or {}).get(value, {}).get("url"):
            return sets[value]["url"]
        if value in (stills or {}):
            return stills[value]
        path = (Path(root) / value).resolve()
        if path.is_relative_to(Path(root).resolve()) and path.is_file():
            return f"/api/v1/file/{quote(value)}?workspace={quote(workspace)}"
        raise ValueError(f"scene3d: {value!r} is not a URL, a model, a stills name or a file in the workspace")

    def clip(source, value, key, stand_in=False):
        if not isinstance(value, (str, dict)):
            return value
        address = urlparse(source)
        name = unquote(address.path.removeprefix("/api/v1/file/"))
        names = []
        if source.startswith("/api/v1/file/") and parse_qs(address.query).get("workspace") == [workspace]:
            from services.production_assets.files import workspace_file
            file = workspace_file(root, name)
            if file:
                if file not in model_clips:
                    model_clips[file] = glb_clip_names(file)
                names = model_clips[file]
        elif isinstance(value, dict):
            # The renderer can resolve an explicit pair for a remote model.
            return value
        if isinstance(value, dict):
            index = value.get("index")
            if type(index) is not int or not 0 <= index < len(names) or names[index] != value.get("name"):
                raise ValueError(f"scene3d.cast.{key}: clip {value!r} does not match the model (clips: {', '.join(names) or 'none'})")
            return value
        # The rig asks for dance_bounce and bakes "Dance Bounce", or for wobble and bakes its label "Wobble Dance":
        # the rig id, its label or the baked name all name the clip.
        wanted = {_clip_key(value), _clip_key(_rig_labels().get(value, value))}
        found = [index for index, name in enumerate(names) if name == value]
        if not found:
            found = [index for index, name in enumerate(names) if _clip_key(name) in wanted]
        if len(found) > 1:
            raise ValueError(f"scene3d.cast.{key}: multiple clips match {value!r}, give {{index, name}}")
        if not found and stand_in and _profile_clip(value, names) is not None:
            found = [_profile_clip(value, names)]
        if not found:
            raise ValueError(f"scene3d.cast.{key}: no clip {value!r} in its model (clips: {', '.join(names) or 'none'})")
        return {"index": found[0], "name": names[found[0]]}

    def member(key, value):
        entry = value if isinstance(value, dict) else {"source": value}
        height = (models or {}).get(entry["source"], {}).get("height")
        stand_in = bool((models or {}).get(entry["source"], {}).get("rigged_as"))
        source = url(entry["source"])
        entry = {**entry, "source": source}
        # A model made at its real height ("the moto is 1.1 m") keeps it; every model is otherwise 1.7 m tall.
        if height and "scale" not in entry:
            entry["scale"] = round(height / MODEL_HEIGHT, 4)
        if "clip" in entry:
            entry["clip"] = clip(source, entry["clip"], key, stand_in)
        if isinstance(entry.get("clips"), list):
            entry["clips"] = [{**cue, "clip": clip(source, cue.get("clip"), key, stand_in)} if isinstance(cue, dict) else cue
                              for cue in entry["clips"]]
        return entry

    resolved = resolve_production_stage(json.loads(json.dumps(config)))
    if resolved.get("cast"):
        resolved["cast"] = {key: member(key, value) for key, value in spread_groups(resolved["cast"]).items()}
    if _source(resolved.get("subject")):
        resolved["subject"] = url(resolved["subject"])
    if "background" in resolved and not rooms.resolve_background(resolved, sets, workspace):
        entry = resolved["background"] if isinstance(resolved["background"], dict) else {"source": resolved["background"]}
        made = (sets or {}).get(entry.get("source")) if isinstance(entry, dict) else None
        box = _box_background(made)
        if isinstance(entry, dict) and "roomBox" in entry:
            resolved["background"] = entry
        elif box:
            resolved["background"] = box
        else:
            from services.production_splat import background_of
            resolved["background"] = background_of(entry, made, url) or _diorama(entry, made) or {**entry, "source": url(entry["source"])}
    return resolved


def _box_background(made):
    """A built box room named as the background: its spec and the GLB, not a painted plate."""
    if not isinstance(made, dict) or not isinstance(made.get("roomBox"), dict):
        return None
    background = {"roomBox": made["roomBox"]}
    if made.get("url"):
        background["file"] = made["url"]
    return background


def spread_groups(cast):
    """A group entry (sources in a formation) becomes one added member per source, placed around the group's
    position (2.2 m behind the subject unless given) and facing the camera, or the middle for a circle."""
    spread = {}
    for key, value in cast.items():
        entry = value if isinstance(value, dict) else {"source": value}
        if "sources" not in entry:
            spread[key] = value
            continue
        centre = entry.get("position") or [0, 0, -2.2]
        shared = {field: item for field, item in entry.items() if field not in GROUP_FIELDS}
        places = formation_places(entry.get("formation", "arc"), len(entry["sources"]), entry.get("spacing", 1.4))
        for number, (source, (dx, dz, yaw)) in enumerate(zip(entry["sources"], places), 1):
            spread[f"{key}_{number}"] = {**shared, "source": source, "add": True, "rotationY": round(entry.get("rotationY", 0) + yaw, 4),
                                         "position": [round(centre[0] + dx, 3), centre[1], round(centre[2] + dz, 3)]}
    return spread


def formation_places(formation, count, spacing):
    """``(dx, dz, yaw)`` of each member: x across the frame, z toward the camera, yaw a turn to the left."""
    middle = (count - 1) / 2
    if formation == "circle":
        radius = max(spacing * count / (2 * math.pi), spacing * 0.8)
        angles = [math.pi + (index - middle) * 2 * math.pi / (count + 1) for index in range(count)]   # a gap at the camera
        return [(radius * math.sin(angle), radius * math.cos(angle), math.atan2(-math.sin(angle), -math.cos(angle))) for angle in angles]
    if formation == "wedge":
        ranks = [((index + 1) // 2) * (-1 if index % 2 else 1) for index in range(count)]           # the leader in front, then pairs
        return [(rank * spacing * 0.8, -abs(rank) * spacing * 0.6, 0.0) for rank in ranks]
    across = [(index - middle) * spacing for index in range(count)]
    if formation == "arc":
        return [(dx, abs(dx) * 0.45, -0.18 * dx / (middle * spacing or 1)) for dx in across]         # the ends come forward and turn in
    if formation == "scatter":
        return [(dx + spacing * 0.3 * _jitter(index), spacing * 0.5 * _jitter(index + 5), 0.0) for index, dx in enumerate(across)]
    return [(dx, 0.0, 0.0) for dx in across]


def _jitter(index):
    """A fixed pseudo-random offset in -0.5..0.5, so a scatter is the same on every run."""
    return ((index * 7919) % 13) / 12 - 0.5


def _diorama(entry, made):
    """A diorama or parallax set named as the background: its sky becomes the source, its houses or layers and
    its ground come along."""
    made = made or {}
    if made.get("houses"):
        pieces = {"source": made["sky"], "houses": made["houses"]}
    elif made.get("layers"):
        pieces = {"source": made["sky"], "layers": made["layers"], "key": made["key"]}
    else:
        return None
    if made.get("ground"):
        pieces["ground"] = made["ground"]
    return {**pieces, **{key: value for key, value in entry.items() if key in ("layout",)}}


def compile_document(shot, duration):
    validate_scene3d_shot(shot)
    node = shutil.which("node")
    loader = ROOT / "ui/node_modules/tsx/dist/loader.mjs"
    if not node or not loader.is_file():
        raise ValueError("Native Video 3D template compilation requires the app's installed UI dependencies")
    result = subprocess.run(
        [node, "--import", str(loader), str(ROOT / "ui/scripts/production-scene3d.mjs")],
        input=json.dumps({"scene3d": resolve_production_stage(shot["scene3d"]), "duration": duration}),
        capture_output=True, text=True, cwd=ROOT / "ui", timeout=30, check=False,
    )
    if result.returncode:
        # Node prints the error before its stack; the stack alone hides what went wrong.
        error = next((line.strip() for line in result.stderr.splitlines() if "Error:" in line), "")
        raise ValueError(f"scene3d {shot['key']}: native document compilation failed: {error or result.stderr[-500:]}")
    document = json.loads(result.stdout)
    if not isinstance(document, dict) or "slots" not in document:
        raise ValueError("Native compiler did not return a Video 3D document")
    return document


def _export(production, key, document, fingerprint, *, sleep):
    exports = production.state.setdefault("world3d_exports", {})
    record = exports.get(key) or {}
    # Keep an admitted export across a restart; changed documents use a new intent.
    if record.get("fingerprint") != fingerprint:
        record = {"fingerprint": fingerprint, "attempt": 0}
        exports[key] = record
    elif not record.get("intent") and record.get("attempt", 0) >= 2:
        # Two failures stop this run. A later production.run resume has no video, so
        # review is unreliable and will not pass retake; start a new attempt cycle
        # whose intent ids cannot recover the previous failed receipts.
        record.update(attempt=0, cycle=record.get("cycle", 0) + 1, admitted=False)
        exports[key] = record
    while record.get("attempt", 0) < 2 or record.get("intent"):
        if not record.get("intent"):
            attempt = record.get("attempt", 0) + 1
            identity = hashlib.sha256(key.encode()).hexdigest()[:16]
            intent = f"{production.id[:60]}-3d-{identity}-{fingerprint}-{record.get('cycle', 0)}-{attempt}"
            record.update(attempt=attempt, intent=intent, admitted=False)
            production.save()  # Retry an uncertain admission with this exact intent.
        if not record.get("admitted"):
            production.mcp(EXPORT, {"version": 1, "intent_id": record["intent"],
                                   "input": {"workspace": production.ws, "document": document}})
            record["admitted"] = True
            production.save()
        reply = production.mcp(RECEIPT, {"version": 1, "input": {"workspace": production.ws, "intent_id": record["intent"]}})
        action = receipt_action(reply)
        if action == "ready":
            name = _artifact_name(reply)
            record["file"] = name
            production.save()
            return name
        if action == "retry":
            record.pop("intent", None)
            production.save()
            continue
        sleep(4)
    raise ValueError(f"scene3d_export_failed: {key}")


def export_scene3d_clips(production, spec, windows, retake=(), *, compiler=compile_document, sleep=time.sleep):
    # Same cut/fill rules as scenes(); import here to keep the planning module acyclic.
    from services.music_production import ProductionError, segments
    from services.production_shot_review import is_locked

    clips = production.state.setdefault("clips", {})
    segs = segments(windows, production.score(), lambda key: key in clips, spec.get("fill") or [])
    for shot, start, end in segs:
        if shot["kind"] != "scene3d":
            continue
        key, duration = shot["key"], round(end - start, 3)
        if is_locked(production, key):
            if key in retake:
                raise ProductionError("shot_locked", "locked: " + key)
            # Stay on the cut. Skip only when a clip file already exists;
            # a lock before the first export (or after a failed one) must
            # still produce that file or scenes() raises and the run fails.
            if (clips.get(key) or {}).get("file"):
                continue
        revisions = production.state.setdefault("scene3d_revisions", {})
        if key in retake:
            revisions[key] = revisions.get(key, 0) + 1
            # The revision bump already busts the fingerprint. Keep the last good
            # clip until this export lands; a failed retake must not drop it.
            production.state.setdefault("world3d_exports", {}).pop(key, None)
        shot = {**shot, "scene3d": resolve_media(shot["scene3d"], stills=spec.get("stills"), root=production.root,
                                                 workspace=production.ws, models=production.state.get("models"),
                                                 sets=production.state.get("sets"))}
        source = json.dumps({"config": shot["scene3d"], "duration": duration, "revision": revisions.get(key, 0),
                             "recipe": RENDER_RECIPE}, sort_keys=True)
        fingerprint = hashlib.sha256(source.encode()).hexdigest()[:16]
        if clips.get(key, {}).get("fingerprint") == fingerprint and (production.root / clips[key]["file"]).is_file():
            continue
        document = compiler(shot, duration)
        started = time.perf_counter()
        name = _export(production, key, document, fingerprint, sleep=sleep)
        if not name or not (production.root / name).is_file():
            raise ValueError(f"scene3d_export_failed: {key}: published clip is missing")
        clips[key] = {"file": name, "url": f"/api/v1/file/{name}?workspace={production.ws}",
                      "qa": {"verdict": "ok", "method": "native-world3d"}, "fingerprint": fingerprint,
                      "world3d_document": document}
        production.state.setdefault("clip_seconds", {})[key] = round(time.perf_counter() - started, 3)
        production.state.setdefault("clip_takes", {})[key] = int(production.state.get("clip_takes", {}).get(key, 0)) + 1
        production.log(f"scene3d {key}: native World3D clip ready")
        production.save()
