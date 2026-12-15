/** Public scene recipe API. Parse a plan and compile editable shots from resolved files. */
import { sceneFxFields } from '../features/sceneFx/types'
import { FINISH_PRESETS } from './scene2d/finish'
import { kineticTextFields, lyricFields, TEXT_TEMPLATES, textTemplatesFromRecipe, type KineticText, type SceneLyrics } from './kineticText'
import type { Scene } from '../types'
import type { SceneGradeIntensity, SceneGradeMood, SceneGradePalette } from './sceneGrade'
import { createNarrativeScene, getNarrativeTemplate } from './sceneNarrative'
import type { NarrativeSceneControls, NarrativeTemplateInput } from './sceneNarrative'
import { parseSceneGenerationPolicy, sceneGenerationPolicyFields, type SceneGenerationPolicy } from './sceneGenerationPolicy'
import { canonicalSceneFps } from './sceneFps.ts'
import {
  asString, assertSeparateTrackIds, boundedNumber, parseRecipeAssets, resolvedFile, RECIPE_RIG_ANIMATIONS,
  type RecipeAssetKind, type RecipeRigAnimation, type RecipeRigProfile, type SceneRecipeAsset,
} from './sceneRecipe/inputs'
import type { SceneRecipeLayer } from './sceneRecipe/layers'
import { bindRecipeLayers, parseRecipeGrade, parseRecipeShots, type SceneRecipeShot } from './sceneRecipe/shots'
import { compileLayers, fileUrl } from './sceneRecipe/compileLayers'
import {
  compileRecipeAudio, compileRecipeDialogue, parseDialogueBeats, parseRecipeAudio, recipeMix, validateAudioScopes,
  type SceneRecipeAudio, type SceneRecipeDialogueBeat,
} from './sceneRecipe/audio'

export { SCENE_RECIPE_JSON_SCHEMA } from './sceneRecipe/schema'
export { buildRecipeSystemPrompt } from './sceneRecipe/planner'
export type { SceneRecipeAudio, SceneRecipeDialogueBeat } from './sceneRecipe/audio'
export { RECIPE_CAMERA_PRESETS, RECIPE_MOTION_PRESETS } from './sceneRecipe/presets'
export type { SceneRecipeLayer } from './sceneRecipe/layers'

export { RECIPE_RIG_ANIMATIONS, RECIPE_RIG_PROFILES } from './sceneRecipe/inputs'
export type { SceneRecipeAsset, RecipeRigProfile, RecipeRigAnimation, RecipeAssetKind } from './sceneRecipe/inputs'

export type { SceneRecipeShot } from './sceneRecipe/shots'

export interface SceneRecipe {
  version: 1
  name: string
  generationPolicy?: SceneGenerationPolicy
  record?: boolean
  save?: boolean
  assets: SceneRecipeAsset[]
  audio?: SceneRecipeAudio[]
  dialogueBeats?: SceneRecipeDialogueBeat[]
  shots?: SceneRecipeShot[]
  textTemplates?: Array<{ id: string; values?: Record<string, string> }>
  scene: {
    audioMix?: Scene['audioMix']
    sfx?: import('../features/sceneFx/types').SceneFx[]
    texts?: KineticText[]
    lyrics?: SceneLyrics
    width?: number
    height?: number
    fps?: 24 | 30 | 60
    duration?: number
    /**
     * Emotional and colour temperature for the whole scene. Without these the
     * compiler emits no `effects` at all and every LLM-authored layer renders
     * through the neutral defaults, however evocative the request was — the
     * single widest gap between a scene that executes and one that looks
     * intended. Compiled through the same formula the templates use.
     */
    mood?: SceneGradeMood
    palette?: SceneGradePalette
    intensity?: SceneGradeIntensity
    /** Preset id from finish_presets.json. Expanded when the shot is compiled. */
    finish?: string
    layers: SceneRecipeLayer[]
  }
}

export interface SceneRecipeInventoryItem {
  name: string
  kind: string
  source: string
  description?: string
  rig_profile?: RecipeRigProfile
  animations?: RecipeRigAnimation[]
  seamlessHorizontal?: boolean
}

const saucerLayers = (motion: string): SceneRecipeLayer[] => [
  { id: 'cam', type: 'camera', cameraPreset: 'camera-locked' },
  { id: 'bg', name: 'Starfield', type: 'image', asset: 'stars', fill: true, parallax: 0.15, z: 0 },
  { id: 'ship', name: 'Saucer', type: 'model3d', asset: 'saucer', motion, z: 20, parallax: 1 },
  { id: 'fx', name: 'Bokeh', type: 'effect', atmosphere: 'bokeh', z: 30, parallax: 1.6 },
]

export const EXAMPLE_SAUCER_CRUISE_RECIPE: SceneRecipe = {
  version: 1,
  name: 'saucer-cruise',
  record: false,
  save: false,
  assets: [
    {
      id: 'stars',
      kind: 'image',
      prompt: 'Empty cinematic starfield, deep space, no ships, no planets with faces, no people, still plate',
    },
    {
      id: 'saucer',
      kind: 'model3d',
      identity: 'hero-saucer',
      prompt: 'A small classic flying saucer, metallic disc, three landing spheres, no people, no windows with faces',
      preset: 'balanced',
    },
  ],
  shots: [
    { name: 'rise', duration: 4, layers: saucerLayers('landing') },
    { name: 'cruise', duration: 5, layers: saucerLayers('space-cruise') },
  ],
  scene: {
    width: 1280,
    height: 720,
    fps: 30,
    duration: 5,
    layers: saucerLayers('space-cruise'),
  },
}

function recipeFinishId(raw: unknown): { finish?: string } {
  if (typeof raw !== 'string' || !Object.hasOwn(FINISH_PRESETS, raw)) return {}
  return { finish: raw }
}

function recipeFinishPatch(id: string | undefined): { finish?: (typeof FINISH_PRESETS)[string] } {
  if (!id || !Object.hasOwn(FINISH_PRESETS, id)) return {}
  return { finish: FINISH_PRESETS[id] }
}

function parseCandidate(candidate: string) {
  try {
    const value: unknown = JSON.parse(candidate.trim())
    const decoded: unknown = typeof value === 'string' ? JSON.parse(value.trim()) : value
    return decoded && typeof decoded === 'object' && !Array.isArray(decoded) ? decoded : undefined
  } catch {
    return undefined
  }
}

// Take complete, outermost objects even when a model adds commentary or
// quotes braces inside a prompt. Ignore malformed candidates independently.
function* balancedObjects(raw: string) {
  let start = 0
  let depth = 0
  let quoted = false
  let escaped = false
  for (let index = 0; index < raw.length; index += 1) {
    const character = raw[index]
    if (quoted) {
      if (escaped) escaped = false
      else if (character === '\\') escaped = true
      else if (character === '"') quoted = false
      continue
    }
    if (character === '"') {
      quoted = true
      continue
    }
    if (character === '{') {
      if (depth === 0) start = index
      depth += 1
    } else if (character === '}' && depth > 0) {
      depth -= 1
      if (depth === 0) yield raw.slice(start, index + 1)
    }
  }
}

export function extractJsonObject(text: string): unknown {
  const raw = text.trim()
  const direct = parseCandidate(raw)
  if (direct) return direct

  for (const match of raw.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) {
    const fenced = parseCandidate(match[1])
    if (fenced) return fenced
  }

  for (const candidate of balancedObjects(raw)) {
    const parsed = parseCandidate(candidate)
    if (parsed) return parsed
  }
  throw new Error('The model did not return a complete recipe JSON object.')
}

export function parseSceneRecipe(value: unknown): SceneRecipe {
  if (!value || typeof value !== 'object') throw new Error('Recipe must be a JSON object.')
  const raw = value as Record<string, unknown>
  if (raw.version !== 1 && raw.version !== '1') throw new Error('Recipe version must be 1.')
  const name = asString(raw.name) || 'untitled-scene'
  const generationPolicy = parseSceneGenerationPolicy(raw.generationPolicy)
  const assets = parseRecipeAssets(raw.assets)
  const shots = parseRecipeShots(raw.shots)
  const sceneRaw = raw.scene && typeof raw.scene === 'object' ? raw.scene as Record<string, unknown> : {}
  const audio = parseRecipeAudio(raw.audio)
  assertSeparateTrackIds(assets, audio)
  const dialogueBeats = parseDialogueBeats(raw.dialogueBeats)
  validateAudioScopes(shots, audio, dialogueBeats)
  const layers = bindRecipeLayers(sceneRaw.layers, shots, assets)
  return {
    version: 1,
    name,
    record: raw.record === true,
    ...(generationPolicy ? { generationPolicy } : {}),
    save: raw.save === true,
    assets,
    audio,
    dialogueBeats,
    shots,
    ...(parseRecipeTextTemplates(raw.textTemplates) ?? {}),
    scene: {
      ...sceneFxFields(sceneRaw.sfx),
      ...recipeMix(sceneRaw.audioMix),
      ...kineticTextFields(sceneRaw.texts),
      ...lyricFields(sceneRaw.lyrics),
      width: Math.round(boundedNumber(sceneRaw.width, 1280, 256, 3840)),
      height: Math.round(boundedNumber(sceneRaw.height, 720, 256, 3840)),
      fps: canonicalSceneFps(sceneRaw.fps),
      duration: boundedNumber(sceneRaw.duration, shots?.[0]?.duration || 5, 0.5, 60),
      ...parseRecipeGrade(sceneRaw),
      ...recipeFinishId(sceneRaw.finish),
      layers,
    },
  }
}

function parseRecipeTextTemplates(raw: unknown): { textTemplates: NonNullable<SceneRecipe['textTemplates']> } | undefined {
  if (!Array.isArray(raw)) return undefined
  const items = raw.slice(0, 9).flatMap(item => {
    if (!item || typeof item !== 'object') return []
    const row = item as { id?: unknown; values?: unknown }
    if (typeof row.id !== 'string' || !TEXT_TEMPLATES.some(template => template.id === row.id)) return []
    const values = row.values && typeof row.values === 'object'
      ? Object.fromEntries(Object.entries(row.values as Record<string, unknown>).slice(0, 12).map(([key, value]) => [key.slice(0, 40), String(value ?? '').slice(0, 240)]))
      : undefined
    return [{ id: row.id, ...(values ? { values } : {}) }]
  })
  return items.length ? { textTemplates: items } : undefined
}

function recipeLettering(recipe: SceneRecipe, duration: number) {
  const frame = { start: 0, duration, width: recipe.scene.width || 1280, height: recipe.scene.height || 720 }
  return {
    ...kineticTextFields([...(recipe.scene.texts ?? []), ...textTemplatesFromRecipe(recipe.textTemplates, frame)]),
    ...lyricFields(recipe.scene.lyrics),
  }
}

export function listRecipeShots(recipe: SceneRecipe): SceneRecipeShot[] {
  if (recipe.shots?.length) return recipe.shots
  return [{ name: recipe.name, duration: recipe.scene.duration, layers: recipe.scene.layers }]
}

export function recipeAssetDuration(recipe: SceneRecipe, assetId: string): number {
  const shots = listRecipeShots(recipe)
  const durations = shots
    .filter(shot => shot.layers?.some(layer => layer.asset === assetId) || Object.values(shot.slots ?? {}).includes(assetId))
    .map(shot => shot.duration || recipe.scene.duration || 5)
  return Math.max(0.5, ...(durations.length ? durations : [recipe.scene.duration || 5]))
}

/**
 * Returns the generation length needed by one recipe audio track.
 *
 * A track is a reusable source: when a recipe plays it in several shots we
 * render it once and mount that same source in each shot, so those durations
 * must be combined with `max`, not summed. Explicit per-shot scopes are
 * authoritative (`[]` means silence); an omitted scope keeps the legacy
 * behaviour where every track is available in that shot. Dialogue beat ends
 * are included as a second guard because they describe the authored speech
 * window and may extend beyond a scene-level fallback duration.
 */
export function recipeAudioDuration(recipe: SceneRecipe, trackId: string): number {
  const fallback = recipe.scene.duration || 5
  const shotDurations = listRecipeShots(recipe)
    .filter(shot => shot.audioTrackIds === undefined || shot.audioTrackIds.includes(trackId))
    .map(shot => shot.duration || fallback)
  const beatEnds = (recipe.dialogueBeats ?? [])
    .filter(beat => beat.audioTrackId === trackId)
    .map(beat => beat.end)
  return Math.max(0.5, ...(shotDurations.length ? shotDurations : [fallback]), ...beatEnds)
}

function scopeRecipeToShot(recipe: SceneRecipe, shot: SceneRecipeShot): SceneRecipe {
  const audioIds = shot.audioTrackIds === undefined ? undefined : new Set(shot.audioTrackIds)
  const beatIds = shot.dialogueBeatIds === undefined ? undefined : new Set(shot.dialogueBeatIds)
  return {
    ...recipe,
    audio: audioIds === undefined ? recipe.audio : (recipe.audio ?? []).filter(track => audioIds.has(track.id)),
    dialogueBeats: beatIds === undefined ? recipe.dialogueBeats : (recipe.dialogueBeats ?? []).filter(beat => beatIds.has(beat.id)),
  }
}

export function compileRecipeShot(
  recipe: SceneRecipe,
  shot: SceneRecipeShot,
  resolved: Record<string, string>,
  fileUrlFor: (filename: string) => string,
): Scene {
  const scopedRecipe = scopeRecipeToShot(recipe, shot)
  if (shot.template) {
    const template = getNarrativeTemplate(shot.template)
    if (!template) throw new Error(`Unknown narrative template: ${shot.template}`)
    const assetById = new Map(recipe.assets.map(asset => [asset.id, asset]))
    const sourceForSlot = (slot: 'hero' | 'plate' | 'prop' | 'foreground') => {
      const id = shot.slots?.[slot]
      if (!id) return undefined
      const asset = assetById.get(id)
      if (!asset) throw new Error(`Template slot ${slot} references unknown asset "${id}".`)
      const source = resolvedFile(resolved, id) || asset.source || ''
      if (!source) throw new Error(`Template slot ${slot} needs the resolved asset "${id}".`)
      return {
        source: fileUrl(source, fileUrlFor), name: asset.id,
        type: asset.kind,
        ...(slot === 'plate' ? { seamlessHorizontal: asset.seamlessHorizontal === true } : {}),
      }
    }
    const controls: NarrativeSceneControls = {
      ...shot.controls,
      ...(recipe.scene.mood ? { mood: recipe.scene.mood } : {}),
      ...(recipe.scene.palette ? { palette: recipe.scene.palette } : {}),
      ...(recipe.scene.intensity ? { intensity: recipe.scene.intensity } : {}),
    }
    const input: NarrativeTemplateInput = {
      hero: sourceForSlot('hero'), plate: sourceForSlot('plate'), prop: sourceForSlot('prop'), foreground: sourceForSlot('foreground'),
      width: recipe.scene.width, height: recipe.scene.height, fps: recipe.scene.fps, duration: shot.duration || recipe.scene.duration, controls,
    }
    const scene = createNarrativeScene(template.id, input)
    const audioTracks = compileRecipeAudio(scopedRecipe, resolved, scene.duration)
    const dialogue = compileRecipeDialogue(scene.layers, scopedRecipe.dialogueBeats, scene.fps ?? 30, scene.duration)
    return {
      ...scene,
      ...sceneFxFields(recipe.scene.sfx),
      ...recipeMix(recipe.scene.audioMix),
      ...recipeLettering(recipe, scene.duration),
      ...recipeFinishPatch(recipe.scene.finish),
      ...sceneGenerationPolicyFields(recipe.generationPolicy),
      layers: dialogue.layers,
      ...(audioTracks.length ? { audioTracks } : {}),
      ...(dialogue.beats.length ? { dialogueBeats: dialogue.beats } : {}),
    }
  }
  if (!shot.layers?.length) throw new Error(`Shot "${shot.name}" needs a template or layers.`)
  return compileSceneRecipe({
    ...scopedRecipe,
    name: `${recipe.name}-${shot.name}`,
    scene: {
      ...recipe.scene,
      duration: shot.duration || recipe.scene.duration,
      layers: shot.layers,
    },
  }, resolved, fileUrlFor)
}

export function parseSceneRecipeText(text: string): SceneRecipe {
  return parseSceneRecipe(extractJsonObject(text))
}

export function constrainManualRecipeToInventory(
  recipe: SceneRecipe,
  inventory: SceneRecipeInventoryItem[],
): SceneRecipe {
  const unused = [...inventory]
  const allowedClips = new Map<string, Set<RecipeRigAnimation>>()
  const assets = recipe.assets.map(asset => {
    const exact = unused.findIndex(item => item.source === asset.source || item.name === asset.source || item.name === asset.id)
    const index = exact < 0 ? unused.findIndex(item => item.kind === asset.kind) : exact
    if (index < 0) return { ...asset, prompt: undefined, rig_profile: undefined, animations: undefined }
    const match = unused.splice(index, 1)[0]
    const animations = match.animations?.filter(animation => RECIPE_RIG_ANIMATIONS.includes(animation)) ?? []
    allowedClips.set(asset.id, new Set(animations))
    return {
      ...asset,
      kind: match.kind as RecipeAssetKind,
      source: match.source,
      prompt: undefined,
      rig_profile: animations.length ? match.rig_profile : undefined,
      animations: animations.length ? animations : undefined,
      seamlessHorizontal: match.seamlessHorizontal === true ? true : undefined,
    }
  })
  const constrainLayers = (layers: SceneRecipeLayer[]) => layers.map(layer => {
    if (layer.type !== 'model3d' || !layer.asset || !layer.clip || allowedClips.get(layer.asset)?.has(layer.clip)) return layer
    return { ...layer, clip: undefined, clipSpeed: undefined, clipLoop: undefined }
  })
  return parseSceneRecipe({
    ...recipe,
    assets,
    shots: recipe.shots?.map(shot => ({ ...shot, ...(shot.layers ? { layers: constrainLayers(shot.layers) } : {}) })),
    scene: { ...recipe.scene, layers: constrainLayers(recipe.scene.layers) },
  })
}

export function compileSceneRecipe(
  recipe: SceneRecipe,
  resolved: Record<string, string>,
  fileUrlFor: (filename: string) => string,
): Scene {
  const duration = Math.max(0.5, recipe.scene.duration || 5)
  const layers = compileLayers(recipe, resolved, fileUrlFor, duration)
  // Transported, never invented. The recipe runner resolves or generates each
  // track before compilation, so a remaining unresolved source is a hard
  // failure with a nameable cause rather than a silently mute export.
  const audioTracks = compileRecipeAudio(recipe, resolved, duration)
  const dialogue = compileRecipeDialogue(layers, recipe.dialogueBeats, canonicalSceneFps(recipe.scene.fps), duration)
  return {
    version: 1,
    name: recipe.name,
    ...sceneFxFields(recipe.scene.sfx),
    ...recipeMix(recipe.scene.audioMix),
    ...recipeLettering(recipe, duration),
    ...recipeFinishPatch(recipe.scene.finish),
    ...sceneGenerationPolicyFields(recipe.generationPolicy),
    width: recipe.scene.width || 1280,
    height: recipe.scene.height || 720,
    fps: canonicalSceneFps(recipe.scene.fps),
    duration,
    composition: { showGrid: false, gridSize: 10, snap: false, safeArea: 'none' },
    layers: dialogue.layers,
    ...(audioTracks.length ? { audioTracks } : {}),
    ...(dialogue.beats.length ? { dialogueBeats: dialogue.beats } : {}),
  }
}

export function aspectRatioForScene(width: number, height: number): '16:9' | '9:16' | '1:1' {
  const ratio = width / Math.max(1, height)
  if (ratio > 1.2) return '16:9'
  if (ratio < 0.85) return '9:16'
  return '1:1'
}

/** Validated MiniMax H3 Legacy canvases, independent from compositor size. */
export function h3ResolutionForScene(width: number, height: number): '960x544' | '544x960' | '736x736' {
  const aspect = aspectRatioForScene(width, height)
  if (aspect === '16:9') return '960x544'
  if (aspect === '9:16') return '544x960'
  return '736x736'
}

/** H3's 24 fps temporal grid is 17n+5: about 5.2, 10.1 or 15.1 seconds. */
export function h3FramesForDuration(duration: number): 124 | 243 | 362 {
  if (duration <= 124 / 24) return 124
  if (duration <= 243 / 24) return 243
  return 362
}

export function withResolvedSources(recipe: SceneRecipe, resolved: Record<string, string>): SceneRecipe {
  return {
    ...recipe,
    assets: recipe.assets.map(asset => ({
      ...asset,
      source: resolvedFile(resolved, asset.id) || asset.source,
    })),
    audio: recipe.audio?.map(track => ({
      ...track,
      source: resolvedFile(resolved, track.id) || track.source,
    })),
  }
}
