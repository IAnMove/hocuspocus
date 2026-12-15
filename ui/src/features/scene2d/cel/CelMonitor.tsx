import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { useUiTranslation } from '../../../i18n'
import { createSceneEvaluator } from '../../../lib/scene2d/evaluate'
import { paintScene2D } from '../../../lib/scene2d/paint'
import { canPaintShot } from '../../../lib/scene2d/cel/studio'
import { lastPicture } from '../../../lib/scene2d/cel/shots'
import type { AnimatorLayer, AnimatorScene } from '../../../lib/scene2d/types'
import { CelPreview } from './CelPreview'
import { usePaintings } from './usePaintings'
import { button, highlight, useCelLabel } from './labels'

type Frame = { scene: AnimatorScene; seconds: number }
type Monitor = Frame & {
  selected: AnimatorLayer | null; playing: boolean; busy: boolean
  onSeek: (seconds: number) => void; onPlay: (seconds: number) => void
}

export function Framing({ scene, seconds, small = false }: Frame & { small?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const paintings = usePaintings(scene)
  const t = useCelLabel()
  const evaluator = useMemo(() => createSceneEvaluator(scene), [scene])
  const aspect = scene.width / scene.height
  const w = small ? 224 : 768, h = small ? 160 : 540
  useLayoutEffect(() => {
    if (ref.current) paintScene2D(ref.current, scene, seconds / scene.duration, evaluator, layer => paintings?.images?.get(layer.source) ?? null)
  }, [scene, seconds, evaluator, paintings])
  if (paintings && !paintings.images) return <p role="alert">{t('artError')}</p>
  return <canvas aria-hidden="true" ref={ref} className={small ? 'mx-auto mb-1 max-h-20 max-w-full rounded' : 'h-full min-h-0 w-full min-w-0 object-contain'}
    width={Math.min(w, Math.round(h * aspect))} height={Math.min(h, Math.round(w / aspect))} />
}

// Isolate a moving actor's head without changing their camera, blocking, timing or audio bindings.
function Detail({ scene, seconds, actor }: Frame & { actor: AnimatorLayer }) {
  const portrait = useMemo(() => ({ ...scene, width: 640, height: 360 }), [scene])
  return <div className="relative aspect-video h-full max-w-full overflow-hidden">
    <div className="absolute inset-0 origin-top scale-[2.6]">
      <CelPreview scene={portrait} layer={actor} seconds={seconds} width={1100} interactive={false} />
    </div>
  </div>
}

function Transport({ scene, seconds, busy, onSeek, onPlay, playing }: Monitor) {
  const t = useCelLabel()
  const { t: format } = useUiTranslation('scene3d')
  const fps = scene.fps ?? 30, last = Math.max(0, lastPicture(scene.duration * fps))
  const frame = Math.min(last, Math.round(seconds * fps))
  const label = t(playing ? 'pause' : 'play')
  const locked = busy && !playing
  return <fieldset disabled={locked} title={t(locked ? 'busy' : 'frame')} className="flex min-w-0 items-center gap-1">
    <button type="button" className={highlight} aria-label={label} title={label}
      onClick={() => playing ? onSeek(frame / fps) : onPlay(frame === last ? 0 : frame / fps)}>
      {playing ? <Pause size={14} /> : <Play size={14} />}
    </button>
    <button type="button" className={button} aria-label={t('prev')} title={t('prev')} disabled={!frame}
      onClick={() => onSeek((frame - 1) / fps)}><ChevronLeft size={14} /></button>
    <input type="range" min={0} step={1} max={last} aria-label={t('frame')} value={frame} onChange={event => onSeek(event.target.valueAsNumber / fps)}
      className="min-w-0 flex-1 accent-cyan-300" />
    <button type="button" className={button} aria-label={t('next')} title={t('next')} disabled={frame >= last}
      onClick={() => onSeek((frame + 1) / fps)}><ChevronRight size={14} /></button>
    <span className="shrink-0 tabular-nums text-text-primary">{format('recipe.shotDuration', { seconds: (frame / fps).toFixed(2) })}</span>
  </fieldset>
}

export function CelMonitor(props: Monitor) {
  const { scene, seconds, selected } = props
  const t = useCelLabel()
  const [detail, setDetail] = useState(false)
  const actor = selected?.cel?.kind === 'actor' ? selected : null
  const shot = canPaintShot(scene)
  const isolate = actor && (!shot || detail)
  if (!shot && !actor) return null
  return <div className="sticky top-0 z-10 min-w-0 self-start rounded-lg border border-border bg-bg-primary p-1.5 shadow-lg">
    <div className="mb-1 flex items-center gap-1">
      {shot && <button type="button" aria-pressed={!isolate} className={isolate ? button : highlight} onClick={() => setDetail(false)}>{t('shotView')}</button>}
      {actor && <button type="button" aria-pressed={!!isolate} className={isolate ? highlight : button} onClick={() => setDetail(true)}>{t('faceView')}</button>}
      <span className="ml-auto truncate">{selected?.name}</span>
    </div>
    <div className="mb-1 grid aspect-video max-h-[min(29vh,380px)] w-full grid-cols-1 grid-rows-1 place-items-center overflow-hidden rounded bg-[#171c37]">
      {isolate ? <Detail scene={scene} seconds={seconds} actor={actor} /> : <Framing scene={scene} seconds={seconds} />}
    </div>
    <Transport {...props} />
  </div>
}
