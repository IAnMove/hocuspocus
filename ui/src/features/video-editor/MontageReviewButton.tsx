import { useState } from 'react'
import { useUiTranslation } from '../../i18n'
import { MONTAGE_FINDINGS, reviewMontage, type MontageFinding, type MontageReview } from '../../api/montages'

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`

/** Look at the saved montage before exporting it (``montages.review``, the same check an agent runs). */
export function MontageReviewButton({ workspace, file, revision, disabled = false, onError, review = reviewMontage }: {
  workspace: string
  file: string | null
  revision?: number
  disabled?: boolean
  onError: (message: string) => void
  review?: typeof reviewMontage
}) {
  const { t } = useUiTranslation('videoEditor')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ key: string; reply: MontageReview } | null>(null)
  if (!file) return null
  const key = `${workspace}/${file}/${revision ?? ''}`
  const reply = done?.key === key ? done.reply : null
  const label = (finding: MontageFinding) => (MONTAGE_FINDINGS as readonly string[]).includes(finding.code)
    ? t(`review.${finding.code as typeof MONTAGE_FINDINGS[number]}`) : finding.advice
  const run = () => {
    setBusy(true)
    review(workspace, file)
      .then(found => setDone({ key, reply: found }))
      .catch(reason => onError(reason instanceof Error ? reason.message : String(reason)))
      .finally(() => setBusy(false))
  }
  return <div className="relative">
    <button type="button" onClick={run} disabled={disabled || busy} title={t('review.title')}
      className="flex items-center gap-1.5 rounded-lg border border-border bg-bg-secondary px-2.5 py-1.5 text-xs hover:bg-bg-hover disabled:opacity-40">
      {busy ? t('review.working') : t('review.button')}
    </button>
    {reply && <div role="status" className="absolute right-0 top-full z-30 mt-1 max-h-80 w-96 overflow-y-auto rounded-lg border border-border bg-bg-secondary p-3 text-xs shadow-xl">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="font-medium text-text-primary">{reply.findings.length ? t('review.found', { count: reply.findings.length }) : t('review.clean')}</span>
        <button type="button" onClick={() => setDone(null)} className="text-text-muted hover:text-text-primary">{t('review.close')}</button>
      </div>
      <ul className="space-y-2">
        {reply.findings.map((finding, index) => <li key={`${finding.code}-${finding.t}-${index}`} className="text-text-secondary">
          <span className="font-medium text-text-primary">{clock(finding.t)} · {finding.name || finding.clip || finding.cue}</span>: {label(finding)}
        </li>)}
      </ul>
    </div>}
  </div>
}
