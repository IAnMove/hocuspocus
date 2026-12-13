import type { ReferenceTags } from '../../lib/characterReferenceTags'
import { ReferenceTagFields } from './ReferenceTagFields'
import { useRef, useState } from 'react'
import { Loader2, Trash2, UserPlus } from 'lucide-react'
import { createCharacter, type CreateCharacterRequest, type CreateCharacterResult } from '../../api/characterReferences'
import { useUiTranslation } from '../../i18n'
import { uploadImage } from '../../api/generation'
import { notifyCharacterKitsChanged } from './characterKitEvents'

const MAX_PHOTOS = 8
const KINDS = ['real', 'inspired', 'fictional'] as const
const LANGUAGES = ['auto', 'spanish', 'english', 'french', 'german', 'italian', 'portuguese', 'russian', 'japanese', 'korean', 'chinese'] as const
const input = 'w-full rounded border border-border bg-bg-primary px-2 py-1 text-xs text-text-primary'
const button = 'inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs text-text-secondary disabled:opacity-40'

type Kind = typeof KINDS[number]
type Upload = { url: string; name: string; tags?: ReferenceTags }

function Result({ result }: { result: CreateCharacterResult }) {
  const { t } = useUiTranslation('characters')
  return (
    <div role="status" className="space-y-1 rounded border border-violet-400/30 bg-violet-500/10 p-2 text-[11px] text-text-primary">
      <p>{result.created ? t('personCreator.created', { name: result.character.name }) : t('personCreator.exists', { name: result.character.name })}</p>
      {result.voice?.transcribed && result.voice.transcript && (
        <p className="text-text-muted">{t('personCreator.transcribed', { text: result.voice.transcript })}</p>
      )}
      {result.warnings.filter(warning => warning.code !== 'exists').map(warning => (
        <p key={warning.code} className="text-amber-200">{warning.message}</p>
      ))}
      {result.created && <p className="text-text-muted">{t('personCreator.next')}</p>}
    </div>
  )
}

/**
 * A person (or a character) in one go: name, photos and a voice recording. It posts the same body as the MCP
 * tool `characters.create` and the Wizard; the server prepares the photos and the voice and saves the kit.
 */
export function CharacterPersonCreator({ workspace }: { workspace: string }) {
  const { t } = useUiTranslation('characters')
  const [name, setName] = useState('')
  const [kind, setKind] = useState<Kind>('real')
  const [notes, setNotes] = useState('')
  const [photos, setPhotos] = useState<Upload[]>([])
  const [voice, setVoice] = useState<Upload | null>(null)
  const [transcript, setTranscript] = useState('')
  const [language, setLanguage] = useState<typeof LANGUAGES[number]>('auto')
  const [busy, setBusy] = useState<'' | 'upload' | 'create'>('')
  const [error, setError] = useState('')
  const [result, setResult] = useState<CreateCharacterResult | null>(null)
  const photoInput = useRef<HTMLInputElement>(null)
  const voiceInput = useRef<HTMLInputElement>(null)

  const upload = async (files: File[], into: (items: Upload[]) => void) => {
    setBusy('upload'); setError('')
    try {
      const done: Upload[] = []
      // The generic upload route serves both runtimes; it turns MP3, M4A and AAC into WAV.
      for (const file of files) done.push({ url: (await uploadImage(file)).url, name: file.name })
      into(done)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally { setBusy('') }
  }
  const addPhotos = (list: FileList | null) => {
    const files = [...list ?? []].filter(file => file.type.startsWith('image/')).slice(0, MAX_PHOTOS - photos.length)
    if (files.length) void upload(files, done => setPhotos(current => [...current, ...done].slice(0, MAX_PHOTOS)))
    if (photoInput.current) photoInput.current.value = ''
  }
  const replaceVoice = (recording: Upload | null) => {
    setVoice(recording)
    setTranscript('')
    setLanguage('auto')
  }
  const chooseVoice = (list: FileList | null) => {
    const file = list?.[0]
    if (file) void upload([file], done => replaceVoice(done[0] ?? null))
    if (voiceInput.current) voiceInput.current.value = ''
  }
  const create = async () => {
    setBusy('create'); setError(''); setResult(null)
    const body: CreateCharacterRequest = { workspace, name: name.trim(), personKind: kind, photos: photos.map(photo => photo.url) }
    if (photos.some(photo => photo.tags && Object.keys(photo.tags).length)) body.photoTags = photos.map(photo => photo.tags ?? {})
    if (notes.trim()) body.lookNotes = notes.trim()
    if (voice) body.voice = { audio: voice.url, ...(transcript.trim() ? { transcript: transcript.trim() } : {}), ...(language !== 'auto' ? { language } : {}) }
    try {
      const made = await createCharacter(body)
      setResult(made)
      if (made.created) notifyCharacterKitsChanged(workspace)
      if (made.created) { setName(''); setNotes(''); setPhotos([]); replaceVoice(null) }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally { setBusy('') }
  }
  const blocked = busy ? t('personCreator.busy') : !name.trim() ? t('personCreator.needName') : ''

  return (
    <fieldset disabled={Boolean(busy)} title={busy ? t('personCreator.busy') : undefined} className="min-w-0 space-y-3">
      <p className="text-[11px] text-text-muted">{t('personCreator.hint')}</p>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <label className="space-y-1 text-[11px] text-text-secondary">
          <span>{t('personCreator.name')}</span>
          <input className={input} value={name} maxLength={240} onChange={event => setName(event.target.value)} />
        </label>
        <label className="space-y-1 text-[11px] text-text-secondary">
          <span>{t('personCreator.kind')}</span>
          <select className={input} value={kind} onChange={event => setKind(event.target.value as Kind)}>
            {KINDS.map(option => <option key={option} value={option}>{t(`personCreator.kinds.${option}`)}</option>)}
          </select>
        </label>
      </div>

      <fieldset className="space-y-1">
        <legend className="text-[11px] text-text-secondary">{t('personCreator.photos', { count: photos.length, max: MAX_PHOTOS })}</legend>
        <div className="flex flex-wrap gap-2">
          {photos.map((photo, index) => (
            <div key={photo.url} className="relative w-32">
              <img src={photo.url} alt={photo.name} className="h-16 w-16 rounded object-cover" />
              <button type="button" title={t('personCreator.removePhoto')} aria-label={t('personCreator.removePhoto')}
                onClick={() => setPhotos(current => current.filter(item => item.url !== photo.url))}
                className="absolute right-0 top-0 rounded bg-black/60 p-0.5 text-white"><Trash2 size={10} /></button>
              <ReferenceTagFields index={index + 1} tags={photo.tags}
                onChange={tags => setPhotos(current => current.map(item => item.url === photo.url ? { ...item, tags } : item))} />
            </div>
          ))}
          <button type="button" disabled={Boolean(busy) || photos.length >= MAX_PHOTOS} className={button}
            title={busy ? t('personCreator.busy') : photos.length >= MAX_PHOTOS ? t('personCreator.photosFull') : t('personCreator.addPhotos')}
            onClick={() => photoInput.current?.click()}>{t('personCreator.addPhotos')}</button>
          <input ref={photoInput} type="file" accept="image/png,image/jpeg,image/webp" multiple className="hidden"
            aria-label={t('personCreator.addPhotos')} onChange={event => addPhotos(event.target.files)} />
        </div>
      </fieldset>

      <fieldset className="space-y-1">
        <legend className="text-[11px] text-text-secondary">{t('personCreator.voice')}</legend>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={Boolean(busy)} className={button} title={busy ? t('personCreator.busy') : t('personCreator.chooseVoice')}
            onClick={() => voiceInput.current?.click()}>{voice ? t('personCreator.replaceVoice') : t('personCreator.chooseVoice')}</button>
          <input ref={voiceInput} type="file" accept="audio/*,.wav,.mp3,.m4a,.flac,.ogg,.webm" className="hidden"
            aria-label={t('personCreator.chooseVoice')} onChange={event => chooseVoice(event.target.files)} />
          {voice && <>
            <audio controls src={voice.url} className="h-7" />
            <button type="button" className={button} title={t('personCreator.removeVoice')} aria-label={t('personCreator.removeVoice')} onClick={() => replaceVoice(null)}><Trash2 size={11} /></button>
          </>}
        </div>
        {voice && <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_10rem]">
          <textarea className={input} rows={2} value={transcript} maxLength={4000} placeholder={t('personCreator.transcriptPlaceholder')}
            aria-label={t('personCreator.transcript')} onChange={event => setTranscript(event.target.value)} />
          <select className={input} value={language} aria-label={t('personCreator.language')} onChange={event => setLanguage(event.target.value as typeof LANGUAGES[number])}>
            {LANGUAGES.map(option => <option key={option} value={option}>{t(`personCreator.languages.${option}`)}</option>)}
          </select>
        </div>}
        <p className="text-[10px] text-text-muted">{t('personCreator.voiceHint')}</p>
      </fieldset>

      <label className="block space-y-1 text-[11px] text-text-secondary">
        <span>{t('personCreator.notes')}</span>
        <textarea className={input} rows={2} value={notes} maxLength={4000} placeholder={t('personCreator.notesPlaceholder')} onChange={event => setNotes(event.target.value)} />
      </label>

      <button type="button" disabled={Boolean(blocked)} title={blocked || t('personCreator.create')} onClick={() => void create()}
        className="inline-flex items-center gap-1 rounded border border-violet-400/40 bg-violet-500/15 px-3 py-1.5 text-xs text-violet-100 disabled:opacity-40">
        {busy ? <Loader2 size={12} className="animate-spin" /> : <UserPlus size={12} />}
        {busy === 'create' ? t('personCreator.creating') : t('personCreator.create')}
      </button>
      {error && <p role="alert" className="text-[11px] text-red-300">{error}</p>}
      {result && <Result result={result} />}
    </fieldset>
  )
}
