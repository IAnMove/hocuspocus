/** Watch admitted jobs with cancellation, deadlines and a GPU idle check. */
import * as api from '../../api/client'
import i18n from '../../i18n'
import { isGenerationJobActive, isGenerationJobSettled } from '../generationJobState'

export type JobObserver = {
  onStatus?: (message: string) => void
  signal?: AbortSignal
}

const cancellation = () => new Error('Recipe cancelled.')

export function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw cancellation()
}

export function report({ signal, onStatus }: JobObserver, message: string) {
  throwIfAborted(signal)
  onStatus?.(message)
  throwIfAborted(signal)
}

/** A recipe stops watching on cancel or timeout. Already admitted jobs stay in the shared queue. */
export async function watchRecipeStep<T>(
  start: (signal: AbortSignal) => Promise<T>,
  signal?: AbortSignal,
  deadline?: { ms: number; label: string },
): Promise<T> {
  throwIfAborted(signal)
  const watching = new AbortController()
  let timer: number | undefined
  let cancel: () => void
  const stop = new Promise<never>((_, reject) => {
    cancel = () => {
      reject(cancellation())
      watching.abort()
    }
    signal?.addEventListener('abort', cancel, { once: true })
    if (!deadline) return
    const { ms, label } = deadline
    timer = window.setTimeout(() => reject(new Error(
      i18n.t('scene3d:recipe.jobTimeout', { label, seconds: Math.round(ms / 1000) }),
    )), ms)
  })
  try {
    const result = await Promise.race([start(watching.signal), stop])
    throwIfAborted(signal)
    return result
  } finally {
    signal?.removeEventListener('abort', cancel!)
    if (timer !== undefined) window.clearTimeout(timer)
    watching.abort()
  }
}

async function wait(ms: number, signal?: AbortSignal) {
  throwIfAborted(signal)
  await new Promise<void>((resolve, reject) => {
    const cancel = () => {
      window.clearTimeout(timer)
      reject(cancellation())
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', cancel)
      resolve()
    }, ms)
    signal?.addEventListener('abort', cancel, { once: true })
  })
}

export async function waitForGpuIdle(onStatus?: (message: string) => void, signal?: AbortSignal): Promise<void> {
  const started = Date.now()
  for (;;) {
    throwIfAborted(signal)
    let jobs: Awaited<ReturnType<typeof api.fetchActiveJobs>>['jobs'] = []
    let hunyuanBusy = false
    try {
      const [queue, hunyuan] = await watchRecipeStep(() => Promise.all([
        api.fetchActiveJobs(),
        api.fetchHunyuan3DCapabilities().catch(() => ({ active_jobs: 0 })),
      ]), signal, { ms: 8000, label: i18n.t('scene3d:recipe.checkingGpu') })
      jobs = queue.jobs
      hunyuanBusy = hunyuan.active_jobs > 0
    } catch (error) {
      throw new Error(error instanceof Error ? error.message : i18n.t('scene3d:recipe.labUnavailable'))
    }
    const busy = jobs.filter(job => isGenerationJobActive(job.status))
    if (!busy.length && !hunyuanBusy) return
    if (Date.now() - started > 20 * 60 * 1000) {
      throw new Error(i18n.t('scene3d:recipe.gpuTimeout'))
    }
    const elapsed = Math.round((Date.now() - started) / 1000)
    report({ signal, onStatus },
      hunyuanBusy
        ? i18n.t('scene3d:recipe.waitingHunyuan', { seconds: elapsed })
        : i18n.t('scene3d:recipe.waitingGpu', { count: busy.length, seconds: elapsed }),
    )
    await wait(2000, signal)
  }
}

export async function waitForCompletion<T extends { status: string; error?: string | null; message?: string; phase?: string }>(
  label: string,
  load: () => Promise<T>,
  onStatus?: (message: string) => void,
  signal?: AbortSignal,
  timeoutMs = 15 * 60 * 1000,
): Promise<T> {
  const started = Date.now()
  for (;;) {
    throwIfAborted(signal)
    const value = await watchRecipeStep(load, signal, { ms: 12000, label })
    report({ signal, onStatus }, `${label}: ${value.message || value.phase || value.status} (${Math.round((Date.now() - started) / 1000)}s)`)
    if (isGenerationJobSettled(value.status)) {
      throw new Error(value.error || value.message || `${label} ${value.status}`)
    }
    if (value.status === 'completed') return value
    if (Date.now() - started > timeoutMs) throw new Error(i18n.t('scene3d:recipe.jobTimeout', { label, seconds: Math.round(timeoutMs / 1000) }))
    await wait(2000, signal)
  }
}
