import { useEffect, useRef, useState } from 'react'
import { useUiTranslation } from '../../i18n'
import { SeriesRequestError, startSeriesServerRender, type SeriesServerRenderJob } from '../../api/series'
import type { EpisodeTarget } from '../../api/seriesPreparation'
import {
  PreparationChanged, renderSelection,
  type CheckedEpisode, type RenderScope, type UndoStaging,
} from './episodePreparation'
import type { SeriesProject } from './types'
import { useSeriesStore } from './store'

function staleReport(reason: unknown) {
  if (reason instanceof PreparationChanged) return true
  if (!(reason instanceof SeriesRequestError) || reason.status !== 409) return false
  // The legacy project PUT returns a plain conflict. A live render or voice job has its own instructions.
  return !reason.code || ['preparation_changed', 'series_conflict', 'up_to_date', 'awaiting_review'].includes(reason.code)
}

export function useEpisodePreparation(target: EpisodeTarget, series: SeriesProject, language?: string) {
  const { t, i18n } = useUiTranslation('seriesLab')
  const locale = i18n.language.startsWith('es') ? 'es' : 'en'
  const { assertCurrentEpisode, inspectEpisode, stageEpisode, undoStaging } = useSeriesStore(state => state.preparation)
  const [checked, setChecked] = useState<CheckedEpisode>()
  const [last, setLast] = useState<UndoStaging>()
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  const valid = checked?.snapshot === series ? checked : undefined
  const undo = last?.applied === series ? last : undefined

  async function run(task: (signal: AbortSignal) => Promise<void>) {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setWorking(true)
    setError('')
    try {
      await task(controller.signal)
    } catch (reason) {
      if (controller.signal.aborted) return
      const stale = staleReport(reason)
      if (stale) { setChecked(undefined); setLast(undefined) }
      setError(stale ? t('preparation.stale') : (reason as Error).message)
    } finally {
      active.current = null
      setWorking(false)
    }
  }

  async function refresh(signal: AbortSignal) {
    const next = await inspectEpisode(target, locale, language, signal)
    if (!signal.aborted) setChecked(next)
  }

  const check = () => run(refresh)
  const apply = (choices: Record<string, string>) => run(async signal => {
    if (!valid || !Object.keys(choices).length) throw new PreparationChanged()
    const applied = await stageEpisode(target, locale, valid, choices)
    setLast(applied)
    await refresh(signal)
  })
  const revert = () => run(async signal => {
    if (!undo) throw new PreparationChanged()
    await undoStaging(target, undo)
    setLast(undefined)
    await refresh(signal)
  })
  const start = (scope: RenderScope, approve: boolean, started: (job: SeriesServerRenderJob) => void) => run(async () => {
    if (!valid) throw new PreparationChanged()
    assertCurrentEpisode(target, valid.snapshot)
    const ids = renderSelection(valid.report, scope)
    const job = await startSeriesServerRender(target.workspace, target.seriesId, target.episodeId, approve, language, ids,
      scope === 'ready' || scope === 'changed', valid.report.revision)
    setChecked(undefined)
    setLast(undefined)
    started(job)
  })
  return { check, apply, revert, start, working, error, report: valid?.report, undo }
}
