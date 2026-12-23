"""Foam puppets: a model that keeps its card, made in the workshop and talking in Video 3D without a Character Kit."""
from __future__ import annotations

import shutil
from pathlib import Path

import pytest

from services.world3d_scenes import World3DSceneError
from services.world_workshop import catalog, convert, recipes, runtime
from services.world_workshop.commands import CATALOG, COMPOSE, MAKE
from tests.test_world3d_templates import call, post
from tests.test_world_workshop import MILL, lab  # noqa: F401
from tests.test_world_workshop_models import object_report, unpack

ROOT = Path(__file__).parents[1]
CARD = {"name": "Ramiro", "head": {"color": "#e8762c"}}
FOAM = {"id": "skin", "vertices": [[0, -.5, 0], [1, -.5, 0], [0, 1.5, 0]], "normals": [[0, 0, 1]] * 3,
        "triangles": [[0, 1, 2]], "colors": [[1, .5, 0]] * 3}
DATA = {"presets": ["windmill"], "shapes": [], "components": [], "limits": {}, "drawing": True,
        "puppets": [{"id": "fermin", "name": "Fermín", "what": "a grumpy neighbour"}]}


@pytest.fixture
def studio(lab, monkeypatch):  # noqa: F811
    client, folder, _ = lab
    sent = []

    def tool(_, request):
        sent.append(request)
        if "guide" in request:
            return {"guide": "Write a card."}, b""
        if "puppet" not in request:
            return object_report(), b""
        chosen = request["puppet"]
        return {"puppet": {"version": 1, **({"card": chosen["card"]} if "card" in chosen else {"cast": chosen["preset"]})}, "pieces": [FOAM]}, b""

    monkeypatch.setattr(runtime, "invoke", tool)
    monkeypatch.setattr(catalog, "features", lambda _: DATA)
    return client, folder, sent


def test_the_plain_foam_model_stands_on_the_floor_and_keeps_the_card():
    product = convert.lowpoly("fermin", {"puppet": {"version": 1, "cast": "fermin"}, "pieces": [FOAM]})
    body, array, _ = unpack(product.data)
    assert body["scenes"][0]["extras"]["hocusPuppet"] == {"version": 1, "cast": "fermin", "floor": -.5}
    assert array(body["meshes"][0]["primitives"][0]["attributes"]["POSITION"])[1::3].tolist() == [0, 0, 2]
    assert product.size == [1, 2, 0] and product.triangles == 1


def test_a_ready_puppet_and_a_described_one_go_through_the_shared_commands(studio):
    client, folder, sent = studio
    assert call(client, CATALOG, {"guide": "puppet"}, mcp=True)["result"]["guide"] == "Write a card."
    listed = call(client, CATALOG, {"source": "lowpoly64"})["result"]["providers"]["lowpoly64"]
    assert listed["puppets"] == DATA["puppets"]
    ready = call(client, MAKE, {"source": "lowpoly64", "preset": "fermin"}, "ready", mcp=True)["result"]
    assert sent[-1] == {"puppet": {"preset": "fermin"}}
    mark = unpack((folder / ready["model"]["file"]).read_bytes())[0]["scenes"][0]["extras"]["hocusPuppet"]
    assert mark["cast"] == "fermin" and ready["binding"]["height"] == pytest.approx(2 * catalog.PUPPET_SCALE), "puppets keep their size next to each other"
    call(client, MAKE, {"source": "lowpoly64", "design": {"puppet": CARD}}, "new")
    assert sent[-1] == {"puppet": {"card": CARD}}


@pytest.mark.parametrize("item", [{"preset": "fermin", "design": {"puppet": CARD}}, {"design": {"puppet": CARD, "name": "x"}},
                                  {"design": {"puppet": {"name": "no head"}}}, {"preset": "fermin", "finish": "ps3"}])
def test_a_puppet_is_one_card_or_one_preset_and_nothing_else(item):
    with pytest.raises(World3DSceneError) as caught:
        recipes._design(item, DATA)
    assert caught.value.code in {"workshop_design", "workshop_recipe"}


def test_an_older_lowpoly64_asks_for_the_update():
    with pytest.raises(World3DSceneError) as caught:
        recipes._design({"design": {"puppet": CARD}}, {**DATA, "puppets": []})
    assert caught.value.code == "workshop_update"


def test_a_puppet_talks_without_a_kit_and_looks_where_it_is_told(studio):
    client, _, _ = studio
    items = [{"id": "fermin", "source": "lowpoly64", "preset": "fermin"}, {"id": "mill", **MILL, "position": [2, 0, -2]}]
    scene = call(client, COMPOSE, {"items": items, "duration": 6}, "stage")["result"]["scene"]
    lines = [{"start": 3, "cues": [{"start": 0, "end": .4, "value": "D"}, {"start": .4, "end": .4, "value": "A"}]},
             {"start": 1, "cues": [{"start": 0, "end": .3, "viseme": "O"}]}]
    ask = {"scene_id": scene["sceneId"], "base_revision": scene["revision"], "object_id": "fermin", "lines": lines}
    reply = call(client, "world3d.scene.talk", ask, "talk", mcp=True)["result"]["scene"]
    assert reply["talk"] == {"objectId": "fermin", "cues": 2, "tracks": []}
    speech = next(slot for slot in reply["document"]["slots"] if slot["id"] == "fermin")["speech"]
    assert [(clip["start"], clip.get("end")) for clip in speech["clips"]] == [(1, 3), (3, None)], "lines in order, each until the next"
    assert speech["clips"][0]["cues"] == [{"start": 0, "end": .3, "viseme": "O"}]
    refused = post(client, "world3d.scene.talk", {**ask, "base_revision": reply["revision"], "object_id": "mill"}, "mill")
    assert refused.status_code in {404, 422}, "any other model still needs a kit"
    looking = call(client, "world3d.scene.patch", {"scene_id": scene["sceneId"], "base_revision": reply["revision"],
                                                   "bindings": [{"object_id": "fermin", "gaze": "camera"}]}, "look")["result"]["scene"]
    assert next(slot for slot in looking["document"]["slots"] if slot["id"] == "fermin")["gaze"] == "camera"


def test_the_bridge_makes_foam_from_the_puppet_code_this_version_ships(tmp_path):
    node, three = shutil.which("node"), ROOT / "ui/node_modules/three"
    if not node or not three.exists():
        pytest.skip("Needs Node.js and the installed interface")
    (tmp_path / "node_modules").mkdir()
    (tmp_path / "node_modules/three").symlink_to(three, target_is_directory=True)
    (tmp_path / "package.json").write_text('{"type":"module"}')
    studio = tmp_path / "src/modules/puppets"
    shutil.copytree(ROOT / "ui/src/vendor/lowpoly-puppets", studio)
    (studio / "guide.js").write_text("export const puppetGuide = language => 'Write a card in ' + language\n")
    (tmp_path / "object-api.js").write_text(
        "export const capabilities = () => ({ templates: [], shapes: [], components: [], limits: {} })\nexport const compile = () => {}\n"
        "export const sampleMotion = compile\nexport const inspect = compile\nexport const exportGLB = compile\n")
    tool = runtime.Provider("lowpoly64", tmp_path, Path(node))
    assert "borrasca" in {row["id"] for row in runtime.invoke(tool, {"catalog": True})[0]["puppets"]}
    assert runtime.invoke(tool, {"guide": "puppet", "finish": "ps2plus", "technique": "relief"})[0]["guide"].startswith("Write a card")
    report, _ = runtime.invoke(tool, {"puppet": {"preset": "borrasca"}})
    product = convert.lowpoly("borrasca", report)
    assert .5 < product.size[1] < 4 and product.triangles > 500 and len(product.data) < 4_000_000
