import { useUiTranslation } from '../../i18n'
import { controlReason } from '../../i18n/controlLabel'

/**
 * Says that a running generation has reported nothing new for a long time and
 * offers to stop it. Stopping is always the person's choice.
 */
export function StalledNotice({ seconds, busy, onStop }: { seconds: number; busy: boolean; onStop: () => void }) {
  const { t } = useUiTranslation('activity')
  return (
    <div role="status" className="my-1 flex items-start gap-2 rounded border border-indicator-warning/40 px-2 py-1 text-[9px] text-indicator-warning">
      <span className="min-w-0 flex-1">{t('stalled.notice', { minutes: Math.floor(seconds / 60) })}</span>
      <button type="button" disabled={busy} title={controlReason(busy, 'disabled.actionInProgress')} onClick={onStop} className="shrink-0 rounded border border-red-400/40 px-1.5 py-0.5 text-red-300 disabled:opacity-50">
        {t('stalled.stop')}
      </button>
    </div>
  )
}
