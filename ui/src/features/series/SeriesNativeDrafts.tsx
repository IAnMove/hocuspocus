import { useUiTranslation } from '../../i18n'
import { useSeriesNativeBatch } from './nativeBatchState'
import { seriesShotMethod, seriesTakeStage } from './productionMethods'
import type { OpenSeriesReference } from './shotReferences'
import type { SeriesEpisode, SeriesProject } from './types'
import { SeriesLipSyncPreparation } from './SeriesLipSyncPreparation'
import { SeriesServerRender } from './SeriesServerRender'

export function SeriesNativeDrafts({ workspace, series, episode, onOpenReferences }: {
  workspace: string; series: SeriesProject; episode: SeriesEpisode; onOpenReferences?: OpenSeriesReference
}) {
  const { t } = useUiTranslation('seriesLab')
  const job = useSeriesNativeBatch()
  const shots = episode.shots.filter(shot => seriesShotMethod(series, shot) === 'animation_2d')
  const has3D = episode.shots.some(shot => seriesShotMethod(series, shot) === 'animation_3d')
  if (!shots.length && !has3D) return null
  const pending = shots.filter(shot => seriesTakeStage(shot) === 'missing' && !shot.attempts.some(attempt => ['queued', 'running', 'cancelling'].includes(attempt.status)))
  const completed = shots.filter(shot => seriesTakeStage(shot) !== 'missing').length
  const own = job.workspace === workspace && job.seriesId === series.id && job.episodeId === episode.id
  const key = `${workspace}/${series.id}/${episode.id}`
  return <section aria-label={t('preparation.title')} className="space-y-3">
    <SeriesServerRender key={`server-${key}`} workspace={workspace} series={series} episode={episode} onOpenReferences={onOpenReferences} />
    {shots.length > 0 && <section aria-label={t('native.title')} className="space-y-3 rounded-lg border border-border p-3">
      <h3 className="text-sm font-semibold">{t('native.title')}</h3>
      {completed > 0 && <p className="text-xs text-text-secondary">{t('native.completedShots', { count: completed })}</p>}
      <SeriesLipSyncPreparation key={key} workspace={workspace} series={series} episode={episode}
        initialShots={pending} hasCompleted={completed > 0} />
      {own && job.total > 0 && <p role="status" className="text-xs">{t('native.progress', { done: job.completed, total: job.total, order: job.order })}</p>}
      {own && job.error && <p role="alert" className="text-xs text-red-300">{job.error}</p>}
    </section>}
  </section>
}
