import { useState } from 'react'
import { ListChecks, RotateCcw } from 'lucide-react'
import { useUiTranslation } from '../../i18n'
import type { SeriesServerRenderJob } from '../../api/series'
import type { EpisodePreparation as Report, PreparationStatus } from '../../api/seriesPreparation'
import type { OpenSeriesReference } from './shotReferences'
import { initialChoices, renderSelection, type RenderScope } from './episodePreparation'
import { PreparedShotRow } from './PreparedShotRow'
import { useEpisodePreparation } from './useEpisodePreparation'
import { primaryButton, secondaryButton, selectClass } from './styles'
import type { SeriesProject } from './types'

type Session = ReturnType<typeof useEpisodePreparation>
type Props = {
  workspace: string; series: SeriesProject; episodeId: string; language?: string
  locked: boolean; started: (job: SeriesServerRenderJob) => void; open?: OpenSeriesReference
}

function RenderSelection({ report, start }: { report: Report; start: (scope: RenderScope, approve: boolean) => void }) {
  const { t } = useUiTranslation('seriesLab')
  const [scope, setScope] = useState<RenderScope>('ready')
  const [approve, setApprove] = useState(false)
  const ids = renderSelection(report, scope)
  const available = new Set(report.renderableShotIds)
  const selected = report.shots.filter(row => ids.includes(row.id))
  const partial = ids.length < report.total
  const replaces = selected.some(row => row.take === 'review' || row.take === 'approved')
  if (!available.size) return <p className="text-xs text-text-secondary">{t('preparation.none')}</p>
  return <div className="space-y-2 border-t border-border pt-3">
    <label className="block text-xs text-text-secondary">{t('preparation.scope')}
      <select className={`${selectClass} mt-1`} value={scope} onChange={event => {
        setScope(event.target.value as RenderScope)
        setApprove(false)
      }}>
        <option value="ready">{t('preparation.onlyReady', { count: report.readyShotIds.length })}</option>
        {report.changedShotIds.length !== report.readyShotIds.length && <option value="changed">
          {t('preparation.onlyChanged', { count: report.changedShotIds.length })}
        </option>}
        {report.renderableShotIds.length !== report.readyShotIds.length && <option value="all">
          {t('preparation.all', { count: available.size })}
        </option>}
        {report.shots.filter(row => available.has(row.id)).map(row => <option key={row.id} value={`shot/${row.id}`}>
          {t('preparation.one', { order: row.order })}
        </option>)}
      </select>
    </label>
    {partial && ids.length > 0 && <p className="text-xs font-medium text-amber-200">{t('preparation.partial', {
      list: selected.map(row => row.order).join(', '), count: ids.length, total: report.total,
    })}</p>}
    {replaces && <p className="text-xs text-amber-200">{t('preparation.retake')}</p>}
    {ids.length > 0 && <div className="flex flex-wrap items-center gap-3">
      <button type="button" className={primaryButton} onClick={() => start(scope, approve)}>
        {partial ? t('preparation.partialStart', { count: ids.length, total: report.total }) : t('serverRender.start')}
      </button>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={approve}
        onChange={event => setApprove(event.target.checked)} />{t('serverRender.approve')}</label>
    </div>}
  </div>
}

function Coverage({ report, session, props }: { report: Report; session: Session; props: Props }) {
  const { t } = useUiTranslation('seriesLab')
  const [choices, setChoices] = useState(() => initialChoices(report.shots))
  const count = Object.keys(choices).length
  function select(id: string, choice?: string) {
    setChoices(current => {
      const next = { ...current }
      if (choice) next[id] = choice
      else delete next[id]
      return next
    })
  }
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" aria-live="polite">
      <strong className="text-emerald-300">{t('preparation.ready', { count: report.readyShotIds.length, total: report.total })}</strong>
      {Object.entries(report.counts).filter(([key]) => key !== 'ready').map(([key, value]) =>
        <span key={key} className={key === 'blocked' ? 'text-amber-200' : 'text-text-secondary'}>{value} · {t(`preparation.status.${key as PreparationStatus}`)}</span>)}
    </div>
    {report.suggested > 0 && <div className="flex flex-wrap items-center gap-2 text-xs">
      <p className="min-w-[12rem] flex-1 text-text-secondary">{t('preparation.suggestions', { count: report.suggested })}</p>
      <button type="button" className={secondaryButton} onClick={() => setChoices(initialChoices(report.shots, true))}>
        {t('preparation.chooseAll')}
      </button>
    </div>}
    <ol className="max-h-[52vh] divide-y divide-border overflow-y-auto rounded-lg border border-border bg-bg-primary">
      {report.shots.map(row => <PreparedShotRow key={row.id} row={row} workspace={props.workspace}
        selected={choices[row.id]} pick={choice => select(row.id, choice)} open={props.open} />)}
    </ol>
    {count > 0 ? <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={primaryButton} onClick={() => void session.apply(choices)}>
        {t('preparation.save', { count })}
      </button>
      <button type="button" className={secondaryButton} onClick={() => setChoices({})}>{t('preparation.clear')}</button>
      <p className="w-full text-[11px] text-text-secondary">{t('preparation.noRender')}</p>
    </div> : <RenderSelection report={report} start={(scope, approve) => void session.start(scope, approve, props.started)} />}
  </div>
}

export function EpisodePreparation(props: Props) {
  const { t } = useUiTranslation('seriesLab')
  const { workspace, series, episodeId, language, locked: disabled } = props
  const session = useEpisodePreparation({ workspace, seriesId: series.id, episodeId }, series, language)
  return <fieldset disabled={disabled || session.working} title={disabled || session.working ? t('preparation.inProgress') : undefined}
    className="min-w-0 space-y-3 disabled:opacity-70">
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className={session.report ? secondaryButton : primaryButton} onClick={() => void session.check()}>
        <ListChecks size={15} />{session.working ? t('preparation.checking') : session.report ? t('preparation.refresh') : t('preparation.title')}
      </button>
      {session.undo && <button type="button" className={secondaryButton} onClick={() => void session.revert()}>
        <RotateCcw size={14} />{t('preparation.undo', { count: session.undo.shotIds.length })}
      </button>}
      <p className="min-w-[12rem] flex-1 text-xs leading-5 text-text-secondary">{t('preparation.hint')}</p>
    </div>
    {session.error && <p role="alert" className="text-xs text-red-300">{session.error}</p>}
    {session.report && <Coverage key={session.report.revision} report={session.report} session={session} props={props} />}
    {disabled && <button type="button" className={secondaryButton} disabled title={t('preparation.inProgress')}>
      {t('serverRender.start')}
    </button>}
  </fieldset>
}
