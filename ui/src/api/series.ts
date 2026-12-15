import type { SeriesAssemblyActionRequest, SeriesAssemblyDiscardResponse, SeriesAssemblyJob, SeriesAssemblyRecoveryResponse, SeriesAssemblyStartRequest } from '../features/series/assemblyContract'
import { BASE } from './http'

/** A refused Series request: the route's message, plus its HTTP status, code and detail (blockers, waiting shots...). */
export class SeriesRequestError extends Error {
  readonly status: number
  readonly code?: string
  readonly detail?: unknown

  constructor(message: string, status: number, code?: string, detail?: unknown) {
    super(message)
    this.name = 'SeriesRequestError'
    this.status = status
    this.code = code
    this.detail = detail
  }
}

export async function seriesResponse<T>(responsePromise: Response | Promise<Response>, fallback: string): Promise<T> {
  const response = await responsePromise
  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: fallback }))
    const detail = error.detail
    const detailMessage = typeof detail === 'object' && detail
      ? detail.message
      : detail
    const code = typeof detail === 'object' && detail && typeof detail.code === 'string' ? detail.code : undefined
    throw new SeriesRequestError(detailMessage || error.error || fallback, response.status, code, detail)
  }
  return response.json() as Promise<T>
}

export class SeriesEpisodeRevisionError extends Error {
  readonly currentSeriesRevision: number
  readonly currentEpisodeUpdatedAt: string

  constructor(message: string, currentSeriesRevision: number, currentEpisodeUpdatedAt: string) {
    super(message)
    this.name = 'SeriesEpisodeRevisionError'
    this.currentSeriesRevision = currentSeriesRevision
    this.currentEpisodeUpdatedAt = currentEpisodeUpdatedAt
  }
}

export async function fetchSeriesLibrary(workspace: string): Promise<import('../features/series/types').SeriesLibrary> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/library?workspace=${encodeURIComponent(workspace)}`,
  ), 'Could not load Series Lab library')
}

export async function fetchSeriesProject(
  workspace: string,
  seriesId: string,
): Promise<import('../features/series/types').SeriesProject> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/${encodeURIComponent(seriesId)}?workspace=${encodeURIComponent(workspace)}`,
  ), 'Could not load Series Lab project')
}

export async function createSeriesProject(
  workspace: string,
  title = 'Untitled series',
  language?: string,
): Promise<import('../features/series/types').SeriesProject> {
  return seriesResponse(fetch(`${BASE}/api/v1/series`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspace, title, ...(language ? { language } : {}) }),
  }), 'Could not create Series Lab project')
}

export async function saveSeriesProject(
  workspace: string,
  project: import('../features/series/types').SeriesProject,
  baseRevision: number,
): Promise<import('../features/series/types').SeriesProject> {
  return seriesResponse(fetch(`${BASE}/api/v1/series/${encodeURIComponent(project.id)}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspace, series: project, baseRevision }),
  }), 'Could not save Series Lab project')
}

export async function deleteSeriesProject(workspace: string, seriesId: string): Promise<void> {
  await seriesResponse(fetch(
    `${BASE}/api/v1/series/${encodeURIComponent(seriesId)}?workspace=${encodeURIComponent(workspace)}`,
    { method: 'DELETE' },
  ), 'Could not delete Series Lab project')
}

export async function duplicateSeriesProject(
  workspace: string,
  seriesId: string,
): Promise<import('../features/series/types').SeriesProject> {
  return seriesResponse(fetch(`${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/duplicate`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workspace }),
  }), 'Could not duplicate Series Lab project')
}

export async function importStoryAsSeries(
  workspace: string,
  storyId: string,
): Promise<import('../features/series/types').SeriesProject> {
  return seriesResponse(fetch(`${BASE}/api/v1/series/import-story`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspace, storyId }),
  }), 'Could not import Story Lab project')
}

export async function createSeriesEpisode(
  workspace: string,
  seriesId: string,
  seasonId?: string,
  episode?: Partial<Pick<import('../features/series/types').SeriesEpisode,
    'title' | 'premise' | 'logline' | 'targetDurationSeconds' | 'status' | 'outline'>>,
): Promise<import('../features/series/types').SeriesEpisode> {
  return seriesResponse(fetch(`${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/episodes`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspace, seasonId, episode }),
  }), 'Could not create Series episode')
}

export async function fetchSeriesEpisodes(
  workspace: string, seriesId: string,
): Promise<{ episodes: import('../features/series/types').SeriesEpisode[] }> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/episodes?workspace=${encodeURIComponent(workspace)}`,
  ), 'Could not list Series episodes')
}

export async function fetchSeriesEpisode(
  workspace: string, seriesId: string, episodeId: string,
): Promise<import('../features/series/types').SeriesEpisode> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/episodes/${encodeURIComponent(episodeId)}?workspace=${encodeURIComponent(workspace)}`,
  ), 'Could not load Series episode')
}

export async function deleteSeriesEpisode(
  workspace: string, seriesId: string, episodeId: string,
): Promise<void> {
  await seriesResponse(fetch(
    `${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/episodes/${encodeURIComponent(episodeId)}?workspace=${encodeURIComponent(workspace)}`,
    { method: 'DELETE' },
  ), 'Could not delete Series episode')
}

export async function importSeriesAsset(
  workspace: string,
  seriesId: string,
  input: {
    uploadPath: string
    name: string
    ownerType: 'series' | 'character' | 'location' | 'prop' | 'episode' | 'shot'
    ownerId: string
    kind?: import('../features/series/types').SeriesAsset['kind']
    referenceRole?: string
    metadata?: Record<string, unknown>
    asTake?: boolean
  },
): Promise<{
  asset: import('../features/series/types').SeriesAsset
  series: import('../features/series/types').SeriesProject
}> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/assets/import`,
    {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspace, ...input }),
    },
  ), 'Could not import Series reference')
}

export async function refreshSeriesEpisodeReferences(workspace: string, seriesId: string, episodeId: string, baseRevision: number): Promise<import('../features/series/types').SeriesProject> {
  return seriesResponse(fetch(`${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/episodes/${encodeURIComponent(episodeId)}/references/refresh`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workspace, baseRevision }),
  }), 'Could not update episode references')
}

export async function saveSeriesEpisode(
  workspace: string,
  seriesId: string,
  episode: import('../features/series/types').SeriesEpisode,
  concurrency: { baseSeriesRevision?: number; baseEpisodeUpdatedAt?: string },
): Promise<import('../features/series/types').SeriesEpisode> {
  const response = await fetch(
    `${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/episodes/${encodeURIComponent(episode.id)}`,
    {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspace, episode, ...concurrency }),
    },
  )
  if (response.status === 409) {
    const payload = await response.json().catch(() => null)
    const detail = payload?.detail
    throw new SeriesEpisodeRevisionError(
      (typeof detail === 'object' && detail?.message) || 'Episode changed; reload before saving',
      Number(detail?.currentSeriesRevision || 0),
      String(detail?.currentEpisodeUpdatedAt || ''),
    )
  }
  return seriesResponse(response, 'Could not save Series episode')
}

export async function startSeriesPlan(
  workspace: string,
  seriesId: string,
  episodeId: string,
  options: {
    scope: 'outline' | 'script' | 'shots' | 'complete'
    instruction?: string
    writingProvider?: string
    writingModel?: string
    writingBaseUrl?: string
  },
): Promise<import('../features/series/types').SeriesJobStatus> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/episodes/${encodeURIComponent(episodeId)}/plan/start`,
    {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspace, ...options }),
    },
  ), 'Could not start Series episode planning')
}

export async function startSeriesCanonPreparation(
  workspace: string,
  seriesId: string,
  options: {
    instruction?: string
    writingProvider?: string
    writingModel?: string
    writingBaseUrl?: string
    generateImages?: boolean
    bootstrapKnownSeries?: boolean
    autoApply?: boolean
  },
): Promise<import('../features/series/types').SeriesJobStatus> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/canon/prepare/start`,
    {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspace, ...options }),
    },
  ), 'Could not prepare Series canon')
}

export async function fetchSeriesPlanJob(
  jobId: string,
  signal?: AbortSignal,
): Promise<import('../features/series/types').SeriesJobStatus> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/plan/jobs/${encodeURIComponent(jobId)}`,
    signal ? { signal } : undefined,
  ), 'Could not read Series planning job')
}

export async function cancelSeriesPlanJob(jobId: string): Promise<import('../features/series/types').SeriesJobStatus> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/plan/jobs/${encodeURIComponent(jobId)}/cancel`, { method: 'POST' },
  ), 'Could not cancel Series planning job')
}

export async function resumeSeriesPlanJob(jobId: string): Promise<import('../features/series/types').SeriesJobStatus> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/plan/jobs/${encodeURIComponent(jobId)}/resume`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    },
  ), 'Could not resume Series planning job')
}

export async function applySeriesPlanJob(
  jobId: string,
  episodeResult?: import('../features/series/types').SeriesEpisode,
): Promise<import('../features/series/types').SeriesEpisode> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/plan/jobs/${encodeURIComponent(jobId)}/apply`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(episodeResult ? { episodeResult } : {}),
    },
  ), 'Could not apply Series planning proposal')
}

export async function applySeriesCanonPlanJob(jobId: string): Promise<import('../features/series/types').SeriesProject> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/plan/jobs/${encodeURIComponent(jobId)}/apply-canon`, { method: 'POST' },
  ), 'Could not apply Series canon proposal')
}

export async function approveSeriesCanon(
  workspace: string, seriesId: string, baseRevision: number,
): Promise<import('../features/series/types').SeriesProject> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/canon/approve`,
    {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspace, baseRevision }),
    },
  ), 'Could not approve Series canon')
}

export async function fetchSeriesPlanRecovery(workspace: string): Promise<{ jobs: import('../features/series/types').SeriesJobStatus[] }> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/plan/recovery?workspace=${encodeURIComponent(workspace)}`,
  ), 'Could not read Series planning recovery')
}

export async function discardSeriesPlanJob(jobId: string): Promise<void> {
  await seriesResponse(fetch(
    `${BASE}/api/v1/series/plan/jobs/${encodeURIComponent(jobId)}`, { method: 'DELETE' },
  ), 'Could not discard Series planning job')
}

export async function routeSeriesReferences(
  workspace: string,
  seriesId: string,
  episodeId: string,
  shotId?: string,
): Promise<{ shotId?: string; manifest?: import('../features/series/types').SeriesReferenceManifest; manifests?: Record<string, import('../features/series/types').SeriesReferenceManifest> }> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/episodes/${encodeURIComponent(episodeId)}/references/route`,
    {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspace, shotId }),
    },
  ), 'Could not route Series references')
}

export async function previewSeriesShotDuration(
  workspace: string,
  seriesId: string,
  shot: import('../features/series/types').SeriesShot,
  signal?: AbortSignal,
): Promise<import('../features/series/types').SeriesShot> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/shots/duration/preview`,
    {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
      body: JSON.stringify({ workspace, shot }),
    },
  ), 'Could not calculate Series dialogue duration')
}

export async function startSeriesRender(
  workspace: string,
  seriesId: string,
  episodeId: string,
  options: {
    mode: 'selected' | 'failed' | 'missing' | 'all'
    shotIds?: string[]
    seed?: number
    settings?: Record<string, unknown>
  },
): Promise<import('../features/series/types').SeriesJobStatus> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/episodes/${encodeURIComponent(episodeId)}/render/start`,
    {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspace, ...options }),
    },
  ), 'Could not start Series render')
}

export async function fetchSeriesRenderJob(jobId: string): Promise<import('../features/series/types').SeriesJobStatus> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/render/jobs/${encodeURIComponent(jobId)}`,
  ), 'Could not read Series render job')
}

export async function cancelSeriesRenderJob(jobId: string): Promise<import('../features/series/types').SeriesJobStatus> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/render/jobs/${encodeURIComponent(jobId)}/cancel`, { method: 'POST' },
  ), 'Could not cancel Series render job')
}

export async function resumeSeriesRenderJob(jobId: string): Promise<import('../features/series/types').SeriesJobStatus> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/render/jobs/${encodeURIComponent(jobId)}/resume`, { method: 'POST' },
  ), 'Could not resume Series render job')
}

export async function fetchSeriesRenderRecovery(workspace: string): Promise<{ jobs: import('../features/series/types').SeriesJobStatus[] }> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/render/recovery?workspace=${encodeURIComponent(workspace)}`,
  ), 'Could not read Series render recovery')
}

export async function discardSeriesRenderJob(jobId: string): Promise<void> {
  await seriesResponse(fetch(
    `${BASE}/api/v1/series/render/jobs/${encodeURIComponent(jobId)}`, { method: 'DELETE' },
  ), 'Could not discard Series render job')
}

export async function approveSeriesAttempt(
  workspace: string, seriesId: string, episodeId: string, shotId: string, attemptId: string,
): Promise<import('../features/series/types').SeriesShot> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/episodes/${encodeURIComponent(episodeId)}/shots/${encodeURIComponent(shotId)}/attempts/${encodeURIComponent(attemptId)}/approve`,
    {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workspace }),
    },
  ), 'Could not approve Series shot attempt')
}

/** Headers of a take decision: the Wizard declares itself, so the take records ``approvedBy: wizard``. */
function reviewHeaders(by?: 'wizard'): Record<string, string> {
  return { 'Content-Type': 'application/json', ...(by === 'wizard' ? { 'X-Hocus-UI-Surface': 'wizard' } : {}) }
}

export async function approveSeriesAttemptsBulk(
  workspace: string,
  seriesId: string,
  episodeId: string,
  selections: Array<{ shotId: string; attemptId: string }>,
  by?: 'wizard',
): Promise<{ seriesId: string; episodeId: string; revision: number; episode: import('../features/series/types').SeriesEpisode }> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/episodes/${encodeURIComponent(episodeId)}/attempts/approve-bulk`,
    {
      method: 'POST', headers: reviewHeaders(by),
      body: JSON.stringify({ workspace, selections }),
    },
  ), 'Could not approve Series shot attempts')
}

export async function startSeriesEpisodeAssembly(
  workspace: string, seriesId: string, episodeId: string, options: { language?: string; burnSubtitles?: boolean; force?: boolean } = {},
): Promise<SeriesAssemblyJob> {
  const payload: SeriesAssemblyStartRequest = { workspace, ...options }
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/episodes/${encodeURIComponent(episodeId)}/assembly/start`,
    {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  ), 'Could not start Series episode assembly')
}

export async function fetchSeriesEpisodeAssembly(
  jobId: string, workspace?: string,
): Promise<SeriesAssemblyJob> {
  const query = workspace ? `?workspace=${encodeURIComponent(workspace)}` : ''
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/assembly/jobs/${encodeURIComponent(jobId)}${query}`,
  ), 'Could not read Series episode assembly')
}

export async function cancelSeriesEpisodeAssembly(
  jobId: string, workspace: string,
): Promise<SeriesAssemblyJob> {
  const payload: SeriesAssemblyActionRequest = { workspace }
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/assembly/jobs/${encodeURIComponent(jobId)}/cancel`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) },
  ), 'Could not cancel Series episode assembly')
}

export async function resumeSeriesEpisodeAssembly(
  jobId: string, workspace: string,
): Promise<SeriesAssemblyJob> {
  const payload: SeriesAssemblyActionRequest = { workspace }
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/assembly/jobs/${encodeURIComponent(jobId)}/resume`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) },
  ), 'Could not resume Series episode assembly')
}

export async function discardSeriesEpisodeAssembly(
  jobId: string, workspace: string,
): Promise<SeriesAssemblyDiscardResponse> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/assembly/jobs/${encodeURIComponent(jobId)}?workspace=${encodeURIComponent(workspace)}`,
    { method: 'DELETE' },
  ), 'Could not discard Series episode assembly')
}

export async function fetchSeriesAssemblyRecovery(workspace: string): Promise<SeriesAssemblyRecoveryResponse> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/assembly/recovery?workspace=${encodeURIComponent(workspace)}`,
  ), 'Could not read Series assembly recovery')
}

export async function rejectSeriesAttempt(
  workspace: string, seriesId: string, episodeId: string, shotId: string, attemptId: string, by?: 'wizard',
): Promise<import('../features/series/types').SeriesShot> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/episodes/${encodeURIComponent(episodeId)}/shots/${encodeURIComponent(shotId)}/attempts/${encodeURIComponent(attemptId)}/reject`,
    {
      method: 'POST', headers: reviewHeaders(by), body: JSON.stringify({ workspace }),
    },
  ), 'Could not reject Series shot attempt')
}

export async function commitSeriesCanon(
  workspace: string,
  seriesId: string,
  episodeId: string,
  baseRevision: number,
  decisions: Record<string, 'pending' | 'accepted' | 'rejected'>,
): Promise<import('../features/series/types').SeriesProject> {
  return seriesResponse(fetch(
    `${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/episodes/${encodeURIComponent(episodeId)}/canon/commit`,
    {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspace, baseRevision, decisions }),
    },
  ), 'Could not commit Series canon')
}

export type SeriesServerRenderItem = {
  shotId: string; stage: 'voices' | 'scene' | 'export' | 'foley' | 'import' | 'done'; status: 'queued' | 'running' | 'done' | 'failed'
  error?: string | null; attemptId?: string; approved?: boolean
  /** In a staged production: a preview to review, the final take, or an approved preview promoted to the final. */
  pass?: 'preview' | 'final' | 'promote'
  /** Why the shot's foley was left out of its take (the take was still made). */
  warning?: string | null
  foley?: { prompt: string; volume: number; file: string; source: string; gain?: number; reused?: boolean }
}
export type SeriesServerRenderJob = {
  jobId: string; seriesId: string; episodeId: string; current: number; total: number; message?: string; activeShotId?: string | null
  status: 'queued' | 'running' | 'cancelling' | 'completed' | 'failed' | 'cancelled' | 'interrupted'; items: SeriesServerRenderItem[]; createdAt?: number
  language?: string
  /** False for a language version's render. */
  original?: boolean
  mode?: import('../features/series/types').SeriesProductionMode
  /** Shots the staged production left for an approval (not failed). */
  waiting?: Array<{ shotId: string; reason: 'plan' | 'preview' }>
}

/** `changed` renders only the shots that need it: out of date, and let through by the episode's staged review. */
export async function startSeriesServerRender(workspace: string, seriesId: string, episodeId: string, approve: boolean,
  language?: string, shotIds?: string[], changed = false, baseRevision?: number): Promise<SeriesServerRenderJob> {
  if (baseRevision !== undefined && !shotIds?.length) throw new Error('Empty render selection')
  return seriesResponse(fetch(`${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/episodes/${encodeURIComponent(episodeId)}/native-render`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspace, approve, ...(language ? { language } : {}), ...(shotIds?.length ? { shotIds } : {}),
      ...(changed ? { changed } : {}), ...(baseRevision === undefined ? {} : { baseRevision }) }),
  }), 'Could not start the server render')
}

function reviewPath(seriesId: string, episodeId: string) {
  return `${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/episodes/${encodeURIComponent(episodeId)}/review`
}

/** The episode's staged review: mode, counts, steps and every shot's statuses and notes. */
export async function fetchSeriesEpisodeReview(workspace: string, seriesId: string, episodeId: string): Promise<Record<string, unknown>> {
  return seriesResponse(fetch(`${reviewPath(seriesId, episodeId)}?workspace=${encodeURIComponent(workspace)}`), 'Could not read the episode review')
}

/** Set the production mode and/or shot approvals and notes; the server validates and owns the stored review. */
export async function saveSeriesEpisodeReview(workspace: string, seriesId: string, episodeId: string,
  change: import('../features/series/types').SeriesReviewChange): Promise<import('../features/series/types').SeriesReviewReply> {
  return seriesResponse(fetch(reviewPath(seriesId, episodeId), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workspace, ...change }),
  }), 'Could not save the review')
}

export async function fetchSeriesServerRender(workspace: string, jobId: string): Promise<SeriesServerRenderJob> {
  return seriesResponse(fetch(`${BASE}/api/v1/series/native-render/jobs/${encodeURIComponent(jobId)}?workspace=${encodeURIComponent(workspace)}`),
    'Could not read the server render')
}

export async function controlSeriesServerRender(workspace: string, jobId: string, action: 'cancel' | 'resume'): Promise<SeriesServerRenderJob> {
  return seriesResponse(fetch(`${BASE}/api/v1/series/native-render/jobs/${encodeURIComponent(jobId)}/${action}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workspace }),
  }), 'Could not update the server render')
}

export async function fetchSeriesServerRenders(workspace: string): Promise<SeriesServerRenderJob[]> {
  const body = await seriesResponse<{ jobs: SeriesServerRenderJob[] }>(
    fetch(`${BASE}/api/v1/series/native-render/recovery?workspace=${encodeURIComponent(workspace)}`), 'Could not list server renders')
  return body.jobs
}

export type SeriesLanguageVersionReply = {
  revision: number; language: string; missingLines: string[]
  version: import('../features/series/types').SeriesLanguageVersion | null
}

function versionPath(seriesId: string, episodeId: string, language: string) {
  return `${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/episodes/${encodeURIComponent(episodeId)}/language-versions/${encodeURIComponent(language)}`
}

/** Write a version's title, lines ({beatId: text}) or cards. Its takes and cuts are kept. */
export async function saveSeriesLanguageVersion(workspace: string, seriesId: string, episodeId: string, language: string,
  version: { title?: string; dialogue?: Record<string, string>; cards?: Record<string, { title: string; body: string }> }): Promise<SeriesLanguageVersionReply> {
  return seriesResponse(fetch(versionPath(seriesId, episodeId, language), {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workspace, version }),
  }), 'Could not save the language version')
}

/** Translate every line and card of the episode with the configured LLM. */
export async function translateSeriesLanguageVersion(workspace: string, seriesId: string, episodeId: string, language: string): Promise<SeriesLanguageVersionReply> {
  return seriesResponse(fetch(`${versionPath(seriesId, episodeId, language)}/translate`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workspace }),
  }), 'Could not translate the episode')
}

export async function deleteSeriesLanguageVersion(workspace: string, seriesId: string, episodeId: string, language: string): Promise<void> {
  await seriesResponse(fetch(versionPath(seriesId, episodeId, language), {
    method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workspace }),
  }), 'Could not remove the language version')
}

export type SeriesLocationPlate = {
  locationId: string; status: 'none' | 'rendering' | 'done' | 'failed'
  intent?: string; seconds?: number; scene?: string; progress?: number; assetId?: string; plateAssetId?: string; error?: string
}

function platePath(seriesId: string, locationId: string) {
  return `${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/locations/${encodeURIComponent(locationId)}/plate3d`
}

/** Render a saved Video 3D scene once, silent and looping, as a location's 2D background. */
export async function startSeriesLocationPlate(workspace: string, seriesId: string, locationId: string, scene: string, seconds: number): Promise<SeriesLocationPlate> {
  return seriesResponse(fetch(platePath(seriesId, locationId), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workspace, scene, seconds }),
  }), 'Could not start the 3D background')
}

/** Follow the export; once ready the server imports it and makes it the location plate. */
export async function fetchSeriesLocationPlate(workspace: string, seriesId: string, locationId: string): Promise<SeriesLocationPlate> {
  return seriesResponse(fetch(`${platePath(seriesId, locationId)}?workspace=${encodeURIComponent(workspace)}`), 'Could not read the 3D background')
}

/** A location plate's perspective (``location.layout2d.stage``, services/series_stage.py): fractions of the plate height from the top. */
export type SeriesStage = { horizon: number; ref: { baseY: number; heightPct: number; heightM: number }; floorTop?: number }
/** `eyeHeightM`: the camera height the numbers imply (about 1.6 is right); `warning` says to re-read them when it is outside 1 to 2.4 m. */
export type SeriesStageSetReply = { locationId: string; stage: SeriesStage | null; affectedShots: string[]; revision?: number; eyeHeightM?: number; warning?: string }
export type SeriesStageCheckReply = {
  locationId: string; plate: { file: string; width: number; height: number }
  grid: { file: string; url: string; step: number; width: number; height: number }
  stage: SeriesStage | null; proposal?: SeriesStage; eyeHeightM?: number; warning?: string
  suggestion: { suggestion: { horizon: number; kind: string; confidence: 'low' | 'medium' | 'high' } | null; note: string }
  how: string
}

function stagePath(seriesId: string, locationId: string, tail = '') {
  return `${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/locations/${encodeURIComponent(locationId)}/stage${tail}`
}

/** Save (or `clear`) a location's stage: 2D wide and two-shots there are then sized by it. The same route as `series.location.stage.set`. */
export async function setSeriesLocationStage(workspace: string, seriesId: string, locationId: string,
  stage: SeriesStage | null): Promise<SeriesStageSetReply> {
  const body = stage ? { workspace, horizon: stage.horizon, ref: stage.ref, ...(stage.floorTop !== undefined ? { floorTop: stage.floorTop } : {}) } : { workspace, clear: true }
  return seriesResponse(fetch(stagePath(seriesId, locationId), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }), 'Could not save the stage')
}

/** Draw the grid over the plate (a workspace file) with an optional proposal; writes nothing to the series. `series.location.stage.check`. */
export async function checkSeriesLocationStage(workspace: string, seriesId: string, locationId: string,
  proposal?: SeriesStage): Promise<SeriesStageCheckReply> {
  const body = { workspace, ...(proposal ? { horizon: proposal.horizon, ref: proposal.ref, ...(proposal.floorTop !== undefined ? { floorTop: proposal.floorTop } : {}) } : {}) }
  return seriesResponse(fetch(stagePath(seriesId, locationId, '/check'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }), 'Could not draw the grid')
}

export type SeriesTemplateCard = { id: string; title: string; description: string; characters: string[]; locations: string[]; pilotShots: number }

/** Series templates: cast, locations, canon and a five-shot 2D pilot. */
export async function fetchSeriesTemplates(language: 'es' | 'en'): Promise<SeriesTemplateCard[]> {
  const reply = await seriesResponse<{ templates?: unknown }>(fetch(`${BASE}/api/v1/series/templates?language=${language}`), 'Could not load series templates')
  // An older server answers this path with something else; no list means no templates, never a broken library.
  return Array.isArray(reply?.templates) ? reply.templates as SeriesTemplateCard[] : []
}

export async function createSeriesFromTemplate(workspace: string, templateId: string, language: 'es' | 'en', title = ''): Promise<import('../features/series/types').SeriesProject> {
  return seriesResponse(fetch(`${BASE}/api/v1/series/templates/${encodeURIComponent(templateId)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workspace, language, ...(title ? { title } : {}) }),
  }), 'Could not create the series from the template')
}
