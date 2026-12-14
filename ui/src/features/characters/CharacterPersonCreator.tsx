import { ImageCropButton } from '../../components/common/ImageCropButton'
import { isReferenceVoice } from '../../lib/characterVoice'
import { useVoiceReferenceCapture } from './useVoiceReferenceCapture'
import { CharacterDescriptionFields } from './CharacterDescriptionFields'
import type { ReferenceTags } from '../../lib/characterReferenceTags'
import { ReferenceTagFields } from './ReferenceTagFields'
import { useEffect, useRef, useState } from 'react'
import { Loader2, Trash2, UserPlus } from 'lucide-react'
import { createCharacter, updateCharacterProfile, type LoadedProfile, type CreateCharacterRequest, type CreateCharacterResult } from '../../api/characterReferences'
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

function initialPhotos(kit?: LoadedProfile['kit']): Upload[] {
  return (kit?.portraitPhotos ?? []).map(url => ({ url, name: url.split('/').pop() || url, tags: kit?.portraitTags?.[url] }))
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

export function CharacterPersonCreator({ workspace, initial, notice, onSaved, onDirtyChange, onBusyChange }: Props) {
  const { t } = useUiTranslation('characters')
  const kit = initial?.kit
  const existing = isReferenceVoice(kit?.voice) ? kit.voice : undefined
  const [name, setName] = useState(kit?.name ?? '')
  const startKind = kit?.personKind ?? (kit ? 'fictional' : 'real')
  const [kind, setKind] = useState<Kind>(startKind)
  const [notes, setNotes] = useState(kit?.lookNotes ?? '')
  const [personality, setPersonality] = useState(kit?.personality ?? '')
  const [photos, setPhotos] = useState<Upload[]>(() => initialPhotos(kit))
  const pendingVoice = notice?.warnings.some(item => item.code === 'transcript_needed') ? notice.voice?.audio : undefined
  const audio = existing?.referenceAudio ?? pendingVoice
  const [voice, setVoice] = useState<Upload | null>(audio ? { url: audio, name: existing?.name ?? audio } : null)
  const [transcript, setTranscript] = useState(existing?.transcript ?? '')
  const [language, setLanguage] = useState<typeof LANGUAGES[number]>(existing?.language ?? 'auto')
  const [busy, setBusy] = useState<'' | 'upload' | 'create'>('')
  const [error, setError] = useState('')
  const [result, setResult] = useState<CreateCharacterResult | null>(notice ?? null)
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
  const capture = useVoiceReferenceCapture(url => replaceVoice({ name: url.split('/').pop() || url, url }))
  const recording = capture.state !== 'idle'
  const locked = Boolean(busy) || recording
  const artwork = [kit?.base, kit?.identityReference, ...Object.values(kit?.poses ?? {})]
    .find(asset => asset && asset.reviewState !== 'rejected' && asset.source.startsWith('/api/v1/'))
  const sources = photos.length ? photos.map(photo => photo.url) : artwork ? [artwork.source] : []
  const photosChanged = JSON.stringify(photos) !== JSON.stringify(initialPhotos(kit))
  const voiceChanged = voice?.url !== existing?.referenceAudio || transcript !== (existing?.transcript ?? '') || language !== (existing?.language ?? 'auto')
  const dirty = name !== (kit?.name ?? '') || kind !== startKind || notes !== (kit?.lookNotes ?? '') ||
    personality !== (kit?.personality ?? '') || photosChanged || voiceChanged
  useEffect(() => { onBusyChange?.(locked) }, [locked, onBusyChange])
  useEffect(() => { onDirtyChange?.(dirty) }, [dirty, onDirtyChange])
  const create = async () => {
    setBusy('create'); setError(''); setResult(null)
    const body: CreateCharacterRequest = { workspace, name: name.trim(), personKind: kind, photos: photos.map(photo => photo.url) }
    if (photos.some(photo => photo.tags && Object.keys(photo.tags).length)) body.photoTags = photos.map(photo => photo.tags ?? {})
    if (initial && !photosChanged) { delete body.photos; delete body.photoTags }
    if (initial && !kit?.personKind && kind === startKind) delete body.personKind
    if (initial || notes.trim()) body.lookNotes = notes.trim()
    if (initial || personality.trim()) body.personality = personality.trim()
    if (voice) body.voice = { audio: voice.url, ...(transcript.trim() ? { transcript: transcript.trim() } : {}), ...(language !== 'auto' ? { language } : {}) }
    try {
      if (initial && !voiceChanged) delete body.voice
      else if (initial && body.voice) body.voice.language = language
      const made = initial ? await updateCharacterProfile(initial.kit.id, {
        ...body, baseRevision: initial.revision, ...(voiceChanged && !voice ? { voice: null } : {}),
      }) : await createCharacter(body)
      setResult(made)
      if (made.created || made.updated) {
        notifyCharacterKitsChanged(workspace)
        onSaved?.(made)
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally { setBusy('') }
  }
  const action = initial ? t('profile.save') : t('personCreator.create')
  const blocked = locked ? t('personCreator.busy') : !name.trim() ? t('personCreator.needName') : initial && !dirty ? t('profile.unchanged') : ''

  return (
    <fieldset disabled={Boolean(busy)} title={busy ? t('personCreator.busy') : undefined} className="min-w-0 space-y-3">
      {result && (!dirty || result.warnings.length > 0) && <Result result={result} />}
      {!initial && <p className="text-[11px] text-text-muted">{t('personCreator.hint')}</p>}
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
            title={busy ? t('personCreator.busy') : photos.length >= MAX_PHOTOS ? t('personCreator.photosFull') : t('personCreator.addPhotos')}
            onClick={() => photoInput.current?.click()}>{t('personCreator.addPhotos')}</button>
          <input ref={photoInput} type="file" accept="image/png,image/jpeg,image/webp" multiple className="hidden"
            aria-label={t('personCreator.addPhotos')} onChange={event => addPhotos(event.target.files)} />
        </div>
      </fieldset>

      <fieldset className="space-y-1">
        <legend className="text-[11px] text-text-secondary">{t('personCreator.voice')}</legend>
        {kit?.voice && !existing && <p className="text-[11px] text-text-muted">{t('profile.customVoice')}</p>}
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
            aria-label={t('personCreator.transcript')} onChange={event => setTranscript(event.target.value)} />
          <select className={input} value={language} aria-label={t('personCreator.language')} onChange={event => setLanguage(event.target.value as typeof LANGUAGES[number])}>
            {LANGUAGES.map(option => <option key={option} value={option}>{t(`personCreator.languages.${option}`)}</option>)}
          </select>
        </div>}
        <p className="text-[10px] text-text-muted">{t('personCreator.voiceHint')}</p>
        {!window.isSecureContext && <p className="text-xs text-amber-200">{t('profile.https')}</p>}
      </fieldset>

      <CharacterDescriptionFields key={sources.join('|')} workspace={workspace} photos={sources} description={notes} personality={personality}
        onChange={changes => {
          if (changes.description !== undefined) setNotes(changes.description)
          if (changes.personality !== undefined) setPersonality(changes.personality)
        }} />

      <button type="button" disabled={Boolean(blocked)} title={blocked || action} onClick={() => void create()}
        className="inline-flex items-center gap-1 rounded border border-violet-400/40 bg-violet-500/15 px-3 py-1.5 text-xs text-violet-100 disabled:opacity-40">
        {busy ? <Loader2 size={12} className="animate-spin" /> : <UserPlus size={12} />}
        {busy === 'create' ? t('personCreator.busy') : action}
      </button>
      {error && <p role="alert" className="text-[11px] text-red-300">{error}</p>}
    </fieldset>
  )
}
