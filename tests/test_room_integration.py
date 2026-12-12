"""Room sets in production batches and Series, without GPU or server."""
import copy
import pytest
from fastapi import HTTPException
import json
from pathlib import Path
from types import SimpleNamespace

from services.production_models import check_sets, _set_jobs
from services.production_rooms import dry_run_images, resolve_background
from services.series_sets import SeriesSets, inherit_shot, room_cast_bindings, script_scene3d, mark_warnings
from services.series_shot3d import normalize_scene3d
from services.set_molds import resolve_mold

ROOM={'kind':'room','mold':'despacho','skin':{'wall_back':{'image':'painted cabinets'},'floor':{'texture':'parquet'}}}


def test_surface_images_join_one_batch_and_dry_run_counts(monkeypatch,tmp_path):
    check_sets({'sets':{'office':ROOM}})
    assert dry_run_images({'sets':{'office':ROOM}})=={'room_skin_images':2,'room_sets':{'office':2}}
    from services import production_rooms
    monkeypatch.setattr(production_rooms,'image_model',lambda call:'qwen_image_21_turbo')
    requests=[]
    p = SimpleNamespace(state={}, root=tmp_path, ws='test', mcp=lambda *a: None,
                        image=lambda *args: requests.append(args) or f'job-{len(requests)}', _attempt=lambda *a: 1)
    spec = {'sets': {'office': ROOM}, 'style': {'image': 'cut paper layers'}}
    jobs = _set_jobs(p, spec)
    assert len(requests)==2 and set(jobs)=={'set:office:wall_back','set:office:floor'}
    assert all('paper' in args[1] and args[5]=='qwen_image_21_turbo' for args in requests)
    mold = resolve_mold(ROOM['mold'])
    skin = {name: {'color': '#aabbcc'} for name in mold['surfaces']}
    p.state['sets']['office']['room'] = {'mold': mold, 'skin': skin}
    assert _set_jobs(p, spec) == {}
    # A cached room is complete only while every surface is usable.
    skin['wall_back'] = {'image': {'asset': '/api/v1/file/lost.png?workspace=test'}}
    assert set(_set_jobs(p, spec)) == set(jobs)


def test_series_location_skin_build_once_and_inheritance(tmp_path,monkeypatch):
    from services import series_sets
    series={'locations':[{'id':'office'}],'characterVisualStyle':'layered paper','episodesById':{}}
    calls=[];skins=[]
    (tmp_path / "lamp.png").write_bytes(b"synthetic prop")
    monkeypatch.setattr(series_sets,'build_skin',lambda *a,**k:skins.append(a) or {'wall_back':{'color':'#998877'}})
    monkeypatch.setattr(series_sets,'prop_objects',lambda *a:[{'objectId':'prop-lamp-1','media':'image','file':'lamp.png','add':True}])
    def call(name,args):calls.append((name,args));return {'result':{}}
    service=SeriesSets(lambda ws:tmp_path,lambda *a:series,lambda ws,sid,fn:fn(series),call,inline=True,
                       compiler=lambda *a:{'slots':[{'slot':'subject_1'},{'slot':'subject_2'}]})
    args={'version':1,'intent_id':'room-office','input':{'workspace':'test','series_id':'s','location_id':'office','mold':'despacho','skin':{}}}
    service.execute('series.location.set3d',args);service.execute('series.location.set3d',args)
    assert len(skins)==1 and len(calls)==7
    assert service.execute('series.location.set3d.status',{'version':1,'input':args['input']})['result']['status']=='completed'
    assert skins[0][3]=='layered paper'
    shot={'productionMethod':'animation_3d','locationId':'office','scene3d':{'template':'two-shot','cast':[{'characterId':'a','objectId':'subject_1','mark':'behind_desk'}]}}
    a,b=inherit_shot(series,shot),inherit_shot(series,{**shot,'id':'b'})
    assert a['scene3d']['objects']==b['scene3d']['objects']
    assert room_cast_bindings(normalize_scene3d(a['scene3d']))[0]['position']==resolve_mold('despacho')['marks'][0]['position']
    assert 'objects' not in shot['scene3d']


def test_compact_script_marks_warn_and_existing_shots_keep_snapshot():
    from services.series_script import EpisodeScript, _cast_entry
    series={'id':'s','characters':[{'id':'a','voiceProfile':{'characterKitRef':{'id':'kit-a'}}}],
            'locations':[{'id':'office','set3d':{'mold':'despacho'}}]}
    shot={'scene':'s1','kind':'3d','cast':[['a','base','not-a-mark']]}
    script={'scenes':[{'id':'s1','location':'office'}],'shots':[shot]}
    built=EpisodeScript(series,script,1,{'kit-a':{'base':{}}},set())
    built._check_cast(shot,'shot 1')
    stored=built.shots()[0]
    assert stored['scene3d']['template']=='two-shot'
    assert stored['scene3d']['cast'][0]['mark']=='not-a-mark'
    assert built.warnings[0]['code']=='unknown_set_mark'
    assert _cast_entry(['a','base',35])=={'characterId':'a','poseId':'base','x':35}
    old={'kind':'3d','scene3d':{'template':'two-shot','cast':[]}}
    before=json.dumps(old,sort_keys=True)
    assert script_scene3d(old,{})==old['scene3d']
    assert json.dumps(old,sort_keys=True)==before
    assert inherit_shot({},old) is old
    assert dry_run_images({})=={}


def test_set_props_resolve_into_every_shot_without_overwriting_own_props():
    room={'mold':resolve_mold('despacho'),'skin':{}}
    sets={'office':{'room':room,'objects':[{'objectId':'lamp','media':'image','file':'lamp.png','add':True,'scale':.2}]}}
    first={'background':'office','cast':{'subject_1':{'source':'a.png'}}}
    second=copy.deepcopy(first)
    for config in (first,second):
        assert resolve_background(config,sets,'test')
        assert config['cast']['lamp']['source']=='/api/v1/file/lamp.png?workspace=test'
    assert first==second
    legacy={'background':'old'};before=copy.deepcopy(legacy)
    assert not resolve_background(legacy,sets,'test') and before==legacy


def test_inherited_items_count_move_hide_and_keep_new_set_skin(tmp_path):
    import pytest
    from PIL import Image
    from services.scene3d_items import ItemService
    from services.series_shot3d import normalize_scene3d
    Image.new('RGBA',(4,4),'red').save(tmp_path/'lamp.png')
    objects=[{'objectId':f'prop-lamp-{i}','media':'image','file':'lamp.png','add':True,'scale':.2,'position':[0,0,0]} for i in range(12)]
    location={'id':'office','set3d':{'mold':'despacho'},'set3dBuilt':{'objects':objects,'templates':{'two_shot':'user-room-test'}}}
    series={'locations':[location]};script={'location':'office','scene3d':{'template':'two-shot','cast':[]}}
    def call(name,args):
        if name=='series.get':return {'result':{'series':series}}
        if name=='series.shot.get':return {'result':{'script':script}}
        if name=='series.shot.update':
            script['scene3d']=normalize_scene3d(args['input']['changes']['scene3d'])
            return {'result':{}}
        raise AssertionError(name)
    service=ItemService(lambda _:str(tmp_path),lambda:str(tmp_path/'uploads'),call)
    target={'workspace':'test','target':{'series_id':'s','episode_id':'e','shot':1}}
    def edit(action,**fields):return service.execute('scene3d.item.'+action,{'version':1,'intent_id':action,'input':{**target,**fields}})['result']
    assert len(edit('list')['items'])==12
    from fastapi import HTTPException
    with pytest.raises(HTTPException,match='13 requested; maximum 12'):
        edit('add',item={'image':'lamp.png'},heightM=.4,at={'anchor':'desk_left'})
    edit('update',id='prop-lamp-0',at={'anchor':'desk_left'})
    assert script['scene3d']['objects'][0]['position']==[-.6,.75,-.8]
    edit('remove',id='prop-lamp-1')
    assert script['scene3d']['removedSetObjects']==['prop-lamp-1']
    assert len(edit('list')['items'])==11 and len(location['set3dBuilt']['objects'])==12
    shot={'productionMethod':'animation_3d','locationId':'office','scene3d':script['scene3d']}
    assert len(inherit_shot(series,shot)['scene3d']['objects'])==11


def test_room_listener_uses_approved_kit_review_state():
    from services.series_sets import bind_silent_cast
    calls=[]
    def call(name,args):calls.append(args['input']);return {'result':{'scene':{'sceneId':'scene','revision':2}}}
    result=bind_silent_cast(call,'test','trial',{'sceneId':'scene','revision':1},
        {'roomSet':{},'cast':[]},[],{}, {})
    assert result['revision']==1
    result=bind_silent_cast(call,'test','trial',{'sceneId':'scene','revision':1},
        {'roomSet':{'mold':'despacho'},'cast':[{'characterId':'a','objectId':'subject_1'}]},[],
        {'kit':{'base':{'source':'a.png','reviewState':'approved'}}},{'a':'kit'})
    assert result['revision']==2 and calls[0]['bindings'][0]['source_url'].endswith('a.png?workspace=test')
    assert calls[0]['bindings'][0]['imageLook']=={'grounded':True}


def test_room_rest_binds_running_event_loop():
    import asyncio
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from app.routers.series_sets import create_series_sets_router
    class Service:
        def handlers(self):
            async def status(args):return {'loop':asyncio.get_running_loop().is_running()}
            return {'series.location.set3d.status':status}
    loops=[];app=FastAPI();app.include_router(create_series_sets_router(Service(),loops.append))
    with TestClient(app) as client:
        result=client.post('/api/v1/series/sets/commands',json={'operation':'series.location.set3d.status'})
    assert result.status_code==200 and result.json()['loop'] and len(loops)==1


@pytest.mark.skipif(not (Path(__file__).resolve().parents[1]/'ui/node_modules').is_dir(), reason='UI compiler dependencies are not installed')
def test_actual_room_compiler_persists_all_seven_templates(tmp_path):
    from services.world3d_scenes import put_user_template
    from services.series_review import content_digest
    series={'locations':[{'id':'office'}],'episodesById':{'e':{'shots':[{'id':'shot','productionMethod':'animation_3d','locationId':'office','scene3d':{'template':'two-shot'},'approvedAttemptId':'take'}]}}}
    stored=series['episodesById']['e']['shots'][0];before=content_digest(stored)
    def call(name,args):
        assert name=='world3d.templates.user.put'
        return {'result':put_user_template('test',lambda _:str(tmp_path),args['input'])}
    service=SeriesSets(lambda _:str(tmp_path),lambda *a:series,lambda ws,sid,fn:fn(series),call,inline=True)
    args={'version':1,'intent_id':'actual-room','input':{'workspace':'test','series_id':'s','location_id':'office','mold':'despacho'}}
    args['input']['skin'] = {'floor': {'pattern': 'tile'}, 'window_view': {'view': 'road_night', 'speed_mps': 9}}
    service.execute('series.location.set3d',args)
    loc=series['locations'][0]
    assert loc['set3dStatus']['status']=='completed',loc['set3dStatus']
    assert len(loc['set3dBuilt']['templates'])==7
    assert loc['set3dBuilt']['room']['skin']['window_view'] == args['input']['skin']['window_view']
    assert 'approvedAttemptId' not in stored and content_digest(stored)!=before


def test_room_templates_prepare_cutout_cast_and_fingerprint_compiler_output(tmp_path):
    import copy
    captured=[]
    def call(name,args):
        captured.append(args['input'])
        return {'result':{}}
    document={'slots':[{'id':'subject_1','slot':'subject_1'},{'id':'subject_2','slot':'subject_2'}]}
    service=SeriesSets(lambda _:str(tmp_path),lambda *a:{},lambda *a:None,call,
                       compiler=lambda *a:copy.deepcopy(document))
    room={'mold':resolve_mold('despacho'),'skin':{}}
    first=service._templates(room,'same-skin','test')
    assert all(slot['surface']=='cutout' for template in captured for slot in template['document']['slots'])
    assert service._templates(room,'same-skin','test')==first
    document['rendererRevision']=2
    assert service._templates(room,'same-skin','test')!=first


def test_a_seam_that_stays_visible_does_not_stop_the_production(tmp_path,monkeypatch):
    """The pilot: seam 1.846 > 1.5 after the heal passes stopped the run at `models`. Now the floor is painted once
    and the log and production.status say so."""
    import numpy as np
    from PIL import Image
    from services import production_rooms, set_skins
    from services.music_production import status_summary
    ramp=np.tile(np.linspace(0,255,1024)[None,:,None],(1024,1,3)).astype(np.uint8)
    Image.fromarray(ramp).save(tmp_path/'floor-made.png')
    def heal(call,ws,requests,tag):
        Image.fromarray(set_skins.roll_half(ramp)).save(tmp_path/f'{tag}.png')
        return [{'files':[f'{tag}.png']}]
    monkeypatch.setattr(set_skins,'generate_batch',heal)
    entry={'kind':'room','mold':'cocina','size':'medium','skin':{'floor':{'texture':'terracotta tiles','tile_m':1}},'props':[]}
    record={'entry':entry,'style':'paper','pictures':{'floor':'floor-made.png'}}
    lines=[]
    production=SimpleNamespace(root=tmp_path,ws='default',mcp=lambda *a:None,log=lines.append,state={'sets':{'kitchen':record}})
    production_rooms.build(production,'kitchen',record)
    assert 'image' in record['room']['skin']['floor'] and 'pictures' not in record
    assert [w['code'] for w in record['warnings']]==['seam_fallback']
    assert any(line.startswith('set kitchen: seam_fallback floor') for line in lines)
    shown=status_summary(production.state,'default')['set_warnings']
    assert shown==[{**record['warnings'][0],'set':'kitchen'}] and shown[0]['seam_error']>1.5
    assert 'set_warnings' not in status_summary({'sets':{'office':{'room':{}}}},'default')


def test_a_set_chooses_a_light_of_its_mold_kind_and_the_room_carries_it(tmp_path, monkeypatch):
    from services import series_sets
    series = {'locations': [{'id': 'street'}], 'episodesById': {}}
    monkeypatch.setattr(series_sets, 'build_skin', lambda *a, **k: {'wall_back': {'color': '#223344'}})
    monkeypatch.setattr(series_sets, 'prop_objects', lambda *a: [])
    rooms = []
    service = SeriesSets(lambda ws: tmp_path, lambda *a: series, lambda ws, sid, fn: fn(series), lambda name, args: {'result': {}},
                         inline=True, compiler=lambda config, *_: rooms.append(config['scene3d']['background']['room']) or
                         {'slots': [{'slot': 'subject_1'}, {'slot': 'subject_2'}]})
    base = {'workspace': 'test', 'series_id': 's', 'location_id': 'street', 'mold': 'calle'}
    service.execute('series.location.set3d', {'version': 1, 'intent_id': 'night', 'input': {**base, 'light': 'night_sky'}})
    location = series['locations'][0]
    assert location['set3dStatus']['status'] == 'completed' and location['set3d']['light'] == 'night_sky'
    assert {room['mold']['lights'] for room in rooms} == {'night_sky'}
    assert location['set3dBuilt']['room']['mold']['lights'] == 'night_sky'
    with pytest.raises(HTTPException, match='unknown light for a exterior set: bar_warm'):
        service.execute('series.location.set3d', {'version': 1, 'intent_id': 'bar', 'input': {**base, 'light': 'bar_warm'}})


def test_missing_furniture_does_not_turn_a_room_warning_into_a_key_error(tmp_path, monkeypatch):
    from services import cc0_props, production_rooms

    monkeypatch.setattr(cc0_props, "furniture_objects", lambda *args, **kwargs: ([], [], "pack unavailable"))
    lines = []
    production = SimpleNamespace(root=tmp_path, ws="test", mcp=lambda *args: None, log=lines.append)
    record = {"entry": {"kind": "room", "mold": "despacho", "furniture": "library"}, "style": ""}
    production_rooms.build(production, "office", record)
    assert record["warnings"] == [{"code": "furniture_unavailable", "message": "pack unavailable"}]
    assert any("pack unavailable" in line for line in lines)


def _approved_room(tmp_path, *, compiler=None, inline=True):
    location = {
        "id": "office", "set3d": {"mold": "despacho"},
        "set3dBuilt": {"objects": [], "templates": {"two_shot": "original"}},
        "set3dStatus": {"status": "completed", "fingerprint": "original"},
    }
    shot = {
        "id": "s1", "productionMethod": "animation_3d", "locationId": "office",
        "approvedAttemptId": "take", "scene3d": {"roomFingerprint": "original"},
    }
    episode = {"shots": [shot], "languageVersions": {"es": {"approvedAttemptIds": {"s1": "take"}}}}
    series = {"locations": [location], "episodesById": {"one": episode}, "characterVisualStyle": "paper"}
    calls = []

    def call(name, args):
        calls.append(name)
        return {"result": {}}

    service = SeriesSets(lambda _: tmp_path, lambda *args: series, lambda ws, sid, fn: fn(series),
                         call, inline=inline, compiler=compiler or (lambda *args: {"slots": []}))
    return service, series, calls


def _rebuild(service, intent, **fields):
    data = {"workspace": "test", "series_id": "story", "location_id": "office", "mold": "despacho", **fields}
    return service.execute("series.location.set3d", {"version": 1, "intent_id": intent, "input": data})["result"]


@pytest.mark.parametrize("source, code", [
    ("asset", 422), ("location", 422), ("empty_location", 422), ("unknown_prop", 404),
    ("unapproved_prop", 422), ("lost_prop", 422),
])
def test_bad_room_inputs_preserve_approvals_and_cost_no_jobs(tmp_path, source, code):
    from services.prop_library import FILE, atomic_json
    service, series, calls = _approved_room(tmp_path)
    skin = {"wall_left": {"image": "stripes"}}
    props = []
    if source == "asset":
        skin["wall_back"] = {"image": {"asset": "missing.png"}}
    elif source in {"location", "empty_location"}:
        skin["wall_back"] = {"image": "location"}
        if source == "empty_location":
            series["locations"][0]["approval"] = "approved"
    else:
        props = [{"prop": "light", "anchor": resolve_mold("despacho")["propAnchors"][0]["id"]}]
        if source != "unknown_prop":
            row = {"id": "light", "name": "Lamp", "approved": source == "lost_prop", "heightM": 0.3, "file": "lost.png"}
            atomic_json(tmp_path / FILE, {"version": 1, "props": [row]})
    before = copy.deepcopy(series)
    with pytest.raises(HTTPException) as raised:
        _rebuild(service, "preview", skin=skin, props=props)
    assert raised.value.status_code == code
    assert not calls and series == before
    assert not (tmp_path / ".mcp-intents").exists()


def test_a_failed_replacement_preserves_the_previous_room_and_approvals(tmp_path):
    cameras = []

    def broken(request, duration):
        cameras.append(request["scene3d"]["background"]["room"]["camera"])
        if len(cameras) == 7:
            raise ValueError("compiler failed")
        return {"slots": []}

    service, series, calls = _approved_room(tmp_path, compiler=broken)
    before = copy.deepcopy(series)
    _rebuild(service, "new-set", skin={"floor": {"pattern": "tile"}})
    location = series["locations"][0]
    assert len(cameras) == 7
    assert location["set3dStatus"]["status"] == "failed"
    assert location["set3dStatus"]["error"] == "compiler failed"
    assert location["set3d"] == before["locations"][0]["set3d"]
    assert location["set3dBuilt"] == before["locations"][0]["set3dBuilt"]
    assert series["episodesById"] == before["episodesById"] and not calls
    assert inherit_shot(series, series["episodesById"]["one"]["shots"][0])["scene3d"]["template"] == "original"


def test_republishing_unchanged_room_only_invalidates_shots_that_changed(tmp_path):
    service, series, _ = _approved_room(tmp_path)
    episode = series["episodesById"]["one"]
    shot, = episode["shots"]
    others = [{**shot, "id": f"other-{index}", **changed} for index, changed in enumerate((
        {"scene3d": {"scene": "custom"}}, {"set": "other-room"}, {"scene3d": {"roomBox": {"id": "other"}}},
        {"productionMethod": "animation_2d"}, {"locationId": "elsewhere"},
    ))]
    episode["shots"].extend(others)
    before = copy.deepcopy(others)
    result = _rebuild(service, "first", skin={"floor": {"pattern": "tile"}})
    assert "approvedAttemptId" not in shot and not episode["languageVersions"]["es"]["approvedAttemptIds"]
    assert shot["scene3d"]["roomFingerprint"] == result["fingerprint"] and others == before
    shot["approvedAttemptId"] = "new-take"
    _rebuild(service, "second", skin={"floor": {"pattern": "tile"}})
    assert shot["approvedAttemptId"] == "new-take"


def test_location_art_fingerprint_tracks_the_supplied_bytes(tmp_path):
    from PIL import Image
    service, series, _ = _approved_room(tmp_path)
    series["locations"][0].update(approval="approved", referenceAssetIds=["plate"])
    series["assets"] = {"plate": {"kind": "image", "uri": "outputs/panel.png"}}

    def repaint(colour):
        Image.new("RGB", (16, 8), colour).save(tmp_path / "panel.png")
        result = _rebuild(service, colour, skin={"wall_back": {"image": "location"}})
        assert series["locations"][0]["set3dStatus"]["status"] == "completed"
        return result["fingerprint"]

    assert repaint("red") != repaint("blue")


def test_queued_room_holds_its_recipe_and_an_older_retry_cannot_publish(tmp_path, monkeypatch):
    from services import series_sets
    pending, made = [], []

    def queue(target, args, daemon):
        return SimpleNamespace(start=lambda: pending.append(lambda: target(*args)))

    def paint(mold, size, skin, style, **kwargs):
        made.append((skin["floor"]["pattern"], style))
        return skin

    monkeypatch.setattr(series_sets, "threading", SimpleNamespace(Thread=queue))
    monkeypatch.setattr(series_sets, "build_skin", paint)
    service, series, calls = _approved_room(tmp_path, inline=False)
    skin = {"floor": {"pattern": "wood"}}
    one = _rebuild(service, "one", skin=skin)
    two = _rebuild(service, "two", skin=skin)
    assert one["fingerprint"] == two["fingerprint"]
    location = series["locations"][0]
    assert location["set3dBuilt"]["templates"]["two_shot"] == "original"
    assert series["episodesById"]["one"]["shots"][0]["approvedAttemptId"] == "take"

    skin["floor"]["pattern"] = "tile"
    series["characterVisualStyle"] = "stone"
    pending[0]()
    assert not calls and not made and location["set3dStatus"]["status"] == "queued"
    pending[1]()
    assert made == [("wood", "paper")] and len(calls) == 7
    assert location["set3d"]["skin"]["floor"]["pattern"] == "wood"
    assert location["set3dStatus"] == {"status": "completed", "fingerprint": two["fingerprint"]}
