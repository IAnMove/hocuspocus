"""Animation facts shared by agent inspection, Series and production."""
from __future__ import annotations

import json
import struct
from pathlib import Path

from services.humanoid_rig.names import BONE_NAMES

MAX_CLIPS = 128


def gltf_document(path: Path) -> dict | None:
    """Read just the JSON. Never load a model buffer, texture or external reference."""
    try:
        with path.open("rb") as handle:
            if path.suffix.lower() == ".gltf":
                data = json.loads(handle.read(64 * 1024 * 1024))
            else:
                header = handle.read(20)
                if len(header) < 20 or header[:4] != b"glTF":
                    return None
                length, kind = struct.unpack("<I4s", header[12:20])
                if kind != b"JSON" or length > 64 * 1024 * 1024:
                    return None
                data = json.loads(handle.read(length))
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) else None


def clip_names(data: dict) -> list[str]:
    """Keep the original indices, even when some animations have no name."""
    animations = data.get("animations")
    return [str(item.get("name") or "") if isinstance(item, dict) else "" for item in animations] if isinstance(animations, list) else []


def glb_clip_names(path: Path) -> list[str]:
    return clip_names(gltf_document(path) or {})


def animation_facts(path: Path) -> dict:
    document = gltf_document(path)
    if document is None:
        return {"animationReadable": False}
    nodes = document.get("nodes")
    names = {node.get("name") for node in nodes if isinstance(node, dict)
             and isinstance(node.get("name"), str)} if isinstance(nodes, list) else set()
    clips = clip_names(document)
    skins = document.get("skins")
    return {"animationReadable": True, "standardBoneNames": set(BONE_NAMES) <= names,
            "skinCount": len(skins) if isinstance(skins, list) else 0,
            "clipCount": len(clips),
            "clips": [{"index": index, "name": name} for index, name in enumerate(clips[:MAX_CLIPS])]}
