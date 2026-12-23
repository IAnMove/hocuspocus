import { useUiTranslation } from '../../../i18n'
import { controlReason } from '../../../i18n/controlLabel'
import type { Scene3DSlot } from '../types'

/** Who a puppet looks at. Empty: whoever is talking, else the camera. */
export function PuppetGaze({ slot, slots, locked, onChange }: {
  slot: Scene3DSlot; slots: readonly Scene3DSlot[]; locked: boolean; onChange: (gaze: string | undefined) => void
}) {
  const { t } = useUiTranslation('scene3dEditor')
  const { t: sceneT } = useUiTranslation('scene3d')
  const others = slots.filter(other => other.id !== slot.id)
  return <label className="block space-y-1 text-xs text-text-secondary">
    <span className="font-medium">{t('puppet.gaze')}</span>
    <select data-testid="puppet-gaze" disabled={locked} title={controlReason(locked, 'disabled.panelLocked')} value={slot.gaze ?? ''} onChange={event => onChange(event.target.value || undefined)}
      className="block min-h-10 w-full rounded-lg border border-border bg-bg-primary px-2 text-sm text-text-primary">
      <option value="">{t('puppet.auto')}</option>
      <option value="camera">{t('puppet.camera')}</option>
      <option value="front">{t('puppet.front')}</option>
      {others.map(other => <option key={other.id} value={other.id}>{other.character?.name || `${sceneT(`stage.slot.${other.slot}`)} · ${other.id}`}</option>)}
    </select>
  </label>
}
