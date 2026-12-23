"""A whole folder of people in one call: ``POST /api/v1/character-kits/import`` and the MCP tool ``characters.import``.

The caller uploads its files (``POST /api/v1/upload``) and sends each one's name in the folder with the URL it got:
``{workspace, files: [{name: "Maria/voz.mp3", url}], people?: [{name, personality?, lookNotes?, fileNames?, ...}]}``. The
server never reads a folder of the disk: it only sees what was uploaded, so this door opens no file of the machine.

``character_grouping`` says who each file belongs to and ``character_add`` adds it, so an import can be repeated and one
person's bad file never stops the rest. ``dryRun: true`` answers with the plan and changes nothing. For the plan a file needs
no URL; with its ``size`` and ``sha256`` the plan also says which ones the character already has (``have``), and those
need no upload.
"""
from __future__ import annotations

from typing import Any

from services.character_add import TEXTS, add_to_character, find_person, says
from services.character_create import CharacterCreateError, CreateContext, _notes, _person_kind, _voice_language, _workspace
from services.character_files import ContentIndex, character_files, local_path
from services.character_grouping import Group, NamedFile, group_files, person_key
from services.character_kit_library import read_character_kit_library
from services.character_models3d import character_models3d

MAX_IMPORT_FILES = 5000
MAX_PEOPLE = 200
_NOTES_BYTES = 64 * 1024
_PHOTO_TYPES = (".png", ".jpg", ".jpeg", ".webp")
_NOTE_TYPES = (".txt", ".md")
_DETAILS = {"name", "fileNames", "personKind", "style", "lookNotes", "personality", "favoritePicture", "photos", "photoTags", "models3d",
            "voice", "files", "language", "transcript"}


def _checked_files(value: Any) -> list[dict[str, Any]]:
    if not isinstance(value, list) or len(value) > MAX_IMPORT_FILES:
        raise CharacterCreateError(f"files is a list of at most {MAX_IMPORT_FILES} files")
    for item in value:
        if not isinstance(item, dict) or not isinstance(item.get("name"), str) or not 0 < len(item["name"]) <= 1000:
            raise CharacterCreateError("Each file is {name: its path in the folder, url}")
        if item.get("url") is not None and not isinstance(item["url"], str):
            raise CharacterCreateError("A file's url must be text")
    names = [item["name"] for item in value]
    if len(set(names)) != len(names):
        raise CharacterCreateError("Two files have the same name")
    return value


_DETAIL_TYPES: dict[str, type] = {"lookNotes": str, "personality": str, "favoritePicture": str, "language": str, "transcript": str, "style": str,
                                  "photos": list, "photoTags": list, "files": list, "models3d": dict, "voice": dict}


def _check_types(person: dict[str, Any]) -> None:
    """Before anyone is saved: a wrong type found halfway would leave the import half done."""
    for key, kind in _DETAIL_TYPES.items():
        if person.get(key) is not None and not isinstance(person[key], kind):
            raise CharacterCreateError(f"{key} of {person['name']} must be a {'text' if kind is str else 'list' if kind is list else 'object'}")


def _checked_people(value: Any) -> list[dict[str, Any]]:
    if not isinstance(value, list) or len(value) > MAX_PEOPLE:
        raise CharacterCreateError(f"people is a list of at most {MAX_PEOPLE} people")
    seen = set()
    for person in value:
        if not isinstance(person, dict) or not isinstance(person.get("name"), str) or not person["name"].strip():
            raise CharacterCreateError("Each person needs a name")
        unknown = set(person) - _DETAILS
        if unknown:
            raise CharacterCreateError(f"Unknown fields of {person['name']}: {', '.join(sorted(unknown))}")
        _check_types(person)
        names = person.get("fileNames", [])
        if not isinstance(names, list) or not all(isinstance(name, str) for name in names):
            raise CharacterCreateError("fileNames is a list of file names")
        if person_key(person["name"]) in seen:
            raise CharacterCreateError(f"{person['name']} is listed twice")
        seen.add(person_key(person["name"]))
        _person_kind(person)
        for key in TEXTS:
            _notes(person, key)
        _voice_language(person.get("language"))
    return value


def _place_name(item: NamedFile, voice: NamedFile | None, places: dict[str, list[NamedFile]]) -> str:
    extension = "." + item.path.rsplit(".", 1)[-1].lower()
    if item is voice:
        return "voice"
    if item.kind == "image" and extension in _PHOTO_TYPES:
        return "photos"
    if item.kind == "model3d" and extension == ".glb" and item.role and not places[item.role]:
        return item.role
    if item.kind == "document" and extension in _NOTE_TYPES:
        return "personality" if item.role == "personality" else "notes"
    return "files"


def _place(group: Group) -> dict[str, list[NamedFile]]:
    """What each file is for this person. The first recording is the voice unless one says «voz»; a GLB takes a place only
    when its name says bust or body, because a body has to stand in a T or A pose."""
    places: dict[str, list[NamedFile]] = {key: [] for key in ("photos", "voice", "bust", "body", "notes", "personality", "files")}
    voices = [item for item in group.files if item.kind == "audio"]
    chosen = next((item for item in voices if item.role == "voice"), voices[0] if voices else None)
    for item in group.files:
        places[_place_name(item, chosen, places)].append(item)
    return places


def _plan(group: Group, places: dict[str, list[NamedFile]], kit: dict[str, Any] | None, ctx: CreateContext) -> dict[str, Any]:
    plan: dict[str, Any] = {"name": kit["name"] if kit else group.name, "exists": bool(kit)}
    if kit:
        plan["kitId"] = kit["id"]
        plan["have"] = _already_there(group, kit, ctx)
    plan.update({key: [item.path for item in items] for key, items in places.items() if items})
    return plan


def _already_there(group: Group, kit: dict[str, Any], ctx: CreateContext) -> list[str]:
    urls = [*(kit.get("portraitPhotos") or []), *character_models3d(kit).values(), *(entry["url"] for entry in character_files(kit))]
    index = ContentIndex(urls, lambda url: local_path(url, ctx.workspace_dir, ctx.workspace_names, ctx.uploads_dir))
    return [item.path for item in group.files if isinstance(item.entry.get("size"), int) and isinstance(item.entry.get("sha256"), str)
            and index.holds(item.entry["size"], item.entry["sha256"].lower())]


def _read_note(item: NamedFile, ctx: CreateContext) -> str | None:
    """The words of an uploaded .txt or .md, or None when it is too long to be a note: it is then kept as a document."""
    path = local_path(item.entry["url"], ctx.workspace_dir, ctx.workspace_names, ctx.uploads_dir)
    with open(path, "rb") as handle:
        raw = handle.read(_NOTES_BYTES + 1)
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("cp1252", "replace")
    text = " ".join(text.replace("\x00", " ").split())
    return text if len(raw) <= _NOTES_BYTES and len(text) <= 4000 else None


def _with_url(items: list[NamedFile], missing: list[str]) -> list[NamedFile]:
    missing.extend(item.path for item in items if not item.entry.get("url"))
    return [item for item in items if item.entry.get("url")]


def _file(item: NamedFile) -> dict[str, str]:
    return {"url": item.entry["url"], "name": item.path.replace("\\", "/").rsplit("/", 1)[-1][:240]}


def _texts(places: dict[str, list[NamedFile]], details: dict[str, Any], saved: dict[str, Any], ctx: CreateContext) -> tuple[dict[str, str], list[dict[str, str]]]:
    """(what is new for lookNotes and personality, the documents that do not fit there). ``saved`` has what they say now."""
    texts, documents = {}, []
    for key, place in (("lookNotes", "notes"), ("personality", "personality")):
        current = str(saved.get(key) or "")
        text = " ".join(str(details.get(key) or "").split())
        text = "" if says(current, text) else text
        for item in places[place]:
            words = _read_note(item, ctx)
            if words is None or len(current) + len(text) + len(words) + 3 > 4000:
                documents.append(_file(item))
            elif not says(current, words) and not says(text, words):
                text = f"{text} {words}".strip()
        if text:
            texts[key] = text
    return texts, documents


def _models(places: dict[str, list[NamedFile]], details: dict[str, Any]) -> dict[str, str]:
    return {slot: places[slot][0].entry["url"] for slot in ("bust", "body") if places[slot]} | (details.get("models3d") or {})


def _voice(places: dict[str, list[NamedFile]], details: dict[str, Any], request: dict[str, Any]) -> dict[str, Any] | None:
    voice = details.get("voice") or ({"audio": places["voice"][0].entry["url"]} if places["voice"] else None)
    spoken = {key: details.get(key) or request.get(key) for key in ("language", "transcript")}
    return {**{key: value for key, value in spoken.items() if value}, **voice} if voice else None


def _own_or_default(key: str, details: dict[str, Any], request: dict[str, Any], kit: dict[str, Any]) -> Any:
    """The request's value is for whoever has none; only what is said of this person changes theirs."""
    return details.get(key) or (None if kit.get(key) else request.get(key))


def _add_request(group: Group, places: dict[str, list[NamedFile]], details: dict[str, Any], request: dict[str, Any], kit: dict[str, Any] | None,
                 ctx: CreateContext, missing: list[str]) -> dict[str, Any]:
    places = {key: _with_url(items, missing) for key, items in places.items()}
    texts, documents = _texts(places, details, {} if request.get("replace") else kit or {}, ctx)
    photos = [item.entry["url"] for item in places["photos"]]
    body: dict[str, Any] = {"workspace": request["workspace"], "name": group.name, **texts,
                            "photos": [*photos, *(details.get("photos") or [])],
                            "files": [*map(_file, places["files"]), *documents, *(details.get("files") or [])],
                            "replace": bool(request.get("replace"))}
    if kit:
        body["kitId"] = kit["id"]
    if details.get("photoTags"):
        body["photoTags"] = [*({} for _photo in photos), *details["photoTags"]]
    references = {**{key: _own_or_default(key, details, request, kit or {}) for key in ("personKind", "style")},
                  "models3d": _models(places, details), "voice": _voice(places, details, request),
                  "favoritePicture": _favorite(places["photos"], details)}
    return {**body, **{key: value for key, value in references.items() if value}}


def _favorite(photos: list[NamedFile], details: dict[str, Any]) -> str | None:
    """The picture the user named (a file name or a URL), else the photo whose name says «favorita»."""
    wanted = details.get("favoritePicture")
    for item in photos:
        if wanted and wanted in (item.path, item.path.rsplit("/", 1)[-1]):
            return item.entry["url"]
    return wanted or next((item.entry["url"] for item in photos if item.role == "favorite"), None)


def _import_one(body: dict[str, Any], group: Group, plan: dict[str, Any], missing: list[str], ctx: CreateContext) -> dict[str, Any]:
    try:
        names = {entry["url"]: entry["name"] for entry in map(_file, (item for item in group.files if item.entry.get("url")))}
        made = add_to_character(body, ctx, names)
    except CharacterCreateError as exc:
        return {**plan, "status": "failed", "error": str(exc)}
    skipped = [name for name in missing if name not in plan.get("have", [])]
    warnings = [*made["warnings"], *([{"code": "not_uploaded", "message": f"Not uploaded, so not added: {', '.join(skipped)}"}] if skipped else [])]
    status = "created" if made["created"] else "updated" if made["updated"] else "unchanged"
    return {**plan, "status": status, "kitId": made["character"]["id"], "added": made["added"], "voiceReport": made["voice"], "warnings": warnings}


def _checked_request(request: dict[str, Any], ctx: CreateContext) -> str:
    """The workspace of a request whose common fields are valid."""
    if not isinstance(request, dict):
        raise CharacterCreateError("The body must be a JSON object")
    unknown = set(request) - {"workspace", "files", "people", "personKind", "style", "language", "replace", "dryRun"}
    if unknown:
        raise CharacterCreateError(f"Unknown fields: {', '.join(sorted(unknown))}")
    workspace = _workspace(request, ctx)
    _person_kind(request)
    _voice_language(request.get("language"))
    for key in ("dryRun", "replace"):
        if not isinstance(request.get(key, False), bool):
            raise CharacterCreateError(f"{key} must be boolean")
    return workspace


def _people(request: dict[str, Any], library: dict[str, Any]) -> tuple[list[Group], list[dict[str, str]], dict[str, dict[str, Any]]]:
    """(the people of the files and of the list, the files of nobody, what the list says of each person)."""
    files, people = _checked_files(request.get("files", [])), _checked_people(request.get("people", []))
    if not files and not people:
        raise CharacterCreateError("Send files, people or both")
    assigned = {name: person["name"].strip() for person in people for name in person.get("fileNames", [])}
    groups, left_out = group_files(files, assigned, [kit["name"] for kit in library["kits"].values()])
    details = {person_key(person["name"]): person for person in people}
    known = {person_key(group.name) for group in groups}
    groups += [Group(person["name"].strip()) for person in people if person_key(person["name"]) not in known]
    if len(groups) > MAX_PEOPLE:
        raise CharacterCreateError(f"At most {MAX_PEOPLE} people per call; send the rest in another one")
    return groups, left_out, details


def _import_person(group: Group, own: dict[str, Any], library: dict[str, Any], request: dict[str, Any], ctx: CreateContext) -> dict[str, Any]:
    kit, places = find_person(library, group.name), _place(group)
    plan = _plan(group, places, kit, ctx)
    if request.get("dryRun"):
        return plan
    missing: list[str] = []
    try:
        body = _add_request(group, places, own, request, kit, ctx, missing)
    except (OSError, ValueError) as exc:   # an upload that is gone: this person only
        return {**plan, "status": "failed", "error": str(exc)}
    return _import_one(body, group, plan, missing, ctx)


def import_characters(request: dict[str, Any], ctx: CreateContext) -> dict[str, Any]:
    """Group the files by person, then add each person. See the module text."""
    workspace = _checked_request(request, ctx)
    library = read_character_kit_library(ctx.workspace_dir(workspace))
    groups, left_out, details = _people(request, library)
    rows = [_import_person(group, details.get(person_key(group.name), {}), library, request, ctx) for group in groups]
    counts = {status: sum(1 for row in rows if row.get("status") == status) for status in ("created", "updated", "unchanged", "failed")}
    return {"workspace": workspace, "dryRun": bool(request.get("dryRun")), "people": rows, "unassigned": left_out,
            **({} if request.get("dryRun") else {"counts": counts})}
