import { useEffect, useRef, useState } from 'react'
import { Copy, PencilLine, Wrench } from 'lucide-react'
import { generateLlmText } from '../../api/llm'
import { templateCommand } from '../../api/world3dWorkspace'
import { useUiTranslation } from '../../i18n'
import { drawingPrompt, drawingText, writtenField, type WorkshopForm } from './worldWorkshop'

type Props = { form: WorkshopForm; workspace: string; problem: string; onChange: (form: WorkshopForm) => void }

const BOX = 'block w-full rounded-lg border border-border bg-bg-primary p-2 text-sm text-text-primary'
const BUTTON = 'inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 text-xs font-medium disabled:opacity-50'

/** Describe an object or a puppet, let the configured text model write its strokes or its card, and build it. Any other chat works too: copy, paste. */
export function WorldWorkshopDrawing({ form, workspace, problem, onChange }: Props) {
  const { t } = useUiTranslation('scene3dEditor')
  const active = useRef<AbortController | null>(null)
  const written = writtenField(form)
  const puppet = written === 'card'
  const latest = useRef(form)
  const [status, setStatus] = useState<'' | 'writing' | 'copied'>('')
  const [error, setError] = useState('')
  useEffect(() => { latest.current = form })
  useEffect(() => () => active.current?.abort(), [])

  const run = async (work: (guide: string, signal: AbortSignal) => Promise<void>) => {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setError('')
    try {
      const { guide } = await templateCommand<{ guide: string }>('world3d.workshop.catalog',
        { workspace, ...(puppet ? { guide: 'puppet' } : { guide: form.subject, finish: form.finish || 'ps2plus' }) }, t('workshop.error'), controller.signal)
      await work(guide, controller.signal)
    } catch (reason) {
      setStatus('')
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      active.current = null
    }
  }
  const write = (fix: string) => {
    setStatus('writing')
    return run(async (guide, signal) => {
      const text = await generateLlmText({
        system_prompt: guide, prompt: drawingPrompt(form, fix), max_new_tokens: 8000, temperature: 0.6, signal,
      })
      if (signal.aborted) return
      onChange({ ...latest.current, [written]: drawingText(text) })
      setStatus('')
    })
  }
  const copy = () => run(async guide => {
    await navigator.clipboard.writeText(`${guide}\n\n${drawingPrompt(form, '')}`)
    setStatus('copied')
  })
  const writing = status === 'writing'
  const ready = !!form.idea.trim() && !writing
  const note = status || (form.idea.trim() ? '' : 'describe')
  return <div className="space-y-2">
    <label className="block space-y-1">
      <span className="text-xs font-medium text-text-secondary">{t(puppet ? 'workshop.puppet.idea' : 'workshop.draw.idea')}</span>
      <textarea data-testid="workshop-idea" rows={2} maxLength={1000} className={BOX} value={form.idea}
        placeholder={t(puppet ? 'workshop.puppet.example' : 'workshop.draw.example')} onChange={event => onChange({ ...form, idea: event.target.value })} />
    </label>
    <div className="flex flex-wrap gap-2">
      <button type="button" data-testid="workshop-write" className={BUTTON} aria-describedby="workshop-draw-status" disabled={!ready} onClick={() => void write('')}>
        <PencilLine size={14} aria-hidden="true" />{t(puppet ? 'workshop.puppet.write' : 'workshop.draw.write')}
      </button>
      {problem && form[written] && <button type="button" data-testid="workshop-fix" className={BUTTON} aria-describedby="workshop-draw-status" disabled={writing} onClick={() => void write(problem)}>
        <Wrench size={14} aria-hidden="true" />{t(puppet ? 'workshop.puppet.fix' : 'workshop.draw.fix')}
      </button>}
      <button type="button" className={BUTTON} aria-describedby="workshop-draw-status" disabled={!ready} onClick={() => void copy()}>
        <Copy size={14} aria-hidden="true" />{t('workshop.draw.copy')}
      </button>
    </div>
    <p role="status" id="workshop-draw-status" className="text-xs text-text-secondary">{note && t(`workshop.${puppet ? 'puppet' : 'draw'}.${note}`)}</p>
    {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
    <label className="block space-y-1">
      <span className="text-xs font-medium text-text-secondary">{t(puppet ? 'workshop.puppet.card' : 'workshop.draw.strokes')}</span>
      <textarea data-testid="workshop-drawing" rows={7} spellCheck={false} aria-describedby="workshop-draw-status" disabled={writing} className={`${BOX} font-mono text-xs`} value={form[written]}
        placeholder={t(puppet ? 'workshop.puppet.paste' : 'workshop.draw.paste')} onChange={event => onChange({ ...form, [written]: event.target.value })} />
    </label>
  </div>
}
