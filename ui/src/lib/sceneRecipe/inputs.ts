/** Parse asset declarations and check local mesh, view and rig compatibility. */
import rigCatalog from '../../../../app/shared/rig_profiles.json' with { type: 'json' }
import localModels from '../../../../app/shared/local_models_3d.json' with { type: 'json' }

const VIEWS = ['front', 'left', 'right', 'back'] as const
type View = typeof VIEWS[number]
export type ImageAssets = { front: string } & Partial<Record<View, string>>
type Preset = keyof typeof localModels.presets

const ASSET_KINDS = ['image', 'video', 'model3d'] as const
export type RecipeAssetKind = typeof ASSET_KINDS[number]

export type RecipeRigProfile = keyof typeof rigCatalog.profiles
export type RecipeRigAnimation = keyof typeof rigCatalog.animations

export const RECIPE_RIG_PROFILES = Object.keys(rigCatalog.profiles) as RecipeRigProfile[]
export const RECIPE_RIG_ANIMATIONS = Object.keys(rigCatalog.animations) as RecipeRigAnimation[]

export function supportsRigAnimation(profile: RecipeRigProfile, clip: RecipeRigAnimation): boolean {
  return rigCatalog.profiles[profile].allowed_animations.includes(clip)
}

export interface SceneRecipeAsset {
  id: string
  kind: RecipeAssetKind
  prompt?: string
  source?: string
  /** View to image asset id. A resolved source is always the finished GLB. */
  imageAssets?: ImageAssets
  /** Same identity → generate the mesh once and reuse it on every shot. */
  identity?: string
  preset?: string
  model?: string
  model_id?: string
  rig_profile?: RecipeRigProfile
  animations?: RecipeRigAnimation[]
  /** Capability measured/verified by the panorama workflow, never inferred from a prompt. */
  seamlessHorizontal?: boolean
}

export const RECIPE_ASSETS_SCHEMA = {
  type: 'array',
  maxItems: 16,
  items: {
    type: 'object',
    properties: {
      id: { type: 'string', minLength: 1, maxLength: 80 },
      kind: { enum: ASSET_KINDS },
      prompt: { type: 'string', maxLength: 1800 },
      source: { type: 'string', maxLength: 1000 },
      identity: { type: 'string', maxLength: 120 },
      imageAssets: {
        type: 'object',
        properties: Object.fromEntries(VIEWS.map(view => [view, { type: 'string', minLength: 1, maxLength: 80 }])),
        required: ['front'],
        additionalProperties: false,
      },
      preset: { enum: Object.keys(localModels.presets) },
      model: { type: 'string', maxLength: 160 },
      model_id: { type: 'string', maxLength: 160 },
      rig_profile: { enum: RECIPE_RIG_PROFILES },
      animations: {
        type: 'array',
        uniqueItems: true,
        maxItems: RECIPE_RIG_ANIMATIONS.length,
        items: { enum: RECIPE_RIG_ANIMATIONS },
      },
      seamlessHorizontal: { type: 'boolean' },
    },
    required: ['id', 'kind'],
    // Keep the structured-output grammar aligned with parseSceneRecipe.
    // Without this, an LLM can emit a syntactically valid asset such as
    // { id: 'ridge_background', kind: 'image' } that cannot be resolved.
    anyOf: [
      { required: ['source'] },
      { required: ['prompt'] },
      { required: ['imageAssets'], properties: { kind: { const: 'model3d' } } },
    ],
    additionalProperties: false,
  },
} as const

export function resolvedFile(files: Readonly<Record<string, string>>, id: string) {
  return Object.hasOwn(files, id) ? files[id] : undefined
}

export function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export function boundedNumber(value: unknown, fallback: number, minimum: number, maximum: number): number {
  const parsed = typeof value === 'number' && Number.isFinite(value) ? value : fallback
  return Math.max(minimum, Math.min(maximum, parsed))
}

function parseViews(raw: unknown, id: string, kind: RecipeAssetKind): ImageAssets | undefined {
  if (raw === undefined) return undefined
  if (kind !== 'model3d' || !raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`Asset ${id} needs a model3d imageAssets object.`)
  }
  const views = Object.entries(raw)
  if (!asString((raw as Record<string, unknown>).front) || views.some(([view, key]) => !VIEWS.includes(view as View) || !asString(key))) {
    throw new Error(`Asset ${id} needs a front image id and optional left, right and back ids.`)
  }
  return Object.fromEntries(views.map(([view, key]) => [view, asString(key)])) as ImageAssets
}

function hunyuanPreset(asset: SceneRecipeAsset, explicit?: typeof localModels.hunyuan[number]): Preset {
  const { id, imageAssets } = asset
  const preset = (asset.preset || explicit?.default_preset || 'balanced') as Preset
  const defaults = localModels.presets[preset]
  const model = explicit ?? localModels.hunyuan.find(row => row.id === defaults.model_id)
  if (!model) throw new Error(`Asset ${id} has an unknown local model.`)
  if (model.multiview && !imageAssets) throw new Error(`Asset ${id} requires a front image.`)
  if (imageAssets && Object.keys(imageAssets).length > 1 && !model.multiview) {
    throw new Error(`Asset ${id} needs a multi-view model for more than one image.`)
  }
  if (defaults.texture_mode === 'pbr' && model.engine !== 'v21') {
    throw new Error(`Asset ${id} needs Hunyuan3D 2.1 for the quality preset.`)
  }
  return preset
}

/** Use the same defaults and input restrictions as the local worker catalog. */
export function meshSettings(asset: SceneRecipeAsset) {
  const { id, model_id, imageAssets } = asset
  const native = localModels.external.find(row => row.id === model_id)
  if (native) {
    if (!imageAssets || Object.keys(imageAssets).length !== 1 || asset.prompt || asset.preset) {
      throw new Error(`Asset ${id} requires one front image for ${native.label}. Omit prompt and preset.`)
    }
    return { provider: 'local', model_id }
  }
  const explicit = localModels.hunyuan.find(row => row.id === model_id)
  if (imageAssets && model_id && !explicit) throw new Error(`Asset ${id} needs a supported local model for its images.`)
  const preset = hunyuanPreset(asset, explicit)
  return {
    ...(imageAssets || explicit ? { provider: 'local' } : {}),
    model_id, preset, prompt: asset.prompt, remove_background: true,
  }
}

function validateMeshInputs(asset: SceneRecipeAsset, byId: ReadonlyMap<string, SceneRecipeAsset>) {
  for (const reference of Object.values(asset.imageAssets ?? {})) {
    if (byId.get(reference)?.kind !== 'image') {
      throw new Error(`Asset ${asset.id} needs an image asset for “${reference}”.`)
    }
  }
  if (asset.kind === 'model3d' && !asset.source) meshSettings(asset)
}

export function assertSeparateTrackIds(assets: SceneRecipeAsset[], audio?: { id: string }[]) {
  const ids = new Set(assets.map(asset => asset.id))
  for (const track of audio ?? []) {
    if (!track.id || ids.has(track.id)) throw new Error('Recipe asset and audio ids must be unique.')
    ids.add(track.id)
  }
}

export function optionalText(value: unknown): string | undefined {
  return asString(value) || undefined
}

function parseRigSettings(id: string, asset: Record<string, unknown>) {
  const rigProfile = asString(asset.rig_profile) as RecipeRigProfile
  if (rigProfile && !RECIPE_RIG_PROFILES.includes(rigProfile)) throw new Error(`Asset ${id} has an unknown rig profile.`)
  const animations = Array.isArray(asset.animations)
    ? [...new Set(asset.animations.map(entry => asString(entry)).filter(Boolean) as RecipeRigAnimation[])]
    : []
  const invalidAnimation = animations.find(animation => !RECIPE_RIG_ANIMATIONS.includes(animation))
  if (invalidAnimation) throw new Error(`Asset ${id} has an unknown rig animation: ${invalidAnimation}`)
  if (rigProfile) {
    const incompatible = animations.find(animation => !supportsRigAnimation(rigProfile, animation))
    if (incompatible) throw new Error(`Animation "${incompatible}" is not available for rig profile ${rigProfile}.`)
  }
  return {
    rig_profile: rigProfile || undefined,
    animations: animations.length ? animations : undefined,
  }
}

function parseAsset(item: unknown, index: number): SceneRecipeAsset {
  if (!item || typeof item !== 'object') throw new Error(`Asset ${index} is invalid.`)
  const asset = item as Record<string, unknown>
  const id = asString(asset.id)
  const kind = asString(asset.kind) as RecipeAssetKind
  if (!id) throw new Error(`Asset ${index} needs an id.`)
  if (!ASSET_KINDS.includes(kind)) {
    throw new Error(`Asset ${id} kind must be image, video or model3d.`)
  }
  const prompt = optionalText(asset.prompt)
  const source = optionalText(asset.source)
  const imageAssets = parseViews(asset.imageAssets, id, kind)
  if (!prompt && !source && !imageAssets) throw new Error(`Asset ${id} needs a prompt or an existing source.`)
  const preset = optionalText(asset.preset)
  if (preset && !Object.hasOwn(localModels.presets, preset)) {
    throw new Error(`Asset ${id} has an unknown Hunyuan preset.`)
  }
  return {
    id,
    kind,
    prompt, source,
    ...(imageAssets ? { imageAssets } : {}),
    // Only a model can carry an identity across shots.
    identity: kind === 'model3d' ? optionalText(asset.identity) : undefined,
    preset,
    model: optionalText(asset.model),
    model_id: optionalText(asset.model_id),
    ...parseRigSettings(id, asset),
    seamlessHorizontal: asset.seamlessHorizontal === true ? true : undefined,
  }
}

export function parseRecipeAssets(raw: unknown): SceneRecipeAsset[] {
  if (!Array.isArray(raw)) throw new Error('Recipe assets must be an array.')
  const assets = raw.map(parseAsset)
  const assetIds = assets.map(asset => asset.id)
  if (new Set(assetIds).size !== assetIds.length) throw new Error('Recipe asset ids must be unique.')
  const identities = assets.map(asset => asset.identity).filter((identity): identity is string => Boolean(identity))
  if (new Set(identities).size !== identities.length) throw new Error('Use one model3d asset per identity and reuse its asset id across shots.')
  const byId = new Map(assets.map(asset => [asset.id, asset]))
  for (const asset of assets) validateMeshInputs(asset, byId)
  return assets
}
