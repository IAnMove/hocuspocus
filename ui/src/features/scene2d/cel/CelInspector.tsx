import type { AnimatorLayer, AnimatorScene } from '../../../lib/scene2d/types'
import { layerTimeToSceneTime } from '../../../lib/sceneTimeline'
import { actingAt } from '../../../lib/scene2d/cel/acting'
import { ACTIONS, COSTUMES, HAIR, PALETTES, SWATCHES, VIEWS, type Actor, type Beat, type Cel, type Plate, type Voice } from '../../../lib/scene2d/cel/contract'
import { costume } from '../../../lib/scene2d/cel/face'
import { localFrame, writeBeat } from '../../../lib/scene2d/cel/studio'
import { EXPRESSIONS } from '../../scene3d/speech/types'
import { CelVoice } from './CelVoice'
import { CelDesign } from './CelDesign'
import { CelSheet } from './CelSheet'
import type { Design } from '../../../lib/scene2d/cel/design'
import { button, field, highlight, useCelLabel } from './labels'

type Inspector = {
  layer: AnimatorLayer; scene: AnimatorScene; seconds: number; workspace: string
  onDesign: (look: Design) => void
  onChange: (cel: Cel) => void; onVoice: (trackId: string, line?: Voice) => void; onSeek: (seconds: number) => void
}

function Slider({ name, value, min = -1, max = 1, change }: {
  name: string; value: number; min?: number; max?: number; change: (n: number) => void
}) {
  const t = useCelLabel()
  return <label className="block min-w-0">
    {t(name)}<span className="float-right tabular-nums">{value.toFixed(2)}</span>
    <input className="block h-4 w-full accent-cyan-400" type="range" min={min} max={max} step={.05} aria-label={t(name)} value={value} onChange={e => change(Number(e.target.value))} />
  </label>
}
function Choice<T extends string>({ name, value, values, change }: {
  name: string; value: T; values: readonly T[]; change: (value: T) => void
}) {
  const t = useCelLabel()
  return <label className="min-w-0">{t(name)}
    <select aria-label={t(name)} value={value} className={field} onChange={e => change(e.target.value as T)}>
      {values.map(option => <option value={option} key={option}>{t('option.' + option)}</option>)}
    </select>
  </label>
}
function Look({ actor, name, change, onDesign }: { actor: Actor; name: string; change: (a: Actor) => void; onDesign: Inspector['onDesign'] }) {
  const t = useCelLabel(), defaults = costume(actor)
  const colors = { ...defaults, hairColor: defaults.hair }
  return <details>
    <summary className="cursor-pointer text-text-primary">{t('design')}</summary>
    <div className="my-1 grid grid-cols-2 gap-2">
      <Choice name="palette" values={['unlit', ...PALETTES] as const} value={actor.lighting ?? 'unlit'}
        change={lighting => change({ ...actor, lighting: lighting === 'unlit' ? undefined : lighting })} />
      <Choice name="hair" values={HAIR} value={defaults.hairType} change={hair => change({ ...actor, hair })} />
      <Choice name="costume" values={COSTUMES} value={actor.costume ?? 'pilot'} change={costume => change({ ...actor, costume })} />
      <label><input type="checkbox" className="mr-1" aria-label={t('glasses')} checked={!!actor.glasses} onChange={e => change({ ...actor, glasses: e.target.checked })} />{t('glasses')}</label>
    </div>
    <div className="flex flex-wrap gap-2">
      {SWATCHES.map(k => <label key={k}>{t(k)}<input type="color" className="block h-6 w-9" aria-label={t(k)} value={colors[k]} onChange={e => change({ ...actor, [k]: e.target.value })} /></label>)}
    </div>
    <CelDesign actor={actor} name={name} onApply={onDesign} />
  </details>
}
function Direction({ actor, time, layer, onChange, onSeek }: Pick<Inspector, 'layer' | 'onChange' | 'onSeek'> & { actor: Actor; time: number }) {
  const t = useCelLabel(), beat = actingAt(actor, time + 1e-7).next
  const at = actor.beats?.find(b => Math.abs(b.time - time) < 1e-6)
  const edit = (patch: Partial<Beat>) => onChange(writeBeat(actor, time, patch))
  const full = !at && (actor.beats?.length ?? 0) >= 512
  return <>
    <div className="flex flex-wrap items-center gap-1">
      <strong className="mr-auto text-text-primary">{t('pose')} · {time.toFixed(2)}</strong>
      {at ? <button className={button} type="button" onClick={() => onChange({ ...actor, beats: actor.beats?.filter(b => b !== at) })}>{t('delete')}</button>
        : <button className={highlight} type="button" onClick={() => edit({})} disabled={full} title={full ? t('full') : t('add')}>{t('add')}</button>}
    </div>
    <div className="flex max-h-14 flex-wrap gap-1 overflow-y-auto">{actor.beats?.map(b => <button type="button" className={b === at ? highlight : button} key={b.time}
      onClick={() => onSeek(layerTimeToSceneTime(layer, b.time))}>{b.time.toFixed(2)} · {t('option.' + actingAt(actor, b.time).next.action)}</button>)}</div>
    <fieldset className="grid grid-cols-2 gap-x-3 gap-y-2" disabled={full} title={full ? t('full') : t('beatHint')}>
      <Choice name="action" value={beat.action} values={ACTIONS} change={action => edit({ action })} />
      <Choice name="expression" value={beat.expression} values={EXPRESSIONS} change={expression => edit({ expression })} />
      <Choice name="view" value={beat.view} values={VIEWS} change={view => edit({ view })} />
      <span className="self-end pb-1">{t('viewHint')}</span>
      <Slider name="lookX" value={beat.lookX} change={lookX => edit({ lookX })} />
      <Slider name="lookY" value={beat.lookY} change={lookY => edit({ lookY })} />
      <Slider name="eyelids" min={0} value={beat.eyelids} change={eyelids => edit({ eyelids })} />
      <Slider name="ease" min={0} max={3} value={at ? beat.transition : .32} change={transition => edit({ transition })} />
      <label>{t('exposure')}
        <select className={field} aria-label={t('exposure')} value={actor.exposure ?? 2} onChange={e => onChange({ ...actor, exposure: Number(e.target.value) as 1 | 2 | 3 })}>
          {[1, 2, 3].map(step => <option key={step}>{step}</option>)}
        </select>
      </label>
    </fieldset>
    <p>{t('beatHint')}</p>
    <div className="flex flex-wrap items-center gap-2">
      <button className={button} type="button" onClick={() => onChange({ ...actor, facing: actor.facing === 'left' ? 'right' : 'left' })}>{t('flip')}</button>
      <label><input type="checkbox" className="mr-1" aria-label={t('inPlace')} checked={!!actor.inPlace} onChange={e => onChange({ ...actor, inPlace: e.target.checked })} />{t('inPlace')}</label>
      <label><input type="checkbox" className="mr-1" checked={!!actor.seated} onChange={e => onChange({ ...actor, seated: e.target.checked })} />{t('seated')}</label>
    </div>
    {actor.seated && <p>{t('seatHint')}</p>}
  </>
}
const colors = { aurora: '#55ffc4', lighthouse: '#ffcd72', train: '#ff745c', comet: '#abf7ff', petals: '#ffcad3', rain: '#cbe5ff', snow: '#fffcf0', fireflies: '#ffcd48', whale: '#409bbb', shadow: '#15193f', echo: '#ffefbf', brush: '#fff2a1', light: '#ffcd83', signal: '#ffe58c', rays: '#fff3cd', speed: '#fff3cd' }
const periods = { chime: 3.8, wisteria: 5.6, reeds: 4.7, straps: 3.4, aurora: 14, lighthouse: 6, roof: 2, carriage: 8, train: 10, comet: 7, petals: 9, rain: 1.8, snow: 12, fireflies: 12, whale: 16, shadow: 8, echo: 2, brush: 1.8, light: 5, signal: 6, rays: .68, speed: .68 }
function Surface({ plate, change }: { plate: Plate; change: (p: Plate) => void }) {
  const t = useCelLabel()
  const painted = ['sky', 'harbor', 'platform', 'train', 'roof', 'carriage', 'pier', 'lighthouse', 'chime', 'reeds', 'wisteria', 'straps'].includes(plate.kind)
  const tint = colors[plate.kind as keyof typeof colors]
  const period = periods[plate.kind as keyof typeof periods]
  const intensity = !['roof', 'platform'].includes(plate.kind)
  const particles = ['rain', 'snow', 'fireflies', 'whale', 'shadow', 'brush', 'petals', 'speed', 'rays', 'light'].includes(plate.kind)
  return <>
    {painted && <Choice name="palette" values={PALETTES} value={plate.palette ?? 'dusk'} change={palette => change({ ...plate, palette })} />}
    {tint && <label className="flex items-center gap-2">{t('tint')}<input type="color" aria-label={t('tint')} value={plate.color ?? tint} onChange={e => change({ ...plate, color: e.target.value })} /></label>}
    {intensity && <Slider name="intensity" value={plate.intensity ?? 1} min={0} max={particles ? 2 : 1} change={intensity => change({ ...plate, intensity })} />}
    {period && <Cycle plate={plate} period={period} change={change} />}
  </>
}
function Cycle({ plate, period, change }: { plate: Plate; period: number; change: (p: Plate) => void }) {
  const shift = plate.shift ?? 0
  return <>
    <Slider name="period" min={.25} max={Math.max(24, plate.period ?? 0)} value={plate.period ?? period} change={period => change({ ...plate, period })} />
    <Slider name="shift" min={Math.min(-24, shift)} max={Math.max(24, shift)} value={shift} change={shift => change({ ...plate, shift })} />
  </>
}
export function CelInspector(props: Inspector) {
  const { layer, seconds, scene, workspace, onVoice, onChange, onSeek } = props
  const cel = layer.cel, t = useCelLabel()
  if (!cel || layer.type !== 'cel') return null
  const time = localFrame(layer, seconds, scene.fps ?? 30)
  const direction = ['comet', 'train', 'speed'].includes(cel.kind)
  const wind = !direction && !['platform', 'harbor', 'rays', 'brush', 'signal', 'lighthouse'].includes(cel.kind)
  return <fieldset className="min-w-0 space-y-2 text-[11px] text-text-muted" disabled={layer.locked} title={layer.locked ? t('locked') : layer.name}>
    <legend className="font-medium text-cyan-200">{layer.name}</legend>
    {cel.kind === 'actor' ? <>
      <Direction actor={cel} layer={layer} time={time} onChange={onChange} onSeek={onSeek} />
      <Look actor={cel} change={onChange} name={layer.name} onDesign={props.onDesign} />
      <CelSheet workspace={workspace} actor={cel} layer={layer} scene={scene} seconds={seconds} />
      <CelVoice workspace={workspace} actor={cel} scene={scene} seconds={seconds} onVoice={onVoice} onSeek={onSeek} />
    </> : <Surface plate={cel} change={onChange} />}
    {direction && <button className={button} type="button" onClick={() => onChange({ ...cel, wind: (cel.wind ?? 1) < 0 ? 1 : -1 })}>{t('reverse')}</button>}
    {wind && <Slider name="wind" min={-2} max={2} value={cel.wind ?? .65} change={value => onChange({ ...cel, wind: value })} />}
    <label className="flex items-center gap-2"><input type="checkbox" checked={!!cel.reducedMotion} aria-label={t('reduce')} onChange={e => onChange({ ...cel, reducedMotion: e.target.checked })} />{t('reduce')}</label>
  </fieldset>
}
