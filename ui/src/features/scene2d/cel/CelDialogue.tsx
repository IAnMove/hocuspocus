import { useEffect, useRef, useState } from 'react'
import { useUiTranslation } from '../../../i18n'
import { assembleDialogue, rehearsalCast, rehearsalTakes, type Reading, type Role, type Stage, type Take } from '../../../lib/scene2d/cel/rehearsal'
import { PALETTES } from '../../../lib/scene2d/cel/contract'
import { cels } from '../../../lib/scene2d/cel/studio'
import type { AnimatorLayer, AnimatorScene } from '../../../lib/scene2d/types'
import { Framing } from './CelMonitor'
import { readTake } from './readVoice'
import { button, field, highlight, useCelLabel } from './labels'

type Props = {
  scene: AnimatorScene; workspace: string; onSeek: (seconds: number) => void; onSelect: (id: string) => void
  onUpdate: (change: (scene: AnimatorScene) => AnimatorScene) => void
}
function Cast({ label, all, value, onChange }: { label: string; all: AnimatorLayer[]; value: number; onChange: (i: number) => void }) {
  const t = useCelLabel()
  return <label>{label}<select className={field} value={value} onChange={event => onChange(+event.target.value)}>
    {all.map((actor, index) => <option key={index} value={index}>{actor.name} · {cels.includes(actor) ? t('sample') : t('inScene')}</option>)}
  </select></label>
}
function Queue({ takes, change }: { takes: Take[]; change: (takes: Take[]) => void }) {
  const t = useCelLabel()
  const swap = (i: number, j: number) => {
    const next = [...takes]
    next[i] = takes[j]; next[j] = takes[i]; change(next)
  }
  return <div className="max-h-52 space-y-1 overflow-y-auto">
    {takes.map(({ track, role }, i) => <div key={track.id} className="flex items-center gap-1">
      <span className="min-w-0 flex-1 truncate" title={track.filename}>{i + 1} · {track.name}</span>
      <select className={field + ' max-w-28'} aria-label={t('role') + ' ' + (i + 1)} value={role} onChange={e =>
        change(takes.map((take, n) => n === i ? { ...take, role: e.target.value as Role } : take))}>
        <option value="a">{t('characterA')}</option><option value="b">{t('characterB')}</option><option value="keep">{t('leave')}</option>
      </select>
      <button type="button" className={button} aria-label={t('earlier') + ' ' + (i + 1)} disabled={!i}
        title={i ? t('earlier') : t('alreadyFirst')} onClick={() => swap(i, i - 1)}>↑</button>
      <button type="button" className={button} aria-label={t('later') + ' ' + (i + 1)} disabled={i + 1 === takes.length}
        title={i + 1 === takes.length ? t('alreadyLast') : t('later')} onClick={() => swap(i, i + 1)}>↓</button>
    </div>)}
  </div>
}
function Result({ draft, apply }: { draft: AnimatorScene; apply: () => void }) {
  const t = useCelLabel()
  const { t: format } = useUiTranslation('scene3d')
  const elapsed = (n: number) => format('recipe.shotDuration', { seconds: n.toFixed(2) })
  const keys = draft.layers.find(l => l.type === 'camera')?.animation.keyframes ?? []
  const starts = keys.filter((_, i) => i === 0 || keys[i - 1].curve === 'hold')
  return <div className="space-y-1 rounded border border-cyan-300/30 p-2" role="group" aria-label={t('previewDraft')}>
    <p>{t('previewDraft')} · {elapsed(draft.duration)} · {starts.length} {t('cutCount')}</p>
    <div className="flex gap-1 overflow-x-auto">{starts.map(({ time }, i) =>
      <div key={time} className="w-28 shrink-0"><Framing small scene={draft} seconds={(time + (starts[i + 1]?.time ?? draft.duration)) / 2} />
        {i + 1} · {elapsed(time)}</div>)}</div>
    <p className="text-amber-300">{t('mountHint')}</p>
    <button className={highlight} type="button" onClick={apply}>{t('mount')}</button>
  </div>
}
function Setup(props: Props & { inputs: Take[] }) {
  const { scene, workspace, inputs, onUpdate, onSelect, onSeek } = props
  const t = useCelLabel(), all = rehearsalCast(scene)
  const [a, setA] = useState(0), [b, setB] = useState(cels.includes(all[1]) && all[0].name === all[1].name ? 2 : 1)
  const [set, setPlace] = useState<Stage['set']>('station')
  const [palette, setPalette] = useState<Stage['palette']>('night')
  const [reverse, setReverse] = useState(true)
  const [order, setOrder] = useState(() => inputs.map(({ track, role }) => ({ id: track.id, role })))
  const [progress, setProgress] = useState(0), [error, setError] = useState('')
  const [result, setResult] = useState<{ source: AnimatorScene; draft: AnimatorScene }>()
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [workspace, scene])
  const takes = order.map(({ id, role }) => ({ ...inputs.find(t => t.track.id === id)!, role }))
  const lines = takes.filter(t => t.role !== 'keep')
  const preview = result?.source === scene ? result.draft : undefined
  function dirty() { setResult(undefined); setError('') }
  async function prepare(energy: boolean) {
    const job = new AbortController()
    pending.current = job
    dirty()
    const readings: Reading[] = []
    try {
      for (const take of lines) {
        setProgress(readings.length + 1)
        readings.push(await readTake(take, workspace, energy, job.signal))
      }
      job.signal.throwIfAborted()
      const draft = assembleDialogue(scene, readings, { a: all[a], b: all[b], reverse, set, palette })
      setResult({ source: scene, draft })
    } catch {
      if (!job.signal.aborted) setError(readings.length === lines.length ? t('tooLong') : t('failure') + ' · ' + lines[readings.length].track.name)
    } finally {
      if (pending.current === job) { pending.current = null; setProgress(0) }
    }
  }
  function apply(draft: AnimatorScene) {
    onUpdate(current => current === scene ? draft : current)
    onSelect('cast-a'); onSeek(0); dirty()
  }
  return <div className="mt-2 space-y-2">
    <p>{t('assembleHint')}</p>
    <fieldset disabled={!!progress} title={progress ? t('analyzing') : undefined} onChange={dirty} className="min-w-0 space-y-2">
      <div className="grid grid-cols-2 gap-1">
        <Cast label={t('characterA')} all={all} value={a} onChange={setA} />
        <Cast label={t('characterB')} all={all} value={b} onChange={setB} />
        <label>{t('setting')}<select className={field} value={set} onChange={e => setPlace(e.target.value as Stage['set'])}>
          <option value="station">{t('catalog.station')}</option><option value="roof">{t('catalog.roof')}</option>
          <option value="carriage">{t('catalog.carriage')}</option>
        </select></label>
        <label>{t('palette')}<select className={field} value={palette} onChange={e => setPalette(e.target.value as Stage['palette'])}>
          {PALETTES.map(p => <option key={p} value={p}>{t('option.' + p)}</option>)}
        </select></label>
      </div>
      <label className="flex items-center gap-2"><input type="checkbox" checked={reverse} onChange={e => setReverse(e.target.checked)} />{t('showShoulders')}</label>
      <Queue takes={takes} change={list => { dirty(); setOrder(list.map(({ track, role }) => ({ id: track.id, role }))) }} />
      {!lines.length || lines.length > 64 ? <p>{t('lineCount')}</p> : <div className="flex flex-wrap gap-1">
        <button className={highlight} type="button" onClick={() => void prepare(false)}>{t('autoRead')}</button>
        <button className={button} type="button" onClick={() => void prepare(true)}>{t('quickRead')}</button>
      </div>}
    </fieldset>
    {!!progress && <div role="status">{t('analyzing')} {progress} / {lines.length} <button type="button" className={button}
      onClick={() => pending.current?.abort()}>{t('cancel')}</button></div>}
    {error && <p role="alert" className="text-amber-300">{error}</p>}
    {preview && <Result draft={preview} apply={() => apply(preview)} />}
  </div>
}
function Eligible(props: Props) {
  const t = useCelLabel()
  if (props.scene.layers.some(l => l.locked)) return <p>{t('locked')}</p>
  const inputs = rehearsalTakes(props.scene)
  if (!inputs.length) return <p>{t('attach')}</p>
  const cast = rehearsalCast(props.scene).map(l => l.id)
  const key = JSON.stringify([props.workspace, cast, inputs.map(({ track }) => [track.id, track.filename])])
  return <Setup key={key} inputs={inputs} {...props} />
}
export function CelDialogue(props: Props) {
  const t = useCelLabel(), [open, setOpen] = useState(false)
  return <details onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer py-1 text-cyan-200">{t('assemble')}</summary>
    {open && <Eligible {...props} />}
  </details>
}
