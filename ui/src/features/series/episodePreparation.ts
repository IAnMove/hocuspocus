import type { EpisodePreparation, EpisodeTarget, PreparedShot } from '../../api/seriesPreparation'
import { prepareSeriesEpisode, stageSeriesEpisode } from '../../api/seriesPreparation'
import { saveSeriesProject } from '../../api/series'
import type { SeriesState } from './store'
import type { SeriesProject } from './types'

export type CheckedEpisode = { snapshot: SeriesProject; report: EpisodePreparation }
export type UndoStaging = { applied: SeriesProject; previous: SeriesProject; shotIds: string[] }
export type RenderScope = 'ready' | 'changed' | 'all' | `shot/${string}`
export class PreparationChanged extends Error {}

export function renderSelection(report: EpisodePreparation, scope: RenderScope) {
  if (scope === 'ready') return report.readyShotIds
  if (scope === 'changed') return report.changedShotIds
  if (scope === 'all') return report.renderableShotIds
  return report.renderableShotIds.filter(id => id === scope.slice(5))
}

export function initialChoices(shots: PreparedShot[], all = false) {
  return Object.fromEntries(shots.flatMap(row => row.choices?.length && (all || row.method === 'animation_3d')
    ? [[row.id, row.choices[0].id]] : [])) as Record<string, string>
}

export function createEpisodePreparation(get: () => SeriesState) {
  function assertCurrentEpisode(target: EpisodeTarget, snapshot?: SeriesProject) {
    const state = get()
    const current = state.library.seriesById[target.seriesId]
    if (state.workspace !== target.workspace || state.activeSeriesId !== target.seriesId
      || state.activeEpisodeId !== target.episodeId || !current?.episodesById[target.episodeId]
      || state.dirty || state.saving || (snapshot && current !== snapshot)) throw new PreparationChanged()
    return current
  }

  async function inspectEpisode(target: EpisodeTarget, locale: string, language?: string, signal?: AbortSignal): Promise<CheckedEpisode> {
    const state = get()
    if (state.workspace !== target.workspace || state.activeSeriesId !== target.seriesId || state.activeEpisodeId !== target.episodeId) {
      throw new PreparationChanged()
    }
    if (state.dirty) await state.saveNow()
    const snapshot = assertCurrentEpisode(target)
    const report = await prepareSeriesEpisode(target, locale, language, signal)
    assertCurrentEpisode(target, snapshot)
    if (report.revision !== snapshot.revision || report.seriesId !== target.seriesId || report.episodeId !== target.episodeId) {
      throw new PreparationChanged()
    }
    return { snapshot, report }
  }

  function receive(target: EpisodeTarget, snapshot: SeriesProject, saved: SeriesProject) {
    assertCurrentEpisode(target, snapshot)
    get().adoptRemoteSeries(saved, { ...target, snapshot })
    const applied = assertCurrentEpisode(target)
    if (applied.revision !== saved.revision) throw new PreparationChanged()
    return applied
  }

  async function stageEpisode(target: EpisodeTarget, locale: string, checked: CheckedEpisode, choices: Record<string, string>) {
    const previous = assertCurrentEpisode(target, checked.snapshot)
    const saved = await stageSeriesEpisode(target, locale, checked.report.revision, choices)
    return { applied: receive(target, previous, saved.series), previous, shotIds: saved.shotIds }
  }

  /** Undo just this edit, with the same revision check as any save. An intervening edit invalidates the action. */
  async function undoStaging(target: EpisodeTarget, edit: UndoStaging) {
    const current = assertCurrentEpisode(target, edit.applied)
    const before = edit.previous.episodesById[target.episodeId]
    const episode = current.episodesById[target.episodeId]
    const originals = new Map(before.shots.filter(shot => edit.shotIds.includes(shot.id)).map(shot => [shot.id, shot]))
    const shots = episode.shots.map(shot => {
      const original = originals.get(shot.id)
      return original ? { ...shot, productionMethod: original.productionMethod, scene3d: original.scene3d } : shot
    })
    const saved = await saveSeriesProject(target.workspace, {
      ...current, allowedProductionMethods: edit.previous.allowedProductionMethods,
      episodesById: { ...current.episodesById, [episode.id]: { ...episode, shots } },
    }, current.revision)
    return receive(target, current, saved)
  }

  return { assertCurrentEpisode, inspectEpisode, stageEpisode, undoStaging }
}
