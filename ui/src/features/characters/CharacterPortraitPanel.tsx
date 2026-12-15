import { ImageCropButton } from '../../components/common/ImageCropButton'
import { CharacterDescriptionFields } from './CharacterDescriptionFields'
import { useEffect, useRef, useState } from 'react'
import { controlReason } from '../../i18n/controlLabel'
import { useUiTranslation } from '../../i18n'
import { useStore } from '../../stores/useStore'
import { characterImageModels, preferredCharacterImageModel } from '../../lib/characterImageModels'
import { uploadLocalAsset } from '../asset-picker/upload'
import type { ApiOutput } from '../../api/client'
import { changePortrait, MAX_PHOTOS, type PortraitDraft } from './portraitProfile'
import { ReferenceTagFields } from './ReferenceTagFields'
import { drawPortrait, meshPortrait } from './portraitGeneration'

type Props = {
  workspace: string; value: PortraitDraft; disabled?: boolean; title?: string
  onChange: (draft?: PortraitDraft) => void; onBusyChange: (busy: boolean) => void
  onModel: (item: ApiOutput) => void
}
const button = 'min-h-9 rounded-lg border border-border bg-bg-primary px-3 disabled:opacity-40'
const validPhoto = (file: File) => /\.(png|jpe?g|webp)$/i.test(file.name) && /^image\/(png|jpeg|webp)$/.test(file.type)

export function CharacterPortraitPanel({ workspace, value, disabled, title, onChange, onBusyChange, onModel }: Props) {
  const { t } = useUiTranslation('characters')
  const models = characterImageModels(useStore(state => state.models), true)
  const [picked, setPicked] = useState('')
  const model = models.some(item => item.model_type === picked) ? picked : preferredCharacterImageModel(models, true)
  const [message, setMessage] = useState(''), [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  // Only the mesh offers Cancel: it also stops the GPU job, while an image job keeps running when unwatched.
  const [meshing, setMeshing] = useState(false)
  const { photos, description, drawing } = value
  useEffect(() => () => { request.current?.abort(); onBusyChange(false) }, [onBusyChange])
  const edit = (changes: Partial<PortraitDraft>) => {
    setError(''); setMessage(''); onChange(changePortrait(value, changes))
  }
  async function run(work: (signal: AbortSignal) => Promise<void>) {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    onBusyChange(true); setBusy(true); setError(''); setMessage(t('portrait.working'))
    try { await work(controller.signal) }
    catch (cause) {
      if (!controller.signal.aborted) { setMessage(''); setError((cause as Error).message) }
    } finally {
      if (request.current === controller) {
        request.current = null
        onBusyChange(false); setBusy(false)
      }
    }
  }
  const upload = (files: File[]) => run(async signal => {
    if (files.length + photos.length > MAX_PHOTOS || !files.every(validPhoto)) throw new Error(t('portrait.formats'))
    const added = []
    for (const file of files) added.push((await uploadLocalAsset(file, signal)).url)
    if (!signal.aborted) edit({ photos: [...photos, ...added] })
  })
  const draw = (style: '2d' | '3d') => run(async signal => {
    const next = await drawPortrait(value, style, workspace, model, signal)
    if (!signal.aborted) edit({ drawing: next })
  })
  const cancel = () => { request.current?.abort(); setMessage(t('portrait.cancelled')) }
  const mesh = () => run(async signal => {
    if (!drawing) return
    setMeshing(true)
    try {
      const item = await meshPortrait(drawing, workspace, signal, progress => setMessage(t('portrait.meshing', { progress: `${Math.round(progress * 100)}%` })))
      if (!signal.aborted) { onModel(item); setMessage(t('portrait.link', { file: item.name })) }
    } finally { setMeshing(false) }
  })
  return <details className="rounded-lg border border-border p-3" data-testid="portrait-profile">
    <summary className="cursor-pointer font-semibold">{t('portrait.title')} · {photos.length}/{MAX_PHOTOS}</summary>
    <fieldset className="mt-3 space-y-3" disabled={disabled || busy} title={title ?? controlReason(busy, 'disabled.actionInProgress')}>
      <p className="text-text-muted">{t('portrait.privacy')}</p>
      <CharacterDescriptionFields key={photos.join('|')} workspace={workspace} photos={photos} description={description}
        personality={value.personality} onChange={edit} />
      <label className="block">{t('portrait.add')}
        <input type="file" multiple accept="image/png,image/jpeg,image/webp" disabled={photos.length >= MAX_PHOTOS}
          title={photos.length >= MAX_PHOTOS ? t('portrait.formats') : undefined}
          className="mt-1 block max-w-full" onChange={event => {
            const files = Array.from(event.target.files ?? [])
            event.target.value = ''
            if (files.length) void upload(files)
          }} />
      </label>
      <div className="flex flex-wrap gap-3">{photos.map((source, i) => <div key={source} className="w-32 space-y-1">
        <img src={source} alt={t('portrait.photo', { index: i + 1 })} className="aspect-square w-full rounded-lg object-contain" />
        <ImageCropButton resize item={{ name: t('portrait.photo', { index: i + 1 }), url: source }} onReplace={saved => {
          const tags = { ...value.tags }
          if (tags[source]) { tags[saved.url] = tags[source]; delete tags[source] }
          edit({ photos: photos.map(url => url === source ? saved.url : url), tags })
        }} />
        <ReferenceTagFields index={i + 1} tags={value.tags?.[source]}
          onChange={tags => edit({ tags: { ...value.tags, [source]: tags } })} />
        {i === 0 ? <p className="py-2 text-center text-cyan-200">{t('portrait.primary')}</p> :
          <button type="button" className={button} onClick={() => edit({ photos: [source, ...photos.filter(url => url !== source)] })}>{t('portrait.choose')}</button>}
        <button type="button" className={button} onClick={() => edit({ photos: photos.filter(url => url !== source) })}>{t('portrait.remove')}</button>
      </div>)}</div>
      {photos.length > 0 && <>
        <label className="block">{t('lips.imageModel')}
          <select value={model} onChange={e => setPicked(e.target.value)} className={button + ' mt-1 block w-full'}>
            {!models.length && <option value="">{t('portrait.needModel')}</option>}
            {models.map(item => <option key={item.model_type} value={item.model_type}>{item.name}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">{(['2d', '3d'] as const).map(style =>
          <button key={style} type="button" className={button} disabled={!model} title={!model ? t('portrait.needModel') : undefined} onClick={() => void draw(style)}>
            {t(style === '2d' ? 'portrait.draw' : 'portrait.sculpt')}</button>)}</div>
      </>}
      {drawing && <div className="space-y-2">
        <img className="max-h-64 max-w-full rounded-lg" src={drawing.source} alt={t('portrait.candidate')} />
        <p>{t('portrait.review')}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => void mesh()}>{t('portrait.mesh')}</button>
          <button type="button" className={button} onClick={() => edit({ drawing: undefined })}>{t('portrait.drop')}</button>
        </div>
      </div>}
      <button type="button" className="underline" onClick={() => { onChange(undefined); setMessage(''); setError('') }}>{t('portrait.revert')}</button>
    </fieldset>
    {meshing && <button type="button" className={button + ' mt-2'} onClick={cancel}>{t('portrait.cancel')}</button>}
    {message && <p role="status" className="mt-2 text-cyan-200">{message}</p>}
    {error && <p role="alert" className="mt-2 text-red-300">{error}</p>}
  </details>
}
