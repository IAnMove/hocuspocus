import type { SeriesProductionMethod, SeriesProject, SeriesShotScene3D } from '../features/series/types'
import { BASE } from './http'
import { seriesResponse } from './series'

export type EpisodeTarget = { workspace: string; seriesId: string; episodeId: string }
export type ShotChoice = {
  id: string; title?: string; shot?: string; format?: string; adapted?: boolean; room?: boolean; unusedMarks?: string[]
  patch: { id: string; productionMethod: SeriesProductionMethod; scene3d?: SeriesShotScene3D }
}
export type PreparedActor = {
  id: string; name: string; role: 'speaker' | 'listener' | 'voiceover' | 'reference'; kitId?: string | null
  voice?: boolean; pose?: string; issues: string[]; notes: string[]
}
export type PreparationStatus = 'ready' | 'blocked' | 'approved' | 'review' | 'external' | 'approval' | 'busy'
export type PreparedShot = {
  id: string; order: number; method: SeriesProductionMethod; status: PreparationStatus
  changed: boolean; pass: string; wait?: 'plan' | 'preview'; cast: PreparedActor[]
  take: string; issues: string[]; reason?: string; choices?: ShotChoice[]; warnings?: string[]
}
export type EpisodePreparation = {
  seriesId: string; episodeId: string; revision: number; language: string; reviewMode: string
  shots: PreparedShot[]; total: number; counts: Partial<Record<PreparationStatus, number>>
  readyShotIds: string[]; changedShotIds: string[]; renderableShotIds: string[]; suggested: number; partial: boolean
}

function path({ seriesId, episodeId }: EpisodeTarget) {
  return `${BASE}/api/v1/series/${encodeURIComponent(seriesId)}/episodes/${encodeURIComponent(episodeId)}/preparation`
}

export function prepareSeriesEpisode(target: EpisodeTarget, locale: string, language?: string, signal?: AbortSignal) {
  const params = new URLSearchParams({ workspace: target.workspace, locale, mixed: 'true', ...(language ? { language } : {}) })
  return seriesResponse<EpisodePreparation>(fetch(`${path(target)}?${params}`, { signal }), 'Could not check the episode')
}

export function stageSeriesEpisode(target: EpisodeTarget, locale: string, baseRevision: number, choices: Record<string, string>) {
  return seriesResponse<{ series: SeriesProject; revision: number; shotIds: string[] }>(fetch(path(target), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspace: target.workspace, baseRevision, mixed: true, locale, choices, stored: true }),
  }), 'Could not save the selected shots')
}
