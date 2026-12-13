import { useRef, useSyncExternalStore } from 'react'
import { useUiTranslation } from '../../i18n'
import {
  getImageBatchSession, startImageBatch, stopImageBatch, subscribeImageBatchSession,
} from './imageBatchSession'

export function ImageBatchImport() {
  const { t, i18n } = useUiTranslation('workspaces', { keyPrefix: 'imageBatch' })
  const input = useRef<HTMLInputElement>(null)
  const { busy, stopping, status, archive } = useSyncExternalStore(
    subscribeImageBatchSession, getImageBatchSession,
  )
  const download = () => {
    if (!archive) return
    const url = URL.createObjectURL(archive)
    const link = document.createElement('a')
    link.href = url
    link.download = t('archiveName')
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  }
  return <div className="mt-2 space-y-1">
    <input ref={input} type="file" accept=".zip" aria-label={t('import')} hidden onChange={event => {
      const file = event.currentTarget.files?.[0]
      event.currentTarget.value = ''
      if (file) void startImageBatch(file, i18n.resolvedLanguage ?? i18n.language)
    }} />
    <button type="button" disabled={busy} title={busy ? t('batchInProgress') : undefined} onClick={() => input.current?.click()}
      className="rounded border border-border px-2 py-1 text-xs disabled:opacity-50">{t('import')}</button>
    {busy && <button type="button" disabled={stopping} title={stopping ? t('cancelling') : undefined} onClick={stopImageBatch}
      className="ml-2 rounded border border-border px-2 py-1 text-xs disabled:opacity-50">{t('cancel')}</button>}
    {archive && <button type="button" onClick={download} className="block text-xs underline">{t('download')}</button>}
    <p aria-live="polite" className="break-words text-xs text-text-muted">{status && t(status.key, status.details)}</p>
  </div>
}
