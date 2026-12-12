/** Watch admitted jobs with cancellation, deadlines and a GPU idle check. */
import * as api from '../../api/client'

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
export async function withTimeout<T>(
  start: (signal: AbortSignal) => Promise<T>,
  ms: number,
  label: string,
  signal?: AbortSignal,
): Promise<T> {
  throwIfAborted(signal)
  const watching = new AbortController()
  let timer = 0
  let cancel: () => void
  const stop = new Promise<never>((_, reject) => {
    cancel = () => reject(cancellation())
    signal?.addEventListener('abort', cancel, { once: true })
    timer = window.setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s. Lab may have crashed — restart it and retry.`)), ms)
  })
  try {
    const result = await Promise.race([start(watching.signal), stop])
    throwIfAborted(signal)
    return result
  } finally {
    signal?.removeEventListener('abort', cancel!)
    window.clearTimeout(timer)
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
      const [queue, hunyuan] = await withTimeout(() => Promise.all([
        api.fetchActiveJobs(),
        api.fetchHunyuan3DCapabilities().catch(() => ({ active_jobs: 0 })),
      ]), 8000, 'Checking GPU jobs', signal)
      jobs = queue.jobs
      hunyuanBusy = hunyuan.active_jobs > 0
    } catch (error) {
      throw new Error(error instanceof Error ? error.message : 'Lab is not responding.')
    }
    const busy = jobs.filter(job => ['queued', 'waiting_resource', 'running', 'cancelling'].includes(job.status))
    if (!busy.length && !hunyuanBusy) return
    if (Date.now() - started > 20 * 60 * 1000) {
      throw new Error('Timed out waiting for the GPU to become idle.')
    }
    const elapsed = Math.round((Date.now() - started) / 1000)
    report({ signal, onStatus },
      hunyuanBusy
        ? `Waiting for Hunyuan3D (${elapsed}s)…`
        : `Waiting for ${busy.length} GPU job${busy.length === 1 ? '' : 's'} (${elapsed}s)…`,
    )
    await wait(2000, signal)
  }
}

export async function pollUntil<T extends { status: string; error?: string | null; message?: string; phase?: string }>(
  label: string,
  load: () => Promise<T>,
  isDone: (value: T) => string | null,
  onStatus?: (message: string) => void,
  signal?: AbortSignal,
  timeoutMs = 15 * 60 * 1000,
): Promise<T> {
  const started = Date.now()
  for (;;) {
    throwIfAborted(signal)
    const value = await withTimeout(load, 12000, label, signal)
    report({ signal, onStatus }, `${label}: ${value.message || value.phase || value.status} (${Math.round((Date.now() - started) / 1000)}s)`)
    if (value.status === 'failed' || value.status === 'cancelled') {
      throw new Error(value.error || value.message || `${label} ${value.status}`)
    }
    const done = isDone(value)
    if (done) return value
    if (Date.now() - started > timeoutMs) throw new Error(`${label} timed out.`)
    await wait(2000, signal)
  }
}
