"""One registry for set validation, ordered picture recipes, assembly and the dry-run report."""
from __future__ import annotations

import copy
from dataclasses import dataclass
from functools import cache
from typing import Any, Callable
from urllib.parse import parse_qs, unquote, urlsplit

from fastapi import HTTPException

from services import production_diorama as diorama
from services import production_parallax as parallax
from services import production_room_box as box
from services import production_rooms as rooms
from services import production_splat as splat
from services.production_assets import ModelError
from services.production_assets.files import workspace_file
from services.production_assets.models import NAME, text
from services.production_assets.pictures import (
    RECIPE, SET_SIZE, STAGINGS, Picture, effective_choice, fingerprint, legacy_fingerprint,
    scenery_look, scenery_parts, set_prompt, validate_seed,
)
from services.production_seeds import default_seed
from services.room_box import is_box_room
from services.media_publication import file_sha256
from services.set_skins import asset_path, skin_available, source_files

Parts = dict[str, tuple[str, str]]


@dataclass(frozen=True)
class SetKind:
    name: str
    matches: Callable
    check: Callable
    recipe: Callable
    is_built: Callable
    parts: Callable | None = None
    build: Callable | None = None


# Both interiors have kind "room". Test the box before the more general mold matcher.
SET_KINDS = (
    SetKind("room_box", is_box_room, box.check_room_box, box.recipe, box.is_built, box.picture_parts, box.build),
    SetKind("room", rooms.is_room, rooms.check_room, rooms.recipe, rooms.is_built, rooms.picture_parts, rooms.build),
    SetKind("diorama", diorama.is_diorama, diorama.check_diorama, diorama.recipe, diorama.is_built, diorama.picture_parts, diorama.build),
    SetKind("parallax", parallax.is_parallax, parallax.check_parallax, parallax.recipe, parallax.is_built, parallax.picture_parts, parallax.build),
    SetKind("splat", splat.is_splat, splat.check_splat, splat.recipe, splat.is_built),
)
_BY_NAME = {kind.name: kind for kind in SET_KINDS}


def set_kind(entry: Any) -> SetKind | None:
    return next((kind for kind in SET_KINDS if kind.matches(entry)), None)


def check_sets(spec: dict) -> None:
    sets = spec.get("sets")
    if sets is None:
        return
    if not isinstance(sets, dict) or len(sets) > 12:
        raise ModelError("spec.sets maps up to 12 names to sets")
    for name, entry in sets.items():
        if not isinstance(name, str) or not NAME.fullmatch(name) or not isinstance(entry, dict):
            raise ModelError(f"sets.{name}: a lower-case name and a set object are required")
        if "seed" in entry:
            validate_seed(entry["seed"], f"sets.{name}.seed")
        kind = set_kind(entry)
        if kind:
            why = kind.check(name, entry, text)
            if why:
                raise ModelError(why)
        elif set(entry) - {"prompt", "seed", "staging"} or not text(entry.get("prompt")):
            raise ModelError(f"sets.{name}: give a painted set {{prompt, seed, staging}}, room, diorama, parallax or splat")
        elif entry.get("staging", "floor") not in STAGINGS:
            raise ModelError(f"sets.{name}.staging must be one of {', '.join(STAGINGS)}")


def set_report(spec: dict) -> dict[str, dict]:
    """dry_run's ``sets``: per set its staging, the prompt a painted set sends, and the look sentences left out."""
    style = spec.get("style") if isinstance(spec.get("style"), dict) else {}
    look = style.get("image") or ""
    dropped = scenery_parts(look)[1]
    sets = spec.get("sets") if isinstance(spec.get("sets"), dict) else {}
    report = {}
    for name, entry in sets.items():
        kind = set_kind(entry)
        if kind or not isinstance(entry, dict) or not text(entry.get("prompt")):
            report[name] = {"staging": kind.name if kind else None, "look_sentences_dropped": dropped}
            continue
        staging = entry.get("staging", "floor")
        if staging not in STAGINGS:         # dry_run does not validate: say so instead of showing the floor prompt
            report[name] = {"staging": staging, "error": f"sets.{name}.staging must be one of {', '.join(STAGINGS)}"}
            continue
        report[name] = {"staging": staging, "prompt_sent": set_prompt(entry, look),
                        "look_sentences_dropped": [] if staging == "none" else dropped}
    return report


def _painted(entry: dict) -> dict:
    """What a painted set's fingerprint covers: ``staging`` only when it is not the default, so sets made before it keep theirs."""
    return {key: value for key, value in entry.items() if not (key == "staging" and value == "floor")}


def picture_parts(kind: SetKind | None, entry: dict, look: str) -> Parts:
    """The empty part name identifies the single picture of a painted background."""
    if not kind:
        return {"": (set_prompt(entry, look), SET_SIZE)}
    return kind.parts(entry, scenery_look(look)) if kind.parts else {}


def part_pictures(name: str, parts: Parts, seed: int, choice: tuple, workspace: str) -> dict[str, Picture]:
    pictures = {}
    for index, (part, (prompt, size)) in enumerate(parts.items()):
        picture = Picture(prompt, size, seed + index, choice[0], choice[1] if len(choice) > 1 else None)
        picture.validate(workspace, f"sets.{name}.{part or 'prompt'}")
        pictures[part] = picture
    return pictures


def submit_parts(production, name: str, pictures: dict[str, Picture]) -> dict[str, str | None]:
    if not pictures:
        return {}
    attempt = production._attempt("set_attempts", name)
    jobs = {}
    for part, picture in pictures.items():
        key = f"set:{name}:{part}" if part else f"set:{name}"
        label = f"set-{name}-{part}" if part else f"set-{name}"
        jobs[key] = picture.submit(production, label, attempt)
    return jobs


def supplied_inputs(kind: SetKind | None, name: str, entry: dict, root, workspace: str) -> tuple[dict, list]:
    """Resolve supplied inputs without hashing or opening pictures during the admission check."""
    try:
        if kind and kind.name == "room":
            files = source_files(entry.get("skin", {}), None, {}, root, workspace)
            objects = rooms.prop_objects(entry, root) if entry.get("props") else []
            for item in objects:
                files[f"prop:{item['objectId']}"] = asset_path(item["file"], root, workspace)
            return files, objects
        if kind and kind.name == "room_box":
            return box.supplied_files(entry, root), []
    except (HTTPException, OSError, ValueError, TypeError, KeyError, RuntimeError) as error:
        raise ModelError(f"sets.{name}: {error}") from error
    return {}, []


def _inputs(production, kind, name: str, entry: dict) -> dict:
    files, objects = supplied_inputs(kind, name, entry, getattr(production, "root", None),
                                    getattr(production, "ws", "default"))
    if not files and not objects:
        return {}
    return {"files": {part: file_sha256(path) for part, path in files.items()}, "objects": objects}


def _outputs_available(production, record: dict) -> bool:
    """A missing file or malformed cached composition can be rebuilt from the surviving parts."""
    try:
        if record.get("file") and not workspace_file(production.root, record["file"]):
            return False
        if "room" in record:
            room = record["room"]
            return skin_available(room["skin"], production.root, production.ws, room["mold"]["surfaces"])
        urls = [record[key] for key in ("url", "sky") if key in record]
        if "ground" in record and "style" not in record["ground"]:
            urls.append(record["ground"]["source"])
        for field in ("houses", "layers"):
            urls.extend(part["source"] for part in record.get(field, []))
        managed = "part_files" in record or "picture_file" in record
        return all(_available(production, url, managed) for url in urls)
    except (TypeError, KeyError, ValueError, AttributeError):
        return False


def _available(production, url: str, managed: bool) -> bool:
    if not isinstance(url, str):
        return False
    parsed = urlsplit(url)
    if parsed.scheme or parsed.netloc or parsed.fragment:
        return False
    if parsed.path.startswith("/api/v1/file/"):
        query = parse_qs(parsed.query, keep_blank_values=True)
        if query and query != {"workspace": [production.ws]}:
            return False
        return bool(workspace_file(production.root, unquote(parsed.path.removeprefix("/api/v1/file/"))))
    if not parsed.path.startswith("/api/v1/uploads/") or parsed.query:
        return False
    # Legacy sets kept opaque upload URLs only, without local source metadata.
    if not managed or not hasattr(production, "uploads"):
        return True
    return bool(workspace_file(production.uploads, unquote(parsed.path.removeprefix("/api/v1/uploads/"))))


def _record(kind: SetKind | None, entry: dict, look: str, key: str) -> dict:
    if not kind:
        return {"fingerprint": key, "staging": entry.get("staging", "floor")}
    record = {"fingerprint": key, "kind": kind.name}
    if kind.name in ("room", "room_box"):
        record["entry"] = copy.deepcopy(entry)
    if kind.name == "room":
        record["style"] = scenery_look(look)
    if kind.name in ("diorama", "parallax") and (ground := diorama.ground_style(entry)):
        record["ground"] = {"style": ground}
    return record


def _reuse_parts(production, record: dict, kept: dict, pictures: dict[str, Picture]) -> dict[str, Picture]:
    """Keep good surfaces across edits or a failed sibling. Never use a missing or foreign file."""
    if not record.get("kind") or not pictures:
        return pictures
    keys = {part: fingerprint(record["kind"], part, picture.params()) for part, picture in pictures.items()}
    files = kept.get("part_files")
    previous = kept.get("part_keys")
    if not isinstance(files, dict) or not isinstance(previous, dict):
        files, previous = {}, {}
    reused = {part: files[part] for part, key in keys.items()
              if key == previous.get(part) and files.get(part) and workspace_file(production.root, files[part])}
    record.update(part_keys=keys, pictures=reused)
    return {part: picture for part, picture in pictures.items() if part not in reused}


def _reuse_set(production, kind, kept: dict, key: str, recipe: dict, inputs: dict, spec: dict) -> dict | None:
    if kept.get("error"):
        return None
    built = kind.is_built(kept) if kind else bool(kept.get("url"))
    if not built or not _outputs_available(production, kept):
        return None
    if kept.get("fingerprint") == key:
        return kept
    if not inputs and kept.get("fingerprint") == legacy_fingerprint(recipe, None, spec):
        return {**kept, "fingerprint": key}
    return None


def _plan_set(production, name: str, entry: dict, spec: dict, kept: dict, room_choice: Callable) -> tuple[dict, dict | None]:
    """Return a fresh record and pending jobs. None means a fully built set can be reused."""
    style = spec.get("style") or {}
    look = style.get("image", "")
    kind = set_kind(entry)
    room = kind is not None and kind.name == "room"
    inputs = _inputs(production, kind, name, entry)
    recipe = kind.recipe(entry) if kind else _painted(entry)
    parts = picture_parts(kind, entry, look)
    seed = 1 if room else entry.get("seed", default_seed(production, 11))
    # Mold rooms choose the fastest installed model only on a cache miss. Their recipe already includes that policy.
    choice = None if room or not parts else effective_choice(entry, style)
    if not parts:
        seed = None
    key = fingerprint("set", RECIPE, recipe, list(parts.items()), seed, choice, inputs)
    if reused := _reuse_set(production, kind, kept, key, recipe, inputs, spec):
        return reused, None
    record = _record(kind, entry, look, key)
    if not parts:
        return record, {}
    if not kind and kept.get("fingerprint") == key and workspace_file(production.root, kept.get("picture_file")):
        return {**record, "picture_file": kept["picture_file"]}, {}
    pictures = part_pictures(name, parts, seed, choice or room_choice(), getattr(production, "ws", "default"))
    return record, _reuse_parts(production, record, kept, pictures)


def assemble(production, name: str, record: dict) -> None:
    """Build only the current batch, retaining references to successful parts for the next run."""
    kind = _BY_NAME.get(record.get("kind"))
    if not kind and record.get("picture_file") and not record.get("url"):
        record["url"] = production.upload(record["picture_file"])[1]
    if not kind or not kind.build:
        return
    if record.get("pictures"):
        record["part_files"] = dict(record["pictures"])
    if not record.get("error"):
        kind.build(production, name, record)


def _check_splats(production, spec, records):
    """Report unlicensed or missing splats even when other sets are valid."""
    entries = spec.get("sets") or {}
    splats = {name: splat.file_record(production, name, entry)
              for name, entry in entries.items() if splat.is_splat(entry)}
    if blocked := splat.refusal_error(spec, splats):
        records.update({name: row for name, row in splats.items() if row.get("error")})
        production.state["sets"] = records
        production.save()
        raise ModelError(blocked)
    return splats


def set_jobs(production, spec: dict) -> dict[str, str | None]:
    """Plan all sets before submitting any images. Assemble sets with no pending pictures first."""
    entries = spec.get("sets") or {}
    records = dict(production.state.get("sets") or {})
    splats = _check_splats(production, spec, records)
    records.update(splats)
    room_choice = cache(lambda: rooms.image_choice(production))
    todo = {}
    for name, entry in entries.items():
        if name in splats:
            continue
        kept = records.get(name)
        records[name], pending = _plan_set(production, name, entry, spec, kept if isinstance(kept, dict) else {}, room_choice)
        if pending is not None:
            todo[name] = pending
    production.state["sets"] = records
    for name, pending in todo.items():
        if not pending:
            assemble(production, name, records[name])
            if records[name].get("error"):
                production.save()
                raise ModelError(f"set {name}: {records[name]['error']}")
    jobs = {}
    for name, pending in todo.items():
        jobs.update(submit_parts(production, name, pending))
    return jobs
