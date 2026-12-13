"""Backdrops, rooms, parallax and dioramas in the production image batch."""
import json

import pytest

from services.production_models import ModelError, check_models, make_models
from services.production_scene3d import resolve_media, validate_scene3d_shot
from tests.support.production_assets import SPEC, Production


def test_sets_are_painted_in_the_same_batch_with_the_floor_recipe_and_named_as_backgrounds(tmp_path):
    spec = {**SPEC, "sets": {"harbour": {"prompt": "a night harbour with a stone pier"}}}
    production = Production(tmp_path)
    waited = []
    plain_wait = production.wait
    production.wait = lambda jobs: waited.append(sorted(jobs)) or plain_wait(jobs)
    make_models(production, spec, sleep=lambda _: None)
    assert waited == [["boat", "hero", "kite", "set:harbour"]]
    painted = next(image for image in production.images if image["key"] == "set-harbour")
    assert painted["res"] == "1664x928" and "large open EMPTY floor" in painted["prompt"]
    assert painted["prompt"].startswith("An EMPTY set with nobody in it") and "a night harbour" in painted["prompt"]
    url = production.state["sets"]["harbour"]["url"]
    resolved = resolve_media({"template": "dance-stage", "background": "harbour"}, stills={}, root=tmp_path, workspace="w",
                             sets=production.state["sets"])
    assert resolved["background"] == {"source": url}
    calls = len(production.images)
    make_models(production, spec, sleep=lambda _: None)
    assert len(production.images) == calls, "an unchanged set is not painted again"


def test_a_spec_with_only_sets_runs_the_stage_and_bad_sets_are_refused(tmp_path):
    production = Production(tmp_path)
    make_models(production, {"style": {}, "sets": {"roof": {"prompt": "a moonlit rooftop"}}}, sleep=lambda _: None)
    assert production.state["sets"]["roof"]["url"].endswith("roof.png") and production.calls == []
    for bad in ({"Roof": {"prompt": "x"}}, {"roof": {}}, {"roof": {"prompt": "x", "size": 3}}):
        with pytest.raises(ModelError):
            check_models({"sets": bad})


def test_the_scenery_look_drops_the_sentences_about_people():
    from services.production_models import scenery_look
    look = ("Toy diorama of painted wood and felt; characters are vinyl figurines with rounded faces; warm lanterns. "
            "No text.")
    assert scenery_look(look) == "Toy diorama of painted wood and felt; warm lanterns. No text."


DIORAMA = {"kind": "diorama", "prompt": "a village square on a summer night", "seed": 5,
           "houses": ["a pale yellow house with a green door", "a terracotta townhouse with blue shutters"],
           "ground": "worn terracotta floor tiles", "sky": "a deep blue night with a big moon"}


def painting(production):
    """Give the geometry builder small, solid-color test inputs."""
    from PIL import Image

    def wait(jobs):
        names = {key: key.replace(":", "-") + ".png" for key in jobs}
        for filename in names.values():
            Image.new("RGB", (48, 64), (200, 110, 60)).save(production.root / filename)
        return names
    production.wait = wait


def test_a_diorama_set_draws_facades_a_ground_and_a_sky_and_builds_its_pieces(tmp_path):
    production = Production(tmp_path)
    painting(production)
    spec = {"style": {"image": "felt puppets, two figurines dancing"}, "sets": {"plaza": DIORAMA}}
    check_models(spec)
    make_models(production, spec, sleep=lambda _: None)
    drawn = {image["key"]: image for image in production.images}
    assert sorted(drawn) == ["set-plaza-ground", "set-plaza-house-1", "set-plaza-house-2", "set-plaza-sky"]
    assert drawn["set-plaza-house-1"]["res"] == "768x1024" and "wall fills the entire picture" in drawn["set-plaza-house-1"]["prompt"]
    assert "a pale yellow house" in drawn["set-plaza-house-1"]["prompt"] and "figurines" not in drawn["set-plaza-house-1"]["prompt"]
    assert "seamless tileable" in drawn["set-plaza-ground"]["prompt"] and drawn["set-plaza-sky"]["res"] == "1664x928"
    for part in ("ground", "sky"):
        prompt = drawn[f"set-plaza-{part}"]["prompt"]
        assert "felt puppets" not in prompt and "village square" not in prompt, "no look and no place: they paint a scene"
    made = production.state["sets"]["plaza"]
    assert [house["height"] for house in made["houses"]] == [7.5, 9.0] and made["houses"][0]["width"] == 5.625
    assert made["houses"][0]["source"] == "/api/v1/file/set-piece-plaza-house-1.glb?workspace=w"
    assert (tmp_path / "set-piece-plaza-ground.glb").is_file() and made["ground"]["size"] == 80.0
    resolved = resolve_media({"template": "dance-stage", "background": {"source": "plaza", "layout": "open"}},
                             stills={}, root=tmp_path, workspace="w", sets=production.state["sets"])
    assert resolved["background"] == {"source": made["sky"], "houses": made["houses"], "ground": made["ground"], "layout": "open"}
    calls = len(production.images)
    make_models(production, spec, sleep=lambda _: None)
    assert len(production.images) == calls, "a built set is not drawn again"
    for bad in ({**DIORAMA, "houses": ["one"]}, {**DIORAMA, "sky": ""}, {**DIORAMA, "size": 3}):
        with pytest.raises(ModelError):
            check_models({"sets": {"plaza": bad}})


PARALLAX = {"kind": "parallax", "prompt": "the ruins of a forest temple at dusk", "seed": 3,
            "far": "mountains and a castle silhouette under a violet sunset sky", "mid": "broken stone arches and tall pines",
            "near": "ferns and a mossy branch", "ground": "mossy flagstones"}


def test_a_parallax_set_draws_its_far_view_layers_and_ground_and_keys_the_layers(tmp_path):
    production = Production(tmp_path)
    painting(production)
    spec = {"style": {"image": "Painted fantasy world; characters are tiny felt heroes with button eyes; soft light."}, "sets": {"temple": PARALLAX}}
    check_models(spec)
    make_models(production, spec, sleep=lambda _: None)
    drawn = {image["key"]: image for image in production.images}
    assert sorted(drawn) == ["set-temple-far", "set-temple-ground", "set-temple-mid", "set-temple-near"]
    assert "chroma-key magenta" in drawn["set-temple-mid"]["prompt"] and "middle third of the picture empty" in drawn["set-temple-mid"]["prompt"]
    assert "chroma-key magenta" in drawn["set-temple-near"]["prompt"] and "left and right thirds" in drawn["set-temple-near"]["prompt"]
    assert "chroma-key" not in drawn["set-temple-far"]["prompt"] and "forest temple" in drawn["set-temple-far"]["prompt"]
    assert "Painted fantasy world" in drawn["set-temple-mid"]["prompt"] and "heroes" not in drawn["set-temple-mid"]["prompt"], "the look, not the cast"
    assert "seamless tileable" in drawn["set-temple-ground"]["prompt"] and drawn["set-temple-mid"]["res"] == "1664x928"
    made = production.state["sets"]["temple"]
    assert made["kind"] == "parallax" and made["key"] == "#ff00ff" and made["sky"].endswith("far.png")
    assert [layer["depth"] for layer in made["layers"]] == ["mid", "near"] and made["layers"][0]["source"].endswith("mid.png")
    assert [layer["foot"] for layer in made["layers"]] == [0.0, 0.0], "painted to the bottom edge: nothing to lift"
    assert (tmp_path / "set-piece-temple-ground.glb").is_file() and made["ground"]["size"] == 80.0
    resolved = resolve_media({"template": "dance-stage", "background": "temple"}, stills={}, root=tmp_path, workspace="w", sets=production.state["sets"])
    assert resolved["background"] == {"source": made["sky"], "layers": made["layers"], "key": "#ff00ff", "ground": made["ground"]}
    calls = len(production.images)
    make_models(production, spec, sleep=lambda _: None)
    assert len(production.images) == calls, "a built set is not drawn again"
    for bad in ({**PARALLAX, "mid": ""}, {k: v for k, v in PARALLAX.items() if k != "ground"}, {**PARALLAX, "roof": "tiles"}):
        with pytest.raises(ModelError, match="sets.temple"):
            check_models({"style": {}, "sets": {"temple": bad}})


def test_a_set_whose_ground_names_a_ground_style_draws_no_ground_and_passes_the_style_on(tmp_path):
    production = Production(tmp_path)
    painting(production)
    spec = {"style": {"image": "Painted fantasy world."}, "sets": {"temple": {**PARALLAX, "ground": "Meadow"}}}
    check_models(spec)
    make_models(production, spec, sleep=lambda _: None)
    assert sorted(image["key"] for image in production.images) == ["set-temple-far", "set-temple-mid", "set-temple-near"]
    made = production.state["sets"]["temple"]
    assert made["ground"] == {"style": "meadow"} and made["layers"] and made["sky"]
    assert not (tmp_path / "set-piece-temple-ground.glb").exists()
    resolved = resolve_media({"template": "dance-stage", "background": "temple"}, stills={}, root=tmp_path, workspace="w", sets=production.state["sets"])
    assert resolved["background"]["ground"] == {"style": "meadow"}
    validate_scene3d_shot({"kind": "scene3d", "scene3d": {**resolved, "cast": {"subject_1": "hero.glb"}}})


def test_a_parallax_layers_foot_is_the_empty_key_under_its_lowest_piece(tmp_path):
    from PIL import Image
    from services.production_parallax import foot

    picture = Image.new("RGB", (64, 40), (255, 0, 255))
    for x in range(10, 30):
        for y in range(8, 30):
            picture.putpixel((x, y), (120, 80, 40))
    picture.save(tmp_path / "mid.png")
    assert foot(tmp_path / "mid.png") == 0.25, "ten empty rows under the piece, of forty"
    Image.new("RGB", (64, 40), (255, 0, 255)).save(tmp_path / "empty.png")
    assert foot(tmp_path / "empty.png") == 0.0


FLOOR_PROMPT = ("An EMPTY set with nobody in it, ready for actors to step in: a night harbour with a stone pier. felt puppets "
                "wide eye-level view, a large open EMPTY floor across the foreground and lower third where actors can stand, "
                "the scenery behind it, clear horizon, no people, no figurines, no dolls, no characters, no animals, no text")


def _painted_prompt(tmp_path, entry, look="felt puppets"):
    production = Production(tmp_path)
    make_models(production, {"style": {"image": look}, "sets": {"harbour": entry}}, sleep=lambda _: None)
    return production, next(image["prompt"] for image in production.images if image["key"] == "set-harbour")


def test_the_default_set_prompt_is_the_floor_recipe_byte_for_byte(tmp_path):
    entry = {"prompt": "a night harbour with a stone pier"}
    _production, prompt = _painted_prompt(tmp_path, entry)
    assert prompt == FLOOR_PROMPT
    assert _painted_prompt(tmp_path, {**entry, "staging": "floor"})[1] == FLOOR_PROMPT


def test_a_set_can_be_a_backdrop_or_left_unstaged(tmp_path):
    look = "Stop-motion figurine look with plasticine textures. People crowd the quay. Warm evening light."
    _production, backdrop = _painted_prompt(tmp_path, {"prompt": "a night harbour", "staging": "backdrop"}, look)
    assert backdrop == ("a night harbour. Stop-motion figurine look with plasticine textures. Warm evening light. "
                        "wide view of the scenery, clear horizon, nobody in it, no text")
    production, plain = _painted_prompt(tmp_path, {"prompt": "a night harbour", "staging": "none"}, look)
    assert plain == f"a night harbour. {look}"
    assert production.state["sets"]["harbour"]["staging"] == "none"
    for bad in ({"prompt": "x", "staging": "wall"}, {"prompt": "x", "staging": None}):
        with pytest.raises(ModelError, match="staging must be one of floor, backdrop, none"):
            check_models({"sets": {"roof": bad}})
    with pytest.raises(ModelError):
        check_models({"sets": {"roof": {**DIORAMA, "staging": "none"}}})


def test_a_set_made_before_staging_is_not_painted_again(tmp_path):
    """The fingerprint names staging only when it is not the default floor."""
    import hashlib
    from services.production_models import RECIPE
    entry = {"prompt": "a night harbour with a stone pier", "seed": 4}
    spec = {"song": {"bpm": 96}, "style": {"image": "felt puppets"}, "sets": {"harbour": entry}}
    legacy = hashlib.sha256(json.dumps([entry, None, "felt puppets", 96, RECIPE], sort_keys=True).encode()).hexdigest()[:16]
    production = Production(tmp_path)
    production.state["sets"] = {"harbour": {"fingerprint": legacy, "url": "/api/v1/uploads/old.png"}}
    for same in (entry, {**entry, "staging": "floor"}):
        make_models(production, {**spec, "sets": {"harbour": same}}, sleep=lambda _: None)
        assert production.images == [] and production.state["sets"]["harbour"]["url"] == "/api/v1/uploads/old.png"
    make_models(production, {**spec, "sets": {"harbour": {**entry, "staging": "backdrop"}}}, sleep=lambda _: None)
    assert [image["key"] for image in production.images] == ["set-harbour"], "another staging is another picture"


def test_the_look_keeps_its_medium_and_reports_what_it_leaves_out():
    from services.production_models import scenery_parts
    assert scenery_parts("Stop-motion figurine look with plasticine textures. Warm evening light.") == (
        "Stop-motion figurine look with plasticine textures. Warm evening light.", [])
    assert scenery_parts("Doll-like style, soft felt. A busy crowd fills the square. Strong cast shadows.") == (
        "Doll-like style, soft felt. Strong cast shadows.", ["A busy crowd fills the square."])
    assert scenery_parts("Characters have a figurine look. Matte paint.") == ("Matte paint.", ["Characters have a figurine look."])
    for scenery in ("A crowd-pleasing summer blockbuster look, saturated colours.", "Cast iron lamps and brick arches, London fog."):
        assert scenery_parts(scenery) == (scenery, []), "a word that names a material or a tone is not a person"
    assert scenery_parts("Neon city, bustling crowds. Rain.") == ("Rain.", ["Neon city, bustling crowds."])
    for people in ("Characters look at the camera.", "The dolls look out the window.", "Figures like ghosts drift by."):
        assert scenery_parts(f"{people} Rain.") == ("Rain.", [people]), "a verb after people is not a medium"
    assert scenery_parts("") == ("", [])


def test_a_diorama_repaints_only_the_changed_facade_and_recovers_missing_geometry(tmp_path):
    production = Production(tmp_path)
    painting(production)
    entry = {**DIORAMA, "seed": 42}
    make_models(production, {"sets": {"plaza": entry}})
    production.images.clear()
    changed = {**entry, "houses": ["a bakery", entry["houses"][1]]}
    spec = {"sets": {"plaza": changed}}
    make_models(production, spec)
    assert [image["key"] for image in production.images] == ["set-plaza-house-1"]
    production.images.clear()
    target = tmp_path / "set-piece-plaza-house-2.glb"
    target.unlink()
    make_models(production, spec)
    assert target.is_file() and not production.images


def test_a_bad_late_set_or_refused_splat_cannot_start_paid_work(tmp_path):
    production = Production(tmp_path)
    for bad in ({"prompt": "last", "seed": False}, {**DIORAMA, "seed": 2**63 - 1},
                {"kind": "splat", "file": "missing.ply"}, {"kind": "splat", "prompt": "interior"},
                {"kind": "room", "mold": "despacho", "skin": {"wall_back": {"image": {"asset": "missing.png"}}}}):
        with pytest.raises(ModelError, match="late"):
            make_models(production, {**SPEC, "sets": {"first": {"prompt": "sky"}, "late": bad}})
        assert not production.images and not production.calls
        assert "first" not in production.state.get("sets", {}) and "models" not in production.state


def test_a_room_with_supplied_material_rebuilds_when_its_content_changes(tmp_path):
    from PIL import Image
    production = Production(tmp_path)
    spec = {"sets": {"office": {"kind": "room", "mold": "despacho",
                                "skin": {"wall_back": {"image": {"asset": "source.png"}}}}}}
    versions = []
    for color in ("red", "red", "blue"):
        Image.new("RGB", (4, 4), color).save(tmp_path / "source.png")
        make_models(production, spec)
        versions.append(production.state["sets"]["office"]["room"]["skin"]["wall_back"])
    assert versions[0] == versions[1] and versions[1] != versions[2]
    assert not production.images and not production.calls


def test_boxes_can_use_procedural_materials_or_a_supplied_plate_without_image_jobs(tmp_path):
    from PIL import Image
    from services.production_rooms import dry_run_images
    production = Production(tmp_path)
    box = {"kind": "room", "engine": "procedural", "prompt": "plain studio", "seed": 12,
           "size": {"w": 4, "d": 5}, "floor": "oak boards", "walls": "white plaster"}
    plate = {"kind": "room", "prompt": "hall", "floor": "floor", "walls": "walls",
             "plate": {"back": {"file": "back.png", "w": 64, "h": 40}}}
    spec = {"sets": {"studio": box, "hall": plate}}
    Image.new("RGB", (64, 40), "navy").save(tmp_path / "back.png")
    assert dry_run_images(spec) == {"room_box_images": 0, "room_box_sets": {"studio": 0, "hall": 0}}
    make_models(production, spec)
    assert not production.calls and not production.images
    records = production.state["sets"]
    assert all((tmp_path / record["file"]).is_file() for record in records.values())
    assert records["hall"]["roomBox"]["plate"]["back"]["file"] == "back.png"
    Image.new("RGB", (64, 40), "white").save(tmp_path / "back.png")
    make_models(production, spec)
    assert production.state["sets"]["studio"] == records["studio"]
    assert production.state["sets"]["hall"]["fingerprint"] != records["hall"]["fingerprint"]
    assert not production.calls and not production.images


def test_a_mixed_box_uses_cutouts_in_the_right_slots_without_repainting_them(tmp_path, monkeypatch):
    from PIL import Image
    from services import production_room_box
    from services.production_rooms import dry_run_images
    production = Production(tmp_path)
    painting(production)
    prop = {"prompt": "a lamp", "on": "floor", "x": 0, "z": 1, "height_m": 1}
    cutout = {**prop, "image": {"file": "supplied.png", "w": 16, "h": 32}}
    box = {"kind": "room", "prompt": "studio", "size": {"w": 4, "d": 5}, "floor": "oak", "walls": "white",
           "props": [cutout, {**prop, "x": 1}]}
    spec = {"sets": {"studio": box}}
    assert dry_run_images(spec)["room_box_images"] == 3
    with pytest.raises(ModelError, match="studio"):
        make_models(production, spec)
    assert not production.images
    Image.new("RGBA", (16, 32), "red").save(tmp_path / "supplied.png")
    actual, seen = production_room_box.build_room, []
    def build(target, spec, textures):
        seen.extend(textures["props"])
        return actual(target, spec, textures)
    monkeypatch.setattr(production_room_box, "build_room", build)
    make_models(production, spec)
    assert [path.name for path in seen] == ["supplied.png", "set-studio-prop-2.png"]
    assert [row["key"] for row in production.images] == ["set-studio-floor", "set-studio-walls", "set-studio-prop-2"]
    with pytest.raises(ModelError, match="props"):
        check_models({"sets": {"studio": {**box, "engine": "procedural"}}})


def test_a_lost_set_upload_is_restored_from_the_workspace_without_a_new_draw(tmp_path):
    from services.music_production import Production as RealProduction

    production = Production(tmp_path)
    production.uploads = tmp_path / "uploads"
    production.upload = RealProduction.upload.__get__(production)
    spec = {"sets": {"stage": {"prompt": "plain backdrop"}}}
    make_models(production, spec)
    first, = production.uploads.iterdir()
    first.unlink()
    make_models(production, spec)
    second, = production.uploads.iterdir()
    record = production.state["sets"]["stage"]
    assert record["url"] == f"/api/v1/uploads/{second.name}"
    assert len(production.images) == 1
    second.unlink()
    (tmp_path / record["picture_file"]).unlink()
    make_models(production, spec)
    assert len(production.images) == 2


@pytest.mark.parametrize("bad", [
    {"source": "/api/v1/file/set-piece-plaza-house-1.glb?workspace=another"},
    {"source": "https://example.test/invalid.glb"}, {}, None,
])
def test_bad_cached_geometry_metadata_only_rebuilds_the_assembly(tmp_path, bad):
    production = Production(tmp_path)
    painting(production)
    spec = {"sets": {"plaza": DIORAMA}}
    make_models(production, spec)
    houses = production.state["sets"]["plaza"]["houses"]
    before = houses[0]
    houses[0] = bad
    production.images.clear()
    make_models(production, spec)
    assert production.state["sets"]["plaza"]["houses"][0] == before
    assert not production.images


def test_a_room_needs_the_actual_approved_prop_file_before_any_jobs_start(tmp_path):
    from services.prop_library import update_library
    from services.set_molds import resolve_mold

    row = dict(id="cup", name="Cup", description="cup", file="cup.png", heightM=.15, style="paper",
               anchor="bottom", facing="front", approved=True, provenance={})
    update_library(tmp_path, lambda rows: rows.append(row))
    anchor = resolve_mold("despacho", "medium")["propAnchors"][0]["id"]
    entry = {"kind": "room", "mold": "despacho", "props": [{"prop": "cup", "anchor": anchor}]}
    production = Production(tmp_path)
    with pytest.raises(ModelError, match="office"):
        make_models(production, {"sets": {"first": {"prompt": "a hall"}, "office": entry}})
    assert not production.images and not production.calls
    versions = []
    for version in (b"one", b"one", b"two"):
        (tmp_path / "cup.png").write_bytes(version)
        make_models(production, {"sets": {"office": entry}})
        versions.append(production.state["sets"]["office"]["fingerprint"])
    assert versions[0] == versions[1] and versions[1] != versions[2]
    assert not production.images


def test_production_room_plans_only_the_missing_paint_next_to_procedural_materials(tmp_path, monkeypatch):
    from services.production_dry_run import dry_run
    from services import production_rooms
    monkeypatch.setattr(production_rooms, "image_model", lambda call: "qwen_image_21_turbo")
    production = Production(tmp_path)
    painting(production)
    skin = {"floor": {"pattern": "carpet", "color": "#264152"},
            "window_view": {"view": "night_window"},
            "wall_left": {"image": "a blank wall"}}
    spec = {"sets": {"study": {"kind": "room", "mold": "despacho", "skin": skin}}}
    preview = dry_run(spec, root=tmp_path, workspace="w")
    plan = preview["procedural_assets"]
    assert plan["first_pass"] == {"images": 1, "meshes": 0, "rigs": 0}
    assert set(plan["sets"]["study"]["images"]) == {"wall_left"}
    make_models(production, spec)
    assert len(production.images) == 1
    skin["floor"] = {"pattern": "wood"}
    make_models(production, spec)
    assert len(production.images) == 1
    assert production.state["sets"]["study"]["room"]["skin"]["floor"] == {"pattern": "wood"}
