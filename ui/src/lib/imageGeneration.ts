/** Submit one Studio or MiniMax image request and observe its original job. */
import i18n from '../i18n'
import * as api from '../api/client'
import { isGenerationJobSettled } from './generationJobState'
import { getModelMode, useStore, type AppState } from '../stores/useStore'
import { comicId } from '../features/comics/model'
import type { ComicAsset } from '../features/comics/types'
import { generationProvenancePayload, type GenerationSubmissionContext } from '../features/studio/generationProvenance'

export type LocalImageOptions = {
  panelId?: string
  existingJobId?: string
  /** MiniMax only: repeating it returns the job already started. */
  intentId?: string
  onJobSubmitted?: (jobId: string) => void
  onStatus?: (status: api.ApiJobStatus) => void
  onPollRetry?: (attempt: number, error: string) => void
  /** Kept for caller compatibility; provider jobs are not resubmitted automatically. */
  onProviderRetry?: (attempt: number, error: string) => void
  strictReference?: boolean
  /** Identity references may influence a new composition; edit references are the source canvas itself. */
  referenceMode?: 'identity' | 'edit'
  /** Freeze an explicit local output canvas instead of inheriting another image model's saved value. */
  resolution?: string
  aspectRatio?: '1:1' | '16:9' | '4:3' | '3:2' | '2:3' | '3:4' | '9:16' | '21:9'
  /** Ordered references; the first image is the source canvas in edit mode. */
  references?: string[]
  /** Resolve canonical local URLs on the server, without duplicating media. */
  canonicalReferences?: boolean
  workspace?: string
  cleanModelDefaults?: boolean
  comicPanel?: boolean
  submissionContext?: GenerationSubmissionContext
  /** Stops observation only. Cancelling server work is an explicit separate action. */
  signal?: AbortSignal
  /** Fixed seed, so several candidates from one prompt differ. Local models only. */
  seed?: number
}

export function observeImageRequest<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise
  return new Promise((resolve, reject) => {
    const aborted = () => reject(new DOMException('Image observation cancelled', 'AbortError'))
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', aborted))
    if (signal.aborted) { aborted(); return }
    signal.addEventListener('abort', aborted, { once: true })
  })
}

export function throwIfImageObservationAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Image observation cancelled', 'AbortError')
}

const wait = (milliseconds: number) =>
  new Promise(resolve => window.setTimeout(resolve, milliseconds))
const fileName = (path: string) => path.split(/[\\/]/).pop() || path
const compactProviderPrompt = (value: string, limit = 1450): string => {
  const normalized = value.replace(/\s+/g, ' ').trim()
  if (normalized.length <= limit) return normalized
  const prefix = normalized.slice(0, limit)
  const lastBoundary = Math.max(prefix.lastIndexOf('. '), prefix.lastIndexOf('; '), prefix.lastIndexOf(' '))
  return `${prefix.slice(0, lastBoundary > limit * 0.65 ? lastBoundary : limit).replace(/[\s,;:-]+$/, '')}.`
}

type ImageTaskIdentity = {
  jobId?: string | null
  taskId?: string | null
  rootTaskId?: string | null
}

const validIdentityValue = (value: string | null | undefined): string | undefined => {
  const normalized = String(value || '').trim()
  return normalized || undefined
}

function mergeTaskIdentity(
  current: ImageTaskIdentity,
  next: ImageTaskIdentity,
): ImageTaskIdentity {
  return {
    jobId: validIdentityValue(next.jobId) || validIdentityValue(current.jobId),
    taskId: validIdentityValue(next.taskId) || validIdentityValue(current.taskId),
    rootTaskId: validIdentityValue(next.rootTaskId) || validIdentityValue(current.rootTaskId),
  }
}

function withTaskIdentity(asset: ComicAsset, identity: ImageTaskIdentity): ComicAsset {
  const existing = asset.metadata || {}
  const ids = mergeTaskIdentity({
    jobId: validIdentityValue(existing.jobId as string) || validIdentityValue(existing.job_id as string),
    taskId: validIdentityValue(existing.taskId as string) || validIdentityValue(existing.task_id as string),
    rootTaskId: validIdentityValue(existing.rootTaskId as string) || validIdentityValue(existing.root_task_id as string),
  }, identity)
  const { jobId, taskId } = ids
  const rootTaskId = ids.rootTaskId || taskId
  if (!jobId && !taskId && !rootTaskId) return asset
  return {
    ...asset,
    metadata: {
      ...existing,
      ...(jobId ? { jobId } : {}),
      ...(taskId ? { taskId } : {}),
      ...(rootTaskId ? { rootTaskId } : {}),
    },
  }
}

function localAsset(
  name: string,
  prompt: string,
  model: string,
  identity: ImageTaskIdentity = {},
  workspace?: string,
): ComicAsset {
  return withTaskIdentity({
    id: comicId('asset'),
    name,
    kind: 'local',
    source: api.getFileUrl(name, workspace),
    prompt,
    provider: 'maestro',
    model,
    createdAt: new Date().toISOString(),
  }, identity)
}

export async function findCompletedLocalImage(
  prompt: string,
  model: string,
  excludedNames: Set<string>,
): Promise<ComicAsset | null> {
  const workspace = useStore.getState().activeWorkspace
  const { outputs } = await api.fetchOutputs(50, 0, { workspace })
  const candidates = outputs.filter(output =>
    output.type === 'image' && !excludedNames.has(output.name))
  for (const output of candidates) {
    try {
      const metadata = await api.fetchOutputMetadata(output.name, workspace)
      if (
        metadata.params?.prompt === prompt &&
        metadata.params?.model_type === model
      ) {
        return localAsset(output.name, prompt, model, {
          jobId: metadata.job_id,
          taskId: metadata.task_id,
          rootTaskId: metadata.root_task_id,
        }, workspace)
      }
    } catch {
      // One unreadable gallery sidecar must not prevent recovery from the rest.
    }
  }
  return null
}

async function resolveImageReferences(references: string[], options: LocalImageOptions): Promise<string[]> {
  const paths: string[] = []
  for (const source of references) {
    throwIfImageObservationAborted(options.signal)
    if (options.canonicalReferences) paths.push(source)
    else {
      const response = await fetch(source, { signal: options.signal })
      if (!response.ok) throw new Error(i18n.t('comics:messages.referenceGone'))
      const blob = await response.blob()
      throwIfImageObservationAborted(options.signal)
      const uploaded = await api.uploadImage(new File(
        [blob], fileName(decodeURIComponent(source)) || 'story-reference.png',
        { type: blob.type || 'image/png' },
      ))
      paths.push(uploaded.path)
    }
  }
  return paths
}

function referenceSettings(
  selected: string,
  imageParams: Record<string, unknown>,
  paths: string[],
  options: LocalImageOptions,
) {
  const referenceParams: Record<string, unknown> = {}
  const currentType = typeof imageParams.video_prompt_type === 'string'
    ? imageParams.video_prompt_type : ''
  referenceParams.image_refs = paths
  if (options.canonicalReferences) referenceParams.canonical_image_refs = true
  // Qwen's KI contract makes the first conditional image the main
  // subject/landscape. Plain I treats it as a supplemental person/object
  // reference and is exactly the wrong semantic for scene style transfer.
  referenceParams.video_prompt_type = options.referenceMode === 'edit'
    ? 'KI'
    : currentType.includes('I') ? currentType : `${currentType}I`
  referenceParams.remove_background_images_ref = 0
  if (
    options.referenceMode === 'edit'
    && (selected.startsWith('qwen_image_edit') || selected.startsWith('qwen_image_21'))
  ) {
    // Do not inherit inpainting/denoise state from whatever image model
    // happened to be selected in Studio. This is a full-canvas Qwen edit.
    referenceParams.model_mode = 0
    referenceParams.denoising_strength = 1
    referenceParams.masking_strength = 1
    referenceParams.sample_solver = 'default'
  }
  if (options.referenceMode === 'edit' && selected === 'flux2_klein_9b') {
    // Flux 2 Klein is a distilled four-step image editor. Freeze its own
    // recipe so this dedicated edit cannot inherit Qwen/Studio settings.
    referenceParams.num_inference_steps = 4
    referenceParams.guidance_scale = 1
    referenceParams.embedded_guidance_scale = 1
    referenceParams.flow_shift = 5
    referenceParams.model_mode = 0
    referenceParams.denoising_strength = 1
    referenceParams.masking_strength = 0.25
    referenceParams.image_prompt_type = ''
  }
  return referenceParams
}

async function prepareLocalImageReferences(
  selected: string,
  maestro: Pick<AppState, 'models' | 'params' | 'modelOptions'>,
  imageParams: Record<string, unknown>,
  references: string[],
  options: LocalImageOptions,
): Promise<Record<string, unknown>> {
  if (!references.length || options.existingJobId) return {}
  const model = maestro.models.find(item => item.model_type === selected)
  const supportsReferences = model?.supports_ref_images
    || (selected === maestro.params.model_type && maestro.modelOptions?.image_ref_choices)
  if (supportsReferences) {
    return referenceSettings(selected, imageParams, await resolveImageReferences(references, options), options)
  }
  if (!options.strictReference) return {}
  throw new Error(
    options.referenceMode === 'edit'
      ? 'This HocusPocus model cannot edit a source image. Choose Qwen Image Edit or another reference-capable image editor.'
      : 'This HocusPocus model does not support identity references. Choose a reference-capable local model or MiniMax Image.',
  )
}

function selectedImageModel(maestro: AppState, modelType?: string): string {
  const selected = modelType || maestro.selectedModelPerMode.image || maestro.params.model_type
  if (!selected) throw new Error(i18n.t('comics:messages.selectModel'))
  const model = maestro.models.find(item => item.model_type === selected)
  if (model && getModelMode(model.model_type, model.family) !== 'image') {
    throw new Error(`"${selected}" is a video model. Select a HocusPocus image model or MiniMax`)
  }
  return selected
}

async function submitLocalImage(
  maestro: AppState, selected: string, workspace: string, prompt: string, negativePrompt: string,
  reference: string | undefined, options: LocalImageOptions,
): Promise<ImageTaskIdentity> {
  const imageParams = options.cleanModelDefaults
    ? await observeImageRequest(api.fetchDefaults(selected), options.signal)
    : maestro.savedParamsPerMode.image || {}
  const referenceParams = await prepareLocalImageReferences(
    selected, maestro, imageParams, options.references ?? (reference ? [reference] : []), options,
  )
  throwIfImageObservationAborted(options.signal)
  const submitted = await api.submitGeneration({
    ...(options.cleanModelDefaults ? {} : maestro.params),
    ...imageParams,
    ...referenceParams,
    ...(options.resolution ? { resolution: options.resolution } : {}),
    ...(options.seed !== undefined ? { seed: options.seed } : {}),
    prompt,
    negative_prompt: negativePrompt,
    model_type: selected,
    image_mode: 1,
    generation_mode: 'image',
    comic_panel: options.comicPanel ?? true,
    comic_panel_id: options.panelId,
    provider: 'maestro',
    repeat_generation: 1,
    workspace,
    ...(options.cleanModelDefaults ? { multi_prompts_gen_type: 2, prompt_enhancer: '', video_length: 1 } : {}),
    ...(options.submissionContext ? { provenance: generationProvenancePayload(options.submissionContext) } : {}),
  })
  return {
    jobId: submitted.job_id,
    taskId: submitted.task_id,
    rootTaskId: submitted.root_task_id,
  }
}

/** Only status reads retry. Never repeat a generation request when its response was lost. */
async function readImageStatus<T>(
  load: () => Promise<T>, delay: number, label: string, options: LocalImageOptions,
): Promise<T> {
  const { signal, onPollRetry } = options
  for (let failures = 0; ; failures++) {
    throwIfImageObservationAborted(signal)
    await observeImageRequest(wait(failures ? Math.min(10000, 1500 * failures) : delay), signal)
    throwIfImageObservationAborted(signal)
    try {
      const job = await observeImageRequest(load(), signal)
      throwIfImageObservationAborted(signal)
      return job
    } catch (error) {
      throwIfImageObservationAborted(signal)
      onPollRetry?.(failures + 1, (error as Error).message)
      if (failures + 1 >= 20) throw new Error(i18n.t('comics:messages.reconnect', { label }))
    }
  }
}

async function watchLocalImage(initial: ImageTaskIdentity, options: LocalImageOptions) {
  const jobId = validIdentityValue(initial.jobId)
  if (!jobId) throw new Error(i18n.t('comics:messages.noJobId'))
  if (!options.existingJobId) options.onJobSubmitted?.(jobId)
  let identity = initial
  for (;;) {
    const status = await readImageStatus(() => api.fetchJobStatus(jobId), 1500, `HocusPocus job ${jobId}`, options)
    identity = mergeTaskIdentity(identity, {
      jobId: status.job_id,
      taskId: status.task_id,
      rootTaskId: status.root_task_id,
    })
    options.onStatus?.(status)
    throwIfImageObservationAborted(options.signal)
    if (isGenerationJobSettled(status.status)) {
      throw new Error(status.error || status.message || 'Local image generation failed')
    }
    if (status.status === 'completed') {
      const path = status.output_files.find(value => /\.(png|jpe?g|webp)$/i.test(value))
      if (!path) throw new Error(i18n.t('comics:messages.noImage'))
      return { name: fileName(path), identity }
    }
  }
}

async function runLocalImage(
  maestro: AppState,
  prompt: string,
  modelType?: string,
  reference?: string,
  negativePrompt = '',
  options: LocalImageOptions = {},
): Promise<ComicAsset> {
  throwIfImageObservationAborted(options.signal)
  const workspace = options.workspace ?? maestro.activeWorkspace
  const selected = selectedImageModel(maestro, modelType)
  const initial = options.existingJobId
    ? { jobId: options.existingJobId }
    : await submitLocalImage(maestro, selected, workspace, prompt, negativePrompt, reference, options)
  const { name, identity } = await watchLocalImage(initial, options)
  if (workspace === useStore.getState().activeWorkspace) maestro.loadOutputs()
  return localAsset(name, prompt, selected, identity, workspace)
}

const uploadedReferenceKey = (intentId: string) => `hocuspocus-minimax-reference:${intentId}`

/** A retry of one intent must send the same reference URL, or the server takes it for another request. */
function uploadedReference(intentId: string | undefined, reference: string): string | undefined {
  if (!intentId) return undefined
  try {
    const stored = JSON.parse(window.localStorage.getItem(uploadedReferenceKey(intentId)) || 'null') as
      { reference: string; url: string } | null
    return stored?.reference === reference ? stored.url : undefined
  } catch {
    return undefined
  }
}

function rememberUploadedReference(intentId: string | undefined, value: { reference: string; url: string } | null): void {
  if (!intentId) return
  try {
    if (value) window.localStorage.setItem(uploadedReferenceKey(intentId), JSON.stringify(value))
    else window.localStorage.removeItem(uploadedReferenceKey(intentId))
  } catch {
    // Without storage a retry uploads the reference again.
  }
}

/** MiniMax only accepts workspace files, uploads, data URLs or public http(s). Bundled /examples stills are uploaded first. */
export async function persistMiniMaxSubjectReference(
  reference: string | undefined,
  workspace: string,
  signal?: AbortSignal,
  intentId?: string,
): Promise<string | undefined> {
  throwIfImageObservationAborted(signal)
  if (!reference) return undefined
  if (reference.startsWith('/api/v1/file/')) {
    const url = new URL(reference, 'http://reference.invalid')
    const entries = [...url.searchParams.entries()]
    if (url.hash || entries.some(([key, value]) => key !== 'workspace' || value !== workspace) || entries.length > 1) {
      throw new Error(i18n.t('comics:messages.referenceWorkspace'))
    }
    return url.pathname
  }
  if (reference.startsWith('/api/v1/uploads/') || reference.startsWith('data:image/') || /^https?:\/\//.test(reference)) {
    return reference
  }
  const earlier = uploadedReference(intentId, reference)
  if (earlier) return earlier
  const response = await fetch(reference, { signal })
  if (!response.ok) throw new Error(i18n.t('comics:messages.referenceGone'))
  const blob = await response.blob()
  throwIfImageObservationAborted(signal)
  const uploaded = await api.uploadImage(new File(
    [blob], fileName(decodeURIComponent(reference)) || 'identity.png',
    { type: blob.type || 'image/png' },
  ))
  const url = uploaded.url || `/api/v1/uploads/${uploaded.filename}`
  rememberUploadedReference(intentId, { reference, url })
  return url
}

function miniMaxResult(job: api.MiniMaxImageJob, identity: ImageTaskIdentity, requestedWorkspace: string): ComicAsset {
  if (job.status === 'completed' && job.result?.asset) {
    const asset = job.result.asset
    // The job owns its output even after a tab/workspace change or recovery.
    // Older API responses omit the workspace on their local file URLs.
    const scopedUrl = (source?: string) => {
      if (!source?.startsWith('/api/v1/file/')) return source
      const url = new URL(source, 'http://reference.invalid')
      url.searchParams.set('workspace', job.workspace || requestedWorkspace)
      return url.pathname + url.search
    }
    return withTaskIdentity({
      ...asset,
      source: scopedUrl(asset.source) || asset.source,
      ...(asset.thumbnail ? { thumbnail: scopedUrl(asset.thumbnail) } : {}),
    }, identity)
  }
  if (job.status === 'cancelled') throw new Error(i18n.t('comics:messages.minimaxCancelled'))
  throw new Error(
    `${job.statusCode ? `HTTP ${job.statusCode}: ` : ''}`
    + (job.error || job.message || 'MiniMax image generation failed'),
  )
}

async function runMiniMaxImage(
  requestedWorkspace: string, prompt: string, reference: string | undefined, options: LocalImageOptions,
): Promise<ComicAsset> {
  const { signal, existingJobId } = options
  throwIfImageObservationAborted(signal)
  let job: api.MiniMaxImageJob
  if (existingJobId) {
    job = await observeImageRequest(api.fetchMiniMaxImageJob(existingJobId), signal)
  } else {
    const subjectReference = await observeImageRequest(persistMiniMaxSubjectReference(reference, requestedWorkspace, signal, options.intentId), signal)
    throwIfImageObservationAborted(signal)
    job = await api.startMiniMaxImageJob({
      prompt: compactProviderPrompt(prompt),
      aspect_ratio: options.aspectRatio || '1:1',
      subject_reference: subjectReference,
      workspace: requestedWorkspace,
      ...(options.intentId ? { intent_id: options.intentId } : {}),
    })
    rememberUploadedReference(options.intentId, null)
    options.onJobSubmitted?.(job.jobId)
  }
  throwIfImageObservationAborted(signal)
  let identity: ImageTaskIdentity = job
  while (!['completed', 'failed', 'cancelled'].includes(job.status)) {
    const id = job.jobId
    job = await readImageStatus(() => api.fetchMiniMaxImageJob(id), 1000, `MiniMax image job ${id}`, options)
    identity = mergeTaskIdentity(identity, job)
  }
  return miniMaxResult(job, identity, requestedWorkspace)
}

export async function generateImageAsset(
  provider: 'maestro' | 'minimax',
  prompt: string,
  model?: string,
  reference?: string,
  negativePrompt = '',
  options: LocalImageOptions = {},
): Promise<ComicAsset> {
  const maestro = useStore.getState()
  if (provider === 'minimax') {
    return runMiniMaxImage(options.workspace || maestro.activeWorkspace, prompt, reference, options)
  }
  return runLocalImage(maestro, prompt, model, reference, negativePrompt, options)
}
