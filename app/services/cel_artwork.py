"""Resolve only exact workspace stills beside an offline cel document.

A script cannot make the exporter browse a URL or serve a whole output folder.
Strip image metadata before putting art into a shareable HTML file.
"""
from __future__ import annotations

import base64
import io
from pathlib import Path
import re
from urllib.parse import unquote, urlsplit

from services.anime_stills import checked_image


def image_name(source):
    parsed = urlsplit(source)
    parts = parsed.path.split("/")
    if (parsed.scheme or parsed.netloc or parsed.fragment or len(parts) != 5
            or parts[:4] != ["", "api", "v1", "file"]
            or not re.fullmatch(r"workspace=[A-Za-z0-9][A-Za-z0-9_-]{0,119}", parsed.query)):
        raise ValueError("Offline images need /api/v1/file/filename?workspace=name")
    name = unquote(parts[-1], errors="strict")
    if not name or Path(name).name != name or any(ch in name for ch in "/\\:\0%?#"):
        raise ValueError("Use simple workspace image filenames")
    return name


def artwork(document, directory):
    result = {}
    seen = {}
    for layer in document["layers"]:
        if layer["type"] != "image":
            continue
        url = layer["source"]
        name = image_name(url)
        if name in seen and seen[name] != url:
            raise ValueError("Two offline sources share an image filename")
        if name not in result:
            if len(result) >= 8:
                raise ValueError("At most eight local paintings per scene")
            result[name] = checked_image(directory, name)
            seen[name] = url
    return result


def _png(path):
    from PIL import Image

    with Image.open(path) as source:
        # A fresh pixel buffer excludes EXIF, generation parameters and text chunks.
        rgba = source.convert("RGBA")
        rgba.info.clear()
        buf = io.BytesIO()
        rgba.save(buf, format="PNG")
        return base64.b64encode(buf.getvalue()).decode("ascii")


def embed_art(document, directory):
    """Change file URLs to anonymous handles and embed each unique painting once."""
    images = artwork(document, directory)
    aliases = {name: f"art-{i}" for i, name in enumerate(images)}
    for layer in document["layers"]:
        if layer["type"] == "image":
            layer["source"] = aliases[image_name(layer["source"])]
    return {aliases[name]: _png(path) for name, path in images.items()}
