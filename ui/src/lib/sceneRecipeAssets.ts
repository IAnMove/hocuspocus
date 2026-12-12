/** Resolve a frozen recipe in one workspace, saving completed stages for retries. */
import * as api from '../api/client'
import { contentLanguageForUi } from './contentLanguage'
import { useStore } from '../stores/useStore'
import { PREFERRED_SPEECH_MODEL } from './preferredModels'
import { generateImageAsset } from './imageGeneration'
import type { SceneRecipe, SceneRecipeAsset, SceneRecipeAudio } from './sceneRecipe'
import { aspectRatioForScene, h3FramesForDuration, h3ResolutionForScene, recipeAssetDuration, recipeAudioDuration } from './sceneRecipe'
import { assertSceneRecipeGenerationAllowed, effectiveSceneGenerationPolicy } from './sceneGenerationPolicy'
import type { SceneGenerationPolicy } from './sceneGenerationPolicy'
import { meshSettings } from './sceneRecipe/inputs'
import type { RecipeRigHistory } from './sceneRecipe/rigHistory'
import { local3DInput, meshViews, planRecipeAssets } from './sceneRecipe/assetPlan'
import { referenceImageResolution } from './imageResolution'
import { pollUntil, report, throwIfAborted, waitForGpuIdle, withTimeout, type JobObserver } from './sceneRecipe/jobs'

export { waitForGpuIdle } from './sceneRecipe/jobs'

export { RecipeRigHistory } from './sceneRecipe/rigHistory'

type RecipeRunOptions = JobObserver & {
  workspace: string
  policy?: SceneGenerationPolicy
  generateMissing?: boolean
  rigs?: RecipeRigHistory
  onCheckpoint?: (completed: Readonly<Record<string, string>>) => void
}

type RecipeRun = JobObserver & {
  workspace: string
  rigs?: RecipeRigHistory
  checkpoint: (id: string, source: string) => void
  provider: 'minimax' | 'maestro'
  profileModel?: string
  defaultModel?: string
  spokenLanguage: string
}

function snapshotRun(options: RecipeRunOptions): RecipeRun {
  const { workspace, onStatus, signal, onCheckpoint, rigs } = options
  const completed = new Map<string, string>()
  const { productionProfile, selectedModelPerMode, params } = useStore.getState()
  return {
    workspace, onStatus, signal,
    rigs: rigs?.workspace === workspace ? rigs : undefined,
    checkpoint(id, source) {
      throwIfAborted(signal)
      completed.set(id, source)
      onCheckpoint?.(Object.fromEntries(completed))
      throwIfAborted(signal)
    },
    provider: productionProfile.image.provider === 'minimax' ? 'minimax' : 'maestro',
    profileModel: productionProfile.image.model,
    defaultModel: selectedModelPerMode.image || params.model_type,
    spokenLanguage: contentLanguageForUi().spokenLanguage,
  }
}

async function resolveImage(asset: SceneRecipeAsset, recipe: SceneRecipe, run: RecipeRun, meshOnly: boolean): Promise<string> {
  if (asset.source) return asset.source
  report(run, `Generating image plate “${asset.id}”…`)
  const width = meshOnly ? 1024 : recipe.scene.width || 1280
  const height = meshOnly ? 1024 : recipe.scene.height || 720
  const model = run.profileModel || asset.model || run.defaultModel
  if (run.provider === 'maestro' && !model) throw new Error('Select an image model in HocusPocus first')
  const result = await withTimeout(signal => generateImageAsset(run.provider, asset.prompt || asset.id, model, undefined, '', {
    workspace: run.workspace,
    signal,
    cleanModelDefaults: true,
    comicPanel: false,
    resolution: referenceImageResolution(width, height, '720p', model),
    aspectRatio: aspectRatioForScene(width, height),
  }), 8 * 60 * 1000, `Image “${asset.id}”`, run.signal)
  return result.source || result.name
}

async function resolveVideo(asset: SceneRecipeAsset, recipe: SceneRecipe, run: RecipeRun): Promise<string> {
  const { workspace, onStatus, signal } = run
  if (asset.source) return asset.source
  await waitForGpuIdle(onStatus, signal)
  report(run, `Generating H3 plate “${asset.id}”…`)
  const started = await api.submitGeneration({
    prompt: asset.prompt,
    model_type: asset.model || 'minimax_h3_legacy',
    resolution: h3ResolutionForScene(recipe.scene.width || 1280, recipe.scene.height || 720),
    video_length: h3FramesForDuration(recipeAssetDuration(recipe, asset.id)),
    generation_mode: 'video',
    spoken_language: run.spokenLanguage,
    workspace,
  })
  const status = await pollUntil(
    `H3 “${asset.id}”`,
    () => api.fetchJobStatus(started.job_id),
    job => job.status === 'completed' ? (job.output_files?.[0] || 'missing') : null,
    onStatus,
    signal,
  )
  const file = status.output_files?.[0]
  if (!file) throw new Error(`H3 “${asset.id}” completed without a file.`)
  return file
}

async function generateMesh(asset: SceneRecipeAsset, run: RecipeRun, resolved: ReadonlyMap<string, string>) {
  const { workspace, onStatus, signal } = run
  const settings = meshSettings(asset)
  const images = meshViews(asset, resolved, workspace)
  await waitForGpuIdle(onStatus, signal)
  report(run, `Generating 3D mesh “${asset.id}”…`)
  const job = await api.startHunyuan3DJob({
    ...settings, images, operation: 'generate', workspace, output_format: 'glb',
  })
  const finished = await pollUntil(
    `3D mesh “${asset.id}”`,
    () => api.fetchHunyuan3DJob(job.job_id),
    value => value.status === 'completed' ? (value.filename || 'missing') : null,
    onStatus,
    signal,
    20 * 60 * 1000,
  )
  if (!finished.filename) throw new Error('3D job completed without a GLB filename.')
  return finished.filename
}

async function generateRig(asset: SceneRecipeAsset, glb: string, run: RecipeRun) {
  const { workspace, onStatus, signal } = run
  await waitForGpuIdle(onStatus, signal)
  report(run, `Rigging “${asset.id}” as ${asset.rig_profile}…`)
  const rig = await api.startRigJob({
    source: local3DInput(glb, workspace, 'glb'),
    workspace,
    engine: 'procedural',
    rig_profile: asset.rig_profile,
    animations: asset.animations?.length ? asset.animations : undefined,
  })
  const rigged = await pollUntil(
    `Rig “${asset.id}”`,
    () => api.fetchRigJob(rig.job_id),
    value => value.status === 'completed' ? (value.filename || 'missing') : null,
    onStatus,
    signal,
  )
  if (!rigged.filename) throw new Error('Rig completed without a GLB filename.')
  return rigged.filename
}

async function resolveModel(asset: SceneRecipeAsset, run: RecipeRun, resolved: ReadonlyMap<string, string>) {
  const previous = run.rigs?.lookup(asset)
  if (previous?.ready && asset.source) return asset.source
  const mesh = previous?.mesh ?? asset.source ?? await generateMesh(asset, run, resolved)
  if (!asset.rig_profile) return asset.source ?? mesh
  // Keep the new mesh if the rig fails. On an animation edit the previous
  // rigged output remains usable until the replacement succeeds.
  if (!asset.source) run.checkpoint(asset.id, mesh)
  const output = await generateRig(asset, mesh, run)
  run.rigs?.remember(asset, mesh, output)
  return output
}

const RECIPE_AUDIO_DEFAULT_MODELS: Record<SceneRecipeAudio['kind'], string> = {
  speech: PREFERRED_SPEECH_MODEL,
  sfx: 'mmaudio_v2',
  music: 'ace_step_v1_5_xl_sft_lm_4b',
  audio: 'mmaudio_v2',
}

export function recipeAudioGenerationParams(
  track: SceneRecipeAudio,
  duration: number,
  workspace: string,
): Record<string, unknown> {
  const prompt = track.prompt?.trim()
  if (!prompt) throw new Error(`Audio track “${track.id}” needs a prompt or an existing source.`)
  const seconds = Math.max(1, Math.min(60, duration))
  const model = track.model || RECIPE_AUDIO_DEFAULT_MODELS[track.kind]
  const subMode = track.kind === 'audio' ? 'sfx' : track.kind
  const common = {
    model_type: model,
    generation_mode: 'audio',
    prompt,
    duration_seconds: seconds,
    workspace,
    _audio_sub_mode: subMode,
  }
  if (track.kind === 'speech') {
    return { ...common, video_length: 0, image_mode: 0, multi_prompts_gen_type: 2 }
  }
  if (track.kind === 'sfx' || track.kind === 'audio') {
    return {
      ...common,
      MMAudio_prompt: prompt,
      MMAudio_neg_prompt: 'speech, dialogue, singing, music, distortion',
      sfx_mode: true,
      seed: -1,
    }
  }
  return { ...common, _music_description: prompt }
}

async function resolveAudio(track: SceneRecipeAudio, recipe: SceneRecipe, run: RecipeRun): Promise<string> {
  const { workspace, onStatus, signal } = run
  if (track.source) return track.source
  await waitForGpuIdle(onStatus, signal)
  report(run, `Generating ${track.kind} “${track.id}”…`)
  const started = await api.submitGeneration(recipeAudioGenerationParams(track, recipeAudioDuration(recipe, track.id), workspace))
  const status = await pollUntil(
    `${track.kind === 'speech' ? 'Voice' : track.kind === 'sfx' ? 'SFX' : 'Music'} “${track.id}”`,
    () => api.fetchJobStatus(started.job_id),
    job => job.status === 'completed' ? (job.output_files?.find(file => /\.(wav|mp3|m4a|aac|flac|ogg)$/i.test(file)) || job.output_files?.[0] || 'missing') : null,
    onStatus,
    signal,
    20 * 60 * 1000,
  )
  const file = status.output_files?.find(item => /\.(wav|mp3|m4a|aac|flac|ogg)$/i.test(item)) ?? status.output_files?.[0]
  if (!file) throw new Error(`${track.kind} “${track.id}” completed without an audio file.`)
  return file
}

export async function resolveRecipeAssets(
  input: SceneRecipe,
  options: RecipeRunOptions,
): Promise<Record<string, string>> {
  // Freeze the input before the first await/status callback. A caller editing a
  // recipe during resolution must not insert a forbidden job after preflight.
  const recipe = structuredClone(input)
  const policy = effectiveSceneGenerationPolicy(
    recipe.generationPolicy, options.policy,
    options.generateMissing === false ? 'provided_only' : undefined,
  )
  throwIfAborted(options.signal)
  assertSceneRecipeGenerationAllowed(recipe, policy)
  const run = snapshotRun(options)
  const { ordered, meshOnly } = planRecipeAssets(recipe, run.workspace, policy === 'provided_only')
  const resolved = new Map<string, string>()
  run.rigs?.retain(recipe.assets)

  for (const asset of ordered) {
    throwIfAborted(run.signal)
    if (policy === 'provided_only') {
      // Preflight already verified every source. In particular, never re-rig
      // an existing GLB just because it carries rig capability metadata.
      resolved.set(asset.id, asset.source as string)
      continue
    }
    const value = asset.kind === 'image'
      ? await resolveImage(asset, recipe, run, meshOnly.has(asset.id))
      : asset.kind === 'video'
        ? await resolveVideo(asset, recipe, run)
        : await resolveModel(asset, run, resolved)
    resolved.set(asset.id, value)
    if (asset.source !== value) run.checkpoint(asset.id, value)
  }
  for (const track of recipe.audio ?? []) {
    throwIfAborted(run.signal)
    const value = await resolveAudio(track, recipe, run)
    resolved.set(track.id, value)
    if (track.source !== value) run.checkpoint(track.id, value)
  }
  throwIfAborted(run.signal)
  return Object.fromEntries(resolved)
}
