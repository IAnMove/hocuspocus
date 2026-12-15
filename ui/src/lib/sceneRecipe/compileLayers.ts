/** Turn validated layer presets and resolved sources into scene animation tracks. */
import type { SceneLayer } from '../../types'
import { resolveSceneGrade, type SceneGrade } from '../sceneGrade'
import type { SceneRecipe } from '../sceneRecipe'
import { resolvedFile } from './inputs'
import type { SceneRecipeLayer } from './layers'
import { ATMOSPHERE_DEFAULTS, RECIPE_CAMERA_PRESETS, RECIPE_MOTION_PRESETS } from './presets'

type FileUrl = (filename: string) => string
type Animation = NonNullable<SceneLayer['animation']>
type Preset = typeof RECIPE_CAMERA_PRESETS[string]

/** Depth follows z order. Camera layers do not take a parallax band. */
const PARALLAX_BAND = { background: .3, midground: .7, foreground: 1.2, subject: 1 }
const parallaxForDepth = (rank: number, count: number): number => {
  if (count <= 1) return PARALLAX_BAND.subject
  if (count === 2) return rank === 0 ? PARALLAX_BAND.background : PARALLAX_BAND.subject
  if (rank === 0) return PARALLAX_BAND.background
  if (rank === count - 1) return PARALLAX_BAND.foreground
  return PARALLAX_BAND.midground
}

export function fileUrl(source: string, fileUrlFor: FileUrl): string {
  if (!source) return ''
  if (/^https?:\/\//i.test(source) || source.startsWith('/api/') || source.startsWith('blob:')) return source
  const path = source.replaceAll('\\', '/')
  // Only legacy full filesystem paths lose their directories.
  if (/^(?:\/|[a-z]:)/i.test(path)) return fileUrlFor(path.split('/').pop() || source)
  return fileUrlFor(path)
}

function layerSource(layer: SceneRecipeLayer, resolved: Record<string, string>, fileUrlFor: FileUrl) {
  if (layer.type === 'camera' || layer.type === 'cel') return ''
  if (layer.type === 'effect') return `maestro-effect:${layer.atmosphere || 'fog'}`
  const source = layer.source || (layer.asset ? resolvedFile(resolved, layer.asset) : undefined)
  if (!source) throw new Error(`Layer ${layer.id} has no source. Generate or attach asset "${layer.asset || layer.id}".`)
  return fileUrl(source, fileUrlFor)
}

function staticStart(layer: SceneRecipeLayer): Animation['start'] {
  const { x, y, scale, opacity, rotation } = layer.transform ?? {}
  const positioned = x !== undefined || y !== undefined || scale !== undefined
  return {
    x: x ?? 50, y: y ?? 50, scale: scale ?? (layer.type === 'model3d' ? 0.7 : 1),
    opacity: positioned ? opacity ?? 1 : 1, rotation: positioned ? rotation ?? 0 : 0,
  }
}

function layerTransform(layer: SceneRecipeLayer, start: Animation['start']): SceneLayer['transform'] {
  const transform = layer.transform ?? {}
  return {
    x: transform.x ?? start.x,
    y: transform.y ?? start.y,
    scale: transform.scale ?? start.scale,
    opacity: transform.opacity ?? start.opacity ?? 1,
    rotation: transform.rotation ?? start.rotation ?? 0,
    rotationX: layer.type === 'model3d' ? transform.rotationX ?? 75 : undefined,
    rotationY: layer.type === 'model3d' ? transform.rotationY ?? 0 : undefined,
  }
}

function clipPlayback(layer: SceneRecipeLayer) {
  const animation = layer.animation ?? {}
  return {
    clip: layer.clip,
    clipOffset: layer.clip ? animation.clipOffset ?? 0 : undefined,
    clipSpeed: layer.clip ? layer.clipSpeed ?? animation.clipSpeed ?? 1 : undefined,
    clipLoop: layer.clip ? layer.clipLoop ?? animation.clipLoop ?? true : undefined,
  }
}

function clipSettings(layer: SceneRecipeLayer, preset?: Preset) {
  const animation = layer.animation ?? {}
  const model = layer.type === 'model3d'
  return {
    spin: animation.spin ?? (layer.clip ? false : preset?.spin ?? model),
    rotationSpeed: animation.rotationSpeed ?? (model ? 25 : undefined),
    ...clipPlayback(layer),
  }
}

function endpoints(layer: SceneRecipeLayer, preset?: Preset) {
  const { keyframes, start, end } = layer.animation ?? {}
  const frames = keyframes && keyframes.length >= 2 ? keyframes : undefined
  const from = start || frames?.[0] || preset?.start || staticStart(layer)
  return { start: from, end: end || frames?.at(-1) || preset?.end || from }
}

function layerAnimation(layer: SceneRecipeLayer, duration: number): Animation {
  const motion = layer.motion ? RECIPE_MOTION_PRESETS[layer.motion] : undefined
  const camera = layer.cameraPreset ? RECIPE_CAMERA_PRESETS[layer.cameraPreset] : undefined
  const preset = layer.type === 'camera' ? camera : motion
  const authored = layer.animation ?? {}
  return {
    ...authored,
    ...endpoints(layer, preset),
    // Presets may shorten a layer but must never extend the shot.
    duration: Math.min(duration, authored.duration || preset?.duration || duration),
    curve: authored.curve || preset?.curve || 'linear',
    ...clipSettings(layer, preset),
    ...(camera?.shake ? { shake: camera.shake } : {}),
  }
}

function layerEffects(layer: SceneRecipeLayer, grade: SceneGrade | null) {
  if (!grade && !layer.effects) return {}
  if (layer.type === 'camera') return layer.effects ? { effects: { ...layer.effects } } : {}
  // Palette applies to all visual layers. Mood belongs only to 3D subjects.
  const mood = layer.type === 'model3d' ? grade?.moodPatch : undefined
  return { effects: { ...grade?.palettePatch, ...mood, ...layer.effects } }
}

function layerDetails(layer: SceneRecipeLayer, index: number, depths: Map<string, number>) {
  const camera = layer.type === 'camera'
  return {
    visible: layer.visible !== false,
    z: layer.z ?? (camera ? 1000 : index * 10),
    locked: layer.locked,
    fill: layer.fill === true || layer.type === 'effect',
    ...(layer.type === 'cel' ? { cel: structuredClone(layer.cel) } : {}),
    ...(layer.focus ? { focus: { ...layer.focus } } : {}),
    ...(layer.parallaxZoom ? { parallaxZoom: true } : {}),
    seamlessHorizontal: layer.seamlessHorizontal,
    faceBinding: layer.faceBinding ? { ...layer.faceBinding } : undefined,
    relationship: layer.relationship ? { ...layer.relationship } : undefined,
    strip: layer.strip ? { ...layer.strip, seamOccluder: layer.strip.seamOccluder ? { ...layer.strip.seamOccluder } : undefined } : undefined,
    parallax: camera ? undefined : layer.parallax ?? depths.get(layer.id),
    atmosphere: layer.type === 'effect' ? ATMOSPHERE_DEFAULTS[layer.atmosphere || 'fog'] : undefined,
  }
}

export function compileLayers(recipe: SceneRecipe, resolved: Record<string, string>, fileUrlFor: FileUrl, duration: number): SceneLayer[] {
  // Only graded when the recipe asked. An ungraded recipe must compile to
  // exactly what it compiled to before this existed.
  const grade = recipe.scene.mood || recipe.scene.palette
    ? resolveSceneGrade({ mood: recipe.scene.mood, palette: recipe.scene.palette, intensity: recipe.scene.intensity, neutral: 'omit' })
    : null
  // Depth rank is taken over the visual layers only, in the same z order the
  // renderer stacks them, so band assignment matches what the viewer sees.
  const depthOrder = recipe.scene.layers
    .map((layer, index) => ({ id: layer.id, type: layer.type, z: layer.z ?? index * 10 }))
    .filter(layer => layer.type !== 'camera')
    .sort((a, b) => a.z - b.z)
    .map(layer => layer.id)
  const depths = new Map(depthOrder.map((id, rank) => [id, parallaxForDepth(rank, depthOrder.length)]))
  return recipe.scene.layers.map((layer, index) => {
    const source = layerSource(layer, resolved, fileUrlFor)
    const animation = layerAnimation(layer, duration)
    return {
      id: layer.id,
      name: layer.name || layer.id,
      type: layer.type,
      source,
      ...layerDetails(layer, index, depths),
      ...layerEffects(layer, grade),
      transform: layerTransform(layer, animation.start),
      animation,
    }
  })
}
