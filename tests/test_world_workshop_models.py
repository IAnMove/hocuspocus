"""Portable model contract tests. Neither companion project is a dependency of CI."""
from __future__ import annotations

import json
import shutil
import subprocess
from dataclasses import replace
from io import BytesIO
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from services.procedural_3d.glb_clips import glb_clips
from services.procedural_3d.glb_container import parse_glb_container
from services.procedural_3d.glb_inspector import inspect_glb_bytes
from services.world3d_scenes import World3DSceneError
from services.world_workshop import catalog, convert, recipes, runtime
from services.world_workshop.gltf import Model


def object_report():
    return {
        "triangles": 1, "bounds": {"size": [1, 1, 0]},
        "materials": [{"id": "red", "color": "#ff0000"}],
        "pieces": [{"id": "sign", "material": "red",
                    "transform": {"position": [1, 0, 0], "quaternion": [0, 0, 0, 1], "scale": [1, 1, 1]},
                    "mesh": {"vertices": [[0, 0, 0], [1, 0, 0], [0, 1, 0]], "normals": [[0, 0, 1]] * 3,
                             "triangles": [[0, 1, 2]], "colors": [[1, .5, 1]] * 3}}],
        "motion": {"times": [0, .5, 1], "tracks": {"sign": {
            "translation": [[1, 0, 0], [2, 0, 0], [1, 0, 0]], "scale": [[1, 1, 1]] * 3}}},
    }


def actor_report():
    description = {"vertices": 3, "indices": 3, "frames": 2, "duration": 1, "speed": 1.5, "style": "test"}
    xyz = np.array([[0, 0, -.2], [1, 0, -.2], [0, 2, -.2]], dtype="<f4")
    normals = np.array([[0, 0, -1]] * 3, dtype="<f4")
    colors = np.array([[.5, 1, .5, 1]] * 3, dtype="<f4")
    triangles = np.array([0, 1, 2], dtype="<u4")
    return description, b"".join(v.tobytes() for v in (xyz, normals, colors, triangles, xyz, normals, xyz + .25, normals))


def unpack(data):
    parsed = parse_glb_container(data, max_json_bytes=1024 * 1024, max_chunks=2)
    assert not parsed.issues
    manifest = json.loads(parsed.json_bytes)

    def array(index):
        accessor = manifest["accessors"][index]
        view = manifest["bufferViews"][accessor["bufferView"]]
        dtype = "<f4" if accessor["componentType"] == 5126 else "<u4"
        return np.frombuffer(parsed.bin_bytes, dtype=dtype, count=view["byteLength"] // 4, offset=view["byteOffset"])

    return manifest, array, parsed.bin_bytes


def test_articulated_parts_are_not_double_transformed_and_unprinted_parts_need_no_uv(tmp_path):
    product = convert.lowpoly("sign", object_report())
    assert product.seconds == 1
    report = inspect_glb_bytes(product.data)
    assert report.status == "valid" and report.total_triangles == 1
    path = tmp_path / "model.glb"
    path.write_bytes(product.data)
    assert glb_clips(path) == ["Motion"]
    body, array, _ = unpack(product.data)
    assert body["nodes"][0]["translation"] == [1, 0, 0]
    primitive = body["meshes"][0]["primitives"][0]
    assert "TEXCOORD_0" not in primitive["attributes"]
    assert array(primitive["attributes"]["POSITION"])[0] == 0
    clip = body["animations"][0]
    assert [row["target"]["path"] for row in clip["channels"]] == ["translation"]
    assert array(clip["samplers"][0]["output"])[::3].tolist() == [1, 2, 1]


def test_palette_and_uvs_keep_the_print_upright_and_embedded():
    data = object_report()
    data["materials"][0]["texture"] = {"width": 2, "height": 2, "palette": ["#ff0000", "#00ff00"], "rows": ["00", "11"]}
    data["pieces"][0]["mesh"]["uv"] = [[0, 0], [1, 0], [0, 1]]
    body, array, blob = unpack(convert.lowpoly("sign", data).data)
    view = body["bufferViews"][body["images"][0]["bufferView"]]
    image = Image.open(BytesIO(blob[view["byteOffset"]:])).convert("RGB")
    assert image.getpixel((0, 0)) == (0, 255, 0)
    assert array(body["meshes"][0]["primitives"][0]["attributes"]["TEXCOORD_0"])[1::2].tolist() == [1, 1, 0]
    assert body["samplers"][0]["magFilter"] == 9728


@pytest.mark.parametrize(("action", "last"), [("walk", [1, 0]), ("wave", [0, 0])])
def test_godot_pose_keeps_authored_height_facing_winding_and_seeking(action, last):
    product = convert.skell("actor", action, *actor_report())
    assert inspect_glb_bytes(product.data).status == "valid"
    body, array, _ = unpack(product.data)
    primitive = body["meshes"][0]["primitives"][0]
    assert array(primitive["indices"]).tolist() == [0, 2, 1]
    assert array(primitive["attributes"]["POSITION"])[2] == pytest.approx(.2)
    assert array(primitive["attributes"]["COLOR_0"])[0] == pytest.approx(.21404, abs=.0001)
    assert product.size == [1, 2, 0]
    assert len(primitive["targets"]) == 2 and body["meshes"][0]["weights"] == [0, 0]
    animated = body["animations"][0]
    assert animated["channels"][0]["target"]["path"] == "weights"
    assert array(animated["samplers"][0]["output"]).tolist() == [1, 0, 0, 1, *last]


def test_rejects_bad_frames_and_reports_a_style_that_would_corrupt_motion():
    report, frames = actor_report()
    with pytest.raises(ValueError, match="Incomplete"):
        convert.skell("actor", "walk", report, frames[:-1])
    with pytest.raises(World3DSceneError, match="still"):
        convert.skell("actor", "walk", {"error": "topology"}, b"")
    with pytest.raises(World3DSceneError, match="UNKNOWN_TEMPLATE"):
        convert.lowpoly("prop", {"error": "design", "issues": ["UNKNOWN_TEMPLATE"]})


def test_optional_tools_are_disconnected_by_default(tmp_path, monkeypatch):
    for name in runtime.ENV.values():
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("HOCUS_WORLD_WORKSHOP_CONFIG", str(tmp_path / "absent"))
    monkeypatch.setattr(subprocess, "run", lambda *a, **k: pytest.fail("no child process"))
    assert catalog.catalog()["providers"] == {key: {"available": False, "reason": "configure"} for key in catalog.SOURCES}
    with pytest.raises(World3DSceneError, match="configure"):
        runtime.invoke(runtime.provider("skell"), {})


def test_process_receives_only_fixed_paths_and_json_not_provider_credentials(tmp_path, monkeypatch):
    import sys

    tool = runtime.Provider("lowpoly64", tmp_path, runtime.Path(sys.executable))
    assert tool.missing() == "project"
    (tmp_path / "object-api.js").touch()
    assert tool.missing() == "npm_ci"
    (tmp_path / "node_modules/three").mkdir(parents=True)
    (tmp_path / "node_modules/three/package.json").touch()
    assert not tool.missing()
    monkeypatch.setenv("MODEL_CREDENTIAL", "private")
    monkeypatch.setenv("NODE_OPTIONS", "private")
    payload = {"design": {"program": "text on a sign"}}

    def run(argv, **kwargs):
        assert not kwargs.get("shell") and "private" not in kwargs["env"].values()
        assert argv[0] == tool.binary and argv[-2] == tmp_path
        assert json.loads((argv[-1] / "request.json").read_text()) == payload
        (argv[-1] / "report.json").write_text('{"ok":true}')
        return subprocess.CompletedProcess(argv, 0)

    monkeypatch.setattr(subprocess, "run", run)
    assert runtime.invoke(tool, payload) == ({"ok": True}, b"")
    assert replace(tool, binary=None).missing() == "node"


def test_character_preset_cannot_leave_the_examples_folder(tmp_path):
    folder = tmp_path / "visor/ejemplos"
    folder.mkdir(parents=True)
    (tmp_path / "private.json").write_text('{"secret":"not for the client"}')
    (folder / "star.json").write_text('{"pintor":"anime3d","colores":{"piel":2}}')
    tool = runtime.Provider("skell", tmp_path, None)
    with pytest.raises(World3DSceneError):
        catalog.example(tool, "../../private")
    assert catalog.example(tool, "star")["pintor"] == "anime3d"


@pytest.mark.parametrize("value", [{"__proto__": {}}, {"nested": [{"constructor": {}}]}, {"x": float("nan")},
                                   {"text": "a" * 25000}])
def test_recipe_limits_apply_before_the_engine(value):
    with pytest.raises(World3DSceneError):
        recipes.bounded(value)


def drawn_glb(clip=False):
    model = Model("drawn")
    model.mesh("part", [[0, 0, 0], [1, 0, 0], [0, 1, 0]], [[0, 0, 1]] * 3, [[0, 1, 2]], [[1, 1, 1]] * 3, model.material("paint"))
    if clip:
        model.animate("blades_spin", [0, 2], [(0, "translation", [[0, 0, 0], [1, 0, 0]])])
    return model.glb()


@pytest.mark.parametrize(("clip", "name", "seconds"), [(False, "", 0), (True, "blades_spin", 2)])
def test_an_exported_model_keeps_its_own_bytes_and_clip(clip, name, seconds):
    data = drawn_glb(clip)
    made = convert.lowpoly("x", {"glb": True, "bounds": {"size": [1, 1, 0]}, "triangles": 1}, data)
    assert made.data == data and (made.clip, made.seconds) == (name, seconds)
    with pytest.raises(ValueError):
        convert.lowpoly("x", {"glb": True, "bounds": {"size": [1, 1, 0]}, "triangles": 1}, data[:40])


def test_a_refused_drawing_names_the_part_and_the_correction():
    issue = {"code": "INVALID_DRAWING", "path": "/draw/3", "piece": "leg", "suggestion": "Sizes start at 1 cm."}
    with pytest.raises(World3DSceneError, match="leg · /draw/3 · INVALID_DRAWING · Sizes start at 1 cm."):
        convert.lowpoly("x", {"error": "design", "issues": [issue]})


STROKES = {"name": "Box", "draw": ["a #112233 box 0,5,0 10,10,10"]}


def test_a_plain_recipe_is_sent_as_before_and_only_drawings_and_finishes_add_fields():
    data = {"presets": ["mill"], "drawing": True}
    ask = lambda item: recipes._design(item, data)
    assert ask({"preset": "mill"}) == {"design": {"template": "mill"}, "animate": True}
    assert ask({"preset": "mill", "finish": "ps3"}) == {"design": {"template": "mill"}, "animate": True, "finish": "ps3"}
    assert ask({"design": STROKES}) == {"design": STROKES, "animate": True, "finish": "ps2plus", "subject": "object"}
    assert ask({"design": STROKES, "subject": "actor", "finish": "psx"})["subject"] == "actor"


@pytest.mark.parametrize(("item", "code"), [
    ({"design": STROKES, "preset": "mill"}, "workshop_design"),
    ({"design": {**STROKES, "program": "a=box(1,1,1)"}}, "workshop_design"),
    ({"preset": "mill", "subject": "actor"}, "workshop_recipe"),
])
def test_a_drawing_is_not_mixed_with_a_ready_object(item, code):
    with pytest.raises(World3DSceneError) as caught:
        recipes._design(item, {"presets": ["mill"], "drawing": True})
    assert caught.value.code == code


@pytest.mark.parametrize("item", [{"design": STROKES}, {"preset": "mill", "finish": "ps2"}])
def test_an_older_lowpoly64_asks_for_the_update_and_still_makes_its_presets(item):
    old = {"presets": ["mill"]}
    assert recipes._design({"preset": "mill"}, old)
    with pytest.raises(World3DSceneError, match="0.10") as caught:
        recipes._design(item, old)
    assert caught.value.code == "workshop_update"


def test_the_bridge_runs_the_tool_it_is_given(tmp_path):
    """The real bridge in Node, with a stand-in for the project's public functions."""
    node = shutil.which("node")
    if not node:
        pytest.skip("Node.js is not installed")
    (tmp_path / "node_modules/three").mkdir(parents=True)
    (tmp_path / "package.json").write_text('{"type":"module"}')
    (tmp_path / "node_modules/three/package.json").write_text('{"name":"three","main":"index.cjs"}')
    (tmp_path / "node_modules/three/index.cjs").write_text("module.exports={Matrix4:class{},Quaternion:class{},Vector3:class{}}")
    (tmp_path / "object-api.js").write_text("""
export const capabilities = () => ({ templates: [{ id: 'mill' }], shapes: [], components: [], limits: {} })
export const compile = () => { throw Error('not used') }
export const sampleMotion = compile
export const inspect = recipe => ({ bounds: { size: [recipe.finish.length, 2, 3] } })
export const drawingGuide = (...parts) => parts.join(' ')
export const draw = (input, options) => input.draw[0] === 'bad'
  ? { ok: false, issues: [{ code: 'C', path: '/draw/0', piece: 'p', suggestion: 'fix', measure: {} }] }
  : { ok: true, bounds: { size: [1, 1, 1] }, design: { options } }
export const exportGLB = (recipe, options) => ({ ok: true, stats: { triangles: 7 }, glb: Buffer.from(JSON.stringify([recipe, options])) })
""")
    tool = runtime.Provider("lowpoly64", tmp_path, Path(node))
    assert runtime.invoke(tool, {"catalog": True})[0]["drawing"] is True
    assert runtime.invoke(tool, {"guide": "actor", "finish": "ps3", "technique": "relief"})[0] == {"guide": "actor ps3 relief"}
    report, data = runtime.invoke(tool, {"design": STROKES, "finish": "ps2", "subject": "set", "animate": True})
    assert report == {"glb": True, "bounds": {"size": [1, 1, 1]}, "triangles": 7}
    assert json.loads(data) == [{"options": {"profile": "set", "finish": "ps2"}}, {"animation": True}]
    report, data = runtime.invoke(tool, {"design": {"template": "mill"}, "finish": "ps3", "animate": False})
    assert report["bounds"]["size"] == [3, 2, 3] and json.loads(data) == [{"template": "mill", "finish": "ps3"}, {"animation": False}]
    refused, _ = runtime.invoke(tool, {"design": {"draw": ["bad"]}, "finish": "ps2", "subject": "object", "animate": True})
    assert refused == {"error": "design", "issues": [{"code": "C", "path": "/draw/0", "piece": "p", "suggestion": "fix"}]}
