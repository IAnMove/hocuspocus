"""Adapt LowPoly64's articulated object reports and Skell's sampled Godot geometry to native model slots."""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from services.procedural_3d.glb_inspector import inspect_glb_bytes
from services.world3d_scenes import World3DSceneError
from services.world_workshop.gltf import Model, linear


PUPPET = "hocusPuppet"


@dataclass(frozen=True)
class Product:
    data: bytes
    size: list[float]
    triangles: int
    clip: str = ""
    seconds: float = 0.0
    speed: float = 0.0
    style: str = ""


def _part(model: Model, piece: dict, material: int) -> int:
    mesh = piece["mesh"]
    transform = piece["transform"]
    uv = None
    if "baseColorTexture" in model.document["materials"][material]["pbrMetallicRoughness"]:
        uv = np.array(mesh["uv"], dtype=np.float32)
        uv[:, 1] = 1 - uv[:, 1]
    index = model.mesh(piece["id"], mesh["vertices"], mesh["normals"], mesh["triangles"], mesh["colors"], material, uv)
    model.document["nodes"][index].update(translation=transform["position"], rotation=transform["quaternion"],
                                           scale=transform["scale"])
    return index


def _articulate(model: Model, nodes: dict, motion: dict) -> tuple[str, float]:
    channels = []
    for part, track in motion["tracks"].items():
        for field, values in track.items():
            if not np.allclose(values, values[0], atol=1e-6, rtol=0):
                channels.append((nodes[part], field, values))
    model.animate("Motion", motion["times"], channels)
    return ("Motion", motion["times"][-1]) if channels else ("", 0.0)


def _reason(issue) -> str:
    """One problem in the words of LowPoly64: which part, what is wrong and what to change."""
    if not isinstance(issue, dict):
        return str(issue)
    words = [str(issue[key])[:240] for key in ("piece", "path", "code", "suggestion") if issue.get(key)]
    return " · ".join(words)


def _exported(report: dict, data: bytes) -> Product:
    model = inspect_glb_bytes(data)
    if model.status != "valid":
        raise ValueError("Invalid exported model")
    clip = model.animations[0] if model.animations else None
    return Product(data, report["bounds"]["size"], report["triangles"], clip.name if clip else "",
                   (clip.duration_seconds or 0.0) if clip else 0.0)


def _puppet(name: str, report: dict) -> Product:
    """The plain foam shape, standing on the floor, with the card Video 3D sews the living puppet from."""
    model = Model(name)
    material = model.material("Foam")
    floor = min(point[1] for part in report["pieces"] for point in part["vertices"])
    corners = []
    for part in report["pieces"]:
        points = np.array(part["vertices"], dtype=np.float32) - np.array([0, floor, 0], dtype=np.float32)
        corners += [points.min(axis=0), points.max(axis=0)]
        model.mesh(part["id"], points, part["normals"], part["triangles"], part["colors"], material)
    model.document["scenes"][0]["extras"] = {PUPPET: {**report["puppet"], "floor": floor}}
    return Product(model.glb(), np.ptp(corners, axis=0).tolist(), sum(len(part["triangles"]) for part in report["pieces"]))


def lowpoly(name: str, report: dict, data: bytes = b"") -> Product:
    if report.get("error"):
        reasons = "; ".join(filter(None, map(_reason, report.get("issues") or [])))
        raise World3DSceneError("workshop_design", f"Check the LowPoly64 recipe. {reasons}".strip())
    if report.get("puppet"):
        return _puppet(name, report)
    if report.get("glb"):
        return _exported(report, data)
    model = Model(name)
    materials = {m["id"]: model.material(m["id"], m["color"], m.get("texture")) for m in report["materials"]}
    nodes = {p["id"]: _part(model, p, materials[p["material"]]) for p in report["pieces"]}
    clip, seconds = _articulate(model, nodes, report["motion"]) if report.get("motion") else ("", 0.0)
    return Product(model.glb(), report["bounds"]["size"], report["triangles"], clip, seconds)


def _skell_geometry(report: dict, data: bytes) -> tuple:
    vertices, indices, samples = (report[key] for key in ("vertices", "indices", "frames"))
    if len(data) != vertices * (40 + 24 * samples) + 4 * indices:
        raise ValueError("Incomplete pose data")
    base = np.frombuffer(data, dtype="<f4", count=vertices * 10)
    points, normals = base[:vertices * 6].reshape(2, vertices, 3)
    rgb = linear(base[vertices * 6:].reshape(-1, 4)[:, :3])
    # Godot emits clockwise triangles. Skell faces -Z, the Video 3D front is +Z.
    faces = np.frombuffer(data, dtype="<u4", offset=vertices * 40, count=indices).reshape(-1, 3)[:, [0, 2, 1]]
    poses = np.frombuffer(data, dtype="<f4", offset=vertices * 40 + 4 * indices).reshape(samples, 2, vertices, 3)
    return points, normals, rgb, faces, poses


def skell(name: str, action: str, report: dict, data: bytes) -> Product:
    if report.get("error") == "topology":
        raise World3DSceneError("workshop_topology", "This character changes mesh while moving. Choose still or another style.")
    if report.get("error"):
        raise World3DSceneError("workshop_budget", "Choose a lighter character or a still pose.")
    model = Model(name)
    points, normals, rgb, faces, poses = _skell_geometry(report, data)
    turn = np.array([-1, 1, -1], dtype=np.float32)
    targets = [{"POSITION": model.accessor((p - points) * turn, "VEC3", mesh=True, bounds=True),
                "NORMAL": model.accessor((n - normals) * turn, "VEC3", mesh=True)} for p, n in poses]
    base = points * turn
    base[:, 1] -= base[:, 1].min()
    node = model.mesh(name, base, normals * turn, faces, rgb, model.material("Skell"), targets=targets)
    clip = action.title() if targets else ""
    if targets:
        count = len(poses)
        # One-hot pose weights with a closing frame. Seeking directly to any time gives the same pose.
        weights = np.eye(count, dtype=np.float32)
        end = weights[0] if action in ("idle", "walk", "run", "dance") else np.zeros(count, dtype=np.float32)
        model.animate(clip, np.linspace(0, report["duration"], count + 1),
                      [(node, "weights", np.vstack([weights, end]))])
    return Product(model.glb(), np.ptp(base, axis=0).tolist(), len(faces), clip,
                   report["duration"], report["speed"], report["style"])
