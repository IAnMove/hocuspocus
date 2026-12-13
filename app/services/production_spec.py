"""Shared production.run input contract and validation for previews, execution and resuming a saved spec."""
from __future__ import annotations

import math
from typing import Any

from services.production_assets.models import MODEL_SCHEMA
from services.production_quality import expand_quality
from services.production_scene3d import validate_scene3d_shot
from services.production_shot_plan import plan_shots
from services.production_structure import require_direction
from services.production_style_presets import expand_style_preset
from services.production_video_model import DEFAULT_MODEL as DEFAULT_VIDEO_MODEL, VIDEO_MODELS, check_video

SHOT_KINDS = ("h3", "still", "clip", "screen", "scene3d", "scene2d")


class ProductionError(ValueError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


# ---------------------------------------------------------------- spec
SPEC_SCHEMA: dict[str, Any] = {
    "type": "object", "required": ["title", "song", "style", "shots"], "properties": {
        "title": {"type": "string", "maxLength": 120},
        "song": {"type": "object", "required": ["lyrics", "caption", "duration", "bpm"], "properties": {
            "lyrics": {"type": "string", "maxLength": 20000}, "caption": {"type": "string", "maxLength": 2000},
            "duration": {"type": "number", "minimum": 10, "maximum": 300}, "bpm": {"type": "integer", "minimum": 60, "maximum": 200},
            "key": {"type": "string"}, "seeds": {"type": "array", "items": {"type": "integer"}, "maxItems": 6},
            "model": {"type": "string", "description": "local music model: ace_step_v1_5_xl_sft_lm_4b (default), ace_music_v1_flash, minimax_music3 or yue2; paid MiniMax API music is refused"},
            "file": {"type": "string", "description": "Use an existing workspace song instead of generating"},
            "language": {"type": "string", "description": "sung language (es, en, Spanish, ...). Default: told from the lyrics, else en"}}},
        "style": {"type": "object", "properties": {"image": {"type": "string"}, "video": {"type": "string"},
                                                   "image_model": {"type": "string"}, "image_steps": {"type": "integer"},
                                                   "lyric_template": {"type": "string"}, "lyric_style": {"type": "object"},
                                                   "lyric_look": {"type": "string", "description": "a designed lyric look (app/shared/lyric_looks.json): cinema, storybook, marker-pop, neon, big-word, typewriter, paper-strip, comic-caption, riso-offset, quiet-left, engraved, arcade, wave-chant"},
                                                   "lyric_looks": {"type": "object", "description": "song section (default, intro, verse, pre-chorus, chorus, bridge, outro) -> lyric look, so sections differ"},
                                                   "theme": {"type": "string", "description": "Omarchy colour theme id (app/shared/omarchy_themes.json): screen shots, lyric and footer colours"},
                                                   "content": {"enum": ["screen"], "description": "what auto-planned non-sung shots are: the native desktop (default: a short H3 clip, or stills when given)"},
                                                   "singer": {"type": "boolean", "description": "false: nobody sings on screen (auto-planned shots have no sung H3 shots)"},
                                                   "title_style": {"type": "object"}, "footer": {"type": "string"},
                                                   "footer_style": {"type": "object"}, "finish": {"type": "object"}}},
        "cast": {"type": "array", "items": {"type": "object", "required": ["id", "sheet_prompt"],
                                         "properties": {"image_model": {"type": "string"}, "image_steps": {"type": "integer"},
                                                        "count": {"type": "integer", "minimum": 1, "maximum": 6, "description": "how many distinct subjects this reference stands for (a group image); default 1, or the size of its group"},
                                                        "single_prompt": {"type": "string", "description": "plain one-subject portrait. Default: the sheet prompt plus a full-body view on a neutral background"},
                                                        "group": {"type": "array", "items": {"type": "string"}, "minItems": 2, "maxItems": 4,
                                                                  "description": "ids of other cast entries: one reference image with their portraits side by side (no sheet_prompt needed)"}}}},
        "stills": {"type": "object", "description": "name -> durable media URL"},
        "sets": {"type": "object", "maxProperties": 12,
                 "description": "Painted sets (staging floor, backdrop or none), dioramas, parallax layers, room molds, "
                                "metric rooms (engine ai or procedural) or supplied splat files. A mold skin can use pattern with "
                                "optional color or a window view with speed_mps. Both render without image jobs. "
                                "dry_run lists the pictures and template uses."},
        "models": {"type": "object", "maxProperties": 40, "additionalProperties": MODEL_SCHEMA,
                   "description": "Named scene3d assets. Up to 12 generated meshes and 40 models including supplied GLBs. "
                                  "A dry run shows first-pass counts and which shot uses each asset in procedural_assets."},
        "shots": {"anyOf": [{"type": "string", "const": "auto"}, {"type": "array", "maxItems": 60, "items": {"type": "object", "required": ["key", "kind"], "properties": {
            "key": {"type": "string"}, "kind": {"enum": list(SHOT_KINDS)}, "line": {"type": "integer"}, "span": {"type": "integer", "minimum": 1},
            "t0": {"type": "number"}, "t1": {"type": "number"}, "after": {"type": "integer"}, "cast": {"type": "array"}, "sing": {"type": "boolean"},
            "frame": {"type": "string"}, "action": {"type": "string"}, "still": {"type": "string"}, "clip": {"type": "string"},
            "image_model": {"type": "string"}, "image_steps": {"type": "integer"}, "graphic": {"type": "object"},
            "scene3d": {"type": "object", "description": "Native Video 3D: template or document; cast {role or object id: GLB/picture or {source, clip, motion...}}, background (painted set projected on the floor), floor, GLB subject/slots, camera, atmosphere and movement"},
            "scene2d": {"type": "object", "description": "Video 2D music card (music-*, see scenes.catalog): template, cast {slot: picture or cast id (its cutout)}, background (picture or seamless video; default the shot's still or a frame drawn from its frame prompt), controls. The card moves its own camera; shot camera does not apply"},
            "desktop": {"type": "object", "description": "kind screen: tiling desktop fields (layout, apps, focus, workspace, switch, theme)"},
            "focus": {"type": "object"}, "zoom": {"type": "array"}, "camera": {"type": "string"}, "title": {"type": "object"},
            "allow": {"type": "array", "maxItems": 4, "items": {"enum": ["still", "dark", "secondary", "title_card"]},
                      "description": "Deliberate: still skips frozen_shot and the quality gate's still checks, dark skips black_bars, secondary skips duplicate_people and appearance_changed, title_card keeps a full-frame title over a moving shot"}}}}]},
        "fill": {"type": "array", "description": "Shots used to fill instrumental stretches longer than a clip"},
        "section_actions": {"type": "object", "additionalProperties": False, "description": "shots auto only: scene is where every planned shot takes place (default: verse, else the title); verse, pre-chorus and chorus replace the sung action of those sections",
                            "properties": {"scene": {"type": "string", "maxLength": 200}, "verse": {"type": "string"},
                                           "pre-chorus": {"type": "string"}, "chorus": {"type": "string"}}},
        "video": {"type": "object", "additionalProperties": False, "description": f"the H3 model that shoots the clips (default {DEFAULT_VIDEO_MODEL} at 4 steps); steps default to the model's own (20 for the others) and must be in its range ({DEFAULT_VIDEO_MODEL} 4-8, the others 1-50). Another model or steps shoots the kept clips of unlocked shots again; dry_run and production.status show it as video_model",
                  "properties": {"model": {"enum": list(VIDEO_MODELS)}, "steps": {"type": "integer", "minimum": 1, "maximum": 50}}},
        "max_takes": {"type": "integer", "minimum": 1, "maximum": 5},
        "structure": {"enum": ["clip", "trailer"], "description": "clip (default): verse/chorus shots on the song's lines; trailer: five beats on time (presentation, tension, escalation, reveal, close) with designed silence, risers and hits"},
        "treatment": {"type": "object", "description": "what happens: arc (what changes first image to last), want, obstacle, moments [{at, event}] (at: chorus2, bridge, line:N), motifs. dry_run checks the plan carries it"},
        "quality": {"enum": ["draft", "standard", "max"], "description": "how much the run spends to make it good: picks how many song candidates are made, fills max_takes the spec left out and sets the bar dry_run measures (share of stills, clips per minute)"},
        "resolution": {"type": "object", "properties": {
            "frames": {"enum": ["1280x704", "1152x640", "1024x576", "1536x1024", "1024x1536"]},
            "clips": {"enum": ["1280x704", "1152x640", "1024x576"]}}},
        "enhance": {"type": "object", "properties": {
            "method": {"enum": ["flashvsr", "rife"]},
            "scale": {"enum": [2, 4]}}}},
}


def _require_spec_fields(spec: dict) -> None:
    for key in SPEC_SCHEMA["required"]:
        if key not in spec:
            raise ProductionError("invalid_spec", f"spec.{key} is required")
    song = spec["song"]
    if not isinstance(song, dict) or not all(k in song for k in ("lyrics", "caption", "duration", "bpm")):
        raise ProductionError("invalid_spec", "spec.song needs lyrics, caption, duration and bpm")
    from services.production_song import require_local_song_model, require_song_language
    require_song_language(song)
    require_local_song_model(song)


def _image_models(spec: dict) -> list:
    style = spec["style"]
    cast = spec.get("cast", [])
    return [
        style.get("image_model"),
        *(c.get("image_model") for c in cast if isinstance(c, dict)),
        *(s.get("image_model") for s in spec["shots"] if isinstance(s, dict)),
    ]


def _require_image_models(spec: dict) -> None:
    for model in _image_models(spec):
        if model is not None and (not isinstance(model, str) or not 1 <= len(model) <= 120):
            raise ProductionError("invalid_spec", "image_model must be a model selector")


def _require_shot(shot: Any, keys: set) -> None:
    if not isinstance(shot, dict) or not shot.get("key") or shot.get("kind") not in SHOT_KINDS:
        raise ProductionError("invalid_spec", "each shot needs key and kind " + "|".join(SHOT_KINDS))
    if shot["key"] in keys:
        raise ProductionError("invalid_spec", f"duplicate shot key {shot['key']}")
    keys.add(shot["key"])
    if shot["kind"] == "h3" and not (shot.get("frame") and shot.get("action")):
        raise ProductionError("invalid_spec", f"h3 shot {shot['key']} needs frame and action")


def _require_scene3d(shot: Any) -> None:
    if not isinstance(shot, dict) or shot.get("kind") != "scene3d":
        return
    try:
        validate_scene3d_shot(shot)
    except ValueError as error:
        raise ProductionError("invalid_spec", str(error)) from error


def _require_scene2d(shot: Any) -> None:
    if not isinstance(shot, dict) or shot.get("kind") != "scene2d":
        return
    from services.production_scene2d import Scene2dError, validate_scene2d_shot
    try:
        validate_scene2d_shot(shot)
    except Scene2dError as error:
        raise ProductionError(error.code, str(error)) from error


def _require_shots(spec: dict) -> None:
    keys: set = set()
    for shot in spec["shots"]:
        _require_shot(shot, keys)
    for shot in [*spec["shots"], *(spec.get("fill") or [])]:
        _require_scene3d(shot)
        _require_scene2d(shot)


def _time_field(row: dict, field: str, prefix: str) -> None:
    if field not in row:
        return
    value = row[field]
    try:
        # Some saved productions have numeric strings for timestamps.
        if not isinstance(value, bool) and math.isfinite(float(value)):
            return
    except (TypeError, ValueError, OverflowError):
        pass
    raise ProductionError("invalid_spec", f"{prefix}.{field} must be a finite number")


def _check_planned_shot(shot: Any, position: str) -> None:
    if not isinstance(shot, dict):
        raise ProductionError("invalid_spec", f"{position} must be an object")
    for key in ("key", "kind"):
        if key in shot and not isinstance(shot[key], str):
            raise ProductionError("invalid_spec", f"{position}.{key} must be text")
    for field in ("t0", "t1"):
        _time_field(shot, field, position)
    span = shot.get("span", 1)
    if type(span) is not int or span < 1:
        raise ProductionError("invalid_spec", f"{position}.span must be a positive integer")


def _check_plan_inputs(spec: dict) -> None:
    """Check fields the planner reads even on a partial preview, before expanding a preset or probing hardware."""
    for field, expected in (("song", dict), ("style", dict), ("cast", list), ("fill", list)):
        if field in spec and not isinstance(spec[field], expected):
            kind = "an object" if expected is dict else "an array"
            raise ProductionError("invalid_spec", f"spec.{field} must be {kind}")
    if not isinstance(spec.get("style", {}).get("image", ""), str):
        raise ProductionError("invalid_spec", "spec.style.image must be text")
    for field in ("duration", "bpm"):
        _time_field(spec.get("song", {}), field, "spec.song")
    if type(spec.get("max_takes", 1)) is not int:
        raise ProductionError("invalid_spec", "spec.max_takes must be an integer")
    for key in ("shots", "fill"):
        rows = spec.get(key, [])
        if isinstance(rows, list):
            for index, shot in enumerate(rows):
                _check_planned_shot(shot, f"spec.{key}[{index}]")


def prepare_plan(spec: Any, *, preview: bool = False) -> dict:
    if not isinstance(spec, dict):
        raise ProductionError("invalid_spec", "spec must be an object")
    _check_plan_inputs(spec)
    planned = expand_style_preset(expand_quality(spec), preview=preview)
    # Authored-only styles give a more specific diagnostic than the general shot list contract.
    shots = planned.get("shots", [])
    if shots != "auto" and not isinstance(shots, list):
        raise ProductionError("invalid_spec", "spec.shots must be an array or auto")
    return planned


def validate_spec(spec: Any) -> dict:
    spec = plan_shots(prepare_plan(spec))
    _require_spec_fields(spec)
    _require_image_models(spec)
    _require_shots(spec)
    check_video(spec)
    from services.production_shot_plan import check_section_actions
    check_section_actions(spec)
    from services.production_lyric_looks import LyricLookError, check_finish, check_lyric_looks
    from services.production_models import ModelError, check_models
    try:
        check_models(spec)
        check_lyric_looks(spec["style"])
        check_finish(spec["style"])
    except (ModelError, LyricLookError) as error:
        raise ProductionError("invalid_spec", str(error)) from error
    from services.production_resolution import check_resolution
    return require_direction(check_resolution(spec))
