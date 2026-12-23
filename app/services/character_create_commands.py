"""MCP tools to make a person once, find it by name, choose its favorite picture and give it 3D models
(``characters.create``, ``characters.find``, ``characters.favorite``, ``characters.model3d``).

Thin projections of ``POST /api/v1/character-kits/create`` and ``GET /api/v1/character-kits/references``, the
routes the Character Creator form, the «From character» dialog and the Wizard use. Merged into ``series_commands``
through ``OPERATIONS`` and ``RUNNERS``, like the voice band and animation tools.
"""
from __future__ import annotations

from typing import Any, Callable
from urllib.parse import quote

from services.character_files import MAX_FILES, MAX_PHOTOS
from services.character_reference_tags import TAG_SCHEMA

_WORKSPACE = {"type": "string", "minLength": 1, "maxLength": 120}
_URL = {"type": "string", "minLength": 1, "maxLength": 1200}
_MODEL = {"type": "string", "maxLength": 1200,
          "description": "A .glb URL (/api/v1/uploads/... from assets.upload, or /api/v1/file/...?workspace=W), or \"\" to remove it."}
_LANGUAGES = ["auto", "spanish", "english", "french", "german", "italian", "portuguese", "russian", "japanese", "korean", "chinese"]

_VOICE = {"type": "object", "additionalProperties": False, "required": ["audio"],
          "properties": {"audio": _URL, "transcript": {"type": "string", "maxLength": 4000}, "language": {"enum": _LANGUAGES}}}
_MODELS = {"type": "object", "additionalProperties": False, "properties": {"bust": _URL, "body": _URL}}
_FILES = {"type": "array", "maxItems": MAX_FILES,
          "description": "Anything else of the person: more 3D models, recordings, videos, documents.",
          "items": {"type": "object", "additionalProperties": False, "required": ["url"],
                    "properties": {"url": _URL, "name": {"type": "string", "maxLength": 240}, "note": {"type": "string", "maxLength": 1000}}}}
# What the user may tell about one person, in characters.add and for each of characters.import's people.
_PERSON = {
    "personKind": {"enum": ["fictional", "real", "inspired"]},
    "style": {"enum": ["cutout", "children-illustration", "anime-2d"]},
    "personality": {"type": "string", "maxLength": 4000, "description": "Who they are and how they behave, as the user says it."},
    "lookNotes": {"type": "string", "maxLength": 4000, "description": "How they look, and any other note."},
    "photos": {"type": "array", "maxItems": MAX_PHOTOS, "items": _URL},
    "photoTags": {"type": "array", "maxItems": MAX_PHOTOS, "items": TAG_SCHEMA, "description": "One entry per photo, in the same order. {} when unknown."},
    "favoritePicture": {**_URL, "description": "The photo automatic tasks take, as sent. Only when the user chooses one."},
    "models3d": _MODELS, "voice": _VOICE, "files": _FILES,
}
_UPLOAD_HELP = (
    "A file of the user's computer needs a URL first: POST it to /api/v1/upload as multipart field `file` (curl -F file=@photo.jpg) "
    "and use the `url` of the answer. assets.upload does the same for a small file sent as base64. "
)

OPERATIONS: dict[str, tuple[dict[str, Any], list[str], bool, str]] = {
    "characters.add": (
        {"workspace": _WORKSPACE, "name": {"type": "string", "minLength": 1, "maxLength": 240},
         "kitId": {"type": "string", "minLength": 1, "maxLength": 120, "description": "Only to name an existing character by id."},
         **_PERSON, "replace": {"type": "boolean"}, "makeActive": {"type": "boolean"}},
        ["workspace", "name"], True,
        "Add what the user says about one person («this photo is my aunt Rosa, she is always joking»): makes the character when the name is "
        "new and completes it when it exists. Nothing it has is lost: photos, files and texts are added, and a repeat adds nothing twice. "
        "A voice or a 3D bust or body fills an empty place; when the place is taken the new file is kept under files and a warning says so. "
        "replace: true makes this request's voice, models and texts take the place of the old ones; only on the user's request. "
        + _UPLOAD_HELP + "voice.audio is any recording of 3 s or more; Whisper writes its transcript when there is none, and the answer returns it. "
        "added says what changed. Write only what the user told you or what the photo plainly shows.",
    ),
    "characters.import": (
        {"workspace": _WORKSPACE,
         "files": {"type": "array", "maxItems": 5000,
                   "items": {"type": "object", "additionalProperties": False, "required": ["name"],
                             "properties": {"name": {"type": "string", "minLength": 1, "maxLength": 1000, "description": "Its path inside the folder"},
                                            "url": _URL, "size": {"type": "integer", "minimum": 0}, "sha256": {"type": "string", "maxLength": 64}}}},
         "people": {"type": "array", "maxItems": 200,
                    "items": {"type": "object", "additionalProperties": False, "required": ["name"],
                              "properties": {"name": {"type": "string", "minLength": 1, "maxLength": 240}, **_PERSON,
                                             "fileNames": {"type": "array", "items": {"type": "string", "maxLength": 1000},
                                                           "description": "Files that are this person's, whatever their names say"},
                                             "language": {"enum": _LANGUAGES}, "transcript": {"type": "string", "maxLength": 4000}}}},
         "personKind": {"enum": ["fictional", "real", "inspired"]}, "language": {"enum": _LANGUAGES},
         "replace": {"type": "boolean"}, "dryRun": {"type": "boolean"}},
        ["workspace"], True,
        "Add many people at once from files named after them («this folder has my relatives, each file is a name»). A subfolder is one person; a "
        "loose file is named after its person, with an optional counter or word: Rosa.jpg, Rosa 2.jpg, Rosa_voz.mp3, Rosa busto.glb, "
        "Rosa cuerpo.glb, Rosa notas.txt. Everything goes where it belongs: photos, voice, 3D models, notes, and the rest under files. people adds what the "
        "user says about each one, and its fileNames assigns files whose names say nothing (IMG_1234.jpg). "
        "When you can run commands next to the files, `python scripts/import_characters.py <folder> --workspace W` in the HocusPocus folder "
        "does it all: it shows the plan, and --apply uploads and saves. Otherwise call this with dryRun: true and the file names only, show the plan to the "
        "user, upload the files, and call it again with each url. " + _UPLOAD_HELP +
        "Send a few people per call when they have recordings: each one is transcribed. Repeating is safe. unassigned lists the files left out and why.",
    ),
    "characters.create": (
        {"workspace": _WORKSPACE, "name": {"type": "string", "minLength": 1, "maxLength": 240},
         "personKind": {"enum": ["fictional", "real", "inspired"]},
         "style": {"enum": ["cutout", "children-illustration", "anime-2d"]},
         "personality": {"type": "string", "maxLength": 4000, "description": "User-provided personality and mannerisms"},
         "lookNotes": {"type": "string", "maxLength": 4000},
         "photoTags": {"type": "array", "maxItems": MAX_PHOTOS, "items": TAG_SCHEMA,
                       "description": "One entry per photo, in the same order. Use {} when unknown."},
         "photos": {"type": "array", "maxItems": MAX_PHOTOS, "items": _URL},
         "favoritePicture": {**_URL, "description": "One of photos, as sent: the picture automatic tasks take for this character."},
         "models3d": {"type": "object", "additionalProperties": False, "properties": {"bust": _MODEL, "body": _MODEL},
                      "description": "The character's own 3D models, if the user gave them (see characters.model3d)."},
         "voice": {"type": "object", "additionalProperties": False, "required": ["audio"],
                   "properties": {"audio": _URL, "transcript": {"type": "string", "maxLength": 4000},
                                  "language": {"enum": _LANGUAGES}}},
         "makeActive": {"type": "boolean"}},
        ["workspace", "name"], True,
        "Make one character or person in one go, so later requests can say «use Juanito» without sending anything "
        "again. photos are picture URLs (/api/v1/uploads/... from assets.upload, or /api/v1/file/...?workspace=W); "
        "they become the character's source photos, as many as the user has. voice.audio is a recording URL (WAV, MP3, M4A, FLAC, "
        "OGG…): the server stores it as a 3–30 s mono reference that VoxCPM2 clones. Without voice.transcript, Whisper "
        "writes one and the answer returns it under voice.transcript, so the user can correct it; a longer recording "
        "without a transcript keeps its first 30 s. personKind says whether it is a real person, inspired by one, or "
        "fictional. favoritePicture marks one photo as the character's favorite picture (see characters.favorite). "
        "A name that already exists in the workspace returns that character with created: false and "
        "changes nothing: use characters.add to add to it, and characters.import for a folder of people. The new character has no drawings yet: Character Creator draws its sheet.",
    ),
    "characters.find": (
        {"workspace": {"type": "string", "maxLength": 120}, "query": {"type": "string", "maxLength": 200},
         "sort": {"enum": ["created", "used", "uses", "name"]}, "order": {"enum": ["desc", "asc"]},
         "limit": {"type": "integer", "minimum": 1, "maximum": 200}},
        [], False,
        "Find saved characters by name or look notes in one workspace, or in all of them when workspace is omitted. "
        "Each result gives its workspace and id, personKind when known, its pictures as reference URLs (base, identity, "
        "poses, source photos), its voices, how often it was used and traits (mouthShapes for 2D lip sync, blink, and model3d: "
        "it has a Video 3D model, the GLB its 3D speech is set up on). files, when present, lists everything else it has: more 3D models, recordings, videos, documents. models3d, when present, gives the character's own "
        "GLB models: bust (head and shoulders, for its likeness) and body (full body in the T or A pose model3d.rig "
        "detects). To rig the body, give model3d.rig an upload URL as source as it is, or for /api/v1/file/<name>?workspace=W "
        "the source <name> in workspace W. "
        "favorite is the picture the owner chose for automatic tasks (cover is that picture when it is set): take it as "
        "the character's reference when the request does not ask for another view, framing or expression. "
        "For a shot, pass the kit id and desired reference tags to series.shot.direct in its workspace; it prefers "
        "the favorite among equally good pictures.",
    ),
    "characters.favorite": (
        {"workspace": _WORKSPACE, "kitId": {"type": "string", "minLength": 1, "maxLength": 120},
         "picture": {"type": "string", "maxLength": 1200,
                     "description": "One of the character's pictures[].url from characters.find, or \"\" to clear it."}},
        ["workspace", "kitId", "picture"], True,
        "Make one of a character's pictures its favorite, the reference automatic tasks take for it: characters.find "
        "returns it as favorite and cover, series.shot.direct prefers it among equally good pictures, and new "
        "animations are drawn from it when it is the base or identity drawing. Only change it when the user asks.",
    ),
    "characters.model3d": (
        {"workspace": _WORKSPACE, "kitId": {"type": "string", "minLength": 1, "maxLength": 120},
         "slot": {"enum": ["bust", "body"], "description": "bust: head and shoulders. body: full body in a T or A pose."},
         "model": _MODEL},
        ["workspace", "kitId", "slot", "model"], True,
        "Give a character one of its own 3D models, or remove it: a bust or a full body, each a GLB the user made or "
        "chose. The file stays where it is. The details of the character in Character Creator show it in 3D, and "
        "characters.find returns it under models3d. More models of the person go under files (characters.add). It is not the character's Video 3D model (traits.model3d). "
        "Only change it when the user asks.",
    ),
}


def _create(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    keys = ("workspace", "name", "personKind", "style", "lookNotes", "personality", "photos", "photoTags", "favoritePicture",
            "models3d", "voice", "makeActive")
    return request("POST", "/api/v1/character-kits/create", body={key: data[key] for key in keys if key in data})


def _add(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    return request("POST", "/api/v1/character-kits/add", body=dict(data))


def _import(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    return request("POST", "/api/v1/character-kits/import", body=dict(data))


def _find(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    query = {"workspace": data.get("workspace") or "*", "q": data.get("query") or "",
             "sort": data.get("sort") or "created", "order": data.get("order") or "desc", "limit": data.get("limit") or 20}
    return request("GET", "/api/v1/character-kits/references", query=query)


def _favorite(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    """The same profile edit Character Creator saves, on the library revision just read."""
    workspace = data["workspace"]
    library = request("GET", "/api/v1/character-kits/library", query={"workspace": workspace})
    body = {"workspace": workspace, "baseRevision": library["revision"], "favoritePicture": data.get("picture") or ""}
    saved = request("PATCH", f"/api/v1/character-kits/library/kits/{quote(data['kitId'], safe='')}/profile", body=body)
    return {"workspace": workspace, "kitId": data["kitId"], "favorite": saved["character"].get("favoritePicture", ""),
            "revision": saved["revision"]}


def _model3d(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    """The same profile edit Character Creator saves, on the library revision just read."""
    workspace, slot = data["workspace"], data["slot"]
    library = request("GET", "/api/v1/character-kits/library", query={"workspace": workspace})
    body = {"workspace": workspace, "baseRevision": library["revision"], "models3d": {slot: data.get("model") or ""}}
    saved = request("PATCH", f"/api/v1/character-kits/library/kits/{quote(data['kitId'], safe='')}/profile", body=body)
    return {"workspace": workspace, "kitId": data["kitId"], "models3d": saved["character"].get("models3d", {}),
            "revision": saved["revision"]}


RUNNERS: dict[str, Callable[..., Any]] = {"characters.add": _add, "characters.import": _import,
                                          "characters.create": _create, "characters.find": _find, "characters.favorite": _favorite,
                                          "characters.model3d": _model3d}
