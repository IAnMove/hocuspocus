import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowRight, Boxes, CircleCheck, RefreshCw } from 'lucide-react'
import { templateCommand } from '../../api/world3dWorkspace'
import { useUiTranslation } from '../../i18n'
import type { Scene3DDeskModel } from './scene3dDeskModel'
import { WorldWorkshopDrawing } from './WorldWorkshopDrawing'
import { WorldWorkshopFields } from './WorldWorkshopFields'
import {
  canBuild, starter, workshopEdit, workshopRequest,
  type WorkshopCatalog, type WorkshopForm, type WorkshopMode, type WorkshopProvider, type WorkshopReply,
} from './worldWorkshop'

const CONFIG_HELP = 'python scripts/world_workshop.py configure --help'

function Provider({ name, tool }: { name: string; tool: WorkshopProvider }) {
  const { t } = useUiTranslation('scene3dEditor')
  return <span className="inline-flex min-w-0 items-center gap-1 text-xs text-text-secondary">
    {tool.available && <CircleCheck size={14} className="text-emerald-400" aria-hidden="true" />}
    <strong>{name}</strong>
    {tool.available ? tool.presets?.length : t(`workshop.setup.${tool.reason}` as 'workshop.setup.engine', { defaultValue: t('workshop.setup.engine') })}
  </span>
}

function useCatalog(workspace: string) {
  const { t } = useUiTranslation('scene3dEditor')
  const [attempt, retry] = useState(0)
  const [catalog, setCatalog] = useState<WorkshopCatalog>()
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    templateCommand<WorkshopCatalog>('world3d.workshop.catalog', { workspace }, t('workshop.error'), signal)
      .then(reply => { if (!signal.aborted) setCatalog(reply) })
      .catch(reason => { if (!signal.aborted) setError(String(reason.message || reason)) })
    return () => controller.abort()
  }, [workspace, attempt, t])
  return { catalog, error, reload: () => { setError(''); setCatalog(undefined); retry(n => n + 1) } }
}

export function WorldWorkshopPanel({ model }: { model: Scene3DDeskModel }) {
  const { t } = useUiTranslation('scene3dEditor')
  const { catalog, error, reload } = useCatalog(model.workspace)
  const providers = catalog?.providers
  const usable = providers?.skell.available || providers?.lowpoly64.available
  return <section aria-label={t('workshop.title')} data-testid="world-workshop" className="space-y-3 pb-2 pt-1 text-sm text-text-primary">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="inline-flex items-center gap-2 font-semibold"><Boxes size={18} aria-hidden="true" />{t('workshop.title')}</h3>
      {providers && <div className="flex flex-wrap gap-3">
        <Provider name="Skell" tool={providers.skell} />
        <Provider name="LowPoly64" tool={providers.lowpoly64} />
      </div>}
      <button type="button" className="rounded-lg border border-border p-2" aria-label={t('workshop.refresh')} title={t('workshop.refresh')} onClick={reload}>
        <RefreshCw size={15} aria-hidden="true" />
      </button>
    </div>
    {error && <p role="alert" className="text-red-300">{error}</p>}
    {!error && !catalog && <p role="status">{t('workshop.loading')}</p>}
    {catalog && usable && <Builder catalog={catalog} model={model} />}
    {providers && (!providers.skell.available || !providers.lowpoly64.available) &&
      <details open={!usable} className="rounded-xl border border-border p-3 text-xs leading-5 text-text-secondary">
        <summary className="cursor-pointer font-semibold text-text-primary">{t('workshop.install')}</summary>
        <p className="mt-2">{t('workshop.installHint')}</p>
        <code className="break-all">{CONFIG_HELP}</code>
        <p className="mt-1">{t('workshop.guide')}</p>
      </details>}
  </section>
}

function useAssembly(model: Scene3DDeskModel) {
  const { t } = useUiTranslation('scene3dEditor')
  const active = useRef<AbortController | null>(null)
  const current = useRef(model)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useLayoutEffect(() => { current.current = model })
  useEffect(() => () => active.current?.abort(), [])
  const assemble = async (form: WorkshopForm) => {
    if (active.current || model.editingLocked || !canBuild(form)) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    const id = globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2)
    try {
      const { operation, input } = workshopRequest(form, model.sceneDoc)
      const reply = await templateCommand<WorkshopReply>(operation, { ...input, workspace: model.workspace },
        t('workshop.error'), controller.signal, `workshop-${id}`)
      if (controller.signal.aborted) return
      const now = current.current
      if (now.editingLocked || now.generation !== model.generation || now.sceneDoc !== model.sceneDoc) {
        setError(t('workshop.changed'))
        return
      }
      const edit = workshopEdit(now.sceneDoc, reply, `model-${id}`)
      if (!edit) throw new Error(t('workshop.error'))
      now.setPlaying(false)
      now.applyScene(edit.document)
      if (reply.scene) now.setCatalogs({})
      now.setFrame(0)
      now.selectSlot(edit.selected)
      now.closePicker()
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      active.current = null
    }
  }
  return { busy, error, assemble }
}

function Builder({ catalog, model }: { catalog: WorkshopCatalog; model: Scene3DDeskModel }) {
  const { t } = useUiTranslation('scene3dEditor')
  const [form, set] = useState(() => starter(catalog))
  const { busy, error, assemble } = useAssembly(model)
  const modes: WorkshopMode[] = ['world']
  if (catalog.providers.skell.presets?.length) modes.push('actor')
  if (catalog.providers.lowpoly64.presets?.length) modes.push('prop')
  if (catalog.providers.lowpoly64.finishes?.length) modes.push('draw')
  if (catalog.providers.lowpoly64.puppets?.length) modes.push('puppet')
  const full = form.mode !== 'world' && model.sceneDoc.slots.length >= 24
  const hint = busy ? 'building' : full ? 'full' : !canBuild(form) ? (form.mode === 'draw' ? 'undrawn' : form.mode === 'puppet' ? 'uncarded' : 'empty') : form.mode === 'world' ? 'replace' : 'append'
  return <form className="space-y-3" onSubmit={event => { event.preventDefault(); void assemble(form) }}>
    <fieldset disabled={busy || model.editingLocked} aria-describedby="workshop-status" className="min-w-0 space-y-3">
      <div className="flex flex-wrap gap-1 rounded-xl bg-bg-primary p-1">
        {modes.map(mode => <button key={mode} type="button" aria-pressed={mode === form.mode} data-testid={`workshop-${mode}`}
          className="min-h-10 grow rounded-lg px-3 text-xs font-medium text-text-secondary aria-pressed:bg-cyan-400/15 aria-pressed:text-text-primary"
          onClick={() => set({ ...form, mode })}>{t(`workshop.mode.${mode}`)}</button>)}
      </div>
      <WorldWorkshopFields form={form} onChange={set} catalog={catalog} />
      {(form.mode === 'draw' || form.mode === 'puppet' && !form.puppet) && <WorldWorkshopDrawing key={form.mode} form={form} onChange={set} workspace={model.workspace} problem={error} />}
    </fieldset>
    {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
      <p role="status" id="workshop-status" className="min-w-40 flex-1 text-xs leading-5 text-text-secondary">{t(`workshop.${hint}`)}</p>
      <button type="submit" data-testid="workshop-build" disabled={busy || full || !canBuild(form) || model.editingLocked}
        aria-describedby="workshop-status" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-cyan-300/50 bg-cyan-400/15 px-4 text-sm font-medium disabled:opacity-50">
        {t(form.mode === 'world' ? 'workshop.compose' : 'workshop.add')}<ArrowRight size={16} aria-hidden="true" />
      </button>
    </div>
  </form>
}
