import { lazy, Suspense, useState } from 'react'
import { UserRound } from 'lucide-react'
import type { ApiOutput } from '../../api/outputs'
import { useUiTranslation } from '../../i18n'
import { useStore } from '../../stores/useStore'

const CharacterReferenceDialog = lazy(() =>
  import('./CharacterReferenceDialog').then(module => ({ default: module.CharacterReferenceDialog })),
)

/** «From character»: pick a picture of a character made in Character Creator, from any workspace. */
export function CharacterReferenceButton({ label, workspaceId, disabled, title, onChoose }: {
  label: string
  workspaceId?: string
  disabled?: boolean
  title?: string
  onChoose: (item: ApiOutput) => void
}) {
  const { t } = useUiTranslation('common')
  const active = useStore(s => s.activeWorkspace)
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" disabled={disabled} title={disabled ? title : t('picker.fromCharacterHint')} onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[9px] text-text-secondary disabled:opacity-40">
        <UserRound size={10} />{t('picker.fromCharacter')}
      </button>
      {open && (
        <Suspense fallback={<div className="fixed inset-0 z-[135] bg-black/70" />}>
          <CharacterReferenceDialog key={workspaceId || active} open title={label} workspace={workspaceId && !workspaceId.startsWith('__') ? workspaceId : active}
            scope={workspaceId} onClose={() => setOpen(false)} onChoose={item => { setOpen(false); onChoose(item) }} />
        </Suspense>
      )}
    </>
  )
}
