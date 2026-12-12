/** Parse shot controls and slots, then connect templates and layers to their assets. */
import { getNarrativeTemplate, NARRATIVE_SCENE_TEMPLATES, type NarrativeSceneControls, type NarrativeSceneId } from '../sceneNarrative'
import { asString, boundedNumber, type RecipeRigAnimation, type SceneRecipeAsset } from './inputs'
import { parseLayers, validateLayerAssets, validateLayerRelationships, type SceneRecipeLayer } from './layers'

export interface SceneRecipeShot {
  name: string
  duration?: number
  /** Explicit per-shot mix. Omitted preserves legacy all-track behaviour; an empty array means silence. */
  audioTrackIds?: string[]
  /** Explicit per-shot speaking beats. Omitted preserves legacy all-beat behaviour; an empty array means no dialogue. */
  dialogueBeatIds?: string[]
  /** A stable narrative grammar selected by the LLM. It compiles to ordinary editable layers. */
  template?: NarrativeSceneId
  slots?: Partial<Record<'hero' | 'plate' | 'prop' | 'foreground', string>>
  controls?: NarrativeSceneControls
  /** Custom layer route. Required unless the shot names a narrative template. */
  layers?: SceneRecipeLayer[]
}

export const GRADE_OPTIONS = {
  mood: { enum: ['calm', 'tense', 'dreamy', 'heroic'] },
  palette: { enum: ['natural', 'cool', 'warm', 'neon'] },
  intensity: { enum: [1, 2, 3] },
} as const

export const CONTROL_OPTIONS = {
  ...GRADE_OPTIONS,
  direction: { enum: ['left', 'right'] },
  camera: { enum: ['restrained', 'push', 'drift'] },
  voiceSpace: { enum: ['left', 'right', 'center'] },
} as const

function choice<T extends string | number>(options: { readonly enum: readonly T[] }, raw: unknown): T | undefined {
  return options.enum.find(value => value === raw)
}

// Unknown grade values are optional hints. Keep the rest of the scene editable.
export function parseRecipeGrade(raw: Record<string, unknown>) {
  return {
    mood: choice(GRADE_OPTIONS.mood, raw.mood),
    palette: choice(GRADE_OPTIONS.palette, raw.palette),
    intensity: choice(GRADE_OPTIONS.intensity, raw.intensity),
  }
}

function parseScopedIds(value: unknown, label: string, maximum: number): string[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) throw new Error(`${label} must be an array.`)
  if (value.length > maximum) throw new Error(`${label} cannot contain more than ${maximum} ids.`)
  const ids = value.map(entry => asString(entry))
  if (ids.some(id => !id)) throw new Error(`${label} must contain non-empty string ids.`)
  if (new Set(ids).size !== ids.length) throw new Error(`${label} ids must be unique.`)
  return ids
}

function parseTemplateSlots(value: unknown): SceneRecipeShot['slots'] | undefined {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as Record<string, unknown>
  const slots = Object.fromEntries(['hero', 'plate', 'prop', 'foreground']
    .map(slot => [slot, asString(raw[slot]) || undefined])
    .filter(([, asset]) => Boolean(asset))) as NonNullable<SceneRecipeShot['slots']>
  return Object.keys(slots).length ? slots : undefined
}

function parseTemplateControls(value: unknown): NarrativeSceneControls | undefined {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as Record<string, unknown>
  const controls = {
    ...parseRecipeGrade(raw),
    direction: choice(CONTROL_OPTIONS.direction, raw.direction),
    camera: choice(CONTROL_OPTIONS.camera, raw.camera),
    voiceSpace: choice(CONTROL_OPTIONS.voiceSpace, raw.voiceSpace),
  }
  return Object.values(controls).some(value => value !== undefined) ? controls : undefined
}

function validateTemplateShot(shot: SceneRecipeShot, label: string, assetsById: Map<string, SceneRecipeAsset>) {
  if (!shot.template) return
  const template = getNarrativeTemplate(shot.template)
  if (!template) throw new Error(`${label} has an unknown narrative template.`)
  const slots = shot.slots ?? {}
  const missing = template.assetSlots.find(slot => slot.required && !slots[slot.id])
  if (missing) throw new Error(`${label} template "${template.id}" needs a ${missing.id} asset.`)
  // Compilation resolves even the optional slots before constructing the scene.
  for (const [key, id] of Object.entries(slots)) {
    const asset = assetsById.get(id)
    if (!asset) throw new Error(`${label} template "${template.id}" references unknown asset "${id}".`)
    const slot = template.assetSlots.find(candidate => candidate.id === key)
    if (slot && !slot.types.includes(asset.kind)) throw new Error(`${label} template "${template.id}" slot ${key} cannot use ${asset.kind}.`)
  }
  if (template.id === 'run-travel-parallax') {
    const plate = slots.plate ? assetsById.get(slots.plate) : undefined
    if (!plate?.seamlessHorizontal) {
      throw new Error(`${label} template "${template.id}" needs a plate explicitly verified as seamlessHorizontal.`)
    }
  }
}

function parseShot(item: unknown, index: number): SceneRecipeShot {
  if (!item || typeof item !== 'object') throw new Error(`Shot ${index} is invalid.`)
  const shot = item as Record<string, unknown>
  const templateValue = asString(shot.template)
  const layers = Array.isArray(shot.layers) && shot.layers.length ? parseLayers(shot.layers, `Shot ${index + 1} layers`) : undefined
  const template = NARRATIVE_SCENE_TEMPLATES.find(candidate => candidate.id === templateValue)?.id
  if (templateValue && !template) throw new Error(`Shot ${index + 1} has an unknown narrative template "${templateValue}".`)
  if (!template && !layers) throw new Error(`Shot ${index + 1} needs layers or a narrative template.`)
  return {
    name: asString(shot.name) || `shot-${index + 1}`,
    duration: boundedNumber(shot.duration, 5, 0.5, 60),
    audioTrackIds: parseScopedIds(shot.audioTrackIds, `Shot ${index + 1} audioTrackIds`, 6),
    dialogueBeatIds: parseScopedIds(shot.dialogueBeatIds, `Shot ${index + 1} dialogueBeatIds`, 48),
    template,
    slots: parseTemplateSlots(shot.slots),
    controls: parseTemplateControls(shot.controls),
    layers,
  }
}

export function parseRecipeShots(raw: unknown) {
  if (!Array.isArray(raw)) return undefined
  const shots = raw.map(parseShot)
  const names = new Set(shots.map(shot => shot.name))
  if (names.size !== shots.length) throw new Error('Recipe shot names must be unique.')
  return shots
}

function fallbackLayers(first: SceneRecipeShot | undefined, assets: Map<string, SceneRecipeAsset>) {
  if (first?.layers?.length) return first.layers
  // Older consumers expect editable scene.layers even for a template shot.
  // Derive a locked camera and the actual plate without asking the planner
  // to describe the same input again or inventing a second generation.
  const plate = first?.slots?.plate && assets.get(first.slots.plate)
  if (first?.template && plate) {
    return parseLayers([{ id: 'fallback-plate', type: plate.kind, asset: plate.id, fill: true }], 'scene.layers')
  }
  throw new Error('Recipe needs scene.layers or a first shot with layers or a template plate.')
}

export function bindRecipeLayers(raw: unknown, shots: SceneRecipeShot[] | undefined, assets: SceneRecipeAsset[]) {
  const assetsById = new Map(assets.map(asset => [asset.id, asset]))
  const clipsByAsset = new Map<string, Set<RecipeRigAnimation>>()
  shots?.forEach((shot, index) => validateTemplateShot(shot, `Shot ${index + 1}`, assetsById))
  const layers = Array.isArray(raw) && raw.length ? parseLayers(raw, 'scene.layers') : fallbackLayers(shots?.[0], assetsById)
  validateLayerRelationships(layers, 'Scene')
  validateLayerAssets(layers, 'Scene', assetsById, clipsByAsset)
  shots?.forEach((shot, index) => {
    if (!shot.layers) return
    validateLayerRelationships(shot.layers, `Shot ${index + 1}`)
    validateLayerAssets(shot.layers, `Shot ${index + 1}`, assetsById, clipsByAsset)
  })
  for (const [assetId, clips] of clipsByAsset) {
    const asset = assetsById.get(assetId)
    if (!asset) continue
    asset.animations = [...new Set([...(asset.animations ?? []), ...clips])]
  }
  return layers
}
