import { ImageCropButton } from '../../components/common/ImageCropButton'
import { isReferenceVoice } from '../../lib/characterVoice'
import { useVoiceReferenceCapture } from './useVoiceReferenceCapture'
import { CharacterDescriptionFields } from './CharacterDescriptionFields'
import { profileFrom, profileArtwork, saveProfile, type Upload, type Profile } from './characterProfile'
import { ReferenceTagFields } from './ReferenceTagFields'
import { useEffect, useRef, useState } from 'react'
import { Loader2, Trash2, UserPlus } from 'lucide-react'
import { type LoadedProfile, type CreateCharacterResult } from '../../api/characterReferences'
import { useUiTranslation } from '../../i18n'
import { uploadImage } from '../../api/generation'
import { notifyCharacterKitsChanged } from './characterKitEvents'
import { clearProfileDraft, keepProfileDraft, recoverProfile } from './characterProfileDraft'
import { MAX_PHOTOS } from './portraitProfile'

const KINDS = ['real', 'inspired', 'fictional'] as const
const LANGUAGES = ['auto', 'spanish', 'english', 'french', 'german', 'italian', 'portuguese', 'russian', 'japanese', 'korean', 'chinese'] as const
const input = 'w-full rounded border border-border bg-bg-primary px-2 py-1 text-xs text-text-primary'
const button = 'inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs text-text-secondary disabled:opacity-40'

type Kind = typeof KINDS[number]
type Edit = (changes: Partial<Profile>) => void
type UploadFiles = (files: File[], into: (uploaded: Upload[]) => void) => Promise<void>

function Result({ result }: { result: CreateCharacterResult }) {
  const { t } = useUiTranslation('characters')
  return (
    <div role="status" className="space-y-1 rounded border border-violet-400/30 bg-violet-500/10 p-2 text-[11px] text-text-primary">
      <p>{result.updated ? t('profile.saved', { name: result.character.name }) : result.created ? t('personCreator.created', { name: result.character.name }) : t('personCreator.exists', { name: result.character.name })}</p>
      {result.voice?.transcribed && result.voice.transcript && (
        <p className="text-text-muted">{t('personCreator.transcribed', { text: result.voice.transcript })}</p>
      )}
      {result.warnings.filter(warning => warning.code !== 'exists').map(warning => (
        <p key={warning.code} className="text-amber-200">{warning.message}</p>
      ))}
    </div>
  )
}

function RecordingTimer() {
  const { t } = useUiTranslation('characters')
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setSeconds(value => Math.min(30, value + 1)), 1000)
    return () => clearInterval(timer)
  }, [])
  return <span className="text-xs tabular-nums text-red-300">{t('profile.timer', { seconds })}</span>
}

type Props = {
  workspace: string; initial?: LoadedProfile; notice?: CreateCharacterResult
  onSaved?: (result: CreateCharacterResult) => void; onDirtyChange?: (dirty: boolean) => void; onBusyChange?: (busy: boolean) => void
}

function ProfilePhotos({ photos, artwork, edit, upload, busy }: {
  photos: Upload[]; artwork: ReturnType<typeof profileArtwork>; edit: Edit; upload: UploadFiles; busy: boolean
}) {
  const { t } = useUiTranslation('characters')
  const photoInput = useRef<HTMLInputElement>(null)
  const setPhotos = (next: Upload[] | ((items: Upload[]) => Upload[])) =>
    edit({ photos: typeof next === 'function' ? next(photos) : next })
  const addPhotos = (list: FileList | null) => {
    const files = [...list ?? []].filter(file => file.type.startsWith('image/')).slice(0, MAX_PHOTOS - photos.length)
    if (files.length) void upload(files, done => setPhotos(current => [...current, ...done].slice(0, MAX_PHOTOS)))
    if (photoInput.current) photoInput.current.value = ''
  }
  return (
    <fieldset disabled={busy} title={busy ? t('personCreator.busy') : undefined} className="space-y-1">
      <legend className="text-[11px] text-text-secondary">{t('personCreator.photos', { count: photos.length })}</legend>
      <div className="flex flex-wrap gap-2">
        {!photos.length && artwork && <div className="w-36 space-y-1">
          <img src={artwork.source} alt={artwork.name} className="h-28 w-full rounded object-contain" />
          <ImageCropButton resize item={{ url: artwork.source, name: artwork.name }} onReplace={saved => setPhotos([saved])} />
          <p className="text-[10px] text-text-muted">{t('profile.artwork')}</p>
        </div>}
        {photos.map((photo, index) => (
          <div key={index + photo.url} className="relative w-36 space-y-1">
            <img src={photo.url} alt={photo.name} className="h-28 w-full rounded bg-bg-primary object-contain" />
            <ImageCropButton resize item={photo} onReplace={saved => setPhotos(current => current.map((item, i) =>
              i === index ? { ...item, name: saved.name, url: saved.url } : item))} />
            {index > 0 && <button type="button" className={button} onClick={() => setPhotos([photo, ...photos.filter((_, i) => i !== index)])}>{t('portrait.choose')}</button>}
            <button type="button" title={t('personCreator.removePhoto')} aria-label={t('personCreator.removePhoto')}
              onClick={() => setPhotos(current => current.filter((_, i) => i !== index))}
              className="absolute right-0 top-0 rounded bg-black/60 p-0.5 text-white"><Trash2 size={10} /></button>
            <ReferenceTagFields index={index + 1} tags={photo.tags}
              onChange={tags => setPhotos(current => current.map((item, i) => i === index ? { ...item, tags } : item))} />
          </div>
        ))}
        <button type="button" disabled={Boolean(busy) || photos.length >= MAX_PHOTOS} className={button}
          title={busy ? t('personCreator.busy') : photos.length >= MAX_PHOTOS ? t('personCreator.photosFull', { max: MAX_PHOTOS }) : t('personCreator.addPhotos')}
          onClick={() => photoInput.current?.click()}>{t('personCreator.addPhotos')}</button>
        <input ref={photoInput} type="file" accept="image/png,image/jpeg,image/webp" multiple className="hidden"
          aria-label={t('personCreator.addPhotos')} onChange={event => addPhotos(event.target.files)} />
      </div>
    </fieldset>
  )
}

function ProfileVoice({ value, edit, upload, locked, capture, customVoice }: {
  value: Profile; edit: Edit; upload: UploadFiles; locked: boolean
  capture: ReturnType<typeof useVoiceReferenceCapture>; customVoice: boolean
}) {
  const { t } = useUiTranslation('characters')
  const { voice, transcript, language } = value
  const voiceInput = useRef<HTMLInputElement>(null)
  const recording = capture.state !== 'idle'
  const replaceVoice = (voice: Upload | null) => edit({ voice, transcript: '', language: 'auto' })
  const chooseVoice = (list: FileList | null) => {
    const file = list?.[0]
    if (file) void upload([file], done => replaceVoice(done[0] ?? null))
    if (voiceInput.current) voiceInput.current.value = ''
  }
  return (
    <fieldset className="space-y-1">
      <legend className="text-[11px] text-text-secondary">{t('personCreator.voice')}</legend>
      {customVoice && <p className="text-[11px] text-text-muted">{t('profile.customVoice')}</p>}
      {capture.error && <p role="alert" className="text-xs text-red-300">{capture.error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {recording ? <>
          {capture.state === 'recording' ? <>
            <RecordingTimer />
            <button type="button" className={button} onClick={capture.stop}>{t('profile.stop')}</button>
          </> : <span role="status" className="text-xs">{t(capture.state === 'permission' ? 'profile.permission' : 'personCreator.busy')}</span>}
          <button type="button" className={button} onClick={capture.cancel}>{t('profile.cancel')}</button>
        </> : <button type="button" className={button} onClick={capture.record}>{t('profile.record')}</button>}
        <button type="button" disabled={locked} className={button} title={locked ? t('personCreator.busy') : t('personCreator.chooseVoice')}
          onClick={() => voiceInput.current?.click()}>{voice ? t('personCreator.replaceVoice') : t('personCreator.chooseVoice')}</button>
        {!window.isSecureContext && <label className={button}>{t('profile.device')}
          <input type="file" accept="audio/*" capture="user" className="hidden" onChange={event => {
            chooseVoice(event.target.files); event.target.value = ''
          }} />
        </label>}
        <input ref={voiceInput} type="file" accept="audio/*,.wav,.mp3,.m4a,.flac,.ogg,.webm" className="hidden"
          aria-label={t('personCreator.chooseVoice')} onChange={event => chooseVoice(event.target.files)} />
        {voice && <>
          <audio controls src={voice.url} className="h-8 max-w-full" />
          <button type="button" disabled={recording} className={button} title={recording ? t('personCreator.busy') : t('personCreator.removeVoice')} aria-label={t('personCreator.removeVoice')} onClick={() => replaceVoice(null)}><Trash2 size={11} /></button>
        </>}
      </div>
      {voice && <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_10rem]">
        <textarea className={input} rows={2} value={transcript} maxLength={4000} placeholder={t('personCreator.transcriptPlaceholder')}
          aria-label={t('personCreator.transcript')} onChange={event => edit({ transcript: event.target.value })} />
        <select className={input} value={language} aria-label={t('personCreator.language')} onChange={event => edit({ language: event.target.value as Profile['language'] })}>
          {LANGUAGES.map(option => <option key={option} value={option}>{t(`personCreator.languages.${option}`)}</option>)}
        </select>
      </div>}
      <p className="text-[10px] text-text-muted">{t('personCreator.voiceHint')}</p>
      {!window.isSecureContext && <p className="text-xs text-amber-200">{t('profile.https')}</p>}
    </fieldset>
  )
}

function useProfile({ workspace, initial, notice, onSaved, onBusyChange, onDirtyChange }: Props) {
  const [original] = useState(() => profileFrom(initial?.kit))
  const [value, setValue] = useState(() => {
    const pending = notice?.warnings.some(item => item.code === 'transcript_needed') && notice.voice?.audio
    return pending ? { ...original, voice: { url: pending, name: pending } } : recoverProfile(workspace, initial?.kit.id, original, initial?.kit.identityId)
  })
  const [recovered, setRecovered] = useState(() => value !== original && !notice)
  const [analyzing, setAnalyzing] = useState(false)
  const [busy, setBusy] = useState<'' | 'upload' | 'create'>('')
  const [error, setError] = useState('')
  const [result, setResult] = useState<CreateCharacterResult | null>(notice ?? null)
  const edit: Edit = changes => {
    setValue(current => ({ ...current, ...changes }))
    setResult(previous => previous?.warnings.length ? previous : null)
  }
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
  const capture = useVoiceReferenceCapture(url => edit({ voice: { name: url, url }, transcript: '', language: 'auto' }))
  const locked = Boolean(busy) || analyzing || capture.state !== 'idle'
  const dirty = JSON.stringify(value) !== JSON.stringify(original)
  useEffect(() => { onBusyChange?.(locked) }, [locked, onBusyChange])
  useEffect(() => { onDirtyChange?.(dirty) }, [dirty, onDirtyChange])
  // Kept while it differs from the saved character, so leaving Characters or changing workspace loses nothing.
  useEffect(() => {
    if (dirty) keepProfileDraft(workspace, initial?.kit.id, { name: initial?.kit.name || value.name, identityId: initial?.kit.identityId, value, original })
    else clearProfileDraft(workspace, initial?.kit.id)
  }, [dirty, initial, original, value, workspace])
  const discard = () => { setValue(original); setRecovered(false) }
  const create = async () => {
    setBusy('create'); setError(''); setResult(null)
    try {
      const made = await saveProfile(workspace, value, original, initial)
      setResult(made)
      if (made.created || made.updated) {
        clearProfileDraft(workspace, initial?.kit.id)
        notifyCharacterKitsChanged(workspace)
        onSaved?.(made)
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally { setBusy('') }
  }
  return { recovered: recovered && dirty, discard, busy, locked, dirty, result, error, capture, value, edit, upload, create, setAnalyzing }
}

function ProfileActions({ initial, editor }: { initial?: LoadedProfile; editor: ReturnType<typeof useProfile> }) {
  const { t } = useUiTranslation('characters')
  const { value: { name }, locked, dirty, busy, create, error } = editor
  const action = initial ? t('profile.save') : t('personCreator.create')
  const blocked = locked ? t('personCreator.busy') : !name.trim() ? t('personCreator.needName') : initial && !dirty ? t('profile.unchanged') : ''

  return <>
    <button type="button" disabled={Boolean(blocked)} title={blocked || action} onClick={() => void create()}
      className="inline-flex items-center gap-1 rounded border border-violet-400/40 bg-violet-500/15 px-3 py-1.5 text-xs text-violet-100 disabled:opacity-40">
      {busy ? <Loader2 size={12} className="animate-spin" /> : <UserPlus size={12} />}
      {busy === 'create' ? t('personCreator.busy') : action}
    </button>
    {error && <p role="alert" className="text-[11px] text-red-300">{error}</p>}
  </>
}

export function CharacterPersonCreator(props: Props) {
  const { t } = useUiTranslation('characters')
  const { initial, workspace } = props
  const editor = useProfile(props)
  const { value, busy, result, edit, upload, locked, capture } = editor
  const { name, kind, photos, description, personality } = value
  const kit = initial?.kit
  const artwork = profileArtwork(workspace, kit)
  const sources = photos.length ? photos.map(photo => photo.url) : artwork ? [artwork.source] : []
  return (
    <fieldset disabled={Boolean(busy)} title={busy ? t('personCreator.busy') : undefined} className="min-w-0 space-y-3">
      {result && <Result result={result} />}
      {!initial && <p className="text-[11px] text-text-muted">{t('personCreator.hint')}</p>}
      {editor.recovered && <p role="status" className="flex flex-wrap items-center gap-2 text-[11px] text-amber-200">{t('profile.recovered')}
        <button type="button" className={button} onClick={editor.discard}>{t('profile.discardDraft')}</button></p>}
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <label className="space-y-1 text-[11px] text-text-secondary">
          <span>{t('personCreator.name')}</span>
          <input className={input} value={name} maxLength={240} onChange={event => edit({ name: event.target.value })} />
        </label>
        <label className="space-y-1 text-[11px] text-text-secondary">
          <span>{t('personCreator.kind')}</span>
          <select aria-label={t('personCreator.kind')} className={input} value={kind} onChange={event => edit({ kind: event.target.value as Kind })}>
            {KINDS.map(option => <option key={option} value={option}>{t(`personCreator.kinds.${option}`)}</option>)}
          </select>
        </label>
      </div>

      <ProfilePhotos photos={photos} artwork={artwork} edit={edit} upload={upload} busy={locked} />
      <ProfileVoice value={value} edit={edit} capture={capture} upload={upload} locked={locked}
        customVoice={Boolean(kit?.voice && !isReferenceVoice(kit.voice))} />
      <CharacterDescriptionFields key={sources.join('|')} workspace={workspace} photos={sources} description={description}
        personality={personality} onChange={edit} onAnalyzing={editor.setAnalyzing} />
      <ProfileActions initial={initial} editor={editor} />
    </fieldset>
  )
}
