import { useState } from 'react'
import { Box, Trash2 } from 'lucide-react'
import {
  saveCharacterModel3d, type CharacterModel3dSlot, type CharacterReference, type CreateCharacterResult,
} from '../../api/characterReferences'
import { GlbViewer } from '../../components/common/GlbViewer'
import { useUiTranslation } from '../../i18n'
import { AssetInput } from '../asset-picker/AssetInput'
import { notifyCharacterKitsChanged } from './characterKitEvents'
import { pickedModelUrl } from './characterModels3dSource'

const SLOTS: readonly CharacterModel3dSlot[] = ['bust', 'body']
const CONSTRAINTS = { kinds: ['model3d'], maxCount: 1, optional: false } as const

/** Saving from the details: the library revision the editor holds, whether the form has unsaved edits, and what to do after. */
export type ProfileControl = { revision: number; kitRevision?: number; locked: boolean; onSaved: (result: CreateCharacterResult) => void }

function ModelSlot({ row, slot, control }: { row: CharacterReference; slot: CharacterModel3dSlot; control?: ProfileControl }) {
  const { t } = useUiTranslation('characters')
  const url = row.models3d?.[slot]
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [missing, setMissing] = useState('')
  const title = t(`overview.models3d.${slot}`)
  const save = async (model: string) => {
    if (!control) return
    setBusy(true); setError('')
    try {
      const saved = await saveCharacterModel3d(row.workspace, row.id, control.revision, slot, model, control.kitRevision)
      notifyCharacterKitsChanged(row.workspace)
      control.onSaved(saved)
    } catch (cause) {
      setError(t('overview.models3d.failed', { error: cause instanceof Error ? cause.message : String(cause) }))
    } finally { setBusy(false) }
  }
  const locked = Boolean(control?.locked) || busy
  const hold = control?.locked ? t('overview.favoriteSaveFirst') : busy ? t('overview.models3d.saving') : undefined
  return <li className="min-w-0 space-y-1 rounded-lg border border-border bg-bg-secondary p-2">
    <p className="text-[11px] font-medium text-text-primary">{title}</p>
    <p className="text-[10px] text-text-muted">{t(`overview.models3d.${slot}Hint`)}</p>
    {url && missing !== url && <div className="h-56 overflow-hidden rounded border border-border bg-bg-tertiary">
      <GlbViewer src={url} alt={t('overview.models3d.alt', { slot: title, name: row.name })} autoRotate className="h-full w-full"
        loadingLabel={t('overview.loading')} onError={() => setMissing(url)} testId={`character-model3d-${slot}`} />
    </div>}
    {url && missing === url && <p role="alert" className="text-[10px] text-red-300">{t('overview.models3d.missing')}</p>}
    {!url && <p className="flex h-16 items-center justify-center gap-1 rounded border border-dashed border-border text-[10px] text-text-muted">
      <Box size={12} aria-hidden />{t('overview.models3d.none')}
    </p>}
    {control && <div className="space-y-1">
      <AssetInput label={t(url ? 'overview.models3d.change' : 'overview.models3d.add', { slot: title })} placeholder={t('overview.models3d.pick')}
        items={[]} accept=".glb,model/gltf-binary" workspaceId={row.workspace} constraints={CONSTRAINTS} disabled={locked} title={hold}
        onChoose={item => { if (item) void save(pickedModelUrl(item, row.workspace)) }} />
      {url && <button type="button" disabled={locked} title={hold} aria-label={t('overview.models3d.removeLabel', { slot: title })} onClick={() => void save('')}
        className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[10px] text-text-secondary hover:bg-bg-hover disabled:opacity-60">
        <Trash2 size={10} aria-hidden />{t('overview.models3d.remove')}
      </button>}
    </div>}
    {error && <span role="alert" className="block text-[10px] text-red-300">{error}</span>}
  </li>
}

/**
 * The character's own 3D models in its details, next to its pictures and independent of them: a bust (head and
 * shoulders) and a full body in a T or A pose. Each is a GLB that stays where it is; it is not the character's Video 3D
 * model (`speech3d`). With `control` each one can be added, changed or removed with the profile edit.
 */
export function CharacterModels3d({ row, control }: { row: CharacterReference; control?: ProfileControl }) {
  const { t } = useUiTranslation('characters')
  if (!control && !row.models3d?.bust && !row.models3d?.body) return null
  return <section className="space-y-1">
    <h4 className="text-[11px] font-medium text-text-secondary">{t('overview.models3d.title')}</h4>
    {control && <p className="text-[10px] text-text-muted">{t('overview.models3d.help')}</p>}
    <ul className="grid gap-2 md:grid-cols-2">
      {SLOTS.map(slot => <ModelSlot key={slot} row={row} slot={slot} control={control} />)}
    </ul>
  </section>
}
