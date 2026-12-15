import { lazy, Suspense, useState } from 'react'
import { PackageOpen } from 'lucide-react'
import { controlReason } from '../../i18n/controlLabel'
import { transferCopy } from '../project-transfer/copy'
import type { Scene3DDocument } from './types'

const TransferDialog = lazy(async () => {
  const { ProjectTransferDialog } = await import('../project-transfer/ProjectTransferDialog')
  return { default: ProjectTransferDialog }
})

/** Import into the library. Opening a shot stays an explicit choice, so an unsaved cut survives. */
export function Scene3DTransferButton({ document, workspace, disabled, compact, preview }: {
  document: Scene3DDocument
  workspace: string
  disabled: boolean
  compact: boolean
  preview: () => string | undefined
}) {
  const [open, setOpen] = useState(false)
  const copy = transferCopy()
  return <>
    <button type="button" aria-label={copy.title} aria-haspopup="dialog" disabled={disabled}
      title={controlReason(disabled, 'disabled.actionInProgress') ?? copy.title}
      data-testid={compact ? 'world3d-transfer' : 'world3d-transfer-files'}
      className={`shrink-0 items-center justify-center gap-2 rounded-lg border border-border disabled:opacity-40 ${compact ? 'hidden h-8 w-8 xl:inline-flex' : 'inline-flex min-h-10 px-3'}`}
      onClick={() => setOpen(true)}>
      <PackageOpen size={16} aria-hidden="true" />
      {!compact && copy.title}
    </button>
    {open && <Suspense fallback={<span role="status">{copy.loading}</span>}>
      <TransferDialog open workspace={workspace} documents={[document]} preview={preview} onClose={() => setOpen(false)} />
    </Suspense>}
  </>
}
