"""Model validation, mesh providers, rig contracts and 3D shot bindings."""

import pytest

from services.production_models import ModelError, check_models, make_models
from services.production_scene3d import resolve_media
from tests.support.production_assets import SPEC, Production, glb, submitted


def test_spec_models_are_checked():
    check_models(SPEC)
    for bad in ({"Hero": {"from": "hero"}}, {"hero": {}}, {"hero": {"from": "hero", "rig": "robot"}},
                {"hero": {"from": "hero", "animations": []}}, {"hero": {"from": "hero", "colour": "red"}}):
        with pytest.raises(ModelError):
            check_models({**SPEC, "models": bad})


def test_characters_get_a_t_pose_from_their_portrait_then_a_mesh_and_a_tempo_rig(tmp_path):
    production = Production(tmp_path)
    make_models(production, SPEC, sleep=lambda _: None)
    pictures = {image["key"]: image for image in production.images}
    assert set(pictures) == {"model-hero", "model-kite", "model-boat"}
    assert pictures["model-hero"]["refs"] == ["/api/v1/uploads/hero-single.png"]
    boat = pictures["model-boat"]
    assert boat["refs"] == ["/api/v1/uploads/boat.png"] and "remove the base, stand, pedestal" in boat["prompt"], \
        "a picture with a base or scenery would be meshed with it: the subject is redrawn alone"
    hero, kite = pictures["model-hero"]["prompt"], pictures["model-kite"]["prompt"]
    assert "T-pose" in hero and "isolated" in hero and "felt puppets" not in hero, "the portrait carries the look; the prompt is the staging"
    assert "both legs and feet clearly visible" in hero, "the humanoid rig refuses a figure whose robe hides its legs"
    assert pictures["model-kite"]["refs"] is None and kite.startswith("a paper kite") and "felt puppets" in kite and kite.endswith("no shadow")
    meshes = {item["image_path"]: item for item in submitted(production, "model3d.generate")}
    assert set(meshes) == {"/api/v1/uploads/hero.png", "/api/v1/uploads/boat.png", "/api/v1/uploads/kite.png"}
    assert all(item["preset"] == "balanced" for item in meshes.values())
    rigs = {item["source"]: item for item in submitted(production, "model3d.rig")}
    assert rigs["hero-mesh.glb"]["engine"] == "humanoid" and rigs["hero-mesh.glb"]["animation_bpm"] == 96
    assert rigs["hero-mesh.glb"]["animations"] == ["idle", "dance_bounce"]
    assert rigs["boat-mesh.glb"] == {**rigs["boat-mesh.glb"], "engine": "procedural", "rig_profile": "vehicle"}
    assert "kite-mesh.glb" not in rigs                           # an object without a rig stays rigid
    models = production.state["models"]
    assert models["hero"]["file"] == "hero-rigged.glb" and models["hero"]["clips"] == ["idle", "dance_bounce"]
    assert models["kite"]["file"] == "kite-mesh.glb" and models["kite"]["clips"] == []


def test_a_scene3d_cast_names_a_model_and_its_clips(tmp_path):
    production = Production(tmp_path)
    make_models(production, SPEC, sleep=lambda _: None)
    resolved = resolve_media({"template": "dance-stage", "cast": {"subject_1": {"source": "hero", "clip": "dance_bounce"}}},
                             stills=SPEC["stills"], root=tmp_path, workspace="w", models=production.state["models"])
    hero = resolved["cast"]["subject_1"]
    assert hero["source"] == "/api/v1/file/hero-rigged.glb?workspace=w"
    assert hero["clip"] == {"index": 1, "name": "dance_bounce"}


def test_a_refused_mesh_says_why(tmp_path):
    """An engine that is not installed answers with a tool error; the model's error carries its message."""
    production = Production(tmp_path)
    plain = production.mcp

    def refusing(operation, args):
        if operation == "model3d.generate":
            production.calls.append((operation, args))
            return {"_is_error": True, "error": {"code": "failed", "message": "Optional engine: install 3D Generation (Hunyuan3D)"}}
        return plain(operation, args)

    production.mcp = refusing
    with pytest.raises(ModelError, match="models failed"):
        make_models(production, SPEC, sleep=lambda _: None)
    assert "not admitted: Optional engine: install 3D Generation (Hunyuan3D)" in production.state["models"]["hero"]["error"]


def test_meshes_go_in_waves_the_3d_service_accepts(tmp_path):
    """model3d_service refuses a fifth active job; six models are submitted four, then two."""
    models = {f"thing{i}": {"from": "boat-pic"} for i in range(6)}
    production = Production(tmp_path)
    active, peak = [], []
    plain = production.mcp

    def counting(operation, args):
        if operation == "model3d.generate":
            active.append(args["intent_id"])
            peak.append(len(active))
        if operation == "model3d.status":
            reply = plain(operation, args)
            intent = args["input"]["job_id"].split(":", 1)[1]
            if intent in active:
                active.remove(intent)
            return reply
        return plain(operation, args)

    production.mcp = counting
    make_models(production, {**SPEC, "models": models}, sleep=lambda _: None)
    assert max(peak) == 4 and all(production.state["models"][name]["file"] for name in models)


def test_a_models_height_sizes_its_cast_entries_without_remaking_it(tmp_path):
    production = Production(tmp_path)
    spec = {**SPEC, "models": {**SPEC["models"], "boat": {**SPEC["models"]["boat"], "height": 1.1}}}
    make_models(production, spec, sleep=lambda _: None)
    calls = len(production.calls)

    def scale(**entry):
        resolved = resolve_media({"template": "dance-stage", "cast": {"prop": {"source": "boat", **entry}}},
                                 stills=SPEC["stills"], root=tmp_path, workspace="w", models=production.state["models"])
        return resolved["cast"]["prop"].get("scale")
    assert scale() == round(1.1 / 1.7, 4) and scale(scale=2) == 2
    make_models(production, {**spec, "models": {**spec["models"], "boat": {**spec["models"]["boat"], "height": 3.4}}}, sleep=lambda _: None)
    assert len(production.calls) == calls and scale() == 2.0, "a new height resizes the model, it does not remake it"
    with pytest.raises(ModelError):
        check_models({**SPEC, "models": {"boat": {"from": "boat-pic", "height": "tall"}}})


def test_a_glb_in_the_workspace_is_only_rigged_and_a_refused_humanoid_falls_back_to_a_profile(tmp_path):
    (tmp_path / "pack").mkdir()
    for name in ("ape", "parrot"):
        (tmp_path / "pack" / f"{name}.glb").write_bytes(b"glb " + name.encode())
    spec = {"song": {"bpm": 100}, "style": {}, "models": {
        "ape": {"glb": "pack/ape.glb", "rig": "humanoid", "fallback": "prop", "animations": ["idle", "dance_bounce"], "height": 1.9},
        "parrot": {"glb": "pack/parrot.glb", "rig": "flying"}}}
    check_models(spec)
    production = Production(tmp_path)
    plain = production.mcp

    def mcp(operation, args):
        if operation == "model3d.rig.status":
            rig = next(a for o, a in production.calls if o == "model3d.rig" and a["intent_id"] == args["input"]["job_id"].split(":", 1)[1])["input"]
            if rig["engine"] == "humanoid":
                production.calls.append((operation, args))
                return {"status": "failed", "result": {"status": "failed", "error": "not_humanoid: no gap between the legs"}}
        return plain(operation, args)
    production.mcp = mcp
    make_models(production, spec, sleep=lambda _: None)
    assert production.images == [] and submitted(production, "model3d.generate") == [], "a workspace GLB needs no picture and no mesh"
    rigs = submitted(production, "model3d.rig")
    assert [(rig["source"], rig["engine"], rig.get("rig_profile")) for rig in rigs] == [
        ("pack/ape.glb", "humanoid", None), ("pack/parrot.glb", "procedural", "flying"), ("pack/ape.glb", "procedural", "prop")]
    ape = production.state["models"]["ape"]
    assert ape["rigged_as"] == "prop" and "rig_error" not in ape and ape["clips"] == ["hover", "bounce", "spin", "wobble"]
    assert any("humanoid rig refused" in line for line in production.state["log"])
    resolved = resolve_media({"template": "dance-stage", "cast": {"subject_1": {"source": "ape", "clip": "dance_bounce"},
                                                                  "subject_2": {"source": "ape", "clip": "idle"}}},
                             stills={}, root=tmp_path, workspace="w", models=production.state["models"])
    assert resolved["cast"]["subject_1"]["clip"] == {"index": 3, "name": "wobble"}, "a dance stands in as the profile's wobble"
    assert resolved["cast"]["subject_2"]["clip"] == {"index": 0, "name": "hover"} and resolved["cast"]["subject_1"]["scale"] == round(1.9 / 1.7, 4)
    calls = len(production.calls)
    make_models(production, spec, sleep=lambda _: None)
    assert len(production.calls) == calls, "an unchanged GLB is not rigged again"
    import services.production_models as module
    module.RIG_VERSION += 1
    try:
        make_models(production, spec, sleep=lambda _: None)
    finally:
        module.RIG_VERSION -= 1
    assert [rig["source"] for rig in submitted(production, "model3d.rig")[3:]] == ["pack/ape.glb", "pack/ape.glb"], \
        "a new rig version rigs the humanoid again (and it falls back again); the profile rig is kept"
    for bad in ({"glb": "pack/none.glb"}, {"glb": "pack/ape.glb", "prompt": "an ape"}, {"glb": "pack/ape.glb", "rig": "prop", "fallback": "prop"}):
        with pytest.raises(ModelError):
            check_models({"models": {"x": bad}}) if "none" not in bad.get("glb", "") else make_models(Production(tmp_path), {"style": {}, "models": {"x": bad}}, sleep=lambda _: None)


def test_a_glb_that_climbs_out_of_the_workspace_is_refused(tmp_path):
    import services.production_models as production_models
    outside = tmp_path.parent / f"{tmp_path.name}-outside.glb"
    outside.write_bytes(b"glb outside")
    (tmp_path / "secret.glb").write_bytes(b"glb secret")
    try:
        for glb in (f"../{outside.name}", "/tmp/outside.glb", "pack/../secret.glb", r"..\secret.glb"):
            with pytest.raises(ModelError, match="climbs out"):
                check_models({"models": {"x": {"glb": glb}}})
        with pytest.raises(ModelError, match="climbs out"):
            make_models(Production(tmp_path), {"style": {}, "models": {"x": {"glb": f"../{outside.name}"}}},
                        sleep=lambda _: None)
        with pytest.raises(ModelError, match="climbs out"):
            production_models._cleaned(Production(tmp_path), "x", f"../{outside.name}", standing=False)
        assert list(tmp_path.parent.glob(f"{tmp_path.name}-outside.clean-*.glb")) == []
    finally:
        outside.unlink(missing_ok=True)


def test_a_glb_on_a_windows_drive_is_refused_and_a_nested_pack_path_is_kept():
    """On Windows ``root / "C:/x.glb"`` is ``C:/x.glb``: a drive (or drive-relative) path leaves the workspace too."""
    from services.production_models import workspace_rel
    for glb in ("C:/Windows/x.glb", r"C:\Windows\x.glb", "c:x.glb", r"D:pack\x.glb"):
        assert workspace_rel(glb) is None, glb
        with pytest.raises(ModelError, match="climbs out"):
            check_models({"models": {"x": {"glb": glb}}})
    assert workspace_rel(r"pack\ape.glb") == "pack/ape.glb" and workspace_rel("pack//ape.glb?v=2") == "pack/ape.glb"
    assert workspace_rel("%2e%2e/ape.glb") == "%2e%2e/ape.glb", "not decoded: a folder named %2e%2e, inside the workspace"


def test_up_to_twelve_models_are_made_and_up_to_forty_counting_glbs(tmp_path):
    glbs = {f"g{n}": {"glb": f"pack/g{n}.glb", "rig": "prop"} for n in range(28)}
    made = {f"m{n}": {"prompt": "a lamp"} for n in range(12)}
    check_models({"models": {**glbs, **made}})
    for too_many in ({**made, "m12": {"prompt": "a lamp"}}, {**glbs, **made, "g28": {"glb": "pack/x.glb"}}):
        with pytest.raises(ModelError):
            check_models({"models": too_many})


@pytest.mark.parametrize("model_id,preset", [
    ("hunyuan3d-2-turbo", "balanced"), ("hunyuan3d-2.1", "quality"),
    ("hunyuan3d-2mv-turbo", "multiview"), ("trellis2", "native"), ("pixal3d", "native"),
])
def test_explicit_local_models_follow_the_real_native_request_contract(tmp_path, model_id, preset):
    from services import model3d_service
    production = Production(tmp_path)
    entry = {"prompt": "paper boat", "model_id": model_id, "seed": 17}
    make_models(production, {"models": {"boat": entry}})
    request, = submitted(production, "model3d.generate")
    assert request["provider"] == "local" and request["model_id"] == model_id
    native = model3d_service._prepare_request(request, {"front": request["image_path"]})
    assert native["preset"] == preset and native["settings"]["seed"] == 17
    assert native["model"]["id"] == model_id and native["settings"]["output_format"] == "glb"
    if preset == "native":
        assert "preset" not in request and native["settings"]["texture_mode"] == "native-pbr"


def test_invalid_local_engine_choices_do_not_fall_through_to_the_active_provider(tmp_path):
    for bad in ({"prompt": "a", "model_id": "unavailable"}, {"prompt": "a", "model_id": "meshy"},
                {"prompt": "a", "model_id": []}, {"prompt": "a", "image_steps": True},
                {"prompt": "a", "image_model": ""}, {"glb": "b.glb", "model_id": "trellis2"}):
        production = Production(tmp_path)
        with pytest.raises(ModelError, match="late"):
            make_models(production, {"models": {"first": {"prompt": "bird"}, "late": bad}})
        assert not production.calls and not production.images


def test_catalog_exposes_the_selectors_the_model_stage_actually_accepts():
    from services.model3d_catalog import MODEL_BY_ID
    from services.music_production import SPEC_SCHEMA
    models = SPEC_SCHEMA["properties"]["models"]["additionalProperties"]
    assert set(models["properties"]["model_id"]["enum"]) == set(MODEL_BY_ID)
    assert {"glb", "from", "prompt", "image_steps", "image_model", "height"} <= set(models["properties"])


def test_long_valid_production_and_asset_names_leave_room_for_unique_intents(tmp_path):
    from services.mcp_intent import check_intent_id
    from services.music_production import Production as RealProduction
    from services.production_models import _submit

    calls = []
    def capture(operation, args):
        calls.append((operation, check_intent_id(args["intent_id"])))
        return {"result": {"job_id": "job"}}
    production = RealProduction("studio", "p" * 80, workspace_dir=lambda _: str(tmp_path),
                                uploads_dir=lambda: str(tmp_path), mcp=capture)
    for ending in ("a", "a", "b"):
        name = "n" * 63 + ending
        production.image(f"set-{name}-wall_back", "studio", None, "1024x1024", 2**31 - 1, attempt=100)
        _submit(production, "model3d.generate", f"{production.id}-mesh-{name}-123456789abc", {})
        _submit(production, "model3d.rig", f"{production.id}-rig-{name}-123456789abc", {})
    assert calls[:3] == calls[3:6] and len(set(intent for _, intent in calls)) == 6


def test_clip_identity_in_production_sequences_and_reexported_models(tmp_path):
    def resolve(**options):
        config = {"template": "dance-stage", "cast": {"subject_1": {"source": "hero.glb", **options}}}
        return resolve_media(config, stills={}, root=tmp_path, workspace="w")["cast"]["subject_1"]

    glb(tmp_path / "hero.glb", ["Idle", "Idle", "Dance Bounce", "dance_bounce"])
    with pytest.raises(ValueError, match="multiple clips"):
        resolve(clip="Idle")
    assert resolve(clip="dance_bounce")["clip"]["index"] == 3
    sequence = [{"clip": {"index": 1, "name": "Idle"}, "start": 0}]
    assert resolve(clips=sequence)["clips"] == sequence
    glb(tmp_path / "hero.glb", ["Idle", "Wave"])
    with pytest.raises(ValueError, match="does not match"):
        resolve(clips=sequence)
    remote = {"index": 0, "name": "Wave"}
    assert resolve(source="https://example.org/hero.glb", clip=remote)["clip"] == remote


def test_incompatible_body_and_animation_fail_before_model_generation():
    from services.production_assets.models import PROFILE_CLIPS
    for rig, clips in PROFILE_CLIPS.items():
        check_models({"models": {"actor": {"prompt": "an actor", "rig": rig, "animations": clips}}})
    for rig, clip in [("flying", "walk"), ("quadruped", "wave"), ("vehicle", "dance_side"),
                      ("humanoid", "imaginary"), ("none", "idle")]:
        with pytest.raises(ModelError, match="models.actor.animations"):
            check_models({"models": {"actor": {"prompt": "an actor", "rig": rig, "animations": [clip]}}})
