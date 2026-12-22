"""Descriptive metadata shared by source portraits, derived drawings and the shot director."""
from __future__ import annotations

from .character_files import MAX_PHOTOS

TAGS = {
    "view": ("front", "left", "right", "three-quarter", "back"),
    "framing": ("close", "medium", "full"),
    "expression": ("neutral", "happy", "sad", "angry", "surprised", "afraid"),
    "style": ("photo", "cutout", "children-illustration", "anime-2d", "cartoon", "3d"),
}
TAG_SCHEMA = {"type": "object", "additionalProperties": False,
              "properties": {key: {"enum": list(options)} for key, options in TAGS.items()}}


def reference_tags(value: object) -> dict[str, str]:
    if not isinstance(value, dict) or set(value) - TAGS.keys():
        raise ValueError("Reference tags must be an object with view, framing, expression or style")
    for field, tag in value.items():
        if tag not in TAGS[field]:
            raise ValueError(f"Unknown reference {field}. Choose from {', '.join(TAGS[field])}")
    return dict(value)


def portrait_tags(value: object, photos: list[str]) -> dict[str, dict]:
    """Use the stored URL rather than list position so reordering never mislabels a photo."""
    if not isinstance(value, dict) or len(value) > MAX_PHOTOS:
        raise ValueError("portraitTags must map the source photos to tags")
    return {url: reference_tags(tags) for url, tags in value.items() if url in photos and tags != {}}
