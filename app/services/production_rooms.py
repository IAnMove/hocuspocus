"""Small production hooks for interior sets; surface images join the normal picture batch."""
from __future__ import annotations

import copy
from pathlib import Path
from urllib.parse import quote
from services.set_molds import defaults, resolve_mold, validate_mold
from services.set_skins import asset_path, build_skin, image_requests, skin_warnings, source_files, validate_skin
from services.prop_library import get_prop
from services.scene3d_items import change_items
from services.set_generation import image_model

FIELDS = {'kind','mold','size','skin','props','camera','furniture'}


def is_room(value):
    return isinstance(value,dict) and value.get('kind')=='room'


def check_furniture(entry):
    """``library`` (the default, once the pack is installed) or ``box``. Omitted is valid."""
    if 'furniture' in entry and entry['furniture'] not in ('library','box'):
        raise ValueError('furniture must be library or box')


def check_room(name, entry, text=None):
    try:
        if set(entry)-FIELDS: raise ValueError('unknown room fields')
        check_furniture(entry)
        mold=resolve_mold(entry.get('mold'),entry.get('size','medium'))
        validate_skin(mold,entry.get('skin',{}),allow_location=False)
        validate_props(entry,mold)
    except (ValueError,TypeError,KeyError) as error:
        return f'sets.{name}: {error}'
    return None


def validate_props(entry,mold):
    props=entry.get('props',[])
    if not isinstance(props,list) or len(props)>12: raise ValueError('at most 12 props per set')
    for prop in props:
        if not isinstance(prop,dict) or not isinstance(prop.get('prop'),str): raise ValueError('set props need a library prop id')
        if prop.get('anchor') not in {a['id'] for a in mold['propAnchors']}: raise ValueError(f'unknown anchor: {prop.get("anchor")}')
    if entry.get('camera','two_shot') not in {c['id'] for c in mold['cameras']}: raise ValueError('unknown room camera')


def recipe(entry):
    return {**entry,'geometry':resolve_mold(entry['mold'],entry.get('size','medium')),'defaults':defaults()}


def is_built(record):
    return bool(record.get('room'))


def prop_objects(entry,root):
    room={'mold':resolve_mold(entry['mold'],entry.get('size','medium'))};rows=[]
    for asked in entry.get('props',[]):
        prop=get_prop(Path(root),asked['prop'],approved=True)
        rows,_=change_items(rows,'add',{'at':{'anchor':asked['anchor']},**{k:asked[k] for k in ('heightM','rotationY','billboard','shadow') if k in asked}},
                            {**prop,'prop':prop['id'],'media':'image'},room)
    return rows


def room_source_files(entry, objects, root, workspace, location_image=None):
    """The same checks apply to a production set and to a Series location."""
    files = source_files(entry.get("skin", {}), location_image, {}, root, workspace)
    for item in objects:
        files[f"prop:{item['objectId']}"] = asset_path(item["file"], root, workspace)
    return files


def picture_parts(entry, look):
    mold = resolve_mold(entry['mold'], entry.get('size', 'medium'))
    requests = image_requests(mold, entry.get('skin', {}), look)
    return {name: (request['prompt'], request['resolution']) for name, request in requests.items()}


def image_choice(production):
    model = image_model(production.mcp)
    return model, defaults()['imageParams'][model]['num_inference_steps']


def build(production,name,record):
    entry=record['entry']
    skin=build_skin(entry['mold'],entry.get('size','medium'),entry.get('skin',{}),record['style'],root=production.root,workspace=production.ws,
                    call=production.mcp,provided=record.get('pictures',{}))
    record.update(room={'mold':resolve_mold(entry['mold'],entry.get('size','medium')),'skin':skin,'camera':entry.get('camera','two_shot')},objects=prop_objects(entry,production.root))
    record.pop('pictures',None)
    record['warnings']=skin_warnings(skin)
    from services.cc0_props import furniture_objects
    extra,replaced,warning=furniture_objects(record['room']['mold'],choice=entry.get('furniture'),explicit=entry.get('furniture')=='library',taken=len(record['objects']),limit=12,root=Path(production.root))
    if extra: record['objects']=[*record['objects'],*extra]
    if replaced: record['room']['libraryBlocks']=replaced
    if warning: record['warnings'].append({'code':'furniture_unavailable','message':warning})
    if not record['warnings']: record.pop('warnings')
    production.log(f'set {name}: room {entry["mold"]}')
    for warning in record.get('warnings',[]):
        if warning['code'] == 'seam_fallback':
            production.log(f"set {name}: seam_fallback {warning['surface']} (seam {warning['seam_error']} > {warning['limit']}): painted once, not tiled")
        else:
            production.log(f"set {name}: {warning['code']} ({warning['message']})")


def set_warnings(state):
    """What ``production.status`` shows of the sets: each warning with its set name."""
    sets=state.get('sets') if isinstance(state,dict) and isinstance(state.get('sets'),dict) else {}
    return [{**warning,'set':name} for name,record in sets.items() if isinstance(record,dict) for warning in record.get('warnings') or []]


def resolved_background(entry,made):
    if not made or not made.get('room'): return None
    return {'room':copy.deepcopy(made['room'])}


def has_room(config):
    return isinstance(config.get('background'),dict) and 'room' in config['background']


def check_background(config):
    if not has_room(config): return False
    room=config['background']['room']
    if not isinstance(room,dict) or not isinstance(room.get('mold'),dict): raise ValueError('background.room needs a resolved mold')
    validate_mold({**room['mold'],'sizes':{**room['mold']['sizes'],'medium':room['mold']['dimensions']}})
    if config.get('roomCamera',room.get('camera','two_shot')) not in {c['id'] for c in room['mold']['cameras']}:
        raise ValueError('unknown room camera')
    return True


def _stage_cast(cast, made, workspace):
    """Furniture rows copied onto the cast. Ids past the cast cap are returned so the stage can drop them."""
    from services.cc0_props import STAGE_CAST_LIMIT, cast_load
    skipped=set()
    for row in made.get('objects',[]):
        file=row['file']
        url=file if str(file).startswith('/api/') else f"/api/v1/file/{quote(file)}?workspace={quote(workspace)}"
        oid=row['objectId']
        if oid not in cast and str(oid).startswith('furniture-') and cast_load(cast)>=STAGE_CAST_LIMIT:
            skipped.add(str(oid)[len('furniture-'):])
            continue
        cast.setdefault(oid,{**{k:v for k,v in row.items() if k not in {'objectId','file','media'}},
            'source':url})
    return skipped


def _drop_skipped_blocks(room, skipped):
    if not skipped or not isinstance(room,dict) or not room.get('libraryBlocks'): return
    room['libraryBlocks']=[block for block in room['libraryBlocks'] if block not in skipped]
    if not room['libraryBlocks']: room.pop('libraryBlocks')


def resolve_background(resolved,sets,workspace):
    background=resolved.get('background')
    if has_room(resolved): return True
    source=background.get('source') if isinstance(background,dict) else background
    made=(sets or {}).get(source,{})
    if not made.get('room'): return False
    resolved['background']={'room':copy.deepcopy(made['room'])}
    cast=resolved.setdefault('cast',{})
    if not isinstance(cast,dict):
        cast={}; resolved['cast']=cast
    _drop_skipped_blocks(resolved['background']['room'], _stage_cast(cast, made, workspace))
    return True


def dry_run_images(spec):
    from services.production_room_box import image_counts
    from services.room_box import is_box_room
    entries = spec.get('sets') if isinstance(spec, dict) else None
    if not isinstance(entries, dict):
        return {}
    molds={name:entry for name,entry in entries.items() if is_room(entry) and not is_box_room(entry)}
    boxes={name:entry for name,entry in entries.items() if is_box_room(entry)}
    result={}
    if molds:
        counts={}
        for name,entry in molds.items():
            try: counts[name]=len(picture_parts(entry, ''))
            except (ValueError, KeyError, TypeError, AttributeError): counts[name]=0
        result={'room_skin_images':sum(counts.values()),'room_sets':counts}
    if boxes:
        counted={name:image_counts(entry) for name,entry in boxes.items()}
        result['room_box_images']=sum(counted.values())
        result['room_box_sets']=counted
    return result
