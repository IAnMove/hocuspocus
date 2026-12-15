import { useMemo, useState } from 'react'
import type { AnimatorLayer, AnimatorScene } from '../../../lib/scene2d/types'
import { bindVoice, cels, celStarter, insertCel, setCel } from '../../../lib/scene2d/cel/studio'
import { carrySceneSidecars } from '../../../lib/sceneNarrative'
import { CelInspector } from './CelInspector'
import { AnimeScript } from './AnimeScript'
import { CelDialogue } from './CelDialogue'
import { CelMonitor } from './CelMonitor'
import { CelPreview } from './CelPreview'
import { ShotPlanner } from './ShotPlanner'
import { button, highlight, useCelLabel } from './labels'

type Props = {
  scene: AnimatorScene; selected: AnimatorLayer | null; workspace: string; seconds: number; busy: boolean
  playing: boolean; onPlay: (time: number) => void
  makeId: () => string; onSelect: (id: string) => void; onSeek: (time: number) => void
  onUpdate: (change: (scene: AnimatorScene) => AnimatorScene) => void
}

function Starter({ scene, onUpdate, onSelect, onSeek }: Props) {
  const t = useCelLabel(), [confirm, setConfirm] = useState(false)
  const locked = scene.layers.some(layer => layer.locked)
  function start() {
    if ((scene.layers.length || scene.texts?.length || scene.audioTracks?.length || scene.sfx?.length) && !confirm) {
      setConfirm(true)
      return
    }
    const next = { ...celStarter(scene.width, scene.height), audioMix: scene.audioMix }
    onUpdate(current => carrySceneSidecars(current, next))
    onSelect('cel-pilot'); onSeek(0); setConfirm(false)
  }
  return <div className="flex flex-wrap items-center gap-1">
    {confirm && <p className="w-full text-amber-300">{t('confirm')}</p>}
    <button className={highlight} type="button" onClick={start} disabled={locked} title={locked ? t('locked') : t('starter')}>
      {confirm ? t('replace') : t('starter')}
    </button>
    {confirm && <button className={button} type="button" onClick={() => setConfirm(false)}>{t('cancel')}</button>}
    {locked && <span>{t('locked')}</span>}
  </div>
}
function sampleClass(layer: AnimatorLayer) {
  switch (layer.cel?.kind) {
    case 'actor': return 'origin-top scale-[2.4]'
    case 'fireflies': case 'petals': case 'rain': case 'snow': return 'scale-[3.6] brightness-200'
    case 'light': case 'rays': case 'speed': return 'brightness-200'
    case 'echo': return 'scale-[2.4] brightness-200'
    case 'shadow': return 'bg-[#ffca82]'
    default: return ''
  }
}
function sampleTime(layer: AnimatorLayer) {
  switch (layer.cel?.kind) {
    case 'train': return 8.5
    case 'whale': return 8
    case 'echo': return 1.08
    case 'light': return 2.5
    default: return 3.2
  }
}
function Shelf({ scene, onUpdate, makeId, onSelect }: Props) {
  const t = useCelLabel(), full = scene.layers.length >= 500
  const [open, setOpen] = useState(false)
  const sample = useMemo(() => celStarter(320, 180), [])
  const plates = useMemo(() => cels.map(layer => {
    const c = layer.cel
    return c?.kind === 'rain' || c?.kind === 'petals' || c?.kind === 'snow' ? { ...layer, cel: { ...c, intensity: 2 } } : layer
  }), [])
  const add = (preset: AnimatorLayer, name: string) => {
    const id = makeId()
    onUpdate(current => insertCel(current, preset, id, name))
    onSelect(id)
  }
  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer py-1 text-text-primary">{t('shelf')}</summary>
    <div className="mt-1 grid grid-cols-[repeat(auto-fit,minmax(78px,1fr))] gap-1">
      {open && cels.map((layer, index) => {
        const name = t('catalog.' + layer.id.slice(4))
        const time = sampleTime(layer)
        return <button type="button" key={layer.id} onClick={() => add(layer, name)} disabled={full}
          title={full ? t('full') : name} className={button + ' truncate'}>
          <span className="relative my-1 block aspect-video overflow-hidden rounded bg-[#171c37]">
            <span className={'absolute inset-0 ' + sampleClass(layer)}>
              <CelPreview scene={sample} layer={plates[index]} seconds={time} width={520} interactive={false} />
            </span>
          </span>
          {name}
        </button>
      })}
    </div>
  </details>
}
function Controls(props: Props & { layers: AnimatorLayer[] }) {
  const { scene, layers, workspace, selected, seconds, onSelect, onUpdate, onSeek, busy } = props
  const t = useCelLabel()
  const label = (l: AnimatorLayer) => cels.some(p => p.id === l.id && p.name === l.name) ? t('catalog.' + l.id.slice(4)) : l.name
  return <fieldset className="min-w-0 space-y-2" disabled={busy} title={busy ? t('busy') : t('studio')}>
      <Starter {...props} />
      <AnimeScript {...props} />
      <CelDialogue {...props} />
      <Shelf {...props} />
      {layers.length > 0 && <div className="flex flex-wrap gap-1 border-t border-border pt-2">
        {layers.map(layer => <button key={layer.id} className={(layer.id === selected?.id ? highlight : button) + ' max-w-full truncate'}
          type="button" onClick={() => onSelect(layer.id)}>{label(layer)}</button>)}
      </div>}
      {selected?.type === 'cel' && <CelInspector key={workspace + ':' + selected.id} layer={selected} scene={scene} seconds={seconds}
        workspace={workspace} onSeek={onSeek} onChange={cel => onUpdate(current => setCel(current, selected.id, cel))}
        onDesign={look => onUpdate(current => {
          const actor = current.layers.find(l => l.id === selected.id)?.cel
          return actor?.kind === 'actor' ? setCel(current, selected.id, { ...actor, ...look }) : current
        })}
        onVoice={(id, voice) => onUpdate(current => bindVoice(current, selected.id, id, voice))} />}
      <details className="border-t border-border pt-2">
        <summary className="cursor-pointer text-text-primary">{t('shots')}</summary>
        <ShotPlanner {...props} selectedId={selected?.id} />
      </details>
    </fieldset>
}
export function CelStudio(props: Props) {
  const t = useCelLabel()
  const [open, setOpen] = useState(false)
  const layers = props.scene.layers.filter(l => l.type === 'cel')
  return <section className="my-2 rounded-lg border border-cyan-300/20 bg-cyan-400/[.025] text-[11px] text-text-muted" data-testid="cel-studio">
    <button type="button" aria-expanded={open} className="flex w-full items-center gap-2 p-2 text-left" onClick={() => setOpen(v => !v)}>
      <span className="font-semibold text-cyan-200">{t('studio')}</span>
      <span className="ml-auto text-[10px]">{t('subtitle')}</span>
      <span aria-hidden="true">{open ? '−' : '+'}</span>
    </button>
    {open && <div className="grid gap-2 px-2 pb-2" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,360px),1fr))' }}>
      {layers.length > 0 && <CelMonitor {...props} />}
      <Controls {...props} layers={layers} />
    </div>}
  </section>
}
