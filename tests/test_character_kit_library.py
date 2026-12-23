import json

import pytest

from services.character_kit_library import (
    CharacterKitRevisionConflict,
    delete_character_kit,
    empty_character_kit_library,
    normalize_character_kit,
    patch_character_kit,
    read_character_kit_library,
)


def asset(asset_id="luma-base", source="2026-luma.png"):
    return {
        "id": asset_id,
        "name": asset_id,
        "source": source,
        "kind": "image",
        "alphaStatus": "transparent",
        "reviewState": "approved",
    }


def kit():
    return {
        "version": 1,
        "id": "luma",
        "name": "Luma",
        "style": "cutout",
        "identityReference": asset("luma-ref"),
        "base": asset(),
        "poses": {"point": asset("luma-point", "luma-point.png")},
        "mouth": {"closed": asset("mouth-closed", "mouth-closed.png"), "wide": asset("mouth-wide", "mouth-wide.png")},
        "eyes": {"blink": asset("eyes-blink", "eyes-blink.png")},
        "anchors": {"base": {"mouth": {"offsetX": 1.5, "offsetY": -2, "scale": .12, "rotation": 0}}},
        "provenance": [{"method": "hocuspocus-image", "prompt": "paper cutout girl"}],
    }


def test_character_kit_normalizes_reusable_assets_and_pose_anchor():
    normalized = normalize_character_kit(kit())
    assert normalized["mouth"]["wide"]["reviewState"] == "approved"
    assert normalized["anchors"]["base"]["mouth"]["offsetX"] == 1.5
    assert normalized["provenance"][0]["method"] == "hocuspocus-image"


def test_character_kit_normalizes_per_state_mouth_anchors_with_legacy_fallback():
    value = kit()
    value["anchors"]["base"]["mouthStates"] = {
        "wide": {"offsetX": 3, "offsetY": -4, "scale": .2, "rotation": 1},
        "round": {"offsetX": 2, "offsetY": -5, "scale": .18, "rotation": 0},
    }
    normalized = normalize_character_kit(value)
    assert normalized["anchors"]["base"]["mouth"]["offsetX"] == 1.5
    assert normalized["anchors"]["base"]["mouthStates"]["wide"]["offsetX"] == 3


def test_character_kit_rejects_unknown_mouth_state_anchor():
    value = kit()
    value["anchors"]["base"]["mouthStates"] = {
        "smile": {"offsetX": 0, "offsetY": 0, "scale": .2, "rotation": 0},
    }
    with pytest.raises(ValueError, match="invalid mouth states"):
        normalize_character_kit(value)


def test_character_kit_rejects_browser_only_sources():
    value = kit()
    value["base"]["source"] = "blob:http://localhost/transient"
    with pytest.raises(ValueError, match="persistent source"):
        normalize_character_kit(value)


def test_character_kit_library_is_atomic_and_revision_guarded(tmp_path):
    first = patch_character_kit(tmp_path, "luma", kit(), base_revision=0)
    assert first["revision"] == 1
    assert read_character_kit_library(tmp_path)["kits"]["luma"]["name"] == "Luma"
    with pytest.raises(CharacterKitRevisionConflict):
        patch_character_kit(tmp_path, "luma", kit(), base_revision=0)
    assert not list(tmp_path.glob("*.tmp"))


def test_character_kit_delete_preserves_other_kits(tmp_path):
    first = patch_character_kit(tmp_path, "luma", kit(), base_revision=0)
    other = {**kit(), "id": "brin", "name": "Brin"}
    second = patch_character_kit(tmp_path, "brin", other, base_revision=first["revision"])
    final = delete_character_kit(tmp_path, "luma", base_revision=second["revision"])
    assert set(final["kits"]) == {"brin"}
    assert final["activeId"] == "brin"
    stored = json.loads((tmp_path / ".character-kit-library-v1.json").read_text())
    assert stored["revision"] == 3


def test_empty_library_has_stable_contract():
    assert empty_character_kit_library() == {"version": 1, "revision": 0, "activeId": "", "kits": {}}


def test_pose_dimensions_survive_library_normalization():
    value = kit()
    value["base"].update(width=864, height=1152)
    restored = normalize_character_kit(json.loads(json.dumps(normalize_character_kit(value))))
    assert (restored["base"]["width"], restored["base"]["height"]) == (864, 1152)


@pytest.mark.parametrize("width,height", [(0, 800), (True, 800), (1.5, 800), (800, None), (800, 65537)])
def test_pose_dimensions_reject_invalid_sizes(width, height):
    value = kit()
    value["base"].update(width=width, height=height)
    with pytest.raises(ValueError, match="pixel dimension"):
        normalize_character_kit(value)


def test_a_pose_may_carry_its_own_blink_and_a_blob_is_refused(tmp_path):
    import pytest
    from services.character_kit_library import normalize_character_kit
    kit = {"id": "lola", "name": "Lola", "style": "cutout", "base": {"id": "b", "name": "Lola", "source": "/api/v1/file/b.png?workspace=w", "reviewState": "approved"},
           "poses": {}, "mouth": {}, "eyes": {}, "anchors": {"base": {"mouth": {"offsetX": 0, "offsetY": -20, "scale": 0.05, "rotation": 0},
                                                                     "blinkSource": "/api/v1/file/kit-lola-base-blink-1.png?workspace=w"}}}
    assert normalize_character_kit(kit)["anchors"]["base"]["blinkSource"].endswith("blink-1.png?workspace=w")
    kit["anchors"]["base"]["blinkSource"] = "blob:http://x/1"
    with pytest.raises(ValueError, match="persistent"):
        normalize_character_kit(kit)


def test_a_pose_keeps_the_flat_rig_placement_source():
    from services.character_kit_library import normalize_character_kit
    mouth = {"offsetX": 0, "offsetY": -20, "scale": 0.05, "rotation": 0}
    kit = {"id": "lola", "name": "Lola", "style": "cutout",
           "base": {"id": "b", "name": "Lola", "source": "/api/v1/file/b.png?workspace=w", "reviewState": "approved"},
           "poses": {}, "mouth": {}, "eyes": {},
           "anchors": {"base": {"mouth": mouth, "eyesSource": "landmarks", "mouthSource": "whites",
                                "brows": [[10, 20, 30, 40], [50.2, 20, 80, 41]]}}}
    saved = normalize_character_kit(kit)["anchors"]["base"]
    assert saved["eyesSource"] == "landmarks" and saved["mouthSource"] == "whites"
    assert saved["brows"] == [[10, 20, 30, 40], [50, 20, 80, 41]]
    kit["anchors"]["base"]["eyesSource"] = "guess"
    with pytest.raises(ValueError, match="eyesSource"):
        normalize_character_kit(kit)


def test_a_kit_keeps_asymmetric_true_and_drops_anything_else():
    from services.character_kit_library import normalize_character_kit as normalize_kit
    base = {"version": 1, "id": "ana", "name": "Ana", "style": "cutout"}
    assert normalize_kit({**base, "asymmetric": True}).get("asymmetric") is True
    assert "asymmetric" not in normalize_kit({**base, "asymmetric": False})
    assert "asymmetric" not in normalize_kit(base)


def test_saved_portraits_have_stable_order_and_do_not_replace_drawings(tmp_path):
    photos = [f"/api/v1/uploads/{i:032x}.jpg" for i in [3, 1, 2]]
    original = {**kit(), "portraitPhotos": photos, "lookNotes": "Round glasses"}
    patch_character_kit(tmp_path, "luma", original, base_revision=0)
    saved = read_character_kit_library(tmp_path)["kits"]["luma"]
    assert saved["portraitPhotos"] == photos
    assert saved["lookNotes"] == "Round glasses"
    assert saved["base"] == original["base"]
    assert saved["identityReference"] == original["identityReference"]
    assert not read_character_kit_library(tmp_path / "another")["kits"]
    saved["portraitPhotos"] = []
    patch_character_kit(tmp_path, "luma", saved, base_revision=1)
    assert "portraitPhotos" not in read_character_kit_library(tmp_path)["kits"]["luma"]


@pytest.mark.parametrize("photos", [
    "a.png", [None], ["blob:temporary"], ["https://example.test/x.jpg"],
    ["/api/v1/uploads/../../secret.png"], ["/api/v1/uploads/" + "a" * 32 + ".svg"],
    ["/api/v1/uploads/" + "a" * 32 + ".png"] * 2,
    [f"/api/v1/uploads/{i:032x}.png" for i in range(501)],
])
def test_portrait_photos_reject_nonlocal_or_invalid_collections(photos):
    with pytest.raises(ValueError, match="portrait"):
        normalize_character_kit({**kit(), "portraitPhotos": photos})
