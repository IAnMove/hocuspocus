"""Small, optional PNG previews in scene-package document metadata."""
from __future__ import annotations

import base64
import io
import json
from typing import Any

from services.scene_documents import _placeholder_preview
from services.scene_library import preview_png

PNG_URL = "data:image/png;base64,"
MAX_PREVIEW = (240, 135)
MAX_SOURCE_PIXELS = 4096 * 2160


def portable_preview(value: Any) -> str | None:
    """Decode and re-encode only the image, never file paths, ancillary chunks or arbitrary URLs."""
    from PIL import Image
    if not value:
        return None
    try:
        data = value if isinstance(value, bytes) else preview_png(value)
        if len(data) > 8 * 1024 * 1024:
            return None
        with Image.open(io.BytesIO(data), formats=["PNG"]) as source:
            if source.width * source.height > MAX_SOURCE_PIXELS:
                return None
            source.thumbnail(MAX_PREVIEW)
            thumb = source.convert("RGB").quantize(192, dither=Image.Dither.NONE)
        thumb.info.clear()
        out = io.BytesIO()
        thumb.save(out, format="PNG")
        return PNG_URL + base64.b64encode(out.getvalue()).decode("ascii")
    except (ValueError, OSError, SyntaxError, Image.DecompressionBombError):
        return None


def manifest_bytes(manifest: dict, previews: list | None, limit: int) -> bytes:
    """Leave room for all shot and asset records, even with 32 previews."""
    raw = json.dumps(manifest, ensure_ascii=False, indent=2).encode()
    if not previews:
        return raw
    remaining = limit - len(raw)
    placeholder = _placeholder_preview()
    blank = preview_png(placeholder)
    for entry, value in zip(manifest["documents"], previews):
        if remaining <= 64 or not value or value in (placeholder, blank):
            continue
        preview = portable_preview(value)
        if preview and len(preview) + 64 <= remaining:
            entry["preview"] = preview
            remaining -= len(preview) + 64
    return json.dumps(manifest, ensure_ascii=False, indent=2).encode()
