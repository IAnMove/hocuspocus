"""Buildings, houses, lamps, trees and televisions: real size, named parts, edited by changing one number."""
import json
import struct

import pytest

from services.procedural_3d.street_pieces import KINDS, street_glb, street_spec
from services.world3d_scene_frame import blank_scene
from services.world3d_scenes import patch_scene, store_working_scene


def read(data: bytes) -> dict:
    return json.loads(data[20:20 + struct.unpack("<I", data[12:16])[0]])


def lit(document: dict) -> set[str]:
    glowing = {index for index, material in enumerate(document["materials"]) if "emissiveFactor" in material}
    return {node["name"] for node in document["nodes"] if "mesh" in node and document["meshes"][node["mesh"]]["primitives"][0]["material"] in glowing}


@pytest.mark.parametrize("kind", KINDS)
def test_every_piece_stands_on_the_floor_centred_at_its_size(kind):
    spec = street_spec({"kind": kind})
    boxes = [accessor for accessor in read(street_glb(spec))["accessors"] if "min" in accessor]
    low = [min(box["min"][axis] for box in boxes) for axis in range(3)]
    high = [max(box["max"][axis] for box in boxes) for axis in range(3)]
    assert low[1] == pytest.approx(0, abs=1e-3) and high[1] >= spec["height"] - .05
    assert (high[0] - low[0]) == pytest.approx(spec["width"], abs=.5) and low[0] == pytest.approx(-high[0], abs=.05)


def test_exact_windows_are_lit_and_a_larger_share_only_adds():
    assert lit(read(street_glb(street_spec({"kind": "building", "floors": 4, "lit": [[2, 2], [0, 3]]})))) == {"window_2_2", "window_0_3"}
    few, many = (lit(read(street_glb(street_spec({"kind": "building", "lit": share})))) for share in (.2, .6))
    assert few and few < many
    assert not lit(read(street_glb(street_spec({"kind": "building", "lit": 0}))))
    assert lit(read(street_glb(street_spec({"kind": "tv"})))) == {"screen"}


@pytest.mark.parametrize("value, said", [
    ({"kind": "building", "height": 9}, "height does not apply"), ({"kind": "tree", "lit": 1}, "lit does not apply"),
    ({"kind": "building", "floors": 40}, "from 1 to 12"), ({"kind": "building", "lit": [[9, 0]]}, "columns 0-3"),
    ({"kind": "tv", "lit": [[0, 0]]}, "share from 0 to 1"), ({"kind": "tv", "color": "red"}, "#rrggbb"),
    ({"kind": "building", "width": 1}, "at least 2 m"),
])
def test_a_number_that_does_not_fit_says_which(value, said):
    with pytest.raises(ValueError, match=said):
        street_spec(value)


def test_a_scene_keeps_the_numbers_and_one_changed_number_makes_the_piece_again(tmp_path):
    (tmp_path / "town").mkdir()

    def folder(workspace=""):
        return str(tmp_path / workspace)

    def tower(viewed):
        return next(slot for slot in viewed["document"]["slots"] if slot["id"] == "tower")
    scene = store_working_scene("town", blank_scene({}), folder, template_id="blank")
    first = patch_scene("town", scene["sceneId"], folder, {"bindings": [{"object_id": "tower", "add": True, "furniture": {"kind": "building", "floors": 3}}]}, 1)
    second = patch_scene("town", scene["sceneId"], folder, {"bindings": [{"object_id": "tower", "furniture": {"kind": "building", "floors": 5}}]}, 2)
    assert tower(first)["furniture"]["floors"] == 3 and tower(second)["furniture"]["floors"] == 5
    assert tower(first)["sourceUrl"] != tower(second)["sourceUrl"]
    assert tower(second)["scale"] / tower(first)["scale"] == pytest.approx((.3 + 5 * 2.9 + .2) / (.3 + 3 * 2.9 + .2), abs=.01)
