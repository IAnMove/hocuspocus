"""MCP tools to make a person once and find it by name (``characters.create``, ``characters.find``).

Thin projections of ``POST /api/v1/character-kits/create`` and ``GET /api/v1/character-kits/references``, the
routes the Character Creator form, the «From character» dialog and the Wizard use. Merged into ``series_commands``
through ``OPERATIONS`` and ``RUNNERS``, like the voice band and animation tools.
"""
from __future__ import annotations

from typing import Any, Callable

from services.character_reference_tags import TAG_SCHEMA

_WORKSPACE = {"type": "string", "minLength": 1, "maxLength": 120}
_URL = {"type": "string", "minLength": 1, "maxLength": 1200}
_LANGUAGES = ["auto", "spanish", "english", "french", "german", "italian", "portuguese", "russian", "japanese", "korean", "chinese"]

OPERATIONS: dict[str, tuple[dict[str, Any], list[str], bool, str]] = {
    "characters.create": (
        {"workspace": _WORKSPACE, "name": {"type": "string", "minLength": 1, "maxLength": 240},
         "personKind": {"enum": ["fictional", "real", "inspired"]},
         "style": {"enum": ["cutout", "children-illustration", "anime-2d"]},
         "personality": {"type": "string", "maxLength": 4000, "description": "User-provided personality and mannerisms"},
         "lookNotes": {"type": "string", "maxLength": 4000},
         "photoTags": {"type": "array", "maxItems": 8, "items": TAG_SCHEMA,
                       "description": "One entry per photo, in the same order. Use {} when unknown."},
         "photos": {"type": "array", "maxItems": 8, "items": _URL},
         "voice": {"type": "object", "additionalProperties": False, "required": ["audio"],
                   "properties": {"audio": _URL, "transcript": {"type": "string", "maxLength": 4000},
                                  "language": {"enum": _LANGUAGES}}},
         "makeActive": {"type": "boolean"}},
        ["workspace", "name"], True,
        "Make one character or person in one go, so later requests can say «use Juanito» without sending anything "
        "again. photos are picture URLs (/api/v1/uploads/... from assets.upload, or /api/v1/file/...?workspace=W); "
        "they become the character's source photos (at most 8). voice.audio is a recording URL (WAV, MP3, M4A, FLAC, "
        "OGG…): the server stores it as a 3–30 s mono reference that VoxCPM2 clones. Without voice.transcript, Whisper "
        "writes one and the answer returns it under voice.transcript, so the user can correct it; a longer recording "
        "without a transcript keeps its first 30 s. personKind says whether it is a real person, inspired by one, or "
        "fictional. A name that already exists in the workspace returns that character with created: false and "
        "changes nothing. The new character has no drawings yet: Character Creator draws its sheet.",
    ),
    "characters.find": (
        {"workspace": {"type": "string", "maxLength": 120}, "query": {"type": "string", "maxLength": 200},
         "sort": {"enum": ["created", "used", "uses", "name"]}, "order": {"enum": ["desc", "asc"]},
         "limit": {"type": "integer", "minimum": 1, "maximum": 200}},
        [], False,
        "Find saved characters by name or look notes in one workspace, or in all of them when workspace is omitted. "
        "Each result gives its workspace and id, personKind when known, its pictures as reference URLs (base, identity, "
        "poses, source photos), its voices, how often it was used and traits (mouthShapes for 2D lip sync, blink, model3d). "
        "For a shot, pass the kit id and desired reference tags to series.shot.direct in its workspace.",
    ),
}


def _create(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    keys = ("workspace", "name", "personKind", "style", "lookNotes", "personality", "photos", "photoTags", "voice", "makeActive")
    return request("POST", "/api/v1/character-kits/create", body={key: data[key] for key in keys if key in data})


def _find(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    query = {"workspace": data.get("workspace") or "*", "q": data.get("query") or "",
             "sort": data.get("sort") or "created", "order": data.get("order") or "desc", "limit": data.get("limit") or 20}
    return request("GET", "/api/v1/character-kits/references", query=query)


RUNNERS: dict[str, Callable[..., Any]] = {"characters.create": _create, "characters.find": _find}
