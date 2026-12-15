"""Turn a writer's short scene into edit decisions and optional local Studio requests.

Only the story may come from the language model. Workspace, media references,
casting, output shape and seed are separate, user-owned inputs.
"""
from __future__ import annotations

import json
from copy import deepcopy
from functools import cache

from services import anime_board, anime_moment
from services.anime_locations import IMAGE_KEYS
from services.anime_locations import validate as validate_locations
from services.anime_media import requests_for
from services.scene_cels import CEL_SCHEMA
from services.video2d_catalogs import ANIME_EXAMPLES

OPERATION = "scenes.anime.direct"
SAMPLES = {row["id"]: row["script"] for row in ANIME_EXAMPLES["entries"]}
BEATS = ["quiet", "ask", "wonder", "fear", "anger", "joy", "sad", "resolve"]
ANGLES = ["auto", "wide", "two", "close", "push", "reaction", "profile", "detail", "back", "sky"]
SPEAKERS = ["vivian", "ryan", "serena", "aiden", "ono_anna", "sohee", "uncle_fu", "dylan", "eric"]
GESTURES = ["rest", "nod", "listen", "heart", "point", "reach", "wave", "brace"]
GAZES = ["partner", "sky", "horizon", "down", "away"]
LOOKS = ["pilot", "courier", "runner", "scholar"]
DESCRIPTION = (
    "Direct a short anime from dialogue. Read-only rehearsal, no models, no saves. "
    'Try {"story":"anime-august"} for three locations, or {"story":"anime-sky"} for a sky whale. '
    'Example input {"story":{"title":"Night","lines":[{"who":"A","text":"Still here?","beat":"ask"},'
    '{"who":"B","text":"Yes."}]}}. No timings. Optional place (empty set) and detail (a story object) '
    'guide Qwen Image. Optional story.moment={"kind":"aurora","line":2} stages the reveal and directs both '
    "actors. Use aurora, comet, whale, fireflies, signal or radio. Line numbers start at 1. "
    'For a delayed gesture after the longest internal pause set afterPause:true on that line. '
    "In rehearsal the timing is estimated from punctuation. "
    "Set input.reflectedLight=true to light faces and clothes with fireflies, comet, aurora or signal. "
    "Set eyelids on a spoken line from 0 (normal blinking) to 1 (eyes closed while speaking). "
    'To continue a scene, set story.opening="continue" and use when="scene" plus elapsed seconds on an effect. '
    "Full returns result.document, timeline and proposed generation.image / generation.speech "
    "commands. Run them only when requested. Call again with the same workspace and assets containing the returned "
    "background and detail filenames and ordered takes, one per line. The final edit follows actual recordings. "
    "Without takes the motion and on-screen dialogue are estimated. Never invent asset names. "
    'Optional director={} returns a shot list, reframes faces, adds depth and chooses motion. '
    'Try director={"style":"calm","overrides":[{"line":2,"motion":"hold"}]}. '
    "Motion is hold/left/right/push/pull. Use shot instead of line with the returned director.revision. "
    "Shots and lines start at 1. Frame ranges start at 0 and exclude endFrame."
)


def _object(props, *required):
    return {"type": "object", "additionalProperties": False, "properties": props, "required": list(required)}


def _words(size, *, spoken=False):
    # The TTS adapter accepts file paths as well as text. Writer text must always be literal.
    forbidden = r"/\\" if spoken else ""
    literal = r"(?![A-Za-z]:)(?![.][^.\s])(?!.*[.][a-zA-Z0-9_-]{1,24}$)" if spoken else ""
    return {"type": "string", "minLength": 1, "maxLength": size,
            "pattern": rf"^{literal}(?!\s)(?!.*\s$)[^{forbidden}\x00-\x1f\x7f\u2028\u2029]+(?![\s\S])"}


_LINE = _object({"who": {"enum": ["A", "B"]}, "text": _words(180, spoken=True),
                 "take": {"type": "integer", "minimum": 1, "maximum": 1000},
                 "pause": {"type": "number", "minimum": .1, "maximum": 6},
                 "look": {"enum": GAZES},
                 "eyelids": {"type": "number", "minimum": 0, "maximum": 1},
                 "afterPause": {"type": "boolean"},
                 "gesture": {"enum": GESTURES},
                 "beat": {"enum": BEATS}, "shot": {"enum": ANGLES}}, "who", "text")
_PLATE = CEL_SCHEMA["oneOf"][1]["properties"]
_MARK = {"type": "number", "minimum": 0, "maximum": 100}
_EFFECT = _object({
    "kind": {"enum": ["fireflies", "brush", "comet", "whale", "aurora", "shadow", "echo", "signal", "rays", "speed"]},
    "line": {"type": "integer", "minimum": 1, "maximum": 20},
    "when": {"enum": ["start", "end", "scene"]},
    "elapsed": {"type": "number", "minimum": 0, "maximum": 600},
    "offset": {"type": "number", "minimum": -3, "maximum": 3},
    "duration": {"type": "number", "minimum": .25, "maximum": 600},
    "x": _MARK, "y": _MARK,
    "scale": {"type": "number", "minimum": .1, "maximum": 3},
    "travel": _object({"x": _MARK, "y": _MARK,
                       "seconds": {"type": "number", "minimum": .25, "maximum": 120}}, "x", "y", "seconds"),
    **{k: _PLATE[k] for k in ("color", "intensity", "wind", "period", "stroke")},
}, "kind", "line")
_EFFECT["dependentSchemas"] = CEL_SCHEMA["oneOf"][1]["dependentSchemas"]
_SET = {"enum": ["platform", "roof", "coast", "carriage"]}
_STAGE = {
    "opening": {"enum": ["auto", "continue"]},
    "place": _words(480), "detail": _words(360),
    "prop": {"enum": ["radio"]},
    "entrance": _object({who: {"enum": ["walk", "run"]} for who in ("A", "B")}),
    "light": {"enum": ["night", "dusk", "dawn"]},
    "weather": {"enum": ["still", "rain", "snow", "petals"]},
}
_CHANGE = _object({"line": {"type": "integer", "minimum": 2, "maximum": 20}, "set": _SET, **_STAGE},
                  "line", "set")
STORY = _object({
    "title": _words(72),
    **_STAGE,
    "moment": _object({"kind": {"enum": anime_moment.KINDS},
                       "line": {"type": "integer", "minimum": 1, "maximum": 20}}, "kind", "line"),
    "ending": {"enum": ["together", "hold", "detail", "back"]},
    "changes": {"type": "array", "maxItems": 3, "items": _CHANGE},
    "effects": {"type": "array", "maxItems": 8, "items": _EFFECT},
    "lines": {"type": "array", "minItems": 1, "maxItems": 20, "items": _LINE},
}, "title", "lines")

_DESIGN_KEYS = ("skin", "eyes", "hairColor", "jacket", "accent", "hair", "costume", "glasses")
_DESIGN = _object({k: CEL_SCHEMA["oneOf"][0]["properties"][k] for k in _DESIGN_KEYS})
_ROLE = _object({"name": _words(36), "look": {"enum": LOOKS}, "voice": {"enum": SPEAKERS}, "design": _DESIGN})
_FILE = {"type": "string", "minLength": 1, "maxLength": 240,
         "pattern": r"^[^/\\:%?#\x00-\x1f]+[.][a-zA-Z0-9]+(?![\s\S])"}
PROPERTIES = {
    "director": anime_board.DIRECTOR,
    "reflectedLight": {"type": "boolean"},
    "story": {"oneOf": [STORY, {"type": "string", "enum": list(SAMPLES)}]},
    "workspace": {"type": "string", "pattern": r"^[A-Za-z0-9][A-Za-z0-9_-]{0,119}(?![\s\S])"},
    "cast": _object({"A": _ROLE, "B": _ROLE}),
    "seed": {"type": "integer", "minimum": 0, "maximum": 2147483647},
    "format": {"enum": ["landscape", "portrait", "square"]},
    "language": {"enum": ["es", "en"]},
    "set": _SET,
    "artTakes": _object({key: {"type": "integer", "minimum": 1, "maximum": 1000}
                        for key in IMAGE_KEYS}),
    "assets": _object({**dict.fromkeys(IMAGE_KEYS, _FILE),
                       "takes": {"type": "array", "minItems": 1, "maxItems": 20, "items": _FILE}}),
}
DEFAULTS = {
    "A": {"name": "Lía", "look": "pilot", "voice": "vivian"},
    "B": {"name": "Nico", "look": "courier", "voice": "ryan"},
}
SIZES = {"landscape": (1920, 1080), "portrait": (1080, 1920), "square": (1080, 1080)}


@cache
def _validator():
    from jsonschema import Draft202012Validator

    # At this point any catalogue id was expanded. Validate the object directly
    # so the writer sees the exact line and field to fix instead of a oneOf error.
    return Draft202012Validator(_object({**PROPERTIES, "story": STORY}, "story"))


def _validate(data: dict):
    if len(json.dumps(data, allow_nan=False)) > 96 * 1024:
        raise ValueError("Anime script exceeds 96 KB")
    error = next(_validator().iter_errors(data), None)
    if error:
        raise ValueError(f"{error.json_path}: {error.message[:160]}")
    if data.get("assets") and not data.get("workspace"):
        raise ValueError("Give a workspace for existing assets")
    validate_locations(data)
    takes = data.get("assets", {}).get("takes")
    if takes and len(takes) != len(data["story"]["lines"]):
        raise ValueError("assets.takes must list one recording per line in order")
    if any(cue["line"] > len(data["story"]["lines"]) for cue in data["story"].get("effects", [])):
        raise ValueError("Effect line does not exist in this script")
    for row in data["story"]["lines"]:
        if not any(ch.isalnum() for ch in row["text"]):
            raise ValueError("Spoken text must contain a letter or number")


def expand(data: dict) -> dict:
    """Resolve a built-in story without importing a file or choosing a workspace."""
    name = data.get("story")
    if not isinstance(name, str):
        return data
    if name not in SAMPLES:
        raise ValueError("Choose a built-in anime script or pass an object with title and lines")
    return {**deepcopy(SAMPLES[name]), **{k: v for k, v in data.items() if k != "story"}}


def plan(data: dict) -> dict:
    data = expand(data)
    _validate(data)
    result = {"workspace": "anime", "language": "es", "seed": 41, "set": "platform",
              "format": "landscape", "assets": {}, **deepcopy(data)}
    # JSON Schema integers include 1.0. Keep request hashes and native RNG seeds
    # stable across a JSON round trip through JavaScript.
    anime_moment.apply(result["story"])
    result["seed"] = int(result["seed"])
    if "artTakes" in result:
        result["artTakes"] = {key: int(n) for key, n in result["artTakes"].items()}
    for row in result["story"]["lines"]:
        if "take" in row:
            row["take"] = int(row["take"])
    for key in ("changes", "effects"):
        for cue in result["story"].get(key, []):
            cue["line"] = int(cue["line"])
    result["cast"] = {key: {**role, **result.get("cast", {}).get(key, {})} for key, role in DEFAULTS.items()}
    result["story"].setdefault("light", "dusk")
    result["story"].setdefault("weather", "still")
    result["media"] = requests_for(result)
    return result
