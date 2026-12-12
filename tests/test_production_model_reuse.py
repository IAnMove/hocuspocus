"""Stage identity, interruption recovery and invalidation of pictures, meshes and rigs."""

import pytest

from services.production_models import ModelError, check_models, make_models
from tests.support.production_assets import SPEC, Production, submitted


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


def test_a_model_meshed_straight_from_its_picture_is_made_again_and_the_others_are_kept(tmp_path):
    from services.production_models import _fingerprint
    production = Production(tmp_path)
    make_models(production, SPEC, sleep=lambda _: None)
    boat = SPEC["models"]["boat"]
    production.state["models"]["boat"]["fingerprint"] = _fingerprint(boat, "/api/v1/uploads/boat.png", SPEC)   # made the old way
    before = len(production.images)
    make_models(production, SPEC, sleep=lambda _: None)
    assert [image["key"] for image in production.images[before:]] == ["model-boat"]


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


def test_bad_cache_paths_cannot_turn_pictures_into_meshes_or_rigs(tmp_path):
    production = Production(tmp_path)
    make_models(production, SPEC)
    models = production.state["models"]
    models["boat"]["file"] = models["boat"]["picture_file"]
    models["kite"]["file"] = models["kite"]["mesh"] = models["kite"]["picture_file"]
    models["kite"]["picture"] = {"not": "a URL"}
    production.images.clear()
    production.calls.clear()
    make_models(production, SPEC)
    assert production.images == []
    assert [r["source"] for r in submitted(production, "model3d.rig")] == ["boat-mesh.glb"]
    assert [r["image_path"] for r in submitted(production, "model3d.generate")] == ["/api/v1/uploads/kite.png"]
    assert production.state["models"]["kite"]["file"] == "kite-mesh.glb"


@pytest.mark.parametrize("table,broken", [
    ("models", "broken"), ("sets", ["bad"]),
    ("models", {"boat": 42}), ("set_attempts", {"pier": "oops"}),
    ("model_picture_attempts", {"hero": False}), ("models", {"boat": {"rig_attempt": "twice"}}),
])
def test_bad_saved_bookkeeping_reports_the_field_before_admitting_work(tmp_path, table, broken):
    production = Production(tmp_path)
    production.state[table] = broken
    with pytest.raises(ModelError, match=table):
        make_models(production, {**SPEC, "sets": {"pier": {"prompt": "plain studio"}}})
    assert production.state[table] == broken
    assert not production.images and not production.calls
