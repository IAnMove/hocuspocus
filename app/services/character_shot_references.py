"""Choose generation references for each visible actor, independently of the mask used for framing."""
from __future__ import annotations

from services.character_kit_library import kit_revision, read_character_kit_library, read_kit_revision
from services.character_reference_tags import reference_tags
from services.character_references import _picture_source, character_favorite, character_pictures

_WEIGHTS = {"view": 5, "framing": 4, "expression": 3, "style": 6}
_EXPRESSIONS = {"joy": "happy", "surprise": "surprised", "calm": "neutral"}


def _request(actor, mood):
    tags = reference_tags(actor.get("reference", {}))
    if "facing" in actor:
        tags.setdefault("view", actor["facing"])
    if "height" in actor:
        height = actor["height"]
        tags.setdefault("framing", "close" if height >= 115 else "medium" if height >= 90 else "full")
    if mood in _EXPRESSIONS:
        tags.setdefault("expression", _EXPRESSIONS[mood])
    return tags


def _rank(picture, requested, kit_style):
    tags = dict(picture.get("tags", {}))
    tags.setdefault("style", "photo" if picture["role"] == "photo" else kit_style)
    matched = [k for k in requested if tags.get(k) == requested[k]]
    mismatched = [k for k in requested if k in tags and k not in matched]
    score = sum(_WEIGHTS[k] for k in matched) - sum(_WEIGHTS[k] for k in mismatched)
    return {**picture, "tags": tags, "score": score, "matched": matched, "mismatched": mismatched}


def _resolve_kit(root, kits, key, revision):
    kit = kits.get(key)
    if revision is not None:
        if type(revision) is not int or revision < 1:
            raise ValueError("kitRevision must be a positive integer")
        if not kit or kit_revision(kit) != revision:
            kit = read_kit_revision(root, key, revision)
    if not kit:
        raise ValueError(f"Unknown character kit or revision: {key}")
    return kit


def for_cast(data: dict, root: str, uploads: str) -> dict:
    workspace = data["workspace"]
    kits = read_character_kit_library(root)["kits"]
    result = {}
    for actor in data["cast"]:
        key = actor.get("kitId")
        if key is None:
            if "reference" in actor or "kitRevision" in actor:
                raise ValueError("A reference request needs kitId")
            continue
        if not isinstance(key, str) or not key:
            raise ValueError("kitId must be a non-empty id")
        kit = _resolve_kit(root, kits, key, actor.get("kitRevision"))
        requested = _request(actor, data.get("mood"))
        options, unavailable = [], []
        pictures = character_pictures(kit, workspace)
        favorite = character_favorite(kit, pictures)
        for picture in pictures:
            if picture.get("reviewState") in ("pending", "rejected"):
                continue
            try:
                # The read-only director never writes uploads or borrows a same-named file.
                _picture_source(picture["url"], lambda _: root, [workspace], uploads)
            except (OSError, ValueError):
                unavailable.append(picture["id"])
                continue
            option = _rank(picture, requested, kit.get("style"))
            if picture["url"] == favorite:
                option["favorite"] = True
            options.append(option)
        # The owner's favorite picture wins every tie, so with nothing requested it is the reference.
        options.sort(key=lambda option: (-option["score"], not option.get("favorite")))
        result[actor["id"]] = {
            "kitId": key, "kitRevision": kit_revision(kit),
            "identityId": kit.get("identityId") or f"{workspace}:{key}",
            "requested": requested, "selected": options[0] if options else None,
            "alternatives": options[1:4], "unavailable": unavailable,
        }
    return result
