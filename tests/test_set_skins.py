import numpy as np
from PIL import Image
from services import set_skins as skins
from services.game_tiles import seam_error


def test_wall_ratio_cache_and_automatic_color(tmp_path,monkeypatch):
    calls=[]
    def batch(call,ws,requests,tag):
        calls.append(requests)
        rows=[]
        for index,request in enumerate(requests):
            assert 'straight-on elevation' in request['prompt'].lower()
            name=f'wall-{index}.png';Image.new('RGB',(800,400),(120,70,40)).save(tmp_path/name)
            rows.append({'files':[name]})
        return rows
    monkeypatch.setattr(skins,'generate_batch',batch)
    skin={'wall_back':{'image':'wood panels'}}
    one=skins.build_skin('despacho','medium',skin,'paper',root=tmp_path,call=lambda *a:None)
    two=skins.build_skin('despacho','medium',skin,'paper',root=tmp_path,call=lambda *a:None)
    assert one==two and len(calls)==1
    with Image.open(skins.asset_path(one['wall_back']['image']['asset'],tmp_path,'default')) as image: assert image.size==(1536,768)
    assert one['wall_left']==one['wall_right']=={'color':'#784628'}
    assert one['floor']=={'pattern':'wood','color':'#8a6a46'}      # the floor keeps the mold's own default (a painted wood pattern now)


def test_floor_without_a_mold_colour_takes_a_darker_wall_tone(tmp_path):
    resolved={'wall_back':{'color':'#c8c8c8'},'floor':{'color':'#d8d2c4'},'wall_left':{'color':'#d8d2c4'},'wall_right':{'color':'#102030'}}
    skins._auto_color(resolved,{'wall_right':{'color':'#102030'}},{},tmp_path,'default')
    assert resolved=={'wall_back':{'color':'#c8c8c8'},'floor':{'color':'#8c8c8c'},'wall_left':{'color':'#c8c8c8'},'wall_right':{'color':'#102030'}}


def test_location_is_fitted_without_generation(tmp_path):
    Image.new('RGB',(400,800),(40,60,100)).save(tmp_path/'location.png')
    result=skins.build_skin('despacho','medium',{'wall_back':{'image':'location'}},'paper',root=tmp_path,location_image='location.png')
    with Image.open(skins.asset_path(result['wall_back']['image']['asset'],tmp_path,'default')) as image:
        assert image.size==(1536,768) and image.getpixel((0,0))==(40,60,100)


def test_texture_roll_heals_below_threshold(tmp_path,monkeypatch):
    calls=[]
    def batch(call,ws,requests,tag):
        calls.append(requests)
        image=np.zeros((128,128,3),dtype=np.uint8)
        image[:,:64]=120 if len(calls)==1 else 0
        name=f'generated-{len(calls)}.png';Image.fromarray(image).save(tmp_path/name)
        return [{'files':[name]}]
    monkeypatch.setattr(skins,'generate_batch',batch)
    result=skins.build_skin('despacho','medium',{'floor':{'texture':'parquet'}},'realistic',root=tmp_path,call=lambda *a:None)
    assert len(calls)==2 and calls[1][0]['guide'] and calls[1][0]['mask']
    with Image.open(skins.asset_path(result['floor']['texture']['asset'],tmp_path,'default')) as image: assert seam_error(image)<=1.5


def test_all_surface_images_admitted_in_one_batch(tmp_path,monkeypatch):
    def batch(call,ws,requests,tag):
        assert len(requests)==2
        Image.new('RGB',(100,100),'red').save(tmp_path/'image.png')
        return [{'files':['image.png']} for _ in requests]
    monkeypatch.setattr(skins,'generate_batch',batch)
    result=skins.build_skin('despacho','medium',{'wall_back':{'image':'panels'},'desk_front':{'image':'drawers'}},'paper',root=tmp_path,call=lambda *a:None)
    assert 'image' in result['desk_front']


def _small_textures(monkeypatch):
    """Textures stay 128 px so a test picture keeps its own seam (an upscale smooths the inside, not the wrap)."""
    import copy
    config=copy.deepcopy(skins.defaults());config['texture']['resolution']='128x128'
    monkeypatch.setattr(skins,'defaults',lambda:config)


def _ramp(strength):
    """Noise that tiles, plus a left-to-right ramp: the stronger the ramp, the more its wrap shows."""
    noise=np.random.default_rng(3).integers(90,110,(128,128,3))
    ramp=np.tile(np.linspace(0,1,128)[None,:,None],(128,1,3))
    return Image.fromarray(np.clip(noise+strength*ramp*120,0,255).astype(np.uint8))


def _healer(tmp_path,strengths,calls):
    """A fake batch: the first call paints the texture, each heal returns the next picture rolled (the code unrolls it)."""
    def batch(call,ws,requests,tag):
        calls.append(requests)
        picture=_ramp(strengths[len(calls)-1])
        if requests[0].get('guide'): picture=skins.roll_half(picture)
        name=f'made-{len(calls)}.png';picture.save(tmp_path/name)
        return [{'files':[name]}]
    return batch


def test_a_texture_that_will_not_tile_is_painted_once_with_a_warning(tmp_path,monkeypatch):
    _small_textures(monkeypatch);calls=[]
    monkeypatch.setattr(skins,'generate_batch',_healer(tmp_path,[1.0,0.6,0.6],calls))
    result=skins.build_skin('cocina','medium',{'floor':{'texture':'terracotta tiles','tile_m':1}},'paper',root=tmp_path,call=lambda *a:None)
    floor=result['floor']
    assert len(calls)==3, 'two passes that do not improve: no extra pass'
    assert set(floor)=={'image','metrics'} and floor['metrics']['fallback']=='image' and floor['metrics']['seam_error']>1.5
    with Image.open(skins.asset_path(floor['image']['asset'],tmp_path,'default')) as image: assert image.size==(1536,1536)
    assert skins.skin_warnings(result)==[{'code':'seam_fallback','surface':'floor','seam_error':floor['metrics']['seam_error'],'limit':1.5}]


def test_one_more_heal_pass_while_the_seam_still_improves(tmp_path,monkeypatch):
    _small_textures(monkeypatch);calls=[]
    monkeypatch.setattr(skins,'generate_batch',_healer(tmp_path,[1.0,0.6,0.3,0.0],calls))
    floor=skins.build_skin('cocina','medium',{'floor':{'texture':'terracotta tiles'}},'paper',root=tmp_path,call=lambda *a:None)['floor']
    assert len(calls)==4 and 'texture' in floor and floor['metrics']['seam_error']<=1.5 and 'fallback' not in floor['metrics']


def test_a_given_texture_falls_back_and_only_an_unreadable_one_fails(tmp_path,monkeypatch):
    import pytest
    _small_textures(monkeypatch)
    _ramp(1.0).save(tmp_path/'tiles.png');(tmp_path/'broken.png').write_bytes(b'not a picture')
    result=skins.build_skin('cocina','medium',{'floor':{'texture':{'asset':'tiles.png'}}},'paper',root=tmp_path)
    assert result['floor']['metrics']['fallback']=='image' and skins.skin_warnings(result)[0]['surface']=='floor'
    with pytest.raises(OSError):
        skins.build_skin('cocina','medium',{'floor':{'texture':{'asset':'broken.png'}}},'paper',root=tmp_path)


def test_a_replacement_picture_invalidates_the_room_cache_even_with_the_same_name(tmp_path):
    def make(colour):
        Image.new('RGB', (32, 16), colour).save(tmp_path / 'panel.png')
        return skins.build_skin('despacho', 'medium', {'wall_back': {'image': 'plain panels'}},
                                'paper', root=tmp_path, provided={'wall_back': 'panel.png'})
    first = make('red')
    assert make('red') == first
    changed = make('blue')
    assert first['wall_back'] != changed['wall_back']
    assert changed['wall_left'] == {'color': '#0000ff'}
    assert first['wall_left'] == {'color': '#ff0000'}


def test_missing_supplied_art_or_location_is_rejected_before_other_prompts(tmp_path, monkeypatch):
    import pytest
    monkeypatch.setattr(skins, 'generate_batch', lambda *args: pytest.fail('unexpected image job'))
    for source, provided in [('location', {}), ('new panel', {'wall_back': 'missing.png'})]:
        with pytest.raises(ValueError):
            skins.build_skin('despacho', 'medium', {'wall_back': {'image': source}, 'desk_front': {'image': 'oak'}},
                             'paper', root=tmp_path, call=object(), provided=provided)


def test_surface_plan_is_independent_of_json_object_order(tmp_path, monkeypatch):
    calls = []
    def batch(call, workspace, requests, tag):
        calls.append((requests, tag))
        return [{'files': ['fixture.png']} for _ in requests]
    monkeypatch.setattr(skins, 'generate_batch', batch)
    spec = {'wall_back': {'image': 'panels'}, 'desk_front': {'image': 'oak'}}
    for index, skin in enumerate((spec, dict(reversed(spec.items())))):
        root = tmp_path / str(index)
        root.mkdir()
        Image.new('RGB', (32, 16), 'red').save(root / 'fixture.png')
        skins.build_skin('despacho', 'medium', skin, 'paper', root=root, call=object())
    assert len(calls) == 2 and calls[0] == calls[1]


def test_incomplete_or_corrupt_cache_is_rebuilt_from_the_recipe(tmp_path):
    def build():
        return skins.build_skin('despacho', 'medium', {'wall_back': {'color': '#abcdef'}},
                                'paper', root=tmp_path)
    expected = build()
    cache, = (tmp_path / '.set-skins').glob('*.json')
    for broken in ('{', '{}', '{"wall_back": {}}'):
        cache.write_text(broken, encoding='utf-8')
        assert build() == expected


def test_custom_patterns_and_window_views_round_trip_without_picture_jobs(tmp_path, monkeypatch):
    from services.set_molds import resolve_mold

    def unexpected(*args):
        raise AssertionError("this skin does not need a picture")

    monkeypatch.setattr(skins, "generate_batch", unexpected)
    room = resolve_mold("despacho", "medium")
    custom = {
        "floor": {"pattern": "wood", "color": "#7f5737", "tile_m": 1.4, "seed": 11},
        "window_view": {"view": "road_dawn", "speed_mps": 8, "seed": 9},
        "wall_left": {"pattern": "plaster"},
    }
    assert skins.image_requests(room, custom, "") == {}
    first = skins.build_skin("despacho", "medium", custom, "", root=tmp_path)
    assert {key: first[key] for key in custom} == custom
    assert skins.build_skin("despacho", "medium", custom, "", root=tmp_path) == first
    assert not list(tmp_path.glob("*.png"))


def test_all_shipped_procedural_room_materials_are_also_valid_overrides():
    from services.set_molds import catalog, resolve_mold
    for mold in catalog():
        room = resolve_mold(mold["id"], "medium")
        skins.validate_skin(room, room["defaultSkin"])
        assert skins.image_requests(room, room["defaultSkin"], "") == {}


def test_invalid_procedural_material_is_refused_before_any_other_surface(tmp_path, monkeypatch):
    import pytest
    monkeypatch.setattr(skins, "generate_batch", lambda *args: pytest.fail("unexpected image job"))
    for name, value in [
        ("window_view", {"view": "fog_bank"}),
        ("floor", {"view": "road_night"}),
        ("window_view", {"view": "road_day", "speed_mps": float("inf")}),
        ("window_view", {"view": "space", "speed_mps": True}),
        ("window_view", {"view": "day_window", "image": "landscape"}),
        ("floor", {"pattern": "unknown"}),
        ("floor", {"pattern": "tile", "texture": "tiles"}),
        ("floor", {"pattern": "wood", "seed": False}),
        ("floor", {"pattern": "fabric", "tile_m": 0}),
        ("floor", {"pattern": "fabric", "color": "white"}),
    ]:
        with pytest.raises(ValueError, match=name):
            skins.build_skin("despacho", "medium", {"wall_left": {"image": "wall"}, name: value},
                             "", root=tmp_path, call=object())


def test_a_room_only_paints_changed_or_lost_walls_and_reuses_their_jobs(tmp_path, monkeypatch):
    calls = []

    def batch(call, workspace, requests, tag):
        calls.append((requests, tag))
        for index in range(len(requests)):
            Image.new("RGB", (32, 16), "teal").save(tmp_path / f"{tag}-{index}.png")
        return [{"files": [f"{tag}-{index}.png"]} for index in range(len(requests))]

    def build(title, speed=12):
        return skins.build_skin("despacho", "medium", {
            "desk_front": {"image": "brass handles"}, "wall_back": {"image": title},
            "window_view": {"view": "road_day", "speed_mps": speed},
        }, "ink", root=tmp_path, call=object())

    monkeypatch.setattr(skins, "generate_batch", batch)
    first = build("blue panels")
    revised = build("red panels")
    assert [len(rows) for rows, tag in calls] == [2, 1]
    assert "red panels" in calls[1][0][0]["prompt"] and calls[1][0][0]["seed"] == calls[0][0][1]["seed"]
    assert revised["desk_front"] == first["desk_front"]
    assert revised["wall_back"] != first["wall_back"]
    moving = build("red panels", speed=9)
    assert moving["window_view"]["speed_mps"] == 9 and len(calls) == 2

    # A missing picture must not let tag-0 replay the original batch's first job for a different wall.
    skins.asset_path(revised["wall_back"]["image"]["asset"], tmp_path, "default").unlink()
    assert build("red panels", speed=9)["wall_back"] == revised["wall_back"]
    assert len(calls) == 3 and calls[2][0] == calls[1][0]
    assert calls[2][1] != calls[0][1]
    assert all("panels" not in file.read_text() for file in (tmp_path / ".set-skins").rglob("*.json"))


def test_reusing_a_supplied_floor_does_not_repeat_the_seam_pass(tmp_path, monkeypatch):
    _small_textures(monkeypatch)
    calls = []

    def heal(call, workspace, requests, tag):
        assert len(requests) == 1 and requests[0].get("guide")
        calls.append(tag)
        Image.new("RGB", (128, 128), "orange").save(tmp_path / "smooth.png")
        return [{"files": ["smooth.png"]}]

    def build(colour, tile_m):
        return skins.build_skin("despacho", "medium", {
            "floor": {"texture": "clay", "tile_m": tile_m}, "wall_left": {"color": colour},
        }, "ink", provided={"floor": "floor.png"}, root=tmp_path, call=object())

    monkeypatch.setattr(skins, "generate_batch", heal)
    Image.new("RGB", (128, 128), "yellow").save(tmp_path / "floor.png")
    first = build("#aa0000", 1)
    revised = build("#0000aa", 0.75)
    assert len(calls) == 1
    assert revised["floor"] == {**first["floor"], "tile_m": 0.75}

    Image.new("RGB", (128, 128), "green").save(tmp_path / "floor.png")
    changed = build("#0000aa", 0.75)
    assert len(set(calls)) == 2 and changed["floor"]["texture"] != first["floor"]["texture"]


def test_after_a_failed_fit_only_unfinished_surfaces_are_requested(tmp_path, monkeypatch):
    import pytest
    calls = []

    def batch(call, workspace, requests, tag):
        calls.append((requests, tag))
        return [{"files": ["valid.png" if "plain" in request["prompt"] or len(calls) > 1 else "corrupt.png"]}
                for request in requests]

    monkeypatch.setattr(skins, "generate_batch", batch)
    Image.new("RGB", (32, 16), "teal").save(tmp_path / "valid.png")
    (tmp_path / "corrupt.png").write_bytes(b"synthetic error")
    room = skins.resolve_mold("despacho")
    first, second = [key for key in room["surfaces"] if key in ("wall_back", "desk_front")]
    skin = {first: {"image": "plain"}, second: {"image": "dots"}}
    with pytest.raises(OSError):
        skins.build_skin("despacho", "medium", skin, "", root=tmp_path, call=object())
    result = skins.build_skin("despacho", "medium", skin, "", root=tmp_path, call=object())
    assert all(result[key]["image"] for key in skin)
    assert [len(rows) for rows, tag in calls] == [2, 1] and "dots" in calls[1][0][0]["prompt"]
    assert calls[0][1] != calls[1][1]


def test_invalid_saved_seam_metrics_cannot_poison_a_room_or_its_partial_cache(tmp_path):
    import json
    from services.prop_library import atomic_json

    Image.new("RGB", (32, 16), "navy").save(tmp_path / "panel.png")
    skin = {"wall_back": {"image": {"asset": "panel.png"}}}
    expected = skins.build_skin("despacho", "medium", skin, "", root=tmp_path)
    for cache in (tmp_path / ".set-skins").rglob("*.json"):
        broken = json.loads(cache.read_text())
        broken["wall_back"]["metrics"] = {"fallback": "image"}
        atomic_json(cache, broken)
    rebuilt = skins.build_skin("despacho", "medium", skin, "", root=tmp_path)
    assert rebuilt == expected and not skins.skin_warnings(rebuilt)


def test_generating_one_room_shares_its_workspace_cache_but_never_blocks_another(tmp_path, monkeypatch):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Event

    entered, finish = Event(), Event()
    calls = []

    def batch(call, workspace, requests, tag):
        calls.append(workspace)
        entered.set()
        assert finish.wait(10)
        Image.new("RGB", (32, 16), "silver").save(tmp_path / workspace / "wall.png")
        return [{"files": ["wall.png"]}]

    def make(workspace):
        skin = {"wall_back": {"image": "silver"}} if workspace == "one" else {"floor": {"pattern": "wood"}}
        return skins.build_skin("despacho", "medium", skin, "", workspace=workspace, root=tmp_path / workspace, call=object())

    monkeypatch.setattr(skins, "generate_batch", batch)
    with ThreadPoolExecutor(max_workers=3) as pool:
        first = pool.submit(make, "one")
        try:
            assert entered.wait(5)
            same = pool.submit(make, "one")
            other = pool.submit(make, "two")
            assert other.result(timeout=3)["floor"]["pattern"] == "wood"
        finally:
            finish.set()
        assert first.result() == same.result()
    assert calls == ["one"]


def test_a_failed_surface_write_does_not_publish_a_truncated_picture(tmp_path, monkeypatch):
    import pytest
    from pathlib import Path

    Image.new("RGB", (32, 16), "silver").save(tmp_path / "input.png")

    def failed_save(self, output, *args, **kwargs):
        if hasattr(output, "write"):
            output.write(b"partial")
        else:
            Path(output).write_bytes(b"partial")
        raise OSError("storage unavailable")

    monkeypatch.setattr(Image.Image, "save", failed_save)
    with pytest.raises(OSError, match="storage unavailable"):
        skins.build_skin("despacho", "medium", {"wall_back": {"image": {"asset": "input.png"}}}, "", root=tmp_path)
    assert not list(tmp_path.glob("skin-*.png"))
    assert not list(tmp_path.rglob("*.tmp"))
    assert not list((tmp_path / ".set-skins").rglob("*.json"))


class _RoomJournal:
    """A stable admission receipt remains stable even when its job fails."""

    def __init__(self, root, failures):
        self.root, self.failures = root, set(failures)
        self.receipts = {}
        self.admissions = []
        self.queries = []
        self.disconnected = False

    def __call__(self, operation, arguments):
        data = arguments["input"]
        if operation == "media.options":
            return {"local": {"image": [{"id": "qwen_image_21_turbo"}]}}
        if operation == "generation.image":
            intent = arguments["intent_id"]
            self.queries.append(intent)
            if intent not in self.receipts:
                self.admissions.append(data["params"])
                self.receipts[intent] = len(self.admissions)
            return {"job_id": str(self.receipts[intent])}
        assert operation == "jobs.wait"
        if self.disconnected:
            raise ConnectionError("unknown job outcome")
        job = int(data["job_id"])
        if job in self.failures:
            return {"status": "failed", "error": "fixture failure", "job_id": str(job)}
        file = f"result-{job}.png"
        Image.new("RGB", (32, 16), "silver").save(self.root / file)
        return {"status": "completed", "output_files": [file], "job_id": str(job)}


def test_an_explicit_retry_of_a_failed_wall_keeps_its_successful_sibling_and_seed(tmp_path):
    import pytest
    from services.game_tools import GameToolError

    queue = _RoomJournal(tmp_path, failures={1, 3})

    def build():
        return skins.build_skin("despacho", "medium", {
            "desk_front": {"image": "brass handles"}, "wall_back": {"image": "ice panels"},
        }, "ink", root=tmp_path, call=queue)

    with pytest.raises(GameToolError, match="fixture failure"):
        build()
    assert len(queue.admissions) == 2  # no implicit retry in a failed build
    with pytest.raises(GameToolError, match="fixture failure"):
        build()
    assert len(queue.admissions) == 3
    assert "image" in build()["wall_back"]
    assert len(queue.admissions) == len(queue.queries) == 4
    assert queue.admissions[0] == queue.admissions[2] == queue.admissions[3]
    assert all("handles" not in file.read_text() and "panels" not in file.read_text()
               for file in (tmp_path / ".set-skins").rglob("*.json"))


def test_a_skin_retry_can_recover_a_single_failed_surface(tmp_path):
    import pytest
    from services.game_tools import GameToolError

    queue = _RoomJournal(tmp_path, failures={1})
    args = ("despacho", "medium", {"wall_back": {"image": "blue"}}, "")
    with pytest.raises(GameToolError, match="fixture failure"):
        skins.build_skin(*args, root=tmp_path, call=queue)
    assert len(queue.admissions) == 1
    assert "image" in skins.build_skin(*args, root=tmp_path, call=queue)["wall_back"]
    assert len(queue.admissions) == 2 and queue.queries[0] != queue.queries[1]


def test_an_unknown_queue_outcome_keeps_the_same_receipt_on_a_manual_retry(tmp_path):
    import pytest

    queue = _RoomJournal(tmp_path, failures=set())
    args = ("despacho", "medium", {"wall_back": {"image": "blue"}}, "")
    queue.disconnected = True
    with pytest.raises(ConnectionError):
        skins.build_skin(*args, root=tmp_path, call=queue)
    queue.disconnected = False
    assert "image" in skins.build_skin(*args, root=tmp_path, call=queue)["wall_back"]
    assert len(queue.admissions) == 1 and queue.queries[0] == queue.queries[1]


def test_a_replaced_or_missing_partial_result_is_not_used_when_resuming_a_room(tmp_path):
    import pytest
    from services.game_tools import GameToolError

    for damage in ("deleted", "changed"):
        root = tmp_path / damage
        queue = _RoomJournal(root, failures={2})
        args = ("despacho", "medium", {"desk_front": {"image": "brass"}, "wall_back": {"image": "ice"}}, "")
        with pytest.raises(GameToolError):
            skins.build_skin(*args, root=root, call=queue)
        if damage == "deleted":
            (root / "result-1.png").unlink()
        else:
            (root / "result-1.png").write_bytes(b"synthetic stale file")
        assert "image" in skins.build_skin(*args, root=root, call=queue)["wall_back"]
        assert queue.admissions[:2] == queue.admissions[2:]


def test_an_uncertain_surface_retry_reuses_its_attempt_and_keeps_previous_successes(tmp_path):
    import pytest
    from services.game_tools import GameToolError

    queue = _RoomJournal(tmp_path, failures={2})
    args = ("despacho", "medium", {"desk_front": {"image": "brass"}, "wall_back": {"image": "ice"}}, "")
    with pytest.raises(GameToolError):
        skins.build_skin(*args, root=tmp_path, call=queue)
    queue.disconnected = True
    with pytest.raises(ConnectionError):
        skins.build_skin(*args, root=tmp_path, call=queue)
    queue.disconnected = False
    assert "image" in skins.build_skin(*args, root=tmp_path, call=queue)["wall_back"]
    assert queue.queries[2] == queue.queries[3]
    assert len(queue.admissions) == 3
