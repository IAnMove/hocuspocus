"""Production 3D models: portrait -> T-pose picture -> textured mesh -> rig, in batches, resumable."""
import json
import struct

import pytest

from services.production_models import ModelError, check_models, make_models
from services.production_scene3d import resolve_media, validate_scene3d_shot

SPEC = {"song": {"bpm": 96}, "style": {"image": "felt puppets"},
        "cast": [{"id": "hero", "sheet_prompt": "a felt hero"}],
        "stills": {"boat-pic": "/api/v1/uploads/boat.png"},
        "models": {"hero": {"from": "hero", "animations": ["idle", "dance_bounce"]},
                   "boat": {"from": "boat-pic", "rig": "vehicle"},
                   "kite": {"prompt": "a paper kite"}}}


def glb(path, clips):
    body = json.dumps({"asset": {"version": "2.0"}, "animations": [{"name": name} for name in clips]}).encode()
    body += b" " * (-len(body) % 4)
    path.write_bytes(b"glTF" + struct.pack("<II", 2, 20 + len(body)) + struct.pack("<I4s", len(body), b"JSON") + body)


class Production:
    ws, id, failures = "w", "piece", {}

    def __init__(self, root, broken=()):
        self.root, self.broken, self.calls, self.images = root, set(broken), [], []
        self.state = {"cast_single": {"hero": "/api/v1/uploads/hero-single.png"}}

    def save(self):
        pass

    def log(self, line):
        self.state.setdefault("log", []).append(line)

    def _attempt(self, group, key):
        counts = self.state.setdefault(group, {})
        counts[key] = counts.get(key, 0) + 1
        return counts[key] - 1

    def image(self, key, prompt, refs, res, seed, model=None, steps=None, attempt=0):
        self.images.append({"key": key, "prompt": prompt, "refs": refs, "res": res, "model": model, "attempt": attempt})
        return f"job-{key}-{attempt}"

    def wait(self, jobs):
        names = {}
        for name, job in jobs.items():
            (self.root / f"{name}.png").write_bytes(b"png")
            names[name] = f"{name}.png"
        return names

    def upload(self, name):
        return str(self.root / name), f"/api/v1/uploads/{name}"

    def mcp(self, operation, args):
        self.calls.append((operation, args))
        data = args["input"]
        if operation in ("model3d.generate", "model3d.rig"):
            return {"version": 1, "status": "accepted", "result": {"job_id": f"{operation}:{args['intent_id']}"}}
        job = data["job_id"]
        kind, intent = job.split(":", 1)
        name = intent.split("-")[2]
        if kind == "model3d.generate":
            if name in self.broken:
                return {"status": "failed", "result": {"status": "failed", "error": "out of memory"}}
            (self.root / f"{name}-mesh.glb").write_bytes(b"glb")
            return {"status": "completed", "result": {"status": "completed", "filename": f"{name}-mesh.glb"}}
        rig = next(a for o, a in self.calls if o == "model3d.rig" and a["intent_id"] == intent)["input"]
        glb(self.root / f"{name}-rigged.glb", rig["animations"])
        return {"status": "completed", "result": {"status": "completed", "filename": f"{name}-rigged.glb"}}


def submitted(production, operation):
    return [args["input"] for op, args in production.calls if op == operation]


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


def test_a_resume_does_nothing_and_a_clip_change_only_rigs_one_model_again(tmp_path):
    production = Production(tmp_path)
    make_models(production, SPEC, sleep=lambda _: None)
    calls = len(production.calls)
    make_models(production, SPEC, sleep=lambda _: None)
    assert len(production.calls) == calls
    changed = {**SPEC, "models": {**SPEC["models"], "boat": {"from": "boat-pic", "rig": "vehicle", "animations": ["wobble"]}}}
    make_models(production, changed, sleep=lambda _: None)
    assert [item["source"] for item in submitted(production, "model3d.rig")][-1] == "boat-mesh.glb"
    assert submitted(production, "model3d.rig")[-1]["animations"] == ["wobble"]
    assert len(submitted(production, "model3d.rig")) == 3
    assert len(production.images) == len(submitted(production, "model3d.generate")) == 3


def test_a_failed_mesh_stops_the_run_and_is_retried_on_resume(tmp_path):
    production = Production(tmp_path, broken={"kite"})
    with pytest.raises(ModelError, match="models failed: kite"):
        make_models(production, SPEC, sleep=lambda _: None)
    assert "out of memory" in production.state["models"]["kite"]["error"]
    assert production.state["models"]["hero"]["file"] == "hero-rigged.glb"
    production.broken.clear()
    make_models(production, SPEC, sleep=lambda _: None)
    assert production.state["models"]["kite"]["file"] == "kite-mesh.glb"
    assert [image["attempt"] for image in production.images if image["key"] == "model-kite"] == [0, 1]


def test_a_scene3d_cast_names_a_model_and_its_clips(tmp_path):
    production = Production(tmp_path)
    make_models(production, SPEC, sleep=lambda _: None)
    resolved = resolve_media({"template": "dance-stage", "cast": {"subject_1": {"source": "hero", "clip": "dance_bounce"}}},
                             stills=SPEC["stills"], root=tmp_path, workspace="w", models=production.state["models"])
    hero = resolved["cast"]["subject_1"]
    assert hero["source"] == "/api/v1/file/hero-rigged.glb?workspace=w"
    assert hero["clip"] == {"index": 1, "name": "dance_bounce"}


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


def test_the_scenery_look_drops_the_sentences_about_people():
    from services.production_models import scenery_look
    look = ("Toy diorama of painted wood and felt; characters are vinyl figurines with rounded faces; warm lanterns. "
            "No text.")
    assert scenery_look(look) == "Toy diorama of painted wood and felt; warm lanterns. No text."


DIORAMA = {"kind": "diorama", "prompt": "a village square on a summer night", "seed": 5,
           "houses": ["a pale yellow house with a green door", "a terracotta townhouse with blue shutters"],
           "ground": "worn terracotta floor tiles", "sky": "a deep blue night with a big moon"}


def painting(production):
    """Real pictures: a diorama set's pieces are built from them."""
    from PIL import Image

    def wait(jobs):
        for name in jobs:
            Image.new("RGB", (48, 64), (200, 110, 60)).save(production.root / f"{name}.png")
        return {name: f"{name}.png" for name in jobs}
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


def test_a_model_meshed_straight_from_its_picture_is_made_again_and_the_others_are_kept(tmp_path):
    from services.production_models import _fingerprint
    production = Production(tmp_path)
    make_models(production, SPEC, sleep=lambda _: None)
    boat = SPEC["models"]["boat"]
    production.state["models"]["boat"]["fingerprint"] = _fingerprint(boat, "/api/v1/uploads/boat.png", SPEC)   # made the old way
    before = len(production.images)
    make_models(production, SPEC, sleep=lambda _: None)
    assert [image["key"] for image in production.images[before:]] == ["model-boat"]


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


def test_new_animations_on_the_same_mesh_get_their_own_rig_intent(tmp_path):
    """The journal refuses an intent used again with other parameters: re-rigging K. Rool with new clips failed."""
    (tmp_path / "pack").mkdir()
    (tmp_path / "pack" / "king.glb").write_bytes(b"glb king")
    production = Production(tmp_path)
    spec = {"song": {"bpm": 100}, "style": {}, "models": {"king": {"glb": "pack/king.glb", "rig": "humanoid", "animations": ["idle"]}}}
    make_models(production, spec, sleep=lambda _: None)
    spec["models"]["king"]["animations"] = ["idle", "dance_bounce"]
    make_models(production, spec, sleep=lambda _: None)
    intents = [args["intent_id"] for op, args in production.calls if op == "model3d.rig"]
    assert len(intents) == 2 and intents[0] != intents[1]


def test_a_cleaned_copy_is_named_by_the_originals_content_and_the_clean_up(tmp_path, monkeypatch):
    from services import production_models

    (tmp_path / "pack").mkdir()
    (tmp_path / "pack" / "ape.glb").write_bytes(b"glb one")
    written = []

    def fake_clean(source, target, *, standing=False):
        written.append((str(target), standing))
        return ["its vertex colours were normals (rainbow tints)"]

    monkeypatch.setattr("services.glb_cleanup.clean_glb", fake_clean)
    production = Production(tmp_path)
    first = production_models._cleaned(production, "ape", "pack/ape.glb", standing=True)
    assert first.startswith("pack/ape.clean-") and first.endswith(".glb") and written[-1] == (str(tmp_path / first), True)
    assert production_models._cleaned(production, "ape", "pack/ape.glb", standing=True) == first, "the same content keeps its name"
    assert production_models._cleaned(production, "ape", "pack/ape.glb", standing=False) != first, "a different clean-up is another file"
    (tmp_path / "pack" / "ape.glb").write_bytes(b"glb two")
    assert production_models._cleaned(production, "ape", "pack/ape.glb", standing=True) != first, "new content is another file"
    assert "rainbow" in production.state["log"][-1]
    monkeypatch.setattr("services.glb_cleanup.clean_glb", lambda source, target, *, standing=False: [])
    assert production_models._cleaned(production, "ape", "pack/ape.glb", standing=True) == "pack/ape.glb", "a clean model is rigged as it is"


def test_a_humanoid_rig_that_was_lost_falls_back_for_now_and_is_asked_for_again_next_run(tmp_path):
    (tmp_path / "pack").mkdir()
    (tmp_path / "pack" / "ape.glb").write_bytes(b"glb ape")
    spec = {"song": {"bpm": 100}, "style": {}, "models": {
        "ape": {"glb": "pack/ape.glb", "rig": "humanoid", "fallback": "prop", "animations": ["idle", "dance_bounce"], "height": 1.9}}}
    production = Production(tmp_path)
    plain, lost = production.mcp, [True]

    def mcp(operation, args):
        if operation == "model3d.rig.status" and lost[0]:
            rig = next(a for o, a in production.calls if o == "model3d.rig" and a["intent_id"] == args["input"]["job_id"].split(":", 1)[1])["input"]
            if rig["engine"] == "humanoid":
                production.calls.append((operation, args))
                return {"status": "failed", "result": {"status": "failed", "error": "not admitted: Too many queued"}}
        return plain(operation, args)
    production.mcp = mcp
    make_models(production, spec, sleep=lambda _: None)
    ape = production.state["models"]["ape"]
    assert ape["rigged_as"] == "prop" and ape["file"] and ape["clips"] == ["hover", "bounce", "spin", "wobble"], "the video gets made"
    assert "not admitted" in ape["rig_error"] and any("asks for it again" in line for line in production.state["log"])
    lost[0] = False
    make_models(production, spec, sleep=lambda _: None)
    engines = [rig["engine"] for rig in submitted(production, "model3d.rig")]
    assert engines == ["humanoid", "procedural", "humanoid"], "the next run asks for the humanoid rig again"
    assert "rig_error" not in production.state["models"]["ape"] and "rigged_as" not in production.state["models"]["ape"]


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


def test_input_errors_do_not_start_other_jobs_or_replace_reusable_state(tmp_path):
    production = Production(tmp_path)
    spec = {'sets': {'view': {'prompt': 'sky'}}, 'models': {'ok': {'prompt': 'boat'}}}
    make_models(production, spec)
    import copy
    saved = copy.deepcopy(production.state)
    for bad in ({'glb': 'missing.glb'}, {'from': 'missing'}, {'seed': True, 'prompt': 'kite'},
                {'prompt': 'vehicle', 'rig': 'vehicle', 'animations': ['walk']},
                {'prompt': 'human', 'rig': 'humanoid', 'animations': ['imaginary_clip']}):
        production.images.clear()
        production.calls.clear()
        changed = {'sets': {'view': {'prompt': 'fog'}},
                   'models': {'ok': {'prompt': 'new boat'}, 'late': bad}}
        with pytest.raises(ModelError, match='late'):
            make_models(production, changed)
        assert not production.images and not production.calls
        assert production.state == saved


def test_a_humanoid_from_text_keeps_its_subject_and_has_no_imaginary_reference(tmp_path):
    production = Production(tmp_path)
    make_models(production, {'models': {'actor': {'rig': 'humanoid', 'prompt': 'a copper robot'}},
                             'style': {'image': 'cut paper'}})
    image, = production.images
    assert image['refs'] is None
    assert all(phrase in image['prompt'] for phrase in ('a copper robot', 'cut paper', 'T-pose'))
    assert 'reference' not in image['prompt']


def test_tempo_reuses_scenery_rigid_models_and_meshes_but_retimes_animated_models(tmp_path):
    production = Production(tmp_path)
    spec = {**SPEC, 'sets': {'pier': {'prompt': 'a harbour'}}}
    make_models(production, spec)
    production.calls.clear()
    production.images.clear()
    make_models(production, {**spec, 'song': {'bpm': 128}})
    assert not production.images and not submitted(production, 'model3d.generate')
    rigs = submitted(production, 'model3d.rig')
    assert {r['source'] for r in rigs} == {'hero-mesh.glb', 'boat-mesh.glb'}
    assert all(r['animation_bpm'] == 128 for r in rigs)


def test_image_choice_and_staging_invalidate_only_affected_art(tmp_path):
    production = Production(tmp_path)
    spec = {**SPEC, 'sets': {'pier': {'prompt': 'a harbour'}}}
    for model, steps in [('model-a', 8), ('model-a', 10), ('model-b', 10)]:
        production.images.clear()
        production.calls.clear()
        changed = {**spec, 'style': {'image_model': model, 'image_steps': steps}}
        make_models(production, changed)
        assert {p['key'] for p in production.images} == {'model-hero', 'model-boat', 'model-kite', 'set-pier'}
        assert len(submitted(production, 'model3d.generate')) == 3
        assert all(p['model'] == model for p in production.images)
    production.images.clear()
    make_models(production, {**changed, 'style': {**changed['style'], 'image': 'paper sculpture'}})
    assert {p['key'] for p in production.images} == {'model-kite', 'set-pier'}


def test_resume_between_mesh_and_rig_cannot_mistake_the_mesh_for_a_finished_character(tmp_path):
    import copy
    production = Production(tmp_path)
    snapshots = []
    production.save = lambda: snapshots.append(copy.deepcopy(production.state))
    make_models(production, SPEC)
    after_mesh = next(s for s in snapshots if s['models']['hero'].get('mesh') and not s['models']['hero'].get('clips'))
    resumed = Production(tmp_path)
    resumed.state = after_mesh
    make_models(resumed, SPEC)
    assert not resumed.images and not submitted(resumed, 'model3d.generate')
    assert len(submitted(resumed, 'model3d.rig')) == 2
    assert resumed.state['models']['hero']['clips'] == ['idle', 'dance_bounce']
    assert resumed.state['models']['kite']['file'] == 'kite-mesh.glb'


def test_deleted_rig_uses_its_mesh_and_deleted_mesh_needs_a_new_job(tmp_path):
    production = Production(tmp_path)
    make_models(production, SPEC)
    production.calls.clear()
    production.images.clear()
    (tmp_path / 'boat-rigged.glb').unlink()
    (tmp_path / 'kite-mesh.glb').unlink()
    make_models(production, SPEC)
    assert production.images == [], "a deleted mesh can be rebuilt from the stored picture"
    assert [r['source'] for r in submitted(production, 'model3d.rig')] == ['boat-mesh.glb']
    assert [r['image_path'] for r in submitted(production, 'model3d.generate')] == ['/api/v1/uploads/kite.png']


def test_moving_a_glb_or_replacing_it_with_equal_length_bytes_changes_the_rig_intent(tmp_path):
    production = Production(tmp_path)
    spec = {'models': {'bird': {'glb': 'bird.glb', 'rig': 'flying'}}}
    for contents in (b'model-1', b'model-1', b'model-2'):
        (tmp_path / 'bird.glb').write_bytes(contents)
        make_models(production, spec)
    intents = [args['intent_id'] for op, args in production.calls if op == 'model3d.rig']
    assert len(intents) == len(set(intents)) == 2
    assert not production.images and not submitted(production, 'model3d.generate')


def test_glb_input_stays_in_the_selected_workspace_before_cleanup(tmp_path):
    root = tmp_path / 'selected'
    root.mkdir()
    other = tmp_path / 'outside.glb'
    other.write_bytes(b'fixture')
    production = Production(root)
    for name in ('../outside.glb', str(other), 'C:/outside.glb', r'pack\..\outside.glb', 'bird.png'):
        with pytest.raises(ModelError, match='models.bird.glb'):
            check_models({'models': {'bird': {'glb': name}}})
    try:
        (root / 'link.glb').symlink_to(other)
    except OSError:
        pytest.skip('workspace symlinks unavailable')
    with pytest.raises(ModelError, match='workspace'):
        make_models(production, {'models': {'bird': {'glb': 'link.glb'}}})
    assert not production.images and not production.calls


def test_a_transient_rig_failure_is_retried_with_a_new_intent_and_the_same_mesh(tmp_path):
    production = Production(tmp_path)
    actual = production.mcp
    def transient(operation, args):
        if operation == 'model3d.rig':
            production.calls.append((operation, args))
            return {'status': 'failed', 'error': {'message': 'queue full'}}
        return actual(operation, args)
    production.mcp = transient
    spec = {'models': {'boat': {'prompt': 'toy boat', 'rig': 'vehicle'}}}
    make_models(production, spec)
    assert 'rig_error' in production.state['models']['boat']
    production.mcp = actual
    make_models(production, spec)
    intents = [a['intent_id'] for op, a in production.calls if op == 'model3d.rig']
    assert len(intents) == len(set(intents)) == 2
    assert len(production.images) == len(submitted(production, 'model3d.generate')) == 1
    assert 'rig_error' not in production.state['models']['boat']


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
    assert [path.name for path in seen] == ["supplied.png", "set:studio:prop-2.png"]
    assert [row["key"] for row in production.images] == ["set-studio-floor", "set-studio-walls", "set-studio-prop-2"]
    with pytest.raises(ModelError, match="props"):
        check_models({"sets": {"studio": {**box, "engine": "procedural"}}})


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


def test_changing_only_a_local_mesh_engine_keeps_the_staged_picture(tmp_path):
    production = Production(tmp_path)
    entry = {"prompt": "folded boat", "rig": "vehicle", "image_model": "local-art", "image_steps": 12}
    for model_id in ("trellis2", "pixal3d", "pixal3d"):
        make_models(production, {"models": {"boat": {**entry, "model_id": model_id}}})
    assert [(image["key"], image["model"]) for image in production.images] == [("model-boat", "local-art")]
    assert [r["model_id"] for r in submitted(production, "model3d.generate")] == ["trellis2", "pixal3d"]
    assert len(submitted(production, "model3d.rig")) == 2
    for operation in ("model3d.generate", "model3d.rig"):
        assert len({args["intent_id"] for op, args in production.calls if op == operation}) == 2


def test_invalid_local_engine_choices_do_not_fall_through_to_the_active_provider(tmp_path):
    for bad in ({"prompt": "a", "model_id": "unavailable"}, {"prompt": "a", "model_id": "meshy"},
                {"prompt": "a", "model_id": []}, {"prompt": "a", "image_steps": True},
                {"prompt": "a", "image_model": ""}, {"glb": "b.glb", "model_id": "trellis2"}):
        production = Production(tmp_path)
        with pytest.raises(ModelError, match="late"):
            make_models(production, {"models": {"first": {"prompt": "bird"}, "late": bad}})
        assert not production.calls and not production.images


def test_resume_between_picture_and_mesh_replays_the_same_intent_and_no_image(tmp_path):
    import copy
    production = Production(tmp_path)
    snapshots = []
    production.save = lambda: snapshots.append(copy.deepcopy(production.state))
    make_models(production, SPEC)
    saved = snapshots[0]
    assert all(record.get("picture_file") and "mesh" not in record for record in saved["models"].values())
    resumed = Production(tmp_path)
    resumed.state = saved
    make_models(resumed, SPEC)
    assert not resumed.images
    def intents(p):
        return [args["intent_id"] for op, args in p.calls if op == "model3d.generate"]
    assert len(intents(resumed)) == 3 and intents(resumed) == intents(production)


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


@pytest.mark.parametrize("origin", ["workspace", "upload"])
def test_a_repainted_reference_only_rebuilds_its_own_model(tmp_path, origin):
    production = Production(tmp_path)
    production.uploads = tmp_path / "uploads"
    production.uploads.mkdir()
    folder = production.uploads if origin == "upload" else tmp_path / "designs"
    folder.mkdir(exist_ok=True)
    reference = folder / "toy design.png"
    reference.write_bytes(b"first")
    value = ("/api/v1/uploads/toy%20design.png" if origin == "upload" else
             "/api/v1/file/designs%2Ftoy%20design.png?workspace=w")
    spec = {"stills": {"design": value}, "models": {"toy": {"from": "design"}, "ball": {"prompt": "ball"}}}
    make_models(production, spec)
    make_models(production, spec)
    assert len(production.images) == 2
    reference.write_bytes(b"other")
    make_models(production, spec)
    assert len(production.images) == 3
    assert production.images[-1]["key"] == "model-toy"
    assert production.images[-1]["refs"] == [value]
    assert production.images[-1]["attempt"] == 1
    assert len(submitted(production, "model3d.generate")) == 3


def test_a_missing_reference_cannot_start_a_sibling_set_or_model(tmp_path):
    production = Production(tmp_path)
    production.uploads = tmp_path / "uploads"
    for source in ("/api/v1/file/missing.png?workspace=w", "/api/v1/uploads/missing.png"):
        spec = {"models": {"first": {"prompt": "ball"}, "late": {"from": source}},
                "sets": {"other": {"prompt": "stage"}}}
        with pytest.raises(ModelError, match=r"models\.late\.from"):
            make_models(production, spec)
    assert not production.images and not production.calls
    assert not production.uploads.exists()
    assert "models" not in production.state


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
