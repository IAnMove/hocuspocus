"""Exercise the shared Video 3D commands, model storage and real layout without requiring either editor."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from services.asset_manifest import sidecar_path
from services.mcp_profiles import SERIES_TOOLS
from services.procedural_3d.glb_inspector import inspect_glb
from services.world3d_template_commands import command_catalog
from services.world_workshop import catalog, production, runtime
from services.world_workshop.commands import CATALOG, COMPOSE, MAKE
from tests.test_world3d_templates import call, client_for, post
from tests.test_world_workshop_models import STROKES, actor_report, drawn_glb, object_report, unpack


@pytest.fixture
def lab(tmp_path, monkeypatch):
    client, root = client_for(tmp_path)
    examples = tmp_path / "visor/ejemplos"
    examples.mkdir(parents=True)
    (examples / "luz.json").write_text('{"pintor":"test","semilla":42}', encoding="utf-8")
    (examples / "bad.json").write_text("?", encoding="utf-8")
    providers = {
        "skell": {"styles": ["test"], "moods": ["contento"], "gestures": ["wave"]},
        "lowpoly64": {"presets": ["windmill"], "shapes": ["box"], "components": ["wing"], "limits": {}},
    }
    calls = []

    def make(tool, request):
        calls.append(request)
        return actor_report() if tool.source == "skell" else (object_report(), b"")

    monkeypatch.setattr(runtime, "provider", lambda key: runtime.Provider(key, tmp_path, None))
    monkeypatch.setattr(runtime.Provider, "missing", lambda self: "")
    monkeypatch.setattr(catalog, "features", lambda tool: providers[tool.source])
    monkeypatch.setattr(runtime, "invoke", make)
    return client, Path(root("studio")), calls


MILL = {"source": "lowpoly64", "preset": "windmill"}
LUZ = {"source": "skell", "preset": "luz"}


def test_series_catalog_and_http_describe_the_same_workshop(lab):
    client, folder, calls = lab
    tools = {entry["name"]: entry for entry in command_catalog()}
    assert {CATALOG, MAKE, COMPOSE} <= set(SERIES_TOOLS) & set(tools)
    assert not tools[CATALOG]["mutation"] and tools[MAKE]["mutation"] and tools[COMPOSE]["mutation"]
    assert "$ref" not in json.dumps(tools[COMPOSE]["inputSchema"])
    result = call(client, CATALOG, {}, mcp=True)["result"]
    assert call(client, CATALOG, {})["result"] == result
    assert "meadow" in result["settings"] and "golden" in result["lights"]
    assert result["providers"]["skell"]["presets"] == [{"id": "luz", "style": "test"}]
    assert result["providers"]["lowpoly64"]["presets"] == [{"id": "windmill", "height": 5.7}]
    assert str(folder.parent) not in json.dumps(result)
    assert not calls and not list(folder.glob("*.glb"))


def test_make_returns_a_reusable_binding_and_receipt_without_creating_a_scene(lab):
    client, folder, calls = lab
    assert post(client, MAKE, LUZ).status_code == 409
    args = {**LUZ, "height": 1.8, "action": "wave", "mood": "contento"}
    answer = call(client, MAKE, args, "wave", mcp=True)["result"]
    assert answer["binding"]["clipPlayback"] == {"loop": False, "speed": 1.0}
    assert answer["slot"]["clip"]["name"] == "Wave"
    assert answer["slot"]["sourceUrl"] == answer["model"]["url"]
    assert answer["binding"]["height"] == 1.8
    model = folder / answer["model"]["file"]
    assert inspect_glb(model).status == "valid"
    assert answer["binding"]["source_url"] == f"/api/v1/file/{model.name}?workspace=studio"
    manifest = json.loads(sidecar_path(model).read_text(encoding="utf-8"))
    assert manifest["params"]["workshop"]["recipe"]["semilla"] == 42
    assert call(client, MAKE, args, "wave")["replayed"]
    assert post(client, MAKE, {**args, "height": 2}, "wave").status_code == 409
    assert len(calls) == 1
    assert call(client, "world3d.receipt", {"operation": MAKE, "intent_id": "wave"})["result"]
    assert not list(folder.glob("*.scene.json"))


def test_compose_mounts_a_real_scene_reuses_meshes_and_can_publish(lab):
    client, folder, calls = lab
    args = {"items": [{"id": "actor", **LUZ, "position": [-1.5, 0, 1], "to": [1.5, 0, 1]},
                      {"id": "mill", **MILL, "height": 3}, {"id": "other", **MILL, "height": 2}],
            "setting": "meadow", "duration": 4, "width": 720, "height": 1280}
    result = call(client, COMPOSE, args, "first", mcp=True)["result"]
    assert call(client, COMPOSE, args, "first")["replayed"]
    assert len(calls) == 2 and calls[0]["action"] == "walk"
    scene = result["scene"]
    assert not scene["pending"] and scene["revision"] == 1
    assert not any(w.startswith("camera_inside_geometry") for w in scene["warnings"])
    actor, mill, other, terrain = scene["document"]["slots"]
    assert actor["slot"] == "subject_1" and actor["clip"]["name"] == "Walk"
    assert actor["clipPlayback"] == {"loop": True, "speed": .5}
    assert actor["motion"]["to"] == [1.5, 0, 1] and actor["motion"]["faceTravel"]
    assert mill["sourceUrl"] == other["sourceUrl"] and mill["scale"] > other["scale"]
    assert terrain["id"] == "landscape" and not terrain["grounded"]
    assert len(list(folder.glob("*.glb"))) == 3
    assert not list(folder.glob(".workshop-*"))
    call(client, "world3d.scene.publish", {"scene_id": scene["sceneId"], "name": "First"}, "publish")
    assert len(list(folder.glob("*.scene.json"))) == 1


@pytest.mark.parametrize(("framing", "anchor"), [("portrait", "head"), ("follow", "center")])
def test_follow_uses_the_named_actor_rest_anchor_and_adapts_to_vertical_video(lab, framing, anchor):
    client, _, _ = lab
    data = {"items": [{"id": "box", **MILL}, {"id": "lead", **LUZ}, {"id": "guest", **LUZ}],
            "setting": "studio", "framing": framing, "focus": "guest"}
    camera = call(client, COMPOSE, data, "move")["result"]["scene"]["document"]["camera"]
    assert camera["family"] == "follow"
    track = camera["framing"]
    assert track["targetSlot"] == "guest" and track["anchor"] == anchor
    assert track["track"] == "rest" and track["relativeToFacing"] is False
    assert track["from"][2] > track["to"][2]
    vertical = call(client, COMPOSE, {**data, "width": 360, "height": 1280}, "tall")["result"]
    assert vertical["scene"]["document"]["camera"]["framing"]["to"][2] > track["to"][2]
    assert post(client, COMPOSE, {**data, "focus": "unknown"}, "no").status_code == 422


@pytest.mark.parametrize("setting", ["meadow", "alpine", "orchard"])
def test_landscape_has_a_real_path_and_separate_trees_and_is_seeded(setting):
    data = production.landscape(setting, 17)
    assert data == production.landscape(setting, 17)
    assert data != production.landscape(setting, 18)
    body, _, _ = unpack(data.data)
    names = [node["name"] for node in body["nodes"]]
    assert {"Path", "Left grove", "Right grove", "Village"} <= set(names)
    # A single box across the whole grove occupied the clearing between the trees.
    for side in ("Left", "Right"):
        trees = [node for node in body["nodes"] if node["name"].startswith(f"{side} grove")]
        assert len({node["mesh"] for node in trees}) == 9


@pytest.mark.parametrize("data", [
    {"items": []}, {"items": [{"id": "x", **MILL}] * 17}, {"items": [{"id": "a", **MILL}] * 2},
    {"items": [{"id": "landscape", **LUZ}]}, {"items": [{"id": "a", **MILL, "position": [1, 2]}]},
    {"items": [{"id": "a", **LUZ, "preset": "../luz"}]}, {"items": [{"id": "a", **LUZ, "binary": "x"}]},
    {"items": [{"id": "a", **MILL, "design": {"__proto__": {}}}]},
    {"items": [{"id": "a", **MILL, "design": {"parts": "x" * 25000}}]},
    {"items": [{"id": "a", **MILL}, {"id": "b", **LUZ, "preset": "missing"}]},
    {"items": [{"id": "a", **LUZ}], "duration": 0}, {"items": [{"id": "a", **LUZ}], "width": 321},
])
def test_bad_request_never_executes_an_adapter_or_writes_models(lab, data):
    client, folder, calls = lab
    assert post(client, COMPOSE, data, "test").status_code == 422
    assert not calls and not list(folder.glob("*.glb"))


def test_model_collision_rolls_back_only_new_files(lab):
    client, folder, _ = lab
    actor = call(client, MAKE, LUZ, "actor")["result"]["model"]
    existing = folder / actor["file"]
    existing.write_bytes(b"edited")
    args = {"items": [{"id": "mill", **MILL}, {"id": "actor", **LUZ}]}
    assert post(client, COMPOSE, args, "new").status_code == 409
    assert list(folder.glob("*.glb")) == [existing] and existing.read_bytes() == b"edited"
    assert list(folder.glob("*.meta.json")) == [sidecar_path(existing)]
    assert not list(folder.glob(".workshop-*"))


def test_scene_size_limit_is_checked_before_writing_models(lab, monkeypatch):
    client, folder, _ = lab
    monkeypatch.setattr(production, "MAX_SCENE_BYTES", 10)
    response = post(client, COMPOSE, {"items": [{"id": "mill", **MILL}]}, "too-large")
    assert response.json()["detail"]["code"] == "workshop_budget"
    assert not list(folder.glob("*.glb"))


def test_local_configuration_is_checked_before_replace_and_only_cli_accepts_paths(tmp_path, monkeypatch, capsys):
    from scripts import world_workshop as cli

    config = tmp_path / "settings/worlds.json"
    monkeypatch.setenv("HOCUS_WORLD_WORKSHOP_CONFIG", str(config))
    monkeypatch.setattr(catalog, "inspect_provider", lambda tool: {"available": True, "presets": ["mill"]})
    cli.main(["configure", "--lowpoly64", str(tmp_path)])
    assert json.loads(capsys.readouterr().out)["configured"] == {"lowpoly64": 1}
    original = config.read_bytes()
    assert json.loads(original)["lowpoly64"] == str(tmp_path.resolve())
    monkeypatch.setattr(catalog, "inspect_provider", lambda tool: {"available": False, "reason": "godot"})
    with pytest.raises(SystemExit):
        cli.main(["configure", "--skell", str(tmp_path)])
    assert config.read_bytes() == original
    assert "godot" in capsys.readouterr().err


def test_terminal_submits_the_same_intent_and_selected_workspace(tmp_path, monkeypatch, capsys):
    import io
    from scripts import world_workshop as cli

    inputs = tmp_path / "scene.json"
    inputs.write_text(json.dumps({"items": [{"id": "luz", **LUZ}], "workspace": "other"}))
    calls = []

    def open_request(request, timeout):
        calls.append((request.full_url, json.loads(request.data)))
        return io.BytesIO(b'{"result":{"scene":{}}}')

    monkeypatch.setattr(cli, "urlopen", open_request)
    cli.main(["compose", "--workspace", "studio", "--intent", "repeat", "--url", "http://localhost:9000/",
              "--input", str(inputs)])
    assert calls == [("http://localhost:9000/api/v1/world3d/templates/commands",
                      {"operation": COMPOSE, "version": 1, "intent_id": "repeat",
                       "input": {"workspace": "studio", "items": [{"id": "luz", **LUZ}]}})]
    assert "repeat" in capsys.readouterr().err


def test_a_drawing_goes_from_the_guide_to_a_model_through_the_shared_commands(lab, monkeypatch):
    client, folder, _ = lab
    sent = []

    def tool(_, request):
        sent.append(request)
        if "guide" in request:
            return {"guide": "Draw with strokes."}, b""
        return {"glb": True, "bounds": {"size": [1, 1, 0]}, "triangles": 1}, drawn_glb(clip=True)

    monkeypatch.setattr(runtime, "invoke", tool)
    monkeypatch.setattr(catalog, "features", lambda _: {"presets": ["windmill"], "shapes": [], "components": [], "limits": {}, "drawing": True})
    guide = call(client, CATALOG, {"guide": "object"}, mcp=True)["result"]
    assert guide == {"subject": "object", "finish": "ps2plus", "technique": "relief", "guide": "Draw with strokes."}
    listed = call(client, CATALOG, {"source": "lowpoly64"})["result"]["providers"]["lowpoly64"]
    assert "ps3" in listed["finishes"] and listed["subjects"] == ["object", "actor", "set"]
    args = {"source": "lowpoly64", "design": STROKES, "finish": "ps3", "height": 2}
    made = call(client, MAKE, args, "box", mcp=True)["result"]
    assert sent[-1] == {"design": STROKES, "animate": True, "finish": "ps3", "subject": "object"}
    assert (folder / made["model"]["file"]).read_bytes() == drawn_glb(clip=True)
    assert made["binding"]["height"] == 2 and made["binding"]["clipPlayback"]["loop"] is True
    assert post(client, MAKE, {**LUZ, "finish": "ps3"}, "actor").status_code == 422
