"""Write self-contained GLB files with removable model clips, indexed colours and named parts."""
from __future__ import annotations

import json
import struct
from io import BytesIO

import numpy as np


def linear(rgb) -> np.ndarray:
    values = np.clip(np.asarray(rgb, dtype=np.float32), 0, 1)
    return np.where(values <= 0.04045, values / 12.92, ((values + 0.055) / 1.055) ** 2.4)


def _texture_png(texture: dict) -> bytes:
    from PIL import Image

    rows, palette = texture["rows"], texture["palette"]
    width, height = texture["width"], texture["height"]
    if not (1 <= width <= 1024 and 1 <= height <= 1024 and len(rows) == height and all(len(row) == width for row in rows)):
        raise ValueError("Invalid printed texture")
    # LowPoly64 counts rows up from the base. GLTFLoader uses top-left UVs, unlike a Three.js canvas texture.
    pixels = bytes(int(cell, 16) for row in reversed(rows) for cell in row)
    img = Image.frombytes("P", (width, height), pixels)
    img.putpalette(b"".join(bytes.fromhex(value.lstrip("#")) for value in palette))
    out = BytesIO()
    img.save(out, format="PNG")
    return out.getvalue()


class Model:
    def __init__(self, name: str):
        self.binary = bytearray()
        self.document = {"asset": {"version": "2.0", "generator": "HocusPocus Video 3D"},
                         "scene": 0, "scenes": [{"name": name, "nodes": []}]}

    def append(self, key: str, value: dict) -> int:
        rows = self.document.setdefault(key, [])
        rows.append(value)
        return len(rows) - 1

    def _view(self, data: bytes, target: int | None = None) -> int:
        row = {"buffer": 0, "byteOffset": len(self.binary), "byteLength": len(data)}
        if target:
            row["target"] = target
        self.binary.extend(data)
        self.binary.extend(b"\x00" * (-len(self.binary) % 4))
        return self.append("bufferViews", row)

    def accessor(self, data, kind: str, *, mesh=False, indices=False, bounds=False) -> int:
        width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[kind]
        rows = np.asarray(data, dtype="<u4" if indices else "<f4").reshape(-1, width)
        if not len(rows) or not np.isfinite(rows).all():
            raise ValueError("Invalid mesh data")
        target = 34963 if indices else (34962 if mesh else None)
        entry = {"bufferView": self._view(rows.tobytes(), target), "componentType": 5125 if indices else 5126,
                 "count": len(rows), "type": kind}
        if bounds:
            entry.update(min=rows.min(axis=0).tolist(), max=rows.max(axis=0).tolist())
        return self.append("accessors", entry)

    def material(self, name: str, color: str = "#ffffff", texture: dict | None = None) -> int:
        rgb = linear([n / 255 for n in bytes.fromhex(color.lstrip("#"))]).tolist()
        pbr = {"baseColorFactor": [*rgb, 1.0], "metallicFactor": 0, "roughnessFactor": 0.93}
        if texture:
            png = self._view(_texture_png(texture))
            source = self.append("images", {"bufferView": png, "mimeType": "image/png"})
            self.document["samplers"] = [{"magFilter": 9728, "minFilter": 9728, "wrapS": 33071, "wrapT": 33071}]
            # Printed atlases already carry the base colour for unprinted faces.
            pbr["baseColorFactor"] = [1, 1, 1, 1]
            pbr["baseColorTexture"] = {"index": self.append("textures", {"source": source, "sampler": 0})}
        return self.append("materials", {"name": name, "pbrMetallicRoughness": pbr, "doubleSided": True})

    def mesh(self, name: str, points, normals, triangles, colors, material: int, uv=None, targets=None) -> int:
        if len(points) != len(normals) or len(points) != len(colors) or np.max(triangles) >= len(points) or np.min(triangles) < 0:
            raise ValueError("Invalid mesh indices")
        attributes = {"POSITION": self.accessor(points, "VEC3", mesh=True, bounds=True),
                      "NORMAL": self.accessor(normals, "VEC3", mesh=True),
                      "COLOR_0": self.accessor(np.clip(colors, 0, 1), "VEC3", mesh=True)}
        if uv is not None:
            attributes["TEXCOORD_0"] = self.accessor(uv, "VEC2", mesh=True)
        primitive = {"attributes": attributes, "material": material,
                     "indices": self.accessor(triangles, "SCALAR", indices=True)}
        mesh = {"name": name, "primitives": [primitive]}
        if targets:
            primitive["targets"] = targets
            mesh["weights"] = [0.0] * len(targets)
        node = self.append("nodes", {"name": name, "mesh": self.append("meshes", mesh)})
        self.document["scenes"][0]["nodes"].append(node)
        return node

    def animate(self, name: str, times, channels: list[tuple]) -> None:
        if not channels:
            return
        clock = self.accessor(times, "SCALAR", bounds=True)
        clip = {"name": name, "samplers": [], "channels": []}
        formats = {"rotation": "VEC4", "weights": "SCALAR", "translation": "VEC3", "scale": "VEC3"}
        for index, (node, field, sequence) in enumerate(channels):
            output = self.accessor(sequence, formats[field])
            clip["samplers"].append({"input": clock, "output": output, "interpolation": "LINEAR"})
            clip["channels"].append({"sampler": index, "target": {"node": node, "path": field}})
        self.append("animations", clip)

    def glb(self) -> bytes:
        self.document["buffers"] = [{"byteLength": len(self.binary)}]
        data = json.dumps(self.document, separators=(",", ":"), allow_nan=False).encode()
        data += b" " * (-len(data) % 4)
        head = struct.pack("<4sIIII", b"glTF", 2, 28 + len(data) + len(self.binary), len(data), 0x4E4F534A)
        return head + data + struct.pack("<II", len(self.binary), 0x004E4942) + self.binary
