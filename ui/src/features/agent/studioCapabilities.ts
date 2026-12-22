/**
 * Canonical capability definitions for the Studio family.
 *
 * The visible form mutations intentionally live behind lazy bridges exported
 * by agentActions.ts.  That keeps this registry module free of a runtime
 * agentActions import and, in turn, avoids an initialization cycle when the
 * parent capability registry imports this file as a side effect.
 */
import type { defineCapability, CapabilityDefinition } from './capabilityRegistry'
import { parsePrepareAudioAction } from './audioActionParser'
import type {
  AgentAction,
  AgentAttachStudioReferencesAction,
  AgentConfigureStudioLorasAction,
  AgentDownloadModelAction,
  AgentPrepare3dAction,
  AgentPrepareAudioAction,
  AgentPrepareImageAction,
  AgentPrepareVideoAction,
  AgentQueueSfxPackAction,
  AgentStartGenerationAction,
} from './agentActions'
import type { AspectRatio, ResolutionPreset } from '../../types'
import { compileProviderPrompt, type ProviderPromptOptions } from '../../lib/languageIntent'

const RESOLUTION_PRESETS = new Set<ResolutionPreset>(['auto', '480p', '540p', '720p', '768p', '1080p'])
const ASPECT_RATIOS = new Set<AspectRatio>(['auto', '21:9', '16:9', '9:16', '1:1', '4:3', '3:4'])
const AUDIO_SUB_MODES = new Set<AgentPrepareAudioAction['subMode']>(['speech', 'music', 'sfx'])
const REFERENCE_ROLES = new Set<AgentAttachStudioReferencesAction['role']>([
  'start_frame', 'subject', 'style', 'edit_source', 'edit_mask',
])

function text(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function literalText(value: unknown, maxLength: number): string | undefined {
  return typeof value === 'string' && value.length <= maxLength ? value : undefined
}

function number(
  value: unknown,
  minimum: number,
  maximum: number,
  integer = false,
): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  const bounded = Math.max(minimum, Math.min(maximum, value))
  return integer ? Math.round(bounded) : bounded
}

function stringArray(value: unknown, maxItems: number, maxLength: number): string[] {
  return Array.isArray(value)
    ? value.slice(0, maxItems).flatMap(item => {
      const value = text(item, maxLength)
      return value ? [value] : []
    })
    : []
}

function commonPresentation(anchors: string[]) {
  return { destination: 'studio' as const, anchors, replay: 'atomic' as const }
}

function compilePromptAction<T extends { prompt: string; languageIntent?: import('../../lib/languageIntent').LanguageIntent }>(
  action: T,
  medium: ProviderPromptOptions['medium'],
): T {
  return action.languageIntent
    ? { ...action, prompt: compileProviderPrompt(action.prompt, action.languageIntent, { medium }) }
    : action
}

function videoAction(raw: Record<string, unknown>): AgentPrepareVideoAction | null {
  const prompt = text(raw.prompt, 8_000)
  if (!prompt) return null
  const resolutionPreset = text(raw.resolution_preset, 12) as ResolutionPreset
  const aspectRatio = text(raw.aspect_ratio, 12) as AspectRatio
  const resolution = text(raw.resolution, 20)
  const turbo = raw.turbo === 'on' ? true : raw.turbo === 'off' ? false : undefined
  return {
    type: 'prepare_video',
    prompt,
    modelType: text(raw.model_type, 160) || undefined,
    durationSeconds: number(raw.duration_seconds, 1, 300),
    resolutionPreset: RESOLUTION_PRESETS.has(resolutionPreset) ? resolutionPreset : undefined,
    resolution: /^\d{2,4}x\d{2,4}$/.test(resolution) ? resolution : undefined,
    aspectRatio: ASPECT_RATIOS.has(aspectRatio) ? aspectRatio : undefined,
    negativePrompt: text(raw.negative_prompt, 2_000) || undefined,
    seed: number(raw.seed, -1, 2_147_483_647, true),
    inferenceSteps: number(raw.inference_steps, 1, 100, true),
    guidanceScale: number(raw.guidance_scale, 0, 30),
    outputCount: number(raw.output_count, 1, 8, true),
    audioDirection: text(raw.audio_direction, 1_000) || undefined,
    turbo,
  }
}

function imageAction(raw: Record<string, unknown>): AgentPrepareImageAction | null {
  const prompt = literalText(raw.prompt, 200_000)
  const negativePrompt = literalText(raw.negative_prompt, 200_000)
  if (!prompt?.trim() || (raw.negative_prompt !== undefined && negativePrompt === undefined)) return null
  const resolutionPreset = text(raw.resolution_preset, 12) as ResolutionPreset
  const aspectRatio = text(raw.aspect_ratio, 12) as AspectRatio
  const resolution = text(raw.resolution, 20)
  return {
    type: 'prepare_image',
    prompt,
    modelType: text(raw.model_type, 160) || undefined,
    resolutionPreset: RESOLUTION_PRESETS.has(resolutionPreset) ? resolutionPreset : undefined,
    resolution: /^\d{2,4}x\d{2,4}$/.test(resolution) ? resolution : undefined,
    aspectRatio: ASPECT_RATIOS.has(aspectRatio) ? aspectRatio : undefined,
    negativePrompt,
    seed: number(raw.seed, -1, 2_147_483_647, true),
    inferenceSteps: number(raw.inference_steps, 1, 100, true),
    // The Wizard response schema uses -1 for an unspecified CFG value.
    guidanceScale: typeof raw.guidance_scale === 'number' && raw.guidance_scale >= 0
      ? number(raw.guidance_scale, 0, 30) : undefined,
    outputCount: number(raw.output_count, 1, 8, true),
    outpaintMargins: /^\d{1,3}(?:\s+\d{1,3}){3}$/.test(text(raw.outpaint_margins, 32))
      ? text(raw.outpaint_margins, 32)
      : undefined,
  }
}

function model3dAction(raw: Record<string, unknown>): AgentPrepare3dAction | null {
  const prompt = text(raw.prompt, 8_000)
  if (!prompt) return null
  return {
    type: 'prepare_3d',
    prompt,
    modelType: text(raw.model_type, 160) || undefined,
    preset: text(raw.preset, 40) || undefined,
    seed: number(raw.seed, -1, 2_147_483_647, true),
  }
}

function sfxClips(value: unknown): AgentQueueSfxPackAction['clips'] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 12) return null
  const clips: AgentQueueSfxPackAction['clips'] = []
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null
    const record = item as Record<string, unknown>
    const name = text(record.name, 80)
    const prompt = literalText(record.prompt, 1_500)
    if (!name || !prompt?.trim()) return null
    clips.push({ name, prompt, durationSeconds: number(record.duration_seconds, 1, 20) ?? 1 })
  }
  return clips
}

function sfxAction(raw: Record<string, unknown>): AgentQueueSfxPackAction | null {
  if (raw.confirm !== true) return null
  const clips = sfxClips(raw.sfx_clips)
  if (!clips) return null
  const modelType = text(raw.model_type, 160) || undefined
  if (modelType && !['mmaudio_v2', 'mmaudio_nsfw'].includes(modelType)) return null
  const negativePrompt = raw.negative_prompt === undefined ? undefined : literalText(raw.negative_prompt, 2_000)
  if (raw.negative_prompt !== undefined && negativePrompt === undefined) return null
  return {
    type: 'queue_sfx_pack', style: text(raw.visual_style, 2_000) || text(raw.theme, 1_000),
    clips, modelType, negativePrompt, confirm: true,
  }
}

function referencesAction(raw: Record<string, unknown>): AgentAttachStudioReferencesAction | null {
  const outputNames = stringArray(raw.reference_output_names, 12, 300)
  if (!outputNames.length) return null
  const role = text(raw.reference_role, 30) as AgentAttachStudioReferencesAction['role']
  return {
    type: 'attach_studio_references',
    outputNames,
    role: REFERENCE_ROLES.has(role) ? role : 'subject',
    replaceExisting: raw.replace_existing !== false,
    removeBackground: raw.remove_background === true,
  }
}

function lorasAction(raw: Record<string, unknown>): AgentConfigureStudioLorasAction | null {
  const loras = Array.isArray(raw.loras)
    ? raw.loras.slice(0, 12).flatMap(item => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return []
      const record = item as Record<string, unknown>
      const name = text(record.name, 300)
      return name ? [{ name, weight: number(record.weight, 0, 2) ?? 1 }] : []
    })
    : []
  if (!loras.length && raw.replace_existing !== true) return null
  return {
    type: 'configure_studio_loras',
    loras,
    replaceExisting: raw.replace_existing === true,
  }
}

function validType<T extends AgentAction>(type: T['type'], action: AgentAction): string[] {
  return action.type === type ? [] : [`${type} is invalid`]
}

/**
 * Register the Studio family after the core registry has finished evaluating.
 *
 * The registrar is injected by capabilityRegistry.ts instead of imported as a
 * runtime binding here.  This keeps the module safe in both directions: the
 * registry can import this file without an ESM temporal-dead-zone cycle, and
 * tests can exercise the family with an isolated collector.
 */
export function registerStudioCapabilities(register: typeof defineCapability): void {
  const studioDefinition = <TAction extends AgentAction>(
    definition: CapabilityDefinition<TAction>,
  ): CapabilityDefinition<TAction> => register(definition)

  studioDefinition<AgentPrepareVideoAction>({
  name: 'prepare_video',
  title: 'Prepare Studio video',
  description: 'Open Studio → Video and fill a validated text-to-video form.',
  useWhen: 'The user asks to prepare, show or fill a video generation form.',
  parameters: ['prompt', 'model_type', 'duration_seconds', 'resolution_preset', 'resolution', 'aspect_ratio', 'negative_prompt', 'seed', 'inference_steps', 'guidance_scale', 'output_count', 'audio_direction', 'turbo'],
  inputSchema: { type: 'object', additionalProperties: false, properties: { type: { const: 'prepare_video' }, prompt: { type: 'string', minLength: 1 }, model_type: { type: 'string' }, duration_seconds: { type: 'number' }, resolution_preset: { type: 'string', enum: [...RESOLUTION_PRESETS] }, resolution: { type: 'string' }, aspect_ratio: { type: 'string', enum: [...ASPECT_RATIOS] }, negative_prompt: { type: 'string' }, seed: { type: 'integer' }, inference_steps: { type: 'integer' }, guidance_scale: { type: 'number' }, output_count: { type: 'integer' }, audio_direction: { type: 'string' }, turbo: { type: 'string', enum: ['on', 'off'] } }, required: ['type', 'prompt'] },
  risk: 'edit', confirmation: 'none', progress: 'wizard:progress.fillingStudioVideo',
  resolve: videoAction,
  validate(action) { return action.prompt ? validType('prepare_video', action) : ['prompt is required'] },
  async prepare(action) { return compilePromptAction(action, 'video') },
  async execute(action, context) { return context.adapters.studio.prepareVideo(action) },
  correlate(_action, outcome) { return outcome.target },
  async track(_action, outcome) { return outcome },
  report: { targetKind: 'studio_form', successState: 'prepared' },
  summarize(_action, outcome) { return outcome.message },
  presentation: commonPresentation(['prompt', 'model', 'generate']),
  })

  studioDefinition<AgentPrepareImageAction>({
  name: 'prepare_image',
  title: 'Prepare Studio image',
  description: 'Open Studio → Image and fill a validated text-to-image or unified image-edit form.',
  useWhen: 'The user asks to prepare, show or fill an image generation or image-edit form.',
  parameters: ['prompt', 'model_type', 'resolution_preset', 'resolution', 'aspect_ratio', 'negative_prompt', 'seed', 'inference_steps', 'guidance_scale', 'output_count', 'outpaint_margins'],
  inputSchema: { type: 'object', additionalProperties: false, properties: { type: { const: 'prepare_image' }, prompt: { type: 'string', minLength: 1, maxLength: 200_000 }, model_type: { type: 'string' }, resolution_preset: { type: 'string', enum: [...RESOLUTION_PRESETS] }, resolution: { type: 'string' }, aspect_ratio: { type: 'string', enum: [...ASPECT_RATIOS] }, negative_prompt: { type: 'string', maxLength: 200_000 }, seed: { type: 'integer' }, inference_steps: { type: 'integer' }, guidance_scale: { type: 'number' }, output_count: { type: 'integer' }, outpaint_margins: { type: 'string', maxLength: 32 } }, required: ['type', 'prompt'] },
  risk: 'edit', confirmation: 'none', progress: 'wizard:progress.fillingStudioImage',
  resolve: imageAction,
  validate(action) { return action.prompt ? validType('prepare_image', action) : ['prompt is required'] },
  // Language intent remains on the action/workflow. The visible image form
  // and durable command must contain the authored prompt character-for-character.
  async prepare(action) { return action },
  async execute(action, context) { return context.adapters.studio.prepareImage(action) },
  correlate(_action, outcome) { return outcome.target }, async track(_action, outcome) { return outcome },
  report: { targetKind: 'studio_form', successState: 'prepared' }, summarize(_action, outcome) { return outcome.message },
  presentation: commonPresentation(['prompt', 'model', 'generate']),
  })

  studioDefinition<AgentPrepareAudioAction>({
  name: 'prepare_audio',
  title: 'Prepare Studio audio',
  description: 'Open Studio → Audio and fill Speech, Music or SFX. For ace_music_v1_flash use music, alt_prompt for English sound direction and prompt for tagged lyrics. Set music_instrumental to true to omit prompt. Combined limit 4096 characters.',
  useWhen: 'The user asks to prepare, show or fill a Studio audio form.',
  parameters: ['audio_sub_mode', 'prompt', 'model_type', 'duration_seconds', 'negative_prompt', 'alt_prompt', 'music_description', 'music_instrumental', 'seed', 'inference_steps', 'guidance_scale', 'output_count', 'sfx_text_weight', 'video_guide', 'speech_device'],
  inputSchema: { type: 'object', additionalProperties: false, properties: { type: { const: 'prepare_audio' }, speech_device: { type: 'string', enum: ['cpu', 'gpu'], description: 'Speech with VoxCPM2 only. cpu makes the voice on the processor, slower, while the graphics card is busy or full. Omit to keep the form.' }, audio_sub_mode: { type: 'string', enum: [...AUDIO_SUB_MODES] }, prompt: { type: 'string', maxLength: 200_000 }, model_type: { type: 'string' }, duration_seconds: { type: 'number', minimum: 0, maximum: 1_800 }, negative_prompt: { type: 'string', maxLength: 200_000 }, alt_prompt: { type: 'string', maxLength: 200_000 }, music_description: { type: 'string', maxLength: 200_000 }, music_instrumental: { type: 'boolean' }, seed: { type: 'integer', minimum: -1, maximum: 2_147_483_647 }, inference_steps: { type: 'integer', minimum: 1, maximum: 1_000 }, guidance_scale: { type: 'number', minimum: 0, maximum: 1_000 }, output_count: { type: 'integer', minimum: 1, maximum: 1 }, sfx_text_weight: { type: 'number', minimum: 0, maximum: 5 }, video_guide: { description: 'SFX only. Omit this property to KEEP the currently selected video guide. Set null ONLY when the user explicitly requests REMOVING the guide or text-only SFX. To replace it, provide the exact canonical video reference. Null never means keep.', anyOf: [{ type: 'string', minLength: 1, maxLength: 8_192 }, { type: 'null' }] } }, required: ['type'],
    anyOf: [
      { required: ['prompt'], properties: { prompt: { pattern: '\\S' } } },
      { required: ['audio_sub_mode', 'music_instrumental'], properties: { audio_sub_mode: { const: 'music' }, music_instrumental: { const: true } } },
    ],
  },
  risk: 'edit', confirmation: 'none', progress: 'wizard:progress.fillingStudioAudio',
  resolve: parsePrepareAudioAction,
  validate(action) { return action.prompt ? validType('prepare_audio', action) : ['prompt is required'] },
  async prepare(action) {
    // Authored audio descriptions stay literal for every native submode.
    // Language intent remains workflow metadata.
    return action
  },
  async execute(action, context) { return context.adapters.studio.prepareAudio(action) },
  correlate(_action, outcome) { return outcome.target }, async track(_action, outcome) { return outcome },
  report: { targetKind: 'studio_form', successState: 'prepared' }, summarize(_action, outcome) { return outcome.message },
  presentation: commonPresentation(['audio-mode', 'prompt', 'model', 'generate']),
  })

  studioDefinition<AgentPrepare3dAction>({
  name: 'prepare_3d',
  title: 'Prepare Studio 3D',
  description: 'Open Studio → 3D and fill a validated text-to-mesh form.',
  useWhen: 'The user asks to prepare, show or fill a 3D generation form.',
  parameters: ['prompt', 'model_type', 'preset', 'seed'],
  inputSchema: { type: 'object', additionalProperties: false, properties: { type: { const: 'prepare_3d' }, prompt: { type: 'string', minLength: 1 }, model_type: { type: 'string' }, preset: { type: 'string' }, seed: { type: 'integer' } }, required: ['type', 'prompt'] },
  risk: 'edit', confirmation: 'none', progress: 'wizard:progress.fillingStudio3d',
  resolve: model3dAction,
  validate(action) { return action.prompt ? validType('prepare_3d', action) : ['prompt is required'] },
  async prepare(action) { return compilePromptAction(action, '3d') },
  async execute(action, context) { return context.adapters.studio.prepare3d(action) },
  correlate(_action, outcome) { return outcome.target }, async track(_action, outcome) { return outcome },
  report: { targetKind: 'studio_form', successState: 'prepared' }, summarize(_action, outcome) { return outcome.message },
  presentation: commonPresentation(['prompt', 'model', 'generate']),
  })

  studioDefinition<AgentQueueSfxPackAction>({
  name: 'queue_sfx_pack',
  title: 'Queue a Studio SFX pack',
  description: 'Open Studio → Audio → SFX and submit several one-shot effects.',
  useWhen: 'The user explicitly asks to generate or queue a pack of sound effects.',
  parameters: ['visual_style', 'theme', 'sfx_clips', 'model_type', 'negative_prompt', 'confirm'],
  inputSchema: { type: 'object', additionalProperties: false, properties: { type: { const: 'queue_sfx_pack' }, visual_style: { type: 'string' }, theme: { type: 'string' }, sfx_clips: { type: 'array', minItems: 1, maxItems: 12, items: { type: 'object', additionalProperties: false, properties: { name: { type: 'string', minLength: 1, maxLength: 80 }, prompt: { type: 'string', minLength: 1, maxLength: 1_500 }, duration_seconds: { type: 'number', minimum: 0, maximum: 20 } }, required: ['name', 'prompt', 'duration_seconds'] } }, model_type: { type: 'string' }, negative_prompt: { type: 'string' }, confirm: { const: true } }, required: ['type', 'sfx_clips', 'confirm'] },
  risk: 'compute', confirmation: 'required', progress: 'wizard:progress.queueingSfxPack',
  resolve: sfxAction,
  validate(action) { return action.confirm === true && action.clips.length > 0 ? validType('queue_sfx_pack', action) : ['confirmed SFX clips are required'] },
  async prepare(action) { return action },
  async execute(action, context) { return context.adapters.studio.queueSfxPack(action, context.generationContext) },
  correlate(_action, outcome) { return outcome.target }, async track(_action, outcome) { return outcome },
  report: { targetKind: 'studio_sfx_pack', successState: 'queued' }, summarize(_action, outcome) { return outcome.message },
  presentation: commonPresentation(['audio-mode', 'sfx-pack', 'queue']),
  })

  studioDefinition<AgentStartGenerationAction>({
  name: 'start_generation',
  title: 'Queue the prepared Studio job',
  description: 'Submit the Studio form prepared earlier in the same Wizard turn.',
  useWhen: 'The user asks to generate, start, launch or queue the prepared Studio media.',
  parameters: [],
  inputSchema: { type: 'object', additionalProperties: false, properties: { type: { const: 'start_generation' }, confirm: { const: true } }, required: ['type', 'confirm'] },
  risk: 'compute', confirmation: 'required', progress: 'wizard:progress.sendingStudioGeneration',
  resolve(raw) { return raw.type === 'start_generation' && raw.confirm === true ? { type: 'start_generation', confirm: true } : null },
  validate(action) { return validType('start_generation', action) },
  async prepare(action) { return action },
  async execute(action, context) { return context.adapters.studio.startGeneration(action, context.generationContext) },
  correlate(_action, outcome) { return outcome.target }, async track(_action, outcome) { return outcome },
  report: { targetKind: 'generation_task', successState: 'completed' }, summarize(_action, outcome) { return outcome.message },
  presentation: commonPresentation(['generate', 'queue']),
  })

  studioDefinition<AgentAttachStudioReferencesAction>({
  name: 'attach_studio_references',
  title: 'Attach existing image outputs to Studio',
  description: 'Attach exact image outputs as Studio start-frame, subject, style, edit-source or edit-mask references.',
  useWhen: 'The user asks to use existing generated images as Studio conditioning, including Qwen Image 2.1 local edits.',
  parameters: ['reference_output_names', 'reference_role', 'replace_existing', 'remove_background'],
  inputSchema: { type: 'object', additionalProperties: false, properties: { type: { const: 'attach_studio_references' }, reference_output_names: { type: 'array', minItems: 1 }, reference_role: { type: 'string', enum: [...REFERENCE_ROLES] }, replace_existing: { type: 'boolean' }, remove_background: { type: 'boolean' } }, required: ['type', 'reference_output_names'] },
  risk: 'edit', confirmation: 'none', progress: 'wizard:progress.attachingStudioReferences',
  resolve: referencesAction,
  validate(action) { return action.outputNames.length ? validType('attach_studio_references', action) : ['at least one exact output name is required'] },
  async prepare(action) { return action },
  async execute(action, context) { return context.adapters.studio.attachReferences(action) },
  correlate(_action, outcome) { return outcome.target }, async track(_action, outcome) { return outcome },
  report: { targetKind: 'studio_form', successState: 'completed' }, summarize(_action, outcome) { return outcome.message },
  presentation: commonPresentation(['references', 'prompt']),
  })

  studioDefinition<AgentConfigureStudioLorasAction>({
  name: 'configure_studio_loras',
  title: 'Configure compatible Studio LoRAs',
  description: 'Resolve and activate exact LoRA filenames compatible with the selected Studio model.',
  useWhen: 'The user asks to use, change or clear LoRAs in Studio Image or Video.',
  parameters: ['loras', 'replace_existing'],
  inputSchema: { type: 'object', additionalProperties: false, properties: { type: { const: 'configure_studio_loras' }, loras: { type: 'array' }, replace_existing: { type: 'boolean' } }, required: ['type'] },
  risk: 'edit', confirmation: 'none', progress: 'wizard:progress.configuringStudioLoras',
  resolve: lorasAction,
  validate(action) { return action.loras.length || action.replaceExisting ? validType('configure_studio_loras', action) : ['LoRA selections or replace_existing are required'] },
  async prepare(action) { return action },
  async execute(action, context) { return context.adapters.studio.configureLoras(action) },
  correlate(_action, outcome) { return outcome.target }, async track(_action, outcome) { return outcome },
  report: { targetKind: 'studio_form', successState: 'completed' }, summarize(_action, outcome) { return outcome.message },
  presentation: commonPresentation(['loras', 'model']),
  })

  studioDefinition<AgentDownloadModelAction>({
  name: 'download_model',
  title: 'Download a model from Settings',
  description: 'Download the exact model selected by the user and wait until the local model catalog reports it ready.',
  useWhen: 'The user explicitly chooses a model that is available but not installed, or asks the Wizard to download it.',
  parameters: ['model_type', 'confirm'],
  inputSchema: {
    type: 'object', additionalProperties: false,
    properties: { type: { const: 'download_model' }, model_type: { type: 'string', minLength: 1, maxLength: 160 }, confirm: { const: true } },
    required: ['type', 'model_type', 'confirm'],
  },
  risk: 'compute', confirmation: 'required', progress: 'wizard:progress.downloadingChosenModel',
  resolve(raw) {
    const modelType = text(raw.model_type, 160)
    return raw.confirm === true && modelType ? { type: 'download_model', modelType, confirm: true } : null
  },
  validate(action) { return action.modelType && action.confirm === true ? [] : ['model_type and confirmation are required'] },
  async prepare(action) { return action },
  async execute(action, context) { return context.adapters.studio.downloadModel(action) },
  correlate(_action, outcome) { return outcome.target },
  async track(_action, outcome) { return outcome },
  report: { targetKind: 'model_download', successState: 'completed' },
  summarize(_action, outcome) { return outcome.message },
  presentation: { destination: 'settings', anchors: ['models', 'download'], replay: 'atomic' },
  })
}
