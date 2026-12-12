"""Location room sets and optional shot inheritance; old locations are strict no-ops."""
from __future__ import annotations

import copy
import hashlib
import json
import threading
from dataclasses import dataclass
from pathlib import Path

from fastapi import HTTPException
from starlette.concurrency import run_in_threadpool
from services.mcp_intent import check_intent_id, intent_digest, load_intent, store_intent, IntentConflict
from services.media_publication import file_sha256
from services.production_rooms import check_furniture, prop_objects, room_source_files, validate_props
from services.set_molds import light_presets, resolve_mold
from services.set_skins import build_skin, validate_skin
from services.series_shot_edit import reset_approvals
from services.series_set_items import merged_items

_LOCK=threading.RLock()


def validate_light(entry,mold):
    """A set may light its mold with another preset of the mold's kind (a night street, a dusk rooftop)."""
    light=entry.get('light')
    if light is None: return
    names=light_presets()[mold['kind']]
    if light not in names: raise ValueError(f"unknown light for a {mold['kind']} set: {light} (use one of {', '.join(sorted(names))})")


def lit_mold(entry):
    """The resolved mold with the set's own light, when it chose one."""
    mold=resolve_mold(entry['mold'],entry.get('size','medium'))
    if entry.get('light'): mold['lights']=entry['light']
    return mold


def location_for(series,shot):
    return next((loc for loc in series.get('locations',[]) if loc['id']==shot.get('locationId',shot.get('location'))),{})


def series_style(series):
    return str(series.get('characterVisualStyle') or series.get('masterUniversePrompt') or '')


def script_scene3d(shot,location,*,series=None,root=None):
    if shot.get('set'):
        from services.series_room_box import dress_shot
        return dress_shot(shot,series,root,location)
    config=copy.deepcopy(shot['scene3d']) if isinstance(shot.get('scene3d'),dict) else {}
    if not location.get('set3d') or shot.get('kind')!='3d': return config
    if not config.get('scene'): config.setdefault('template','two-shot')
    config.setdefault('roomCamera','two_shot')
    cast=config.get('cast') if isinstance(config.get('cast'),list) else []
    by_character={entry['characterId']:entry for entry in cast
                  if isinstance(entry,dict) and isinstance(entry.get('characterId'),str)}
    for index,raw in enumerate(shot.get('cast') or []):
        from services.series_script import _cast_entry
        entry=_cast_entry(raw)
        if not isinstance(entry.get('characterId'),str): continue
        value=by_character.setdefault(entry['characterId'],{'characterId':entry['characterId'],'objectId':f'subject_{index+1}','poseId':entry.get('poseId','base')})
        if entry.get('mark'): value['mark']=entry['mark']
        value.update({key:entry[key] for key in ('heading','walkTo','walkSpeed','walkAt') if key in entry})
    config['cast']=list(by_character.values())
    return config


def mark_warnings(shot,location):
    if shot.get('set') or not location.get('set3d') or shot.get('kind')!='3d': return []
    names={m['id'] for m in resolve_mold(location['set3d']['mold'],location['set3d'].get('size','medium'))['marks']}
    return [{'code':'unknown_set_mark','message':f'Unknown room mark: {entry["mark"]}', 'subject':entry['mark']}
            for entry in script_scene3d(shot,location).get('cast',[]) if entry.get('mark') and entry['mark'] not in names]


def inherit_shot(series,shot):
    if not _inherits_room(shot): return shot
    location=location_for(series,shot)
    if not location.get('set3d'): return shot
    result=copy.deepcopy(shot);config=result.setdefault('scene3d',{})
    config.setdefault('template','two-shot');config['roomSet']=copy.deepcopy(location['set3d'])
    built=location.get('set3dBuilt')
    if not built: raise ValueError('location room is not ready; poll series.location.set3d.status')
    camera=config.get('roomCamera','two_shot')
    if camera not in built['templates']: raise ValueError(f'unknown room camera: {camera}')
    config['template']=built['templates'][camera]
    # Every shot receives the location props once, then its own overrides win by id.
    rows=merged_items(config.get('objects',[]),built.get('objects',[]),config.get('removedSetObjects',[]))
    if len(rows)>12: raise ValueError(f'object_limit: {len(rows)} requested; maximum 12')
    if rows: config['objects']=rows
    else: config.pop('objects',None)
    return result


def room_cast_bindings(config):
    room=config.get('roomSet')
    if not room: return []
    marks=resolve_mold(room['mold'],room.get('size','medium'))['marks'];bindings=[]
    for index,entry in enumerate(config.get('cast',[])):
        mark=next((m for m in marks if m['id']==entry.get('mark')),None) or marks[index % len(marks)]
        bindings.append({'object_id':entry['objectId'],'position':mark['position'],'rotationY':mark['facing']*3.141592653589793/180,'scale':.85,'grounded':True})
    return bindings


def _listener_row(entry,config,kits,characters,workspace):
    """The picture binding of a cast member that does not speak: its approved pose, standing on its feet."""
    from services.series_directional import file_url, uses_direction
    kit=kits.get(characters.get(entry['characterId']),{})
    pose=entry.get('poseId','base')
    asset=kit.get('base',{}) if pose=='base' else kit.get('poses',{}).get(pose,{})
    if not asset.get('source') or asset.get('reviewState')!='approved':
        raise ValueError(f"Character {entry['characterId']} needs an approved {pose} pose")
    row={'object_id':entry['objectId'],'media':'image','source_url':file_url(asset['source'],workspace),'imageLook':{'grounded':True}}
    if config.get('roomBox') or (entry.get('heightM') and uses_direction(entry)):
        from services.series_room_box import cutout_scale
        row.update(cutout_scale(entry))
    return row


def bind_silent_cast(call,workspace,stem,scene,config,lines,kits,characters):
    """Room listeners retain their approved pose even in a shot with no dialogue, and so does a figure that turns and walks
    (``series_directional``) in any shot: it needs its picture first."""
    from services.series_directional import uses_direction
    placed=config.get('roomSet') or config.get('roomBox')
    pending={slot['id'] for slot in scene.get('pending',[]) if slot.get('id')}
    carriers={item['hold']['carrier'] for item in config.get('objects',[]) if item.get('hold')}
    speaking={line['characterId'] for line in lines}
    listeners=[entry for entry in config.get('cast',[]) if entry['characterId'] not in speaking and (placed or uses_direction(entry)
               or (entry['objectId'] in pending and entry['objectId'] not in carriers))]
    if not listeners: return scene
    from services.set_generation import require_result
    bindings=[_listener_row(entry,config,kits,characters,workspace) for entry in listeners]
    return require_result(call('world3d.scene.patch',{'version':1,'intent_id':f'{stem}-listeners','input':{
        'workspace':workspace,'scene_id':scene['sceneId'],'base_revision':scene['revision'],'bindings':bindings}}))['scene']


def _location_image(series, location, skin, workspace):
    if not any(value.get("image") == "location" for value in skin.values()):
        return None
    if location.get("approval") != "approved":
        raise ValueError("approve the location image before using it as a skin")
    from services.series_shot_plan import background_for
    found = background_for(series, {"locationId": location["id"]}, workspace, ("image",))
    return found["source"] if found else None


@dataclass(frozen=True)
class _RoomPlan:
    entry: dict
    style: str
    location_image: str | None
    objects: list[dict]
    fingerprint: str


def _room_plan(data, series, location, root):
    """Resolve approvals, placement and files before changing the series or admitting a single job."""
    entry = {key: copy.deepcopy(data[key]) for key in ("mold", "size", "skin", "props", "light", "furniture") if key in data}
    entry.setdefault("size", "medium")
    entry.setdefault("skin", {})
    entry.setdefault("props", [])
    mold = resolve_mold(entry["mold"], entry["size"])
    validate_skin(mold, entry["skin"])
    validate_props(entry, mold)
    validate_light(entry, mold)
    check_furniture(entry)
    style = series_style(series)
    location_image = _location_image(series, location, entry["skin"], data["workspace"])
    objects = prop_objects(entry, root)
    files = room_source_files(entry, objects, root, data["workspace"], location_image)
    identity = [entry, style]
    if files:
        identity.append({"files": {part: file_sha256(path) for part, path in files.items()}, "objects": objects})
    return _RoomPlan(entry, style, location_image, objects, intent_digest(identity))


def _inherits_room(shot):
    config = shot.get("scene3d") or {}
    return (shot.get("productionMethod") == "animation_3d" and not shot.get("set")
            and not config.get("roomBox") and not config.get("scene"))


def _publish_room(project, location, plan, built):
    if location.get("set3dBuilt") == built and location.get("set3d") == plan.entry:
        return
    location.update(set3d=plan.entry, set3dBuilt=built)
    for episode in project.get("episodesById", {}).values():
        for shot in episode.get("shots", []):
            if shot.get("locationId", shot.get("location")) == location["id"] and _inherits_room(shot):
                shot["scene3d"] = {**(shot.get("scene3d") or {}), "roomFingerprint": plan.fingerprint}
                reset_approvals(episode, shot["id"])


def _camera_template(compile_document, room, digest, camera):
    shot = {"key": "room", "scene3d": {"template": "two-shot", "background": {"room": {**room, "camera": camera}}}}
    document = compile_document(shot, 5)
    # Until a character is bound, place its marker at the room's first two marks.
    subjects = (slot for slot in document["slots"] if slot["slot"] in {"subject_1", "subject_2"})
    for index, slot in enumerate(subjects):
        mark = room["mold"]["marks"][index]
        slot.update(position=mark["position"], rotationY=mark["facing"] * 3.141592653589793 / 180,
                    scale=.85, surface="cutout")
    # Compiler changes must not replay an older immutable template with the same skin request.
    identity = hashlib.sha256(json.dumps([digest, document], sort_keys=True).encode()).hexdigest()
    return f"user-room-{identity[:20]}-{camera}", document


class SeriesSets:
    def __init__(self,workspace_dir,read_series,change_series,call,*,inline=False,compiler=None):
        self.workspace_dir,self.read_series,self.change_series,self.call=workspace_dir,read_series,change_series,call
        self.inline,self.compiler=inline,compiler

    def _location(self,data):
        series=self.read_series(data['workspace'],data['series_id'])
        location=next((loc for loc in series['locations'] if loc['id']==data['location_id']),None)
        if location is None: raise ValueError('location not found')
        return series,location

    def _start(self, data, intent, root):
        series, location = self._location(data)
        plan = _room_plan(data, series, location, root)
        workspace, series_id, location_id = data["workspace"], data["series_id"], location["id"]
        # Two attempts with identical inputs may finish in reverse order.
        queued = {"status": "queued", "fingerprint": plan.fingerprint,
                  "buildId": intent_digest({"intent": intent})[:20]}

        def store(project):
            loc = next(row for row in project["locations"] if row["id"] == location_id)
            if not loc.get("set3dBuilt"):
                loc["set3d"] = copy.deepcopy(plan.entry)
            loc["set3dStatus"] = queued.copy()

        self.change_series(workspace, series_id, store)
        args = (workspace, series_id, location_id, root, plan, queued)
        if self.inline:
            self._build(*args)
        else:
            threading.Thread(target=self._build, args=args, daemon=True).start()
        return {"location_id": location_id, "status": "queued", "fingerprint": plan.fingerprint}

    def _build(self, workspace, series_id, location_id, root, plan, queued):
        try:
            series = self.read_series(workspace, series_id)
            loc = next((row for row in series["locations"] if row["id"] == location_id), None)
            if loc is None or loc.get("set3dStatus") != queued:
                return
            built, warning = self._assemble(workspace, root, plan)
            status = {"status": "completed", "fingerprint": plan.fingerprint}
            if warning:
                status["warning"] = warning
        except Exception as error:
            built = None
            status = {"status": "failed", "fingerprint": plan.fingerprint, "error": str(error)}

        def finish(project):
            loc = next((row for row in project["locations"] if row["id"] == location_id), None)
            if loc is None or loc.get("set3dStatus") != queued:
                return
            if built:
                _publish_room(project, loc, plan, built)
            loc["set3dStatus"] = status

        self.change_series(workspace, series_id, finish)

    def _assemble(self, workspace, root, plan):
        from services.cc0_props import furniture_objects
        entry = plan.entry
        skin = build_skin(entry["mold"], entry["size"], entry["skin"], plan.style, root=root,
                          workspace=workspace, call=self.call, location_image=plan.location_image)
        room = {"mold": lit_mold(entry), "skin": skin}
        extra, replaced, warning = furniture_objects(
            room["mold"], choice=entry.get("furniture"), explicit=entry.get("furniture") == "library",
            taken=len(plan.objects), limit=12, root=root,
        )
        if replaced:
            room["libraryBlocks"] = replaced
        templates = self._templates(room, plan.fingerprint, workspace)
        return {"room": room, "templates": templates, "objects": [*plan.objects, *extra]}, warning

    def _templates(self, room, digest, workspace):
        """Compile every angle before writing the first immutable template."""
        from services.production_scene3d import compile_document
        from services.set_generation import require_result
        compile_ = self.compiler or compile_document
        angles = {row["id"]: _camera_template(compile_, room, digest, row["id"]) for row in room["mold"]["cameras"]}
        templates = {}
        for camera, (template_id, document) in angles.items():
            require_result(self.call("world3d.templates.user.put", {
                "version": 1, "intent_id": f"template-{template_id}",
                "input": {"workspace": workspace, "id": template_id, "title": template_id, "document": document},
            }))
            templates[camera] = template_id
        return templates

    def execute(self,name,arguments):
        try:
            data=arguments['input']
            if arguments.get('version')!=1: raise ValueError('version 1 required')
            if name.endswith('.status'):
                _,location=self._location(data);result={'location_id':location['id'],**location.get('set3dStatus',{'status':'not_configured'})}
            else:
                intent=check_intent_id(arguments.get('intent_id'));root=Path(self.workspace_dir(data['workspace']));digest=intent_digest(data)
                with _LOCK:
                    result=load_intent(root,name,intent,digest)
                    if result is None:
                        result=self._start(data,intent,root);store_intent(root,name,intent,digest,result)
            return {'version':1,'operation':name,'status':'completed','result':result}
        except IntentConflict as error: raise HTTPException(409,str(error)) from error
        except (ValueError, KeyError, TypeError, OSError) as error: raise HTTPException(422,str(error)) from error

    def handlers(self):
        def handler(name):
            async def run(arguments): return await run_in_threadpool(self.execute,name,arguments)
            return run
        return {name:handler(name) for name in ('series.location.set3d','series.location.set3d.status')}


def command_catalog():
    fields={key:{'type':'string'} for key in ('workspace','series_id','location_id','mold','size')}
    fields.update(skin={'type': 'object', 'description': 'Surface overrides. Use pattern with optional color and tile_m, '
                                                         'or view on a window with optional speed_mps, for procedural art. '
                                                         'An image or texture may instead use a prompt or a supplied asset.'},
                  props={'type':'array','items':{'type':'object'}, 'maxItems': 12},
                  furniture={'type': 'string', 'enum': ['library', 'box']},
                  light={'type':'string','description':'Optional light preset of the mold kind: interior office_day, bar_warm, studio, clinical, cabin; exterior daylight, dusk, night_sky.'})
    output=[]
    for status in (False,True):
        name='series.location.set3d'+('.status' if status else '')
        props={'version':{'const':1},'input':{'type':'object','properties':fields,'additionalProperties':False,'required':['workspace','series_id','location_id',*([] if status else ['mold'])]}}
        if not status:props['intent_id']={'type':'string'}
        output.append({'name':name,'version':1,'domain':'series','mutation':not status,'destructive':False,
            'description':'Read the room skin build status for a location.' if status else 'Set a location interior mold, size, skin and anchored library props. Builds a cached skin in the series style; its 3D shots inherit the set.',
            'inputSchema':{'type':'object','properties':props,'additionalProperties':False,'required':list(props)}})
    return output
