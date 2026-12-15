import { useLayoutEffect, useRef, useState } from 'react'
import { useUiTranslation } from '../../../i18n'
import { MAX_TILES, paintPose, sheetPlan, type SheetPlan, type Take } from '../../../lib/scene2d/cel/actingSheet'
import { button, field, useCelLabel } from './labels'
import { makeTakeFile } from './saveSheet'

function Samples({ take, plan }: { take: Take; plan: SheetPlan }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const count = Math.min(plan.count, 4)
  useLayoutEffect(() => {
    const c = ref.current?.getContext('2d')
    if (!c) return
    c.clearRect(0, 0, c.canvas.width, c.canvas.height)
    for (let i = 0; i < count; i++) {
      const index = Math.round(i * (plan.count - 1) / Math.max(1, count - 1))
      paintPose(c, take, plan.samples[index], 126 * i, 0, 180)
    }
  }, [take, plan, count])
  return <canvas aria-hidden ref={ref} width={126 * count} height={180}
    className="mx-auto max-h-32 max-w-full rounded bg-slate-800" />
}

function TakeControls({ take, workspace }: { take: Take; workspace: string }) {
  const t = useCelLabel()
  const { t: format } = useUiTranslation('scene3d')
  const [step, setStep] = useState<number>()
  const [count, setCount] = useState(MAX_TILES)
  const [status, setStatus] = useState('')
  const link = useRef<HTMLAnchorElement>(null)
  const plan = sheetPlan(take, count, step)
  const save = async (pack: boolean) => {
    setStatus('packing')
    try {
      const { filename, blob } = await makeTakeFile(take, plan, workspace, t('sheetReadme'), pack)
      const target = link.current
      if (!target) return
      const url = URL.createObjectURL(blob)
      target.download = filename
      target.href = url
      target.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setStatus(pack ? 'sheetSaved' : '')
    } catch { setStatus('sheetFailed') }
  }
  return <fieldset className="mt-2 space-y-2" disabled={status === 'packing'} title={status === 'packing' ? t('packing') : undefined}>
    <Samples take={take} plan={plan} />
    <label className="block">{t('sampleEvery')}
      <select className={field} value={step ?? 0} onChange={event => setStep(Number(event.target.value) || undefined)}>
        <option value="0">{t('sampleAuto')}</option>
        {[1, 2, 3].map(n => <option key={n}>{n}</option>)}
      </select>
    </label>
    <label className="block">{t('sampleCount')} · {plan.count} · {format('cel.sheetRate', { fps: plan.fps, seconds: plan.duration.toFixed(2) })}
      <input type="range" min={1} max={plan.limit} value={plan.count} aria-label={t('sampleCount')}
        onChange={event => setCount(event.target.valueAsNumber)} className="w-full" />
    </label>
    <p>{t('sheetHint')}</p>
    <div className="flex flex-wrap gap-1">
      <button type="button" className={button} onClick={() => void save(false)}>{t('posePng')}</button>
      <button type="button" className={button} onClick={() => void save(true)}>{t('sheetZip')}</button>
      <a hidden ref={link} />
    </div>
    {status && <p role="status">{t(status)}</p>}
  </fieldset>
}

export function CelSheet({ workspace, ...take }: Take & { workspace: string }) {
  const [open, setOpen] = useState(false)
  const t = useCelLabel()
  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer text-text-primary">{t('sheetTitle')}</summary>
    {open && <TakeControls take={take} workspace={workspace} />}
  </details>
}
