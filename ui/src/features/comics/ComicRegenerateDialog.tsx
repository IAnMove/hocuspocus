import { useMemo, useState } from 'react'
import { Loader2, RefreshCw, X } from 'lucide-react'
import { useUiTranslation } from '../../i18n'
import { getModelMode, useStore } from '../../stores/useStore'
import { generateDirectorArtwork, MINIMAX_ASPECT_RATIOS, type MiniMaxAspectRatio } from './generateArtwork'
import {
  type RegenerationTarget,
  type RegenerationDefaults,
  automaticReference,
  MINIMAX_PROMPT_LIMIT,
  referenceChoices,
  regenerationDefaults,
  resolveRegenerationTarget,
} from './regenerateImage'
import { useRegenerateDialog } from './regenerateStore'
import { useComicStore } from './store'

const button = 'inline-flex items-center justify-center gap-1.5 rounded-md border border-border bg-bg-tertiary px-2.5 py-1.5 text-xs text-text-secondary hover:text-text-primary hover:bg-bg-hover disabled:opacity-40 disabled:cursor-not-allowed transition-colors'
const input = 'w-full rounded-md border border-border bg-bg-tertiary px-2 py-1.5 text-xs text-text-primary focus:outline-none focus:border-accent-blue'

/** «Regenerar imagen»: shows what made the picture and lets the owner change it before re-rolling. */
export function ComicRegenerateDialog() {
  const request = useRegenerateDialog(state => state.request)
  if (!request) return null
  return <RegenerateForm key={`${request.pageId}:${request.elementId}`} pageId={request.pageId} elementId={request.elementId} />
}

function RegenerateForm({ pageId, elementId }: { pageId: string; elementId: string }) {
  const { t } = useUiTranslation('comics')
  const close = useRegenerateDialog(state => state.close)
  const project = useComicStore(state => state.project)
  const [{ panelId, initial }] = useState(() => {
    const found = resolveRegenerationTarget(project, pageId, elementId)
    return {
      panelId: found?.panel.id ?? elementId,
      initial: found ? regenerationDefaults(project, found) : null,
    }
  })
  // The replacement gets a new image ID, but the panel and initial settings stay the same.
  const target = resolveRegenerationTarget(project, pageId, elementId)
    ?? resolveRegenerationTarget(project, pageId, panelId)
  if (target && initial) return <ImageSettings target={target} initial={initial} />
  return (
    <Backdrop onClose={close}>
      <DialogHeader />
      <p className="p-4 text-xs text-text-muted">{t('regenerate.noPlan')}</p>
    </Backdrop>
  )
}

function DialogHeader({ target, busy = false }: { target?: RegenerationTarget; busy?: boolean }) {
  const { t } = useUiTranslation('comics')
  const close = useRegenerateDialog(state => state.close)
  return (
    <div className="flex items-center gap-2 border-b border-border px-4 py-3">
      <RefreshCw size={14} className="text-accent-blue" />
      <h2 className="text-sm font-medium text-text-primary">{t('regenerate.title')}</h2>
      {target && (
        <span className="text-[11px] text-text-muted">
          {t('regenerate.where', { page: target.pageIndex + 1, panel: target.panelIndex + 1 })}
        </span>
      )}
      <button className="ml-auto text-text-muted hover:text-text-primary" onClick={close} disabled={busy} title={busy ? t('regenerate.working') : t('regenerate.close')}>
        <X size={15} />
      </button>
    </div>
  )
}

function ImageSettings({ target, initial }: { target: RegenerationTarget; initial: RegenerationDefaults }) {
  const { t } = useUiTranslation('comics')
  const close = useRegenerateDialog(state => state.close)
  const project = useComicStore(state => state.project)
  const models = useStore(state => state.models)
  const [prompt, setPrompt] = useState(initial.prompt)
  const [method, setMethod] = useState(initial.provider === 'minimax' ? 'minimax:image-01' : `maestro:${initial.model}`)
  const [ratio, setRatio] = useState<MiniMaxAspectRatio>(initial.aspectRatio)
  const [reference, setReference] = useState(initial.reference)
  const [keepFrame, setKeepFrame] = useState(true)
  const [saveToPlan, setSaveToPlan] = useState(initial.promptIsPlanPrompt)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [before, setBefore] = useState<string | null>(null)

  const localModels = useMemo(
    () => models.filter(model =>
      !model.tool_only && getModelMode(model.model_type, model.family) === 'image'
      && model.is_downloaded !== false),
    [models],
  )
  const choices = useMemo(() => referenceChoices(project), [project])
  const automatic = useMemo(
    () => automaticReference(project, target.plan),
    [project, target.plan],
  )

  const [provider, ...modelParts] = method.split(':')
  const isMiniMax = provider === 'minimax'
  const model = isMiniMax ? 'image-01' : modelParts.join(':')
  const overLimit = isMiniMax && prompt.length > MINIMAX_PROMPT_LIMIT
  const currentAsset = target.asset
  const missingLocalModel = !isMiniMax && !localModels.some(item => item.model_type === model)

  const submit = async () => {
    if (!prompt.trim()) {
      setError(t('regenerate.emptyPrompt'))
      return
    }
    setBusy(true)
    setError('')
    setMessage(t('regenerate.working'))
    const previousPicture = currentAsset?.thumbnail || currentAsset?.source || null
    let lastMessage = ''
    try {
      const result = await generateDirectorArtwork({
        target: { pageNumber: target.pageIndex + 1, panelNumber: target.panelIndex + 1 },
        override: {
          prompt,
          provider: isMiniMax ? 'minimax' : 'maestro',
          model,
          referenceCharacterId: reference === 'auto' ? undefined : reference,
          aspectRatio: isMiniMax ? ratio : undefined,
          keepFrame,
          writeBackPrompt: saveToPlan && initial.promptIsPlanPrompt,
        },
        onProgress: text => {
          lastMessage = text
          setMessage(text)
        },
      })
      if (result.generated > 0) {
        setBefore(previousPicture)
        setMessage(t('regenerate.done'))
      } else {
        setMessage('')
        setError(lastMessage || t('regenerate.failed'))
      }
    } catch (failure) {
      setMessage('')
      setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
  }

  const busyReason = busy ? t('regenerate.working') : undefined
  const submitReason = busyReason || (!prompt.trim() ? t('regenerate.emptyPrompt')
    : missingLocalModel ? t('regenerate.methodLocalMissing', { model }) : undefined)
  return (
    <Backdrop onClose={() => { if (!busy) close() }}>
      <DialogHeader target={target} busy={busy} />
      <div className="max-h-[78vh] space-y-3 overflow-y-auto p-4">
        <PicturePreview before={before} currentAsset={currentAsset} />

        <label className="block text-[10px] text-text-muted">
          <span className="mb-1 block">{t('regenerate.method')}</span>
          <select className={input} value={method} disabled={busy} title={busyReason} onChange={event => setMethod(event.target.value)}>
            <optgroup label={t('regenerate.groupCloud')}>
              <option value="minimax:image-01">{t('regenerate.methodMiniMax')}</option>
            </optgroup>
            <optgroup label={t('regenerate.groupLocal')}>
              {missingLocalModel && (
                <option value={method}>{t('regenerate.methodLocalMissing', { model })}</option>
              )}
              {localModels.map(item => (
                <option key={item.model_type} value={`maestro:${item.model_type}`}>
                  {t('regenerate.methodLocal', { name: item.name })}
                </option>
              ))}
            </optgroup>
          </select>
        </label>

        {isMiniMax && (
          <label className="block text-[10px] text-text-muted">
            <span className="mb-1 block">{t('regenerate.ratio')}</span>
            <select className={input} value={ratio} disabled={busy} title={busyReason} onChange={event => setRatio(event.target.value as MiniMaxAspectRatio)}>
              {MINIMAX_ASPECT_RATIOS.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
            <span className="mt-1 block text-[9px]">{t('regenerate.ratioHint')}</span>
          </label>
        )}

        <label className="block text-[10px] text-text-muted">
          <span className="mb-1 block">{t('regenerate.reference')}</span>
          <select className={input} value={reference} disabled={busy} title={busyReason} onChange={event => setReference(event.target.value)}>
            <option value="auto">
              {automatic
                ? t('regenerate.referenceAuto', { name: automatic.name })
                : t('regenerate.referenceAutoNone')}
            </option>
            <option value="">{t('regenerate.referenceNone')}</option>
            {choices.map(choice => (
              <option key={choice.characterId} value={choice.characterId}>{choice.name}</option>
            ))}
          </select>
          {initial.reference === '' && (
            <span className="mt-1 block text-[9px]">{t('regenerate.referenceWasOff')}</span>
          )}
        </label>

        <label className="block text-[10px] text-text-muted">
          <span className="mb-1 flex items-center justify-between">
            <span>{t('regenerate.prompt')}</span>
            <button type="button" className="text-accent-blue hover:underline disabled:opacity-40" disabled={busy} title={busyReason}
              onClick={() => setPrompt(initial.prompt)}>
              {t('regenerate.restore')}
            </button>
          </span>
          <textarea className={`${input} font-mono leading-relaxed`} rows={11} value={prompt} disabled={busy} title={busyReason}
            onChange={event => setPrompt(event.target.value)} />
          <span className={`mt-1 block text-[9px] ${overLimit ? 'text-red-400' : ''}`}>
            {t('regenerate.counter', { count: prompt.length, limit: MINIMAX_PROMPT_LIMIT })}
            {overLimit ? ` ${t('regenerate.overLimit', { limit: MINIMAX_PROMPT_LIMIT })}` : ''}
          </span>
          <span className="mt-1 block text-[9px]">{t('regenerate.promptHint')}</span>
        </label>

        <label className="flex items-center gap-2 text-[11px] text-text-secondary">
          <input type="checkbox" checked={keepFrame} disabled={busy} title={busyReason} onChange={event => setKeepFrame(event.target.checked)} />
          {t('regenerate.keepFrame')}
        </label>
        {initial.promptIsPlanPrompt && (
          <label className="flex items-center gap-2 text-[11px] text-text-secondary">
            <input type="checkbox" checked={saveToPlan} disabled={busy} title={busyReason} onChange={event => setSaveToPlan(event.target.checked)} />
            {t('regenerate.saveToPlan')}
          </label>
        )}

        {message && (
          <p className="flex items-center gap-2 rounded-md border border-accent-blue/30 bg-accent-blue/5 p-2 text-[11px] text-text-secondary">
            {busy && <Loader2 size={12} className="animate-spin" />}{message}
          </p>
        )}
        {error && <p className="rounded-md border border-red-500/40 bg-red-950/30 p-2 text-[11px] text-red-300">{error}</p>}
      </div>
      <div className="flex items-center gap-2 border-t border-border px-4 py-3">
        <span className="text-[10px] text-text-muted">
          {isMiniMax ? t('regenerate.costMiniMax') : t('regenerate.costLocal')}
        </span>
        <button className={`${button} ml-auto`} onClick={close} disabled={busy} title={busyReason}>{t('regenerate.close')}</button>
        <button className={`${button} border-accent-blue/60 text-accent-blue`} onClick={submit} disabled={Boolean(submitReason)} title={submitReason}>
          {busy ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
          {before ? t('regenerate.again') : t('regenerate.submit')}
        </button>
      </div>
    </Backdrop>
  )
}

function PicturePreview({ before, currentAsset }: { before: string | null; currentAsset: RegenerationTarget['asset'] }) {
  const { t } = useUiTranslation('comics')
  const shownNow = currentAsset?.thumbnail || currentAsset?.source
  return (
    <div className="flex gap-3">

      {before && (
        <figure className="w-24 shrink-0 text-[10px] text-text-muted">
          <img src={before} alt="" className="h-28 w-24 rounded border border-border object-cover" />
          <figcaption className="mt-1">{t('regenerate.before')}</figcaption>
        </figure>
      )}
      <figure className="w-24 shrink-0 text-[10px] text-text-muted">
        {shownNow
          ? <img src={shownNow} alt="" className="h-28 w-24 rounded border border-border object-cover" />
          : <div className="grid h-28 w-24 place-items-center rounded border border-dashed border-border p-1 text-center">{t('regenerate.noImage')}</div>}
        <figcaption className="mt-1">{before ? t('regenerate.after') : t('regenerate.current')}</figcaption>
      </figure>
      <p className="text-[11px] leading-relaxed text-text-muted">
        {currentAsset
          ? t('regenerate.madeWith', {
            provider: currentAsset.provider || currentAsset.kind,
            model: currentAsset.model || '—',
          })
          : t('regenerate.noImageHint')}
      </p>
    </div>
  )
}

function Backdrop({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const { t } = useUiTranslation('comics')
  return (
    <div className="fixed inset-0 z-[2100] flex items-center justify-center bg-black/70 p-4" onMouseDown={onClose}>
      <div
        className="w-full max-w-xl overflow-hidden rounded-xl border border-border bg-bg-secondary shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-label={t('regenerate.title')}
        onMouseDown={event => event.stopPropagation()}
      >
        {children}
      </div>
    </div>
  )
}
