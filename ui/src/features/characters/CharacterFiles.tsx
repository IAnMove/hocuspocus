import { useRef, useState } from 'react'
import { Box, FileText, Film, Image as ImageIcon, Loader2, Music, Paperclip, Trash2 } from 'lucide-react'
import {
  addToCharacter, saveCharacterFiles, type CharacterFile, type CharacterFileKind, type CharacterReference,
} from '../../api/characterReferences'
import { uploadImage } from '../../api/generation'
import { GlbViewer } from '../../components/common/GlbViewer'
import { useUiTranslation } from '../../i18n'
import { notifyCharacterKitsChanged } from './characterKitEvents'
import type { ProfileControl } from './CharacterModels3d'

const ICONS: Record<CharacterFileKind, typeof Box> = { image: ImageIcon, model3d: Box, audio: Music, video: Film, document: FileText }
const ACCEPT = 'image/*,audio/*,video/*,.glb,.gltf,.obj,.fbx,.txt,.md,.pdf,.json,.csv,.srt,.vtt,.zip'
const REFERENCE_PHOTO = /\.(png|jpe?g|webp)$/i
const button = 'inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[10px] text-text-secondary hover:bg-bg-hover disabled:opacity-60'

function FilePreview({ file }: { file: CharacterFile }) {
  const { t } = useUiTranslation('characters')
  const [shown, setShown] = useState(false)
  if (file.kind === 'audio') return <audio controls preload="none" src={file.url} aria-label={file.name} className="h-8 w-full" />
  if (file.kind !== 'model3d' || !/\.glb(\?|$)/i.test(file.url)) return null
  // One 3D view per model on request: a person may have many, and each one holds a graphics context.
  if (!shown) return <button type="button" className={button} onClick={() => setShown(true)}>{t('files.view3d')}</button>
  return <div className="h-56 overflow-hidden rounded border border-border bg-bg-tertiary">
    <GlbViewer src={file.url} alt={file.name} autoRotate className="h-full w-full" loadingLabel={t('overview.loading')} />
  </div>
}

/**
 * Everything else the character has, as many files as the person wants: more 3D models, recordings, videos, documents.
 * A PNG, JPEG or WebP added here joins the photos, where every reference field finds it.
 */
export function CharacterFiles({ row, control }: { row: CharacterReference; control?: ProfileControl }) {
  const { t } = useUiTranslation('characters')
  const [busy, setBusy] = useState(''), [error, setError] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  const files = row.files ?? []
  if (!control && !files.length) return null
  const run = async (label: string, save: () => ReturnType<typeof saveCharacterFiles>) => {
    setBusy(label); setError('')
    try {
      const saved = await save()
      notifyCharacterKitsChanged(row.workspace)
      control?.onSaved(saved)
    } catch (cause) {
      setError(t('files.failed', { error: cause instanceof Error ? cause.message : String(cause) }))
    } finally { setBusy('') }
  }
  const add = (list: FileList | null) => {
    const chosen = [...list ?? []]
    if (picker.current) picker.current.value = ''
    if (chosen.length) void run(t('files.adding'), async () => {
      const photos: string[] = [], others: { url: string; name: string }[] = []
      for (const [index, file] of chosen.entries()) {
        setBusy(t('files.uploading', { index: index + 1, total: chosen.length }))
        const { url } = await uploadImage(file)
        if (REFERENCE_PHOTO.test(file.name)) photos.push(url)
        else others.push({ url, name: file.name })
      }
      return addToCharacter({ workspace: row.workspace, name: row.name, kitId: row.id, photos, files: others })
    })
  }
  const locked = Boolean(control?.locked) || Boolean(busy)
  const hold = control?.locked ? t('overview.favoriteSaveFirst') : busy || undefined
  return <section className="space-y-1">
    <h4 className="text-[11px] font-medium text-text-secondary">{t('files.title', { count: files.length })}</h4>
    {control && <p className="text-[10px] text-text-muted">{t('files.help')}</p>}
    {files.length > 0 && <ul className="grid gap-2 md:grid-cols-2">
      {files.map(file => {
        const Icon = ICONS[file.kind] ?? Paperclip
        return <li key={file.url} className="min-w-0 space-y-1 rounded-lg border border-border bg-bg-secondary p-2 text-[11px]">
          <p className="flex items-center gap-1.5">
            <Icon size={12} aria-hidden className="shrink-0 text-text-muted" />
            <a href={file.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-text-primary hover:underline" title={file.name}>{file.name}</a>
            {control && <button type="button" disabled={locked} title={hold ?? t('files.remove')} aria-label={t('files.removeLabel', { name: file.name })} className={button}
              onClick={() => void run(t('files.adding'), () => saveCharacterFiles(row.workspace, row.id, control.revision, files.filter(item => item.url !== file.url), control.kitRevision))}>
              <Trash2 size={10} aria-hidden />
            </button>}
          </p>
          {file.note && <p className="text-text-muted">{file.note}</p>}
          <FilePreview file={file} />
        </li>
      })}
    </ul>}
    {control && <>
      <button type="button" disabled={locked} title={hold} className={button} onClick={() => picker.current?.click()}>
        {busy ? <Loader2 size={11} className="animate-spin" aria-hidden /> : <Paperclip size={11} aria-hidden />}{busy || t('files.add')}
      </button>
      <input ref={picker} type="file" multiple accept={ACCEPT} className="hidden" aria-label={t('files.add')} onChange={event => add(event.target.files)} />
    </>}
    {error && <span role="alert" className="block text-[10px] text-red-300">{error}</span>}
  </section>
}
