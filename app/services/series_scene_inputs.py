"""Content identity of mutable 3D scene sources used by a Series shot."""
from __future__ import annotations

import hashlib
import json
from collections.abc import Iterable


def audio_content(root: str | None, filenames: Iterable[str]) -> dict[str, str]:
    """Identify the bytes behind recording aliases, which a voice retake replaces in place."""
    from services.audio_mix import track_source
    from services.series_shot_foley import file_digest

    if root is None:
        return {}
    content = {}
    for filename in sorted(set(filenames)):
        path = track_source(root, filename)
        try:
            content[filename] = file_digest(str(path)) if path else "unavailable"
        except OSError:
            content[filename] = "unavailable"
    return content


def document_digest(document: dict) -> str:
    """JSON formatting and key order do not change the source a shot renders."""
    encoded = json.dumps(document, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(encoded.encode("utf-8")).hexdigest()[:16]


def spare_cast_bindings(config: dict, document: dict | None) -> list[dict]:
    """Remove vacant stand-ins from a prepared template copy. Keep placed media, props and camera targets."""
    if not config.get("trimCast") or not document:
        return []
    from services.world3d_rest_fields import referenced
    from services.world3d_template_catalog import builtin_card, cast_slots

    card = builtin_card(config.get("template") or "")
    if not card:
        return []
    unused = set(cast_slots(card)) - _occupied_marks(config, document)
    dependencies = {"slots": [*document.get("slots", []), *(config.get("objects") or [])]}
    return [{"object_id": slot["id"], "remove": True} for slot in document.get("slots", [])
            if slot.get("id") in unused and not slot.get("sourceUrl") and not slot.get("screen")
            and not referenced(dependencies, slot["id"])]


def _occupied_marks(config: dict, document: dict) -> set:
    objects = config.get("objects") or []
    ids = {entry.get("objectId") for entry in [*(config.get("cast") or []), *objects]}
    for item in [*objects, *document.get("slots", [])]:
        ids.add((item.get("hold") or {}).get("carrier"))
    ids.add(((document.get("camera") or {}).get("framing") or {}).get("targetSlot"))
    return ids


def scene_source_document(config: dict, root: str) -> dict | None:
    """Read a workspace source through the same validated loaders for inspection and rendering."""
    from services.scene_documents import get_document
    from services.world3d_template_catalog import user_template_document

    if config.get("scene"):
        return get_document("default", config["scene"], workspace_dir=lambda _: root)["document"]
    if str(config.get("template") or "").startswith("user-"):
        return user_template_document(config["template"], lambda _: root, "default")
    return None


def scene_source_digest(config: dict, root: str | None) -> str | None:
    """Fingerprint a saved scene or personal template; built-ins retain their existing identity.

    Missing or unreadable sources invalidate an earlier usable take. The render's normal validation explains the
    source error; checking which shots changed must not silently reuse that earlier take or crash an episode listing.
    """
    if root is None:
        return None
    try:
        document = scene_source_document(config, root)
        return document_digest(document) if document is not None else None
    except (OSError, ValueError):
        return "unavailable"
