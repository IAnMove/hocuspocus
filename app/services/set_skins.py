"""Fingerprint-cached surface artwork: elevations, fitted location plates and seamless textures."""
from __future__ import annotations

import hashlib
import json
import math
import re
from collections.abc import Callable
from dataclasses import dataclass
from functools import cache
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import quote, unquote, urlsplit, parse_qs

import numpy as np
from PIL import Image, ImageOps
from services.game_tiles import roll_half, seam_mask, seam_error, unroll
from services.media_publication import file_sha256
from services.prop_library import atomic_json
from services.set_generation import PictureBatchError, generate_batch
from services.set_molds import SHARED, defaults, resolve_mold, surface_sizes
from services.workspace_store_lock import workspace_store_lock

ELEVATION = 'Straight-on elevation of {description}, flat, no perspective, edges are the wall\'s corners, no floor, no ceiling, no people'
TEXTURE = 'Seamless tileable surface texture of {description}, straight-on orthographic view, flat even light, edge to edge, no perspective, no objects, no people'


_SURFACE_KINDS = {"color", "texture", "image", "video"}


def _validate_source(surface, kind, source, allow_location):
    if kind == "color":
        if not re.fullmatch(r"#[a-fA-F0-9]{6}", str(source)):
            raise ValueError(f"{surface}: invalid color")
        return
    if isinstance(source, dict) and isinstance(source.get("asset"), str) and source["asset"].strip():
        return
    if kind == "video" or not isinstance(source, str) or not source.strip():
        raise ValueError(f"{surface}: asset or prompt required")
    if source == "location" and (kind != "image" or not allow_location):
        raise ValueError("location image is only available in Series")


@cache
def _paint_catalog():
    return json.loads((SHARED / "room_patterns_views.json").read_text(encoding="utf-8"))


def _validate_pattern(surface, value):
    name = value["pattern"]
    if not isinstance(name, str) or name not in _paint_catalog()["patternTileMeters"]:
        raise ValueError(f"{surface}: unknown room pattern")
    if set(value) - {"pattern", "color", "tile_m", "seed"}:
        raise ValueError(f"{surface}: a pattern only takes color, tile_m and seed")
    if "color" in value:
        _validate_source(surface, "color", value["color"], False)


def _validate_view(surface, value, mold):
    name = value["view"]
    if not isinstance(name, str) or name not in _paint_catalog()["views"]:
        raise ValueError(f"{surface}: unknown room view")
    windows = {slot.get("surface", "window_view") for slot in mold["openings"] if slot["kind"] == "window"}
    if surface not in windows:
        raise ValueError(f"{surface}: a view needs a window in this mold")
    if set(value) - {"view", "speed_mps", "seed"}:
        raise ValueError(f"{surface}: a window view only takes speed_mps and seed")
    speed = value.get("speed_mps", _paint_catalog()["defaultSpeedMps"])
    if type(speed) not in (int, float) or not 0 <= speed <= 2**53 - 1:
        raise ValueError(f"{surface}: invalid speed_mps")


def _validate_material(mold, surface, value, allow_location):
    if not isinstance(value, dict):
        raise ValueError(f"{surface}: expected a material")
    if "pattern" in value:
        _validate_pattern(surface, value)
    elif "view" in value:
        _validate_view(surface, value, mold)
    else:
        kinds = _SURFACE_KINDS.intersection(value)
        if len(kinds) != 1 or set(value) - kinds - {"tile_m"}:
            raise ValueError(f"{surface}: choose color, pattern, view, texture, image or video")
        kind = kinds.pop()
        _validate_source(surface, kind, value[kind], allow_location)
    seed = value.get("seed", 0)
    if type(seed) is not int or abs(seed) >= 2**53:
        raise ValueError(f"{surface}: seed must be a safe integer")
    tile = value.get("tile_m", 1)
    if type(tile) not in (int, float) or not 0 < tile <= 30:
        raise ValueError(f"{surface}: invalid tile_m")


def validate_skin(mold, skin, *, allow_location=True):
    if not isinstance(skin, dict) or set(skin) - set(mold["surfaces"]):
        raise ValueError("skin names unknown surfaces")
    for surface, value in skin.items():
        _validate_material(mold, surface, value, allow_location)


def wall_resolution(width, height, *, config=None):
    cfg = (config or defaults())["wall"]
    step, long = cfg["multiple"], cfg["longSide"]
    factor=long/max(width,height)
    return tuple(max(step, round(n*factor/step)*step) for n in (width,height))


def image_requests(mold, skin, style, *, config=None):
    """JSON key order must not change the surface assigned to a seed or a journal intent."""
    config = config or defaults()
    sizes = surface_sizes(mold)
    requests = {}
    for name, value in sorted(skin.items()):
        kind = next((k for k in ('image', 'texture') if k in value), None)
        if not kind or not isinstance(value[kind], str) or value[kind] == 'location':
            continue
        if kind == 'texture':
            resolution = config['texture']['resolution']
            staging = TEXTURE
        else:
            resolution = 'x'.join(map(str, wall_resolution(*sizes[name], config=config)))
            staging = ELEVATION
        requests[name] = {
            'prompt': f"{style}. {staging.format(description=value[kind])}",
            'negative': 'text, watermark, people, perspective',
            'resolution': resolution,
            'seed': len(requests) + 1,
        }
    return requests


def asset_path(value: str, root: Path, workspace: str) -> Path:
    parsed=urlsplit(str(value))
    if parsed.scheme or parsed.netloc: raise ValueError('skin assets must be local workspace files')
    if parsed.path.startswith('/api/v1/file/'):
        names = parse_qs(parsed.query, keep_blank_values=True).get('workspace', [workspace])
        if names != [workspace]: raise ValueError('skin asset belongs to another workspace')
        value=unquote(parsed.path[len('/api/v1/file/'):])
    candidate=Path(value)
    path=(candidate if candidate.is_absolute() else root/candidate).resolve()
    if not path.is_relative_to(root.resolve()) or not path.is_file(): raise ValueError('skin asset not found in workspace')
    return path


def _url(path, root, workspace):
    return f"/api/v1/file/{quote(path.relative_to(root).as_posix())}?workspace={quote(workspace)}"


def source_files(skin, location_image, provided, root, workspace):
    """Resolve supplied surfaces before work starts, including pictures from the production's shared batch."""
    files = {}
    for name, value in skin.items():
        media = value.get('image', value.get('texture', value.get('video')))
        if media == 'location':
            if not location_image:
                raise ValueError(f'{name}: location image must be approved')
            source = location_image
        elif isinstance(media, dict):
            source = media['asset']
        elif isinstance(media, str) and name in provided:
            source = provided[name]
        else:
            continue
        files[name] = asset_path(str(source), root, workspace)
    return files


def _digest(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, allow_nan=False).encode()).hexdigest()[:24]


def _publish_png(picture: Image.Image, destination: Path) -> None:
    """Readers must see either the entire previous surface or the entire new one."""
    with NamedTemporaryFile(dir=destination.parent, prefix=".surface-", suffix=".tmp", delete=False) as handle:
        temporary = Path(handle.name)
    try:
        picture.save(temporary, format="PNG")
        temporary.replace(destination)
    finally:
        temporary.unlink(missing_ok=True)


def _retry_state(path: Path, root: Path, workspace: str, count: int) -> tuple[int, dict[int, Path]]:
    """Only proven outputs of jobs that completed beside a failed sibling can be reused."""
    if not path.is_file():
        return 0, {}
    try:
        record = json.loads(path.read_text(encoding="utf-8"))
        attempt = record["attempt"]
        if type(attempt) is not int or attempt < 1:
            raise ValueError
        ready = {}
        for key, entry in record["completed"].items():
            index = int(key)
            if not 0 <= index < count:
                raise ValueError
            try:
                source = asset_path(entry["file"], root, workspace)
            except ValueError:
                continue  # This successful output is no longer available.
            if file_sha256(source) == entry["digest"]:
                ready[index] = source
        return attempt, ready
    except (ValueError, KeyError, TypeError, AttributeError) as error:
        raise ValueError("Invalid saved surface job receipts") from error


def _draw_surfaces(call, root, workspace, requests, tag):
    """A subsequent explicit build retries only failed jobs. Partial results never publish a room."""
    path = root / ".set-skins" / "retries" / f"{tag}.json"
    attempt, files = _retry_state(path, root, workspace, len(requests))
    pending = [index for index in range(len(requests)) if index not in files]
    # The pending indices can change if a successful file has disappeared between attempts.
    intent = f"{tag}-r{attempt}-{_digest(pending)[:8]}" if attempt else tag
    try:
        made = generate_batch(call, workspace, [requests[index] for index in pending], intent)
    except PictureBatchError as failed:
        for index, outputs in failed.completed.items():
            files[pending[index]] = asset_path(outputs[0], root, workspace)
        saved = {str(i): {"file": file.relative_to(root).as_posix(), "digest": file_sha256(file)}
                 for i, file in files.items()}
        atomic_json(path, {"attempt": attempt + 1, "completed": saved})
        raise
    for index, row in zip(pending, made, strict=True):
        files[index] = asset_path(row["files"][0], root, workspace)
    return [files[index] for index in range(len(requests))]


def _heal_pass(picture, request, root, workspace, call, tag, index, cfg):
    guide = root / f"{tag}-guide-{index}.png"
    mask = root / f"{tag}-mask-{index}.png"
    band = max(2, min(picture.size) // cfg["bandDivisor"])
    _publish_png(roll_half(picture), guide)
    _publish_png(Image.fromarray(seam_mask(*picture.size, band)), mask)
    params = {**request, "guide": _url(guide, root, workspace), "mask": _url(mask, root, workspace)}
    source, = _draw_surfaces(call, root, workspace, [params], f"{tag}-heal-{index}")
    with Image.open(source) as image:
        return unroll(image.convert('RGB'))


def _heal_texture(picture, request, root, workspace, call, tag, *, config=None):
    """Inpaint the wrap seam: ``1 + extraPasses`` passes, and one more while the last pass still lowered the error
    (a turbo pass costs seconds). The caller decides what a seam still over ``seamMax`` becomes."""
    cfg = config or defaults()["texture"]
    error = seam_error(picture)
    passes = configured = 1 + cfg["extraPasses"]
    for index in range(configured+1):
        if index == passes: break
        before=error
        picture = _heal_pass(picture, request, root, workspace, call, tag, index, cfg)
        error = seam_error(picture)
        if error <= cfg['seamMax']: break
        if index+1 == configured and error < before: passes+=1      # still improving: one last pass
    return picture,error


def _surface_tags(mold, skin, requests, files, config):
    """Key fitted artwork by its actual inputs. A repeat length changes mapping, never pixels."""
    tags = {}
    sizes = surface_sizes(mold)
    art_config = {key: config[key] for key in ("imageModel", "imageModelOrder", "imageParams", "imageNegativePrompt", "wall", "texture")}
    for name, value in skin.items():
        if "image" not in value and "texture" not in value:
            continue
        key = [
            mold["id"], mold["size"], name, sizes[name],
            {k: v for k, v in value.items() if k != "tile_m"},
            requests.get(name), files.get(name), art_config,
        ]
        tags[name] = "skin-" + _digest(key)
    return tags


def _cached_art(root, workspace, tags, skin, config):
    """Only derived workspace URLs and seam metrics are persisted, with no request text."""
    resolved = {}
    for name, tag in tags.items():
        path = root / ".set-skins" / "parts" / f"{tag}.json"
        hit = _cached_skin(path, root, workspace, {"surfaces": [name]})
        if not hit:
            continue
        value = hit[name]
        expected = _url(root / f"{tag}-{name}.png", root, workspace)
        if value.get("texture", value.get("image", {})).get("asset") != expected:
            continue
        if "texture" in value:
            value["tile_m"] = skin[name].get("tile_m", config["texture"]["tile_m"])
        resolved[name] = value
    return resolved


def _pictures(requests, builder, tags, provided, cached):
    pending = {name: request for name, request in requests.items() if name not in provided and name not in cached}
    if not pending:
        return provided
    if builder.call is None:
        raise ValueError("generation callback required for skin prompts")
    # generate_batch gives each request an index. A shorter retry must not replay a different index 0.
    key = [tags[name] for name in pending]
    intent = "skin-batch-" + _digest(key)
    made = _draw_surfaces(builder.call, builder.root, builder.workspace, list(pending.values()), intent)
    return {**provided, **dict(zip(pending, made, strict=True))}


@dataclass(frozen=True)
class _SurfaceBuilder:
    root: Path
    workspace: str
    call: Callable | None
    sizes: dict
    config: dict

    def fit(self, name, value, source, request, tag):
        if "video" in value:
            return {"video": {"asset": _url(source, self.root, self.workspace)}}
        with Image.open(source) as opened:
            picture = opened.convert("RGB")
        kind, art = "image", {}
        if "texture" in value:
            kind, picture, art = self._texture(picture, value, request, f"{tag}-{name}")
        elif request:
            from services.diorama_set import trim_border
            picture = trim_border(picture)
        # A texture whose seam still shows is fitted once as a wall picture.
        if kind == "image":
            extent = wall_resolution(*self.sizes[name], config=self.config)
            picture = ImageOps.fit(picture, extent, method=Image.Resampling.LANCZOS)
        destination = self.root / f"{tag}-{name}.png"
        _publish_png(picture, destination)
        return {kind: {"asset": _url(destination, self.root, self.workspace)}, **art}

    def _texture(self, picture, value, request, tag):
        cfg = self.config["texture"]
        if request:
            picture, _ = _heal_texture(picture, request, self.root, self.workspace, self.call, tag, config=cfg)
        target = tuple(map(int, cfg["resolution"].split("x")))
        picture = picture.resize(target, Image.Resampling.LANCZOS)
        error = round(seam_error(picture), 3)
        if error > cfg["seamMax"]:
            return "image", picture, {"metrics": {"seam_error": error, "fallback": "image"}}
        return "texture", picture, {"metrics": {"seam_error": error}, "tile_m": value.get("tile_m", cfg["tile_m"])}


def skin_warnings(resolved):
    """``seam_fallback`` for every texture painted once as an image because its seam stayed visible."""
    limit=defaults()['texture']['seamMax']
    return [{'code':'seam_fallback','surface':name,'seam_error':value['metrics']['seam_error'],'limit':limit}
            for name,value in sorted((resolved or {}).items())
            if isinstance(value,dict) and (value.get('metrics') or {}).get('fallback')=='image']


def _hex(rgb):
    return '#'+''.join(f'{int(round(v)):02x}' for v in rgb)


def _auto_color(resolved, requested, mold_defaults, root, workspace, *, config=None):
    """Walls the request leaves alone follow the back wall's mean tone; the floor keeps the mold's colour, else a darker tone."""
    back=resolved.get('wall_back',{})
    if back.get('pattern'): return      # a patterned room keeps the patterns it was authored with: there is no picture whose tone the other walls could follow
    source=back.get('image',{}).get('asset') or back.get('texture',{}).get('asset')
    if source:
        with Image.open(asset_path(source,root,workspace)) as image: tone=np.asarray(image.convert('RGB')).mean(axis=(0,1))
    elif re.fullmatch(r'#[a-fA-F0-9]{6}',str(back.get('color',''))): tone=np.array([int(back['color'][i:i+2],16) for i in (1,3,5)],dtype=float)
    else: return
    for name in ('wall_left','wall_right','wall_front'):
        if name in resolved and name not in requested: resolved[name]={'color':_hex(tone)}
    if 'floor' in resolved and 'floor' not in requested and 'floor' not in mold_defaults: resolved['floor']={'color':_hex(tone * (config or defaults())['skin']['floorShade'])}


def _validate_metrics(value):
    if "metrics" not in value:
        return
    metrics = value["metrics"]
    error = metrics.get("seam_error")
    if type(error) not in (int, float) or not 0 <= error < math.inf:
        raise ValueError("invalid seam error")
    if "fallback" in metrics and (metrics["fallback"] != "image" or "image" not in value):
        raise ValueError("invalid texture fallback")


def skin_available(result, root, workspace, mold):
    """Check both the persisted skin cache and rooms embedded in a production."""
    try:
        if not isinstance(result, dict) or set(result) != set(mold["surfaces"]):
            return False
        for name, value in result.items():
            _validate_metrics(value)
            _validate_material(mold, name, {key: item for key, item in value.items() if key != "metrics"}, False)
            for kind in ("image", "texture", "video"):
                if kind in value:
                    asset_path(value[kind]["asset"], root, workspace)
        return True
    except (OSError, ValueError, TypeError, KeyError, AttributeError, RuntimeError):
        return False


def _cached_skin(cache, root, workspace, mold):
    try:
        result = json.loads(cache.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return None
    return result if skin_available(result, root, workspace, mold) else None


def build_skin(mold, size, skin, style, *, location_image=None, root=None, workspace='default', call=None, provided=None):
    """Build all requested art in one batch. Provided images join the production's larger batch."""
    room = resolve_mold(mold, size)
    validate_skin(room, skin)
    if root is None:
        raise ValueError('workspace root is required to persist a skin')
    root = Path(root).resolve()
    root.mkdir(parents=True, exist_ok=True)
    config = defaults()
    # The generator may take minutes. Serialize duplicates, including other
    # processes, without making unrelated workspaces wait on this build.
    with workspace_store_lock(root / ".set-skins" / "build"):
        supplied = source_files(skin, location_image, provided or {}, root, workspace)
        files = {name: file_sha256(path) for name, path in supplied.items()}
        tag = "skin-" + _digest([room, skin, style, files, config])
        cache = root / ".set-skins" / f"{tag}.json"
        cached = _cached_skin(cache, root, workspace, room)
        if cached is not None:
            return cached
        builder = _SurfaceBuilder(root, workspace, call, surface_sizes(room), config)
        requests = image_requests(room, skin, style, config=config)
        tags = _surface_tags(room, skin, requests, files, config)
        hits = _cached_art(root, workspace, tags, skin, config)
        sources = _pictures(requests, builder, tags, supplied, hits)
        base = {name: {'color': '#d8d2c4'} for name in room['surfaces']}
        values = {**base, **room['defaultSkin'], **skin}
        resolved = {}
        for name, value in values.items():
            if name in hits:
                resolved[name] = hits[name]
                continue
            if name not in sources:
                resolved[name] = dict(value)  # Colours, procedural patterns and animated views.
                continue
            part_tag = tags.get(name, tag)
            resolved[name] = builder.fit(name, value, sources[name], requests.get(name), part_tag)
            if name in tags:
                atomic_json(cache.parent / "parts" / f"{part_tag}.json", {name: resolved[name]})
        _auto_color(resolved, skin, room['defaultSkin'], root, workspace, config=config)
        atomic_json(cache, resolved)
        return resolved
