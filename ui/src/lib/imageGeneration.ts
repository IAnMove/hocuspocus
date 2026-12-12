import * as api from '../api/client'
import { getModelMode, useStore, type AppState } from '../stores/useStore'
import { comicId } from '../features/comics/model'
import type { ComicAsset } from '../features/comics/types'
import { generationProvenancePayload, type GenerationSubmissionContext } from '../features/studio/generationProvenance'

export type LocalImageOptions = {
  panelId?: string
  existingJobId?: string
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
  const jobId = validIdentityValue(identity.jobId)
    || validIdentityValue(existing.jobId as string | undefined)
    || validIdentityValue(existing.job_id as string | undefined)
  const taskId = validIdentityValue(identity.taskId)
    || validIdentityValue(existing.taskId as string | undefined)
    || validIdentityValue(existing.task_id as string | undefined)
  const rootTaskId = validIdentityValue(identity.rootTaskId)
    || validIdentityValue(existing.rootTaskId as string | undefined)
    || validIdentityValue(existing.root_task_id as string | undefined)
    || taskId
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

async function prepareLocalImageReferences(
  selected: string,
  maestro: Pick<AppState, 'models' | 'params' | 'modelOptions'>,
  imageParams: Record<string, unknown>,
  references: string[],
  options: LocalImageOptions,
): Promise<Record<string, unknown>> {
  const model = maestro.models.find(item => item.model_type === selected)
  const referenceParams: Record<string, unknown> = {}
  if (references.length && !options.existingJobId) {
    const supportsReferences = Boolean(
      model?.supports_ref_images
      || (selected === maestro.params.model_type && maestro.modelOptions?.image_ref_choices),
    )
    if (!supportsReferences) {
      if (options.strictReference) {
        throw new Error(
          options.referenceMode === 'edit'
            ? 'This HocusPocus model cannot edit a source image. Choose Qwen Image Edit or another reference-capable image editor.'
            : 'This HocusPocus model does not support identity references. Choose a reference-capable local model or MiniMax Image.',
        )
      }
    } else {
      const paths: string[] = []
      for (const source of references) {
        throwIfImageObservationAborted(options.signal)
        if (options.canonicalReferences) paths.push(source)
        else {
          const response = await fetch(source, { signal: options.signal })
          if (!response.ok) throw new Error('The selected identity reference is no longer available')
          const blob = await response.blob()
          throwIfImageObservationAborted(options.signal)
          const uploaded = await api.uploadImage(new File(
            [blob], fileName(decodeURIComponent(source)) || 'story-reference.png',
            { type: blob.type || 'image/png' },
          ))
          paths.push(uploaded.path)
        }
      }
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
    }
  }
  return referenceParams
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
  const selected = modelType || maestro.selectedModelPerMode.image || maestro.params.model_type
  if (!selected) throw new Error('Select an image model in HocusPocus first')
  const model = maestro.models.find(item => item.model_type === selected)
  if (model && getModelMode(model.model_type, model.family) !== 'image') {
    throw new Error(`"${selected}" is a video model. Select a HocusPocus image model or MiniMax`)
  }
  const imageParams = options.cleanModelDefaults
    ? options.existingJobId ? {} : await observeImageRequest(api.fetchDefaults(selected), options.signal)
    : maestro.savedParamsPerMode.image || {}
  const referenceParams = await prepareLocalImageReferences(
    selected, maestro, imageParams, options.references ?? (reference ? [reference] : []), options,
  )
  let identity: ImageTaskIdentity = { jobId: options.existingJobId }
  if (!options.existingJobId) {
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
    identity = {
      jobId: submitted.job_id,
      taskId: submitted.task_id,
      rootTaskId: submitted.root_task_id,
    }
  }
  const jobId = validIdentityValue(identity.jobId)
  if (!jobId) throw new Error('HocusPocus did not return an image job ID')
  if (!options.existingJobId) options.onJobSubmitted?.(jobId)
  throwIfImageObservationAborted(options.signal)
  let consecutivePollFailures = 0
  for (;;) {
    await observeImageRequest(wait(consecutivePollFailures ? Math.min(10000, 1500 * consecutivePollFailures) : 1500), options.signal)
    let status: api.ApiJobStatus
    try {
      status = await observeImageRequest(api.fetchJobStatus(jobId), options.signal)
      throwIfImageObservationAborted(options.signal)
      consecutivePollFailures = 0
      identity = mergeTaskIdentity(identity, {
        jobId: status.job_id,
        taskId: status.task_id,
        rootTaskId: status.root_task_id,
      })
    } catch (error) {
      throwIfImageObservationAborted(options.signal)
      consecutivePollFailures += 1
      options.onPollRetry?.(consecutivePollFailures, (error as Error).message)
      if (consecutivePollFailures >= 20) {
        throw new Error(`Could not reconnect to HocusPocus job ${jobId}; the job ID was preserved`)
      }
      continue
    }
    options.onStatus?.(status)
    throwIfImageObservationAborted(options.signal)
    if (status.status === 'failed' || status.status === 'cancelled') {
      throw new Error(status.error || status.message || 'Local image generation failed')
    }
    if (status.status === 'completed') {
      const path = status.output_files.find(value => /\.(png|jpe?g|webp)$/i.test(value))
      if (!path) throw new Error('Image job completed without an image')
      const name = fileName(path)
      if (workspace === useStore.getState().activeWorkspace) maestro.loadOutputs()
      return localAsset(name, prompt, selected, identity, workspace)
    }
  }
}

/** MiniMax only accepts workspace files, uploads, data URLs or public http(s). Bundled /examples stills are uploaded first. */
export async function persistMiniMaxSubjectReference(
  reference: string | undefined,
  workspace: string,
  signal?: AbortSignal,
): Promise<string | undefined> {
  throwIfImageObservationAborted(signal)
  if (!reference) return undefined
  if (reference.startsWith('/api/v1/file/')) {
    const url = new URL(reference, 'http://reference.invalid')
    const entries = [...url.searchParams.entries()]
    if (url.hash || entries.some(([key, value]) => key !== 'workspace' || value !== workspace) || entries.length > 1) {
      throw new Error('MiniMax identity reference must belong to the requested workspace')
    }
    return url.pathname
  }
  if (reference.startsWith('/api/v1/uploads/') || reference.startsWith('data:image/') || /^https?:\/\//.test(reference)) {
    return reference
  }
  const response = await fetch(reference, { signal })
  if (!response.ok) throw new Error('The selected identity reference is no longer available')
  const blob = await response.blob()
  throwIfImageObservationAborted(signal)
  const uploaded = await api.uploadImage(new File(
    [blob], fileName(decodeURIComponent(reference)) || 'identity.png',
    { type: blob.type || 'image/png' },
  ))
  return uploaded.url || `/api/v1/uploads/${uploaded.filename}`
}

export async function generateImageAsset(
  provider: 'maestro' | 'minimax',
  prompt: string,
  model?: string,
  reference?: string,
  negativePrompt = '',
  options?: LocalImageOptions,
): Promise<ComicAsset> {
  const maestro = useStore.getState()
  if (provider === 'minimax') {
    const signal = options?.signal
    throwIfImageObservationAborted(signal)
    const requestedWorkspace = options?.workspace || maestro.activeWorkspace
    const providerPrompt = compactProviderPrompt(prompt)
    let job: api.MiniMaxImageJob
    if (options?.existingJobId) {
      job = await observeImageRequest(api.fetchMiniMaxImageJob(options.existingJobId), signal)
    } else {
      const subjectReference = await observeImageRequest(persistMiniMaxSubjectReference(reference, requestedWorkspace, signal), signal)
      throwIfImageObservationAborted(signal)
      job = await api.startMiniMaxImageJob({
        prompt: providerPrompt,
        aspect_ratio: options?.aspectRatio || '1:1',
        subject_reference: subjectReference,
        workspace: requestedWorkspace,
      })
      options?.onJobSubmitted?.(job.jobId)
    }
    throwIfImageObservationAborted(signal)
    let identity: ImageTaskIdentity = {
      jobId: job.jobId,
      taskId: job.taskId,
      rootTaskId: job.rootTaskId,
    }
    let pollFailures = 0
    while (!['completed', 'failed', 'cancelled'].includes(job.status)) {
      await observeImageRequest(wait(pollFailures ? Math.min(10000, 1500 * pollFailures) : 1000), signal)
      try {
        throwIfImageObservationAborted(signal)
        job = await observeImageRequest(api.fetchMiniMaxImageJob(job.jobId), signal)
        throwIfImageObservationAborted(signal)
        identity = mergeTaskIdentity(identity, {
          jobId: job.jobId,
          taskId: job.taskId,
          rootTaskId: job.rootTaskId,
        })
        pollFailures = 0
      } catch (error) {
        throwIfImageObservationAborted(signal)
        pollFailures += 1
        options?.onPollRetry?.(pollFailures, (error as Error).message)
        if (pollFailures >= 20) {
          throw new Error(
            `Could not reconnect to MiniMax image job ${job.jobId}; the job ID was preserved`,
          )
        }
      }
    }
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
    if (job.status === 'cancelled') throw new Error('MiniMax image generation was cancelled')
    throw new Error(
      `${job.statusCode ? `HTTP ${job.statusCode}: ` : ''}`
      + (job.error || job.message || 'MiniMax image generation failed'),
    )
  }
  return runLocalImage(maestro, prompt, model, reference, negativePrompt, options)
}
