import { useEffect } from 'react'
import { create } from 'zustand'
import * as api from '../../api/client'
import i18n from '../../i18n'
import { generateDirectorArtwork, type ComicArtworkOverride } from './generateArtwork'
import { comicId } from './model'

/** A re-roll in progress or just finished, kept outside the dialog so leaving Comics cannot start a second one. */
export interface RegenerationJob {
  busy: boolean
  message: string
  error: string
  /** Picture the panel showed when the re-roll started. */
  before: string | null
}

export interface RegenerationRequest {
  target: { pageNumber: number; panelNumber: number }
  override: ComicArtworkOverride
  before: string | null
}

/** What survives a reload. */
interface Remembered extends RegenerationRequest {
  intentId: string
  jobId?: string
}

const IDLE: RegenerationJob = { busy: false, message: '', error: '', before: null }

export const useRegenerationJobs = create<{ jobs: Record<string, RegenerationJob | undefined> }>(() => ({ jobs: {} }))

export const regenerationKey = (workspace: string, projectId: string, panelId: string) =>
  JSON.stringify([workspace, projectId, panelId])

const storageKey = (key: string) => `hocuspocus-comic-regenerate:${key}`

function remembered(key: string): Remembered | null {
  try {
    return JSON.parse(window.localStorage.getItem(storageKey(key)) || 'null') as Remembered | null
  } catch {
    return null
  }
}

function remember(key: string, value: Remembered | null): void {
  try {
    if (value) window.localStorage.setItem(storageKey(key), JSON.stringify(value))
    else window.localStorage.removeItem(storageKey(key))
  } catch {
    // Without storage the job is still held in memory until the page reloads.
  }
}

function publish(key: string, patch: Partial<RegenerationJob>): void {
  useRegenerationJobs.setState(({ jobs }) => ({
    jobs: { ...jobs, [key]: { busy: false, message: '', error: '', before: null, ...jobs[key], ...patch } },
  }))
}

export function discardFinishedRegeneration(key: string): void {
  if (useRegenerationJobs.getState().jobs[key]?.busy) return
  useRegenerationJobs.setState(({ jobs }) => ({ jobs: { ...jobs, [key]: undefined } }))
}

/** An interrupted watch keeps the job: the provider may still be drawing it. */
async function stillRunning(provider: string | undefined, jobId: string): Promise<boolean> {
  try {
    const read: Record<string, (id: string) => Promise<{ status: string }>> = {
      minimax: api.fetchMiniMaxImageJob, maestro: api.fetchJobStatus,
    }
    const job = await read[provider || 'maestro'](jobId)
    return !['completed', 'failed', 'cancelled', 'interrupted'].includes(job.status)
  } catch (error) {
    return !/not found|404/i.test((error as Error).message)
  }
}

async function run(key: string, record: Remembered, draw: typeof generateDirectorArtwork): Promise<void> {
  publish(key, { busy: true, message: i18n.t('comics:regenerate.working'), error: '', before: null })
  let lastMessage = ''
  try {
    const result = await draw({
      target: record.target,
      override: {
        ...record.override,
        intentId: record.intentId,
        resumeJobId: record.jobId,
        onJobSubmitted: jobId => {
          record.jobId = jobId
          remember(key, record)
        },
      },
      onProgress: text => {
        lastMessage = text
        publish(key, { message: text })
      },
    })
    if (result.generated > 0) {
      remember(key, null)
      publish(key, { busy: false, before: record.before, message: i18n.t('comics:regenerate.done') })
      return
    }
    await forgetUnlessRunning(key, record)
    publish(key, {
      busy: false, message: '',
      error: result.cancelled ? i18n.t('comics:regenerate.changed') : lastMessage || i18n.t('comics:regenerate.failed'),
    })
  } catch (failure) {
    await forgetUnlessRunning(key, record)
    publish(key, { busy: false, message: '', error: failure instanceof Error ? failure.message : String(failure) })
  }
}

async function forgetUnlessRunning(key: string, record: Remembered): Promise<void> {
  if (record.jobId && await stillRunning(record.override.provider, record.jobId)) return
  // No job id: a lost start response. The same settings reuse the same intent, so keep it.
  if (record.jobId) remember(key, null)
}

export function startRegeneration(
  key: string, request: RegenerationRequest, draw: typeof generateDirectorArtwork = generateDirectorArtwork,
): Promise<void> {
  if (useRegenerationJobs.getState().jobs[key]?.busy) return Promise.resolve()
  const earlier = remembered(key)
  const same = earlier && JSON.stringify(earlier.override) === JSON.stringify(request.override)
  // A job already known is watched, never resubmitted with other settings on top of it.
  const record: Remembered = earlier && same ? earlier : { ...request, intentId: comicId('regenerate') }
  remember(key, record)
  return run(key, record, draw)
}

/** After a reload: watch the job the server already has. Never submits. */
export function resumeRegeneration(key: string, draw: typeof generateDirectorArtwork = generateDirectorArtwork): Promise<void> {
  const record = remembered(key)
  if (!record?.jobId || useRegenerationJobs.getState().jobs[key]?.busy) return Promise.resolve()
  return run(key, record, draw)
}

/** What a dialog shows for its panel: the job it started earlier, or one the server still has after a reload. */
export function useRegeneration(key: string): RegenerationJob {
  const job = useRegenerationJobs(state => state.jobs[key])
  useEffect(() => {
    void resumeRegeneration(key)
    return () => discardFinishedRegeneration(key)
  }, [key])
  return job ?? IDLE
}
