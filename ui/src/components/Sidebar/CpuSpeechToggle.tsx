import { useStore } from '../../stores/useStore'
import { useUiTranslation } from '../../i18n'

/** Make this voice on the processor. Only for the voices whose options say they can. */
export function CpuSpeechToggle() {
  const { t } = useUiTranslation('studio')
  const available = useStore(state => state.modelOptions?.supports_cpu_speech)
  const chosen = useStore(state => state.params.speech_device === 'cpu')
  const setParam = useStore(state => state.setParam)
  // A choice left from another voice stays visible, so it can be taken back.
  if (!available && !chosen) return null
  return <div>
    <label className="flex cursor-pointer items-center gap-2 text-xs text-text-secondary">
      <input type="checkbox" aria-label={t('advanced.cpuVoice')} checked={chosen} className="accent-accent-blue"
        onChange={event => setParam('speech_device', event.target.checked ? 'cpu' : undefined)} />
      {t('advanced.cpuVoice')}
    </label>
    <p className="mt-1 text-[10px] text-text-muted">{t('advanced.cpuVoiceHelp')}</p>
  </div>
}
