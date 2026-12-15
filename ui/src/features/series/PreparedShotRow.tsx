import { lazy, Suspense, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import type { PreparedActor, PreparedShot, ShotChoice } from '../../api/seriesPreparation'
import { useUiTranslation } from '../../i18n'
import type { OpenSeriesReference } from './shotReferences'

const Thumb = lazy(() => import('./PreparationThumb'))
const chip = 'rounded-full px-2 py-0.5 text-[11px] font-medium'

function CastLine({ actor, open }: { actor: PreparedActor; open?: OpenSeriesReference }) {
  const { t } = useUiTranslation('seriesLab')
  const name = open && (actor.issues.length || actor.notes.length)
    ? <button type="button" className="text-violet-200 underline underline-offset-2" onClick={() => open('characters', actor.id)}>{actor.name}</button>
    : <span className="text-text-primary">{actor.name}</span>
  return <li className="flex flex-wrap items-baseline gap-x-1.5 text-[11px] leading-5 text-text-secondary">
    {name} <span>{t(`preparation.role.${actor.role}`)}</span>
    {actor.voice && <span className="text-emerald-300">{t('preparation.hasVoice')}</span>}
    {actor.issues.map(issue => <span className="text-amber-200" key={issue}>{t(`preparation.issue.${issue}`, { defaultValue: issue })}</span>)}
    {actor.notes.map(note => <span key={note}>{t(`preparation.issue.${note}`, { defaultValue: note })}</span>)}
  </li>
}

function Alternative({ choice, selected, workspace, pick }: {
  choice: ShotChoice; selected: boolean; workspace: string; pick: () => void
}) {
  const { t } = useUiTranslation('seriesLab')
  const { t: cameraLabel } = useUiTranslation('scene3dEditor')
  const scene = choice.patch.scene3d
  const camera = typeof scene?.roomCamera === 'string' ? scene.roomCamera : undefined
  return <button type="button" aria-pressed={selected} onClick={pick}
    className={`min-w-0 space-y-1 rounded-lg border p-1.5 text-left text-xs transition focus-visible:outline-2 focus-visible:outline-violet-300 ${selected ? 'border-violet-400 bg-violet-500/15' : 'border-border bg-bg-tertiary hover:border-violet-400/60'}`}>
    {scene?.template && !choice.room && <Suspense fallback={<div className="aspect-video animate-pulse rounded bg-bg-primary" />}>
      <Thumb id={scene.template} camera={camera} workspace={workspace} unusedMarks={choice.unusedMarks} />
    </Suspense>}
    <span className="flex items-center justify-between gap-1 px-1 font-medium">
      <span>{choice.title || t('preparation.restoreCard')}</span>{selected && <Check size={14} className="shrink-0 text-violet-200" />}
    </span>
    {camera && <span className="block px-1 text-[11px] text-text-secondary">{cameraLabel(`roomCamera.names.${camera}`, { defaultValue: camera })}</span>}
    {choice.adapted && <span className="block px-1 text-[11px] text-amber-200">{t('preparation.adapted')}</span>}
  </button>
}

const informative = new Set(['card', 'room_pending', 'room_limit', 'no_slots', 'copy', 'composed'])
const tone = { ready: 'bg-emerald-500/10 text-emerald-300', blocked: 'bg-amber-500/10 text-amber-200' }

function ShotStatus({ row }: { row: PreparedShot }) {
  const { t } = useUiTranslation('seriesLab')
  return <>
    <strong className="tabular-nums text-text-primary">{t('preparation.shot', { order: row.order })}</strong>
    <span className="text-text-secondary">{t(`production.methods.${row.method}`)}</span>
    <span className={`${chip} ${row.status in tone ? tone[row.status as keyof typeof tone] : 'bg-bg-tertiary text-text-secondary'}`}>
      {t(`preparation.status.${row.status}`)}
    </span>
    {row.wait && <span className="text-text-secondary">{t(`preparation.wait.${row.wait}`)}</span>}
    {row.changed && row.status === 'approved' && <span className="text-amber-200">{t('preparation.outdated')}</span>}
    {row.reason && informative.has(row.reason) && <span className="text-text-secondary">{t(`preparation.reason.${row.reason}`, { defaultValue: row.reason })}</span>}
  </>
}

export function PreparedShotRow({ row, workspace, selected, pick, open }: {
  row: PreparedShot; workspace: string; selected?: string; pick: (id?: string) => void; open?: OpenSeriesReference
}) {
  const { t } = useUiTranslation('seriesLab')
  const [expanded, setExpanded] = useState(false)
  const choice = row.choices?.find(option => option.id === selected)
  const available = Boolean(row.choices?.length)
  const warn = row.warnings?.includes('place')
  return <li className="space-y-1.5 px-3 py-2.5 text-xs" data-testid={`prepared-shot-${row.id}`}>
    <div className="flex flex-wrap items-center gap-2">
      <ShotStatus row={row} />
      {available && <button type="button" className="ml-auto inline-flex items-center gap-1 rounded px-1 py-1 font-medium text-violet-200 hover:bg-violet-500/10"
        aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {choice ? choice.title || t('preparation.restoreCard') : t('preparation.compare', { count: row.choices?.length })}
        <ChevronDown size={14} className={expanded ? 'rotate-180' : ''} />
      </button>}
    </div>
    {row.issues.map(issue => <p key={issue} className="text-amber-200">{t(`preparation.issue.${issue}`, { defaultValue: issue })}</p>)}
    {row.cast.length > 0 && <ul>{row.cast.map((actor, index) => <CastLine key={`${actor.id}/${index}`} actor={actor} open={open} />)}</ul>}
    {warn && <p className="text-[11px] text-amber-200">{t('preparation.place')}</p>}
    {available && expanded && <div className="space-y-2 py-1">
      <div className="grid gap-2 sm:grid-cols-3">{row.choices?.map(option => <Alternative key={option.id} choice={option}
        selected={selected === option.id} workspace={workspace} pick={() => pick(option.id)} />)}</div>
      <button type="button" aria-pressed={!selected} className="text-[11px] text-text-secondary underline underline-offset-2" onClick={() => pick()}>
        {t('preparation.keep')}
      </button>
    </div>}
  </li>
}
