import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { addCamera, MOVES, planCamera, type Move, type Shot } from '../../../lib/scene2d/cel/shots'
import { createSceneEvaluator } from '../../../lib/scene2d/evaluate'
import { paintScene2D } from '../../../lib/scene2d/paint'
import type { AnimatorScene } from '../../../lib/scene2d/types'
import { button, field, highlight, useCelLabel } from './labels'

type Props = {
  scene: AnimatorScene; seconds: number; makeId: () => string; selectedId?: string
  onSeek: (time: number) => void; onSelect: (id: string) => void
  onUpdate: (change: (scene: AnimatorScene) => AnimatorScene) => void
}

function Framing({ scene, seconds }: { scene: AnimatorScene; seconds: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const aspect = scene.width / scene.height
  useLayoutEffect(() => {
    if (ref.current) paintScene2D(ref.current, scene, seconds / scene.duration, createSceneEvaluator(scene), () => null)
  }, [scene, seconds])
  return <canvas aria-hidden="true" ref={ref} className="mx-auto mb-1 max-h-20 max-w-full rounded"
    width={Math.min(224, Math.round(160 * aspect))} height={Math.min(160, Math.round(224 / aspect))} />
}
function staging(scene: AnimatorScene, shots: Shot[]) {
  try {
    const camera = planCamera(scene, shots, 'preview', '')
    return { ...scene, layers: [...scene.layers.filter(l => l.type !== 'camera'), camera] }
  } catch { return null }
}
function shotSubjects(scene: AnimatorScene, target?: string, partner?: string) {
  const eligible = scene.layers.filter(l => l.visible && l.type !== 'camera' && l.type !== 'effect' && (l.parallax ?? 1) >= .05)
  const actors = eligible.sort((a, b) => Number(b.cel?.kind === 'actor') - Number(a.cel?.kind === 'actor'))
  const id = actors.find(l => l.id === target)?.id ?? actors[0]?.id
  const others = actors.filter(l => l.id !== id)
  const second = others.find(l => l.id === partner)?.id ?? others[0]?.id
  return { actors, id, others, second }
}
function canInsert(shots: Shot[], shot: Shot, duration: number) {
  if (shot.start >= duration || (shots.length >= 64 && !shots.some(s => s.start === shot.start))) return false
  return shot.move === 'wide' || !!shot.target && (shot.move !== 'two' || !!shot.partner)
}
function cameraWarning(scene: AnimatorScene, sample: AnimatorScene | null) {
  if (scene.layers.some(l => l.type === 'camera' && l.visible && l.locked)) return 'lockedCamera'
  if (scene.layers.length >= 500) return 'full'
  return sample ? '' : 'invalid'
}

export function ShotPlanner({ scene, seconds, makeId, selectedId, onSelect, onUpdate, onSeek }: Props) {
  const t = useCelLabel()
  const [shots, setShots] = useState<Shot[]>([{ start: 0, move: 'wide' }])
  const [target, setTarget] = useState<string>()
  const [partner, setPartner] = useState<string>()
  const [move, setMove] = useState<Move>('push')
  const fps = scene.fps ?? 30
  const start = Math.round(seconds * fps) / fps
  const { actors, id, others, second } = shotSubjects(scene, target ?? selectedId, partner)
  const sample = useMemo(() => staging(scene, shots), [scene, shots])
  const mixed = scene.layers.some(l => l.visible && !['cel', 'effect', 'camera'].includes(l.type))
  const apply = () => {
    const id = makeId()
    const camera = planCamera(scene, shots, id, t('camera'))
    onUpdate(current => addCamera(current, camera))
    onSelect(id)
  }
  const shot = { start, move, target: move === 'wide' ? undefined : id, partner: move === 'two' ? second : undefined }
  const insert = () => setShots([...shots.filter(s => s.start !== start), shot].sort((a, b) => a.start - b.start))
  const cut = canInsert(shots, shot, scene.duration)
  const reason = cameraWarning(scene, sample)
  return <div className="space-y-2 text-[11px] text-text-muted">
    <p>{t('shotHint')}</p>
    <div className="grid grid-cols-2 gap-1">
      <select aria-label={t('move')} className={field} value={move} onChange={event => setMove(event.target.value as Move)}>
        {MOVES.map(m => <option key={m} value={m}>{t('option.' + m)}</option>)}
      </select>
      <select aria-label={t('subject')} className={field} disabled={move === 'wide'} title={move === 'wide' ? t('all') : t('subject')} value={id ?? ''} onChange={event => setTarget(event.target.value)}>
        {actors.map(layer => <option key={layer.id} value={layer.id}>{layer.name}</option>)}
      </select>
      {move === 'two' && <label className="col-span-2">{t('partner')}
        <select aria-label={t('partner')} className={field} value={second ?? ''} onChange={event => setPartner(event.target.value)}>
          {others.map(layer => <option key={layer.id} value={layer.id}>{layer.name}</option>)}
        </select>
      </label>}
    </div>
    <button className={button} type="button" onClick={insert} disabled={!cut} title={cut ? t('place') : t('invalid')}>{t('place')} · {start.toFixed(2)}</button>
    <div className="flex gap-2 overflow-x-auto pb-2">
      {shots.map((shot, i) => <div key={shot.start} className="w-28 shrink-0 text-center">
        <button type="button" className={(shot.start === start ? highlight : button) + ' w-full truncate'} onClick={() => {
          onSeek(shot.start); setMove(shot.move); setTarget(shot.target); setPartner(shot.partner)
        }}>
          {sample && !mixed && <Framing scene={sample} seconds={(shot.start + (shots[i + 1]?.start ?? scene.duration)) / 2} />}
          {shot.start.toFixed(2)} · {t('option.' + shot.move)}
        </button>
        {i !== 0 && <button className="mt-1 underline" type="button" onClick={() => setShots(shots.filter(s => s !== shot))}>{t('delete')}</button>}
      </div>)}
    </div>
    {reason && <p role="status" className="text-amber-300">{t(reason)}</p>}
    <button type="button" className={highlight} onClick={apply} disabled={!!reason} title={t(reason || 'apply')}>{t('apply')}</button>
    <p>{t('keys')}</p>
  </div>
}
