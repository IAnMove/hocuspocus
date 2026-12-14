/** Normalize custom layers, infer a camera and validate relationships and clips. */
import type { SceneAtmosphereKind, SceneBlendMode, SceneCurve, SceneKeyframe, SceneLayer, SceneLayerType, SceneMask } from '../../types'
import { normalizeFaceBinding } from '../cutoutDialogue'
import { parseCel } from '../scene2d/cel/contract'
import {
  asString, optionalText, boundedNumber, supportsRigAnimation, RECIPE_RIG_ANIMATIONS,
  type RecipeRigAnimation, type SceneRecipeAsset,
} from './inputs'
import { ATMOSPHERE, CURVES, RECIPE_CAMERA_PRESETS, RECIPE_MOTION_PRESETS } from './presets'

export interface SceneRecipeLayer {
  id: string
  name?: string
  type: SceneLayerType
  cel?: SceneLayer['cel']
  focus?: SceneLayer['focus']
  parallaxZoom?: boolean
  asset?: string
  source?: string
  fill?: boolean
  /** Authored layer state. Hidden layers must remain hidden after a recipe round trip. */
  visible?: boolean
  locked?: boolean
  parallax?: number
  z?: number
  seamlessHorizontal?: boolean
  faceBinding?: SceneLayer['faceBinding']
  relationship?: SceneLayer['relationship']
  strip?: SceneLayer['strip']
  effects?: SceneLayer['effects']
  motion?: string
  cameraPreset?: string
  atmosphere?: SceneAtmosphereKind
  /** Skeletal clip embedded by the optional rig step. */
  clip?: RecipeRigAnimation
  clipSpeed?: number
  clipLoop?: boolean
  transform?: Partial<SceneLayer['transform']>
  animation?: Partial<SceneLayer['animation']>
}

function optionalNumber(value: unknown, minimum: number, maximum: number): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(minimum, Math.min(maximum, value))
    : undefined
}

function recipeFocus(value: unknown) {
  if (!value || typeof value !== 'object') return {}
  const raw = value as Record<string, unknown>
  const x = optionalNumber(raw.x, 0, 100), y = optionalNumber(raw.y, 0, 100)
  return x === undefined || y === undefined ? {} : { focus: { x, y } }
}

function parsePoint(value: unknown): NonNullable<SceneLayer['animation']>['start'] | undefined {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as Record<string, unknown>
  return {
    x: boundedNumber(raw.x, 50, -150, 250),
    y: boundedNumber(raw.y, 50, -150, 250),
    scale: boundedNumber(raw.scale, 1, 0.01, 20),
    opacity: optionalNumber(raw.opacity, 0, 1),
    rotation: optionalNumber(raw.rotation, -1080, 1080),
  }
}

function parseTransform(value: unknown): SceneRecipeLayer['transform'] {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as Record<string, unknown>
  return {
    x: optionalNumber(raw.x, -150, 250),
    y: optionalNumber(raw.y, -150, 250),
    scale: optionalNumber(raw.scale, 0.01, 20),
    opacity: optionalNumber(raw.opacity, 0, 1),
    rotation: optionalNumber(raw.rotation, -1080, 1080),
    rotationX: optionalNumber(raw.rotationX, 1, 179),
    rotationY: optionalNumber(raw.rotationY, -1080, 1080),
  }
}

const BLEND_MODES: readonly SceneBlendMode[] = ['normal', 'multiply', 'screen', 'overlay', 'lighten', 'darken']
const MASKS: readonly SceneMask[] = ['none', 'rounded', 'ellipse']

function parseKeyframes(value: unknown, layerId: string): SceneKeyframe[] | undefined {
  if (!Array.isArray(value)) return undefined
  const frames = value.flatMap((item, index) => {
    if (!item || typeof item !== 'object') return []
    const raw = item as Record<string, unknown>
    if (typeof raw.time !== 'number' || !Number.isFinite(raw.time)) return []
    const id = asString(raw.id) || `${layerId}-keyframe-${index + 1}`
    const curve = asString(raw.curve) as SceneCurve
    return [{
      id,
      time: boundedNumber(raw.time, 0, 0, 3600),
      x: boundedNumber(raw.x, 50, -150, 250),
      y: boundedNumber(raw.y, 50, -150, 250),
      scale: boundedNumber(raw.scale, 1, .01, 20),
      opacity: boundedNumber(raw.opacity, 1, 0, 1),
      rotation: boundedNumber(raw.rotation, 0, -1080, 1080),
      curve: CURVES.includes(curve) ? curve : 'linear' as SceneCurve,
    }]
  }).sort((a, b) => a.time - b.time)
  const unique = frames.filter((frame, index) => !frames.slice(0, index).some(previous => previous.id === frame.id || Math.abs(previous.time - frame.time) < .000001))
  return unique.length >= 2 ? unique : undefined
}

function parseEffects(value: unknown): SceneLayer['effects'] | undefined {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as Record<string, unknown>
  const blendMode = asString(raw.blendMode) as SceneBlendMode
  const mask = asString(raw.mask) as SceneMask
  const effects = {
    blur: optionalNumber(raw.blur, 0, 50),
    brightness: optionalNumber(raw.brightness, 0, 3),
    contrast: optionalNumber(raw.contrast, 0, 3),
    saturation: optionalNumber(raw.saturation, 0, 3),
    hue: optionalNumber(raw.hue, -360, 360),
    glow: optionalNumber(raw.glow, 0, 20),
    shadow: optionalNumber(raw.shadow, 0, 20),
    blendMode: BLEND_MODES.includes(blendMode) ? blendMode : undefined,
    mask: MASKS.includes(mask) ? mask : undefined,
    maskRadius: optionalNumber(raw.maskRadius, 0, 50),
  }
  return Object.values(effects).some(item => item !== undefined) ? effects : undefined
}

function parseRelationship(value: unknown): SceneLayer['relationship'] | undefined {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as Record<string, unknown>
  const type = asString(raw.type)
  const targetLayerId = asString(raw.targetLayerId)
  if (!targetLayerId || !['parent', 'follow', 'lookAt'].includes(type)) return undefined
  return {
    type: type as NonNullable<SceneLayer['relationship']>['type'], targetLayerId,
    offsetX: optionalNumber(raw.offsetX, -500, 500), offsetY: optionalNumber(raw.offsetY, -500, 500),
    strength: optionalNumber(raw.strength, 0, 1), rotationOffset: optionalNumber(raw.rotationOffset, -360, 360),
  }
}

function parseStrip(value: unknown): SceneLayer['strip'] | undefined {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as Record<string, unknown>
  const direction = asString(raw.direction)
  if (!['up', 'down', 'left', 'right'].includes(direction)) return undefined
  const cover = raw.seamOccluder && typeof raw.seamOccluder === 'object' ? raw.seamOccluder as Record<string, unknown> : undefined
  const kind = cover ? asString(cover.kind) : ''
  return {
    enabled: raw.enabled === true,
    count: Math.round(boundedNumber(raw.count, 1, 1, 12)),
    spacing: boundedNumber(raw.spacing, 100, 2, 200), direction: direction as NonNullable<SceneLayer['strip']>['direction'],
    speed: boundedNumber(raw.speed, 0, 0, 300), phase: optionalNumber(raw.phase, -1000, 1000),
    ...(cover && ['pole', 'lamp', 'tree', 'column'].includes(kind) ? { seamOccluder: {
      enabled: cover.enabled === true, kind: kind as NonNullable<NonNullable<SceneLayer['strip']>['seamOccluder']>['kind'],
      scale: optionalNumber(cover.scale, .45, 1.8), opacity: optionalNumber(cover.opacity, .2, 1),
    } } : {}),
  }
}

function parseAnimation(value: unknown, layerId: string): SceneRecipeLayer['animation'] {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as Record<string, unknown>
  const curve = asString(raw.curve) as SceneCurve
  const keyframes = parseKeyframes(raw.keyframes, layerId)
  return {
    start: parsePoint(raw.start),
    end: parsePoint(raw.end),
    duration: optionalNumber(raw.duration, 0.1, 60),
    curve: CURVES.includes(curve) ? curve : undefined,
    keyframes,
    events: Array.isArray(raw.events) ? raw.events.flatMap((item, index) => {
      if (!item || typeof item !== 'object') return []
      const event = item as Record<string, unknown>
      const name = asString(event.name)
      if (!name || typeof event.time !== 'number' || !Number.isFinite(event.time)) return []
      return [{ id: asString(event.id) || `event-${index + 1}`, time: boundedNumber(event.time, 0, 0, 3600), name: name.slice(0, 100), payload: asString(event.payload).slice(0, 2000) || undefined }]
    }) : undefined,
    offset: optionalNumber(raw.offset, 0, 3600), speed: optionalNumber(raw.speed, .1, 8), loop: typeof raw.loop === 'boolean' ? raw.loop : undefined,
    trimStart: optionalNumber(raw.trimStart, 0, 3600), trimEnd: optionalNumber(raw.trimEnd, .01, 3600),
    spin: typeof raw.spin === 'boolean' ? raw.spin : undefined,
    rotationSpeed: optionalNumber(raw.rotationSpeed, -720, 720),
    clipOffset: optionalNumber(raw.clipOffset, 0, 3600), clipSpeed: optionalNumber(raw.clipSpeed, .05, 8),
    clipReverse: typeof raw.clipReverse === 'boolean' ? raw.clipReverse : undefined,
    clipLoop: typeof raw.clipLoop === 'boolean' ? raw.clipLoop : undefined,
    clipTrimStart: optionalNumber(raw.clipTrimStart, 0, 3600), clipTrimEnd: optionalNumber(raw.clipTrimEnd, .01, 3600),
  }
}

function parseLayerMotion(layer: Record<string, unknown>, id: string) {
  const atmosphere = asString(layer.atmosphere) as SceneAtmosphereKind
  if (atmosphere && !ATMOSPHERE.includes(atmosphere)) throw new Error(`Layer ${id} has an unknown atmosphere.`)
  const motion = optionalText(layer.motion)
  if (motion && !Object.hasOwn(RECIPE_MOTION_PRESETS, motion)) throw new Error(`Unknown motion preset: ${motion}`)
  const cameraPreset = optionalText(layer.cameraPreset)
  if (cameraPreset && !Object.hasOwn(RECIPE_CAMERA_PRESETS, cameraPreset)) throw new Error(`Unknown camera preset: ${cameraPreset}`)
  return { motion, cameraPreset, atmosphere: atmosphere || undefined }
}

function parseClip(layer: Record<string, unknown>) {
  const animation = layer.animation && typeof layer.animation === 'object'
    ? layer.animation as Record<string, unknown> : {}
  const clip = (asString(layer.clip) || asString(animation.clip)) as RecipeRigAnimation
  if (clip && !RECIPE_RIG_ANIMATIONS.includes(clip)) throw new Error(`Unknown rig clip: ${clip}`)
  return {
    clip: clip || undefined,
    clipSpeed: optionalNumber(layer.clipSpeed ?? animation.clipSpeed, 0.05, 8),
    clipLoop: typeof layer.clipLoop === 'boolean'
      ? layer.clipLoop
      : typeof animation.clipLoop === 'boolean' ? animation.clipLoop : undefined,
  }
}

function parseLayer(item: unknown, index: number, label: string): SceneRecipeLayer {
  if (!item || typeof item !== 'object') throw new Error(`${label} ${index} is invalid.`)
  const layer = item as Record<string, unknown>
  const id = asString(layer.id) || `layer-${index + 1}`
  const type = asString(layer.type) as SceneLayerType
  const allowed: SceneLayerType[] = ['camera', 'image', 'video', 'model3d', 'overlay', 'effect', 'cel']
  if (!allowed.includes(type)) throw new Error(`Layer ${id} has an unknown type.`)
  return {
    id,
    ...recipeArtwork(type, layer),
    ...recipeFocus(layer.focus),
    ...(layer.parallaxZoom === true ? { parallaxZoom: true } : {}),
    name: optionalText(layer.name),
    type,
    asset: optionalText(layer.asset),
    source: optionalText(layer.source),
    fill: layer.fill === true,
    visible: typeof layer.visible === 'boolean' ? layer.visible : undefined,
    locked: typeof layer.locked === 'boolean' ? layer.locked : undefined,
    parallax: typeof layer.parallax === 'number' ? layer.parallax : undefined,
    z: typeof layer.z === 'number' ? layer.z : undefined,
    seamlessHorizontal: typeof layer.seamlessHorizontal === 'boolean' ? layer.seamlessHorizontal : undefined,
    faceBinding: normalizeFaceBinding(layer.faceBinding),
    relationship: parseRelationship(layer.relationship),
    strip: parseStrip(layer.strip),
    effects: parseEffects(layer.effects),
    ...parseLayerMotion(layer, id),
    ...parseClip(layer),
    transform: parseTransform(layer.transform),
    animation: parseAnimation(layer.animation, id),
  }
}

function recipeArtwork(type: SceneLayerType, layer: Record<string, unknown>) {
  if (type !== 'cel') return {}
  if (layer.asset || layer.source || layer.sequence !== undefined) throw new Error('A cel cannot load external media.')
  return { cel: parseCel(layer.cel) }
}

export function parseLayers(values: unknown, label: string): SceneRecipeLayer[] {
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error(`${label} must contain at least one layer.`)
  }
  const parsed = values.map((item, index) => parseLayer(item, index, label))
  const ids = new Set(parsed.map(layer => layer.id))
  if (ids.size !== parsed.length) throw new Error(`${label} must use unique layer ids.`)
  if (!parsed.some(layer => layer.type === 'camera')) {
    let id = 'camera'
    let next = ids.size + 1
    while (ids.has(id)) id = `camera-${next++}`
    parsed.unshift({ id, name: 'Camera', type: 'camera', cameraPreset: 'camera-locked' })
  }
  return parsed
}

function checkModelLayer(layer: SceneRecipeLayer, seen: Map<string, string>, label: string) {
  const key = layer.asset || layer.source
  if (layer.type !== 'model3d' || !key) return
  const firstLayer = seen.get(key)
  if (firstLayer) {
    throw new Error(`${label} uses model3d asset "${key}" more than once (layers ${firstLayer} and ${layer.id}). Use one layer per persistent object and combine its sequential actions in that layer.`)
  }
  seen.set(key, layer.id)
}

function registerLayerClip(
  layer: SceneRecipeLayer, label: string, asset: SceneRecipeAsset, clipsByAsset: Map<string, Set<RecipeRigAnimation>>,
) {
  if (!layer.clip) return
  if (asset.kind !== 'model3d') throw new Error(`${label} layer ${layer.id} can only play a clip on a model3d asset.`)
  if (!asset.rig_profile && !asset.animations?.length) {
    throw new Error(`${label} layer ${layer.id} uses clip "${layer.clip}" but asset "${asset.id}" is not rigged.`)
  }
  if (asset.rig_profile && !supportsRigAnimation(asset.rig_profile, layer.clip)) {
    throw new Error(`Clip "${layer.clip}" is not available for rig profile ${asset.rig_profile}.`)
  }
  const clips = clipsByAsset.get(asset.id) ?? new Set<RecipeRigAnimation>()
  clips.add(layer.clip)
  clipsByAsset.set(asset.id, clips)
}

export function validateLayerAssets(
  layers: SceneRecipeLayer[],
  label: string,
  assetsById: Map<string, SceneRecipeAsset>,
  clipsByAsset: Map<string, Set<RecipeRigAnimation>>,
) {
  const visible = layers.filter(layer => layer.visible !== false && ['image', 'video', 'model3d', 'overlay', 'cel'].includes(layer.type))
  if (!visible.length) throw new Error(`${label} needs at least one visual layer.`)
  const modelLayersByAsset = new Map<string, string>()
  for (const layer of layers) {
    if (layer.type === 'camera' || layer.type === 'effect' || layer.type === 'cel') continue
    if (!layer.asset && !layer.source) throw new Error(`${label} layer ${layer.id} needs an asset or source.`)
    checkModelLayer(layer, modelLayersByAsset, label)
    if (!layer.asset) continue
    const asset = assetsById.get(layer.asset)
    if (!asset) throw new Error(`${label} layer ${layer.id} references unknown asset "${layer.asset}".`)
    const compatible = layer.type === asset.kind || (layer.type === 'overlay' && asset.kind === 'image')
    if (!compatible) throw new Error(`${label} layer ${layer.id} is ${layer.type} but asset "${asset.id}" is ${asset.kind}.`)
    registerLayerClip(layer, label, asset, clipsByAsset)
  }
}

export function validateLayerRelationships(layers: SceneRecipeLayer[], label: string) {
  const byId = new Map(layers.map(layer => [layer.id, layer]))
  for (const layer of layers) {
    const relationship = layer.relationship
    if (!relationship) continue
    const target = byId.get(relationship.targetLayerId)
    if (layer.type === 'camera' || !target || target.type === 'camera' || target.id === layer.id) {
      throw new Error(`${label} layer ${layer.id} has an invalid relationship target.`)
    }
  }
  const visiting = new Set<string>()
  const visited = new Set<string>()
  const visit = (id: string): boolean => {
    if (visiting.has(id)) return true
    if (visited.has(id)) return false
    visiting.add(id)
    const targetId = byId.get(id)?.relationship?.targetLayerId
    const cyclic = targetId ? visit(targetId) : false
    visiting.delete(id)
    visited.add(id)
    return cyclic
  }
  if (layers.some(layer => visit(layer.id))) throw new Error(`${label} relationships must not contain a cycle.`)
}
