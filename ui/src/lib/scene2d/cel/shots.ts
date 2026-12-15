/** Compile staging decisions once into ordinary editable Video 2D camera keyframes.
 * Cuts land on whole frames. Neither renderer knows about these presets. */
import { createSceneEvaluator, type SceneEvaluator } from '../evaluate'
import { normalizeScene2DLayers } from '../normalize'
import { getSceneLayerTiming, layerTimeToSceneTime } from '../../sceneTimeline'
import type { AnimatorLayer, AnimatorScene } from '../types'
import type { SceneKeyframe } from '../../../types'
import { DEG, mix, smooth } from './acting'

export const MOVES = ['wide', 'medium', 'close', 'push', 'pull', 'follow', 'accent', 'pan', 'two'] as const
export type Move = typeof MOVES[number]
export type Shot = { start: number; move: Move; target?: string; partner?: string }
const bound = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))
type CameraPoint = { x: number; y: number; scale: number }

function shotSize(move: Move, t: number) {
  switch (move) {
    case 'medium': return 2.25
    case 'close': return 3.42
    case 'push': return mix(2.17, 3.5, smooth(t))
    case 'pull': return mix(3.43, 2.12, smooth(t))
    case 'follow': return .94
    case 'accent': return t < .3 ? mix(2, 3.87, smooth(t / .3)) : mix(3.87, 3.32, smooth((t - .3) / .7))
    case 'pan': return 1.89
    default: return 1
  }
}
/** The focus of a normal layer is already pinned by the evaluator. For actors use the eye line. */
function mark(scene: AnimatorScene, e: SceneEvaluator, layer: AnimatorLayer, seconds: number) {
  const box = e.renderedLayerStates(layer, seconds / scene.duration)[0]
  const actor = layer.cel?.kind === 'actor' ? layer.cel : undefined
  const side = actor?.facing === 'left' ? -1 : 1
  const dx = actor ? side * .016 * box.scale : 0
  const dy = actor ? -.318 * box.scale : 0
  const angle = box.rotation * DEG
  return {
    x: box.x + (dx * Math.cos(angle) - dy * Math.sin(angle)) * 100 * scene.height / scene.width,
    y: box.y + (dy * Math.cos(angle) + dx * Math.sin(angle)) * 100,
    scale: box.scale, lead: actor ? side : 0, parallax: e.effectiveParallax(layer),
  }
}
function lens(scene: AnimatorScene, e: SceneEvaluator, layer: AnimatorLayer, seconds: number, move: Move, t: number): CameraPoint {
  const subject = mark(scene, e, layer, seconds)
  const aspect = scene.width / scene.height
  const portrait = Math.min(1, aspect / .89)
  const size = shotSize(move, t)
  const scale = bound(size * (subject.lead ? portrait : .85) / subject.scale, 1, 8)
  const depth = subject.parallax
  if (depth < .05) throw new Error('Stationary camera target.')
  const zoom = layer.parallaxZoom ? 1 + (scale - 1) * depth : scale
  const pan = move === 'pan' ? mix(-19, 19, smooth(t)) : 0
  const lead = (move === 'follow' ? 10 : 7) * subject.lead * portrait
  const headRoom = subject.lead ? move === 'follow' ? 20 : bound(30 + (size - 1.4) * 7.6, 27, 47) : 50
  const x = 50 + (subject.x - 50 + (lead + pan) / zoom) / depth
  const y = 50 + (subject.y - 50 + (50 - headRoom) / zoom) / depth
  // Keep a plate inside the frame. A moving actor's eyes can cross the plate edge during a leap.
  const pad = 50 / scale
  return { x: move === 'follow' || subject.lead ? x : bound(x, pad, 100 - pad), y: subject.lead ? y : bound(y, pad, 100 - pad), scale }
}
function twoShot(scene: AnimatorScene, e: SceneEvaluator, actors: AnimatorLayer[], seconds: number): CameraPoint {
  const [a, b] = actors.map(actor => mark(scene, e, actor, seconds))
  const depth = a.parallax + b.parallax
  if (depth < .1) throw new Error('Stationary camera targets.')
  const size = Math.max(a.scale, b.scale)
  // Fit both faces, including the outer silhouettes, before choosing a medium framing.
  const across = Math.abs(b.x - a.x) + 32 * size * scene.height / scene.width
  const height = Math.abs(b.y - a.y) + 32 * size
  const scale = bound(Math.min(1.58 / size, 90 / across, 72 / height), 1, 8)
  const pad = 50 / scale
  const x = 50 + (a.x + b.x - 100) / depth
  const y = 50 + (a.y + b.y - 100 + 31 / scale) / depth
  return { x: bound(x, pad, 100 - pad), y: bound(y, pad, 100 - pad), scale }
}
function framing(scene: AnimatorScene, e: SceneEvaluator, shot: Shot) {
  if (shot.move === 'wide') return { targets: [], at: () => ({ x: 50, y: 50, scale: 1 }) }
  const find = (id?: string) => scene.layers.find(layer => layer.id === id && layer.visible && layer.type !== 'camera' && layer.type !== 'effect')
  const target = find(shot.target)
  if (!target) throw new Error('Missing camera target.')
  if (shot.move === 'two') {
    const partner = find(shot.partner)
    if (!partner || target === partner) throw new Error('Select two distinct camera targets.')
    const targets = [target, partner]
    return { targets, at: (time: number) => twoShot(scene, e, targets, time) }
  }
  return { targets: [target], at: (time: number, amount: number) => lens(scene, e, target, time, shot.move, amount) }
}

/** A take can be minutes long while the jump lasts less than a second. Sample the arc in
 * the actor's local time and always keep a key on a change of gait or a visibility boundary. */
function actionTimes(layer: AnimatorLayer) {
  const times = (layer.animation.keyframes ?? []).map(k => k.time)
  const actor = layer.cel
  if (actor?.kind !== 'actor' || actor.reducedMotion) return times
  for (const beat of actor.beats ?? []) {
    if (!beat.action) continue
    times.push(beat.time)
    if (beat.action === 'jump') {
      for (let i = 0; i <= 6; i++) times.push(beat.time + .25 + i / 8)
    }
  }
  return times
}
function targetFrames(layer: AnimatorLayer, frames: Set<number>, start: number, stop: number, fps: number) {
  const { trimStart, trimEnd, loop, span, speed } = getSceneLayerTiming(layer)
  const period = span / speed
  for (const time of actionTimes(layer)) {
    if (time < trimStart || time > trimEnd) continue
    const t = layerTimeToSceneTime(layer, time)
    const first = loop ? Math.max(0, Math.ceil((start / fps - t) / period)) : 0
    const last = loop ? Math.min(first + 72, Math.floor((stop / fps - t) / period)) : 0
    for (let i = first; i <= last; i++) {
      const frame = Math.ceil((t + i * period) * fps - 1e-7)
      if (frame > start && frame < stop) frames.add(frame)
    }
  }
}
function shotSamples(targets: AnimatorLayer[], move: Move, start: number, stop: number, fps: number) {
  const span = stop - start, count = Math.min(span, samples(move, span / fps))
  const frames = new Set<number>()
  for (let i = 0; i <= count; i++) frames.add(start + Math.round(span * i / count))
  for (const target of targets) targetFrames(target, frames, start, stop, fps)
  return [...frames].sort((a, b) => a - b)
}
/** Match frame_count in world3d_export, including Python's even rounding of half frames.
 * A final key at the scene duration controls interpolation but is never a rendered frame. */
export function lastPicture(length: number) {
  const count = Math.round(length)
  return count - (count % 2 && count - length === .5 ? 2 : 1)
}

/** The media clock can round a seek down (202 / 24 becomes 8.416666).
 * Only an explicit seek or loop restart may move back across a cut. */
export function playbackFrame(current: number, seconds: number, fps: number) {
  return Math.max(current, Math.floor(seconds * fps + 1e-6))
}

function checkVisibility(targets: AnimatorLayer[], times: number[], e: SceneEvaluator, length: number) {
  const last = lastPicture(length)
  for (const target of targets) {
    if (!times.some(f => f <= last && e.layerState(target, f / length).opacity > 0)) throw new Error('Camera target is never visible: ' + target.id)
  }
}

/** Leave space for an entrance or exit. A silent listener can leave a reverse angle
 * without cancelling the speaker's close-up. Handwritten shots keep their exact targets. */
export function coverEntrances(scene: AnimatorScene, shots: Shot[]): Shot[] {
  const fps = scene.fps ?? 30, length = scene.duration * fps
  const e = createSceneEvaluator(scene)
  const cast = new Map(scene.layers.map(layer => [layer.id, layer]))
  const adjusted = shots.map((shot, index): Shot => {
    if (shot.move === 'wide') return shot
    const start = Math.round(shot.start * fps), next = shots[index + 1]
    const stop = next ? Math.round(next.start * fps) - 1 : lastPicture(length)
    const present = (id?: string) => {
      const layer = id && cast.get(id)
      return layer && shotSamples([layer], shot.move, start, stop, fps)
        .every(frame => e.layerState(layer, frame / length).opacity > 0)
    }
    if (!present(shot.target)) return { start: shot.start, move: 'wide' }
    if (!shot.partner || present(shot.partner)) return shot
    return shot.move === 'two' ? { start: shot.start, move: 'wide' }
      : { start: shot.start, move: shot.move, target: shot.target }
  })
  return adjusted.filter((shot, i) => shot.move !== 'wide' || adjusted[i - 1]?.move !== 'wide')
}
export function shotFrames(scene: AnimatorScene, shots: Shot[]): SceneKeyframe[] {
  const fps = scene.fps ?? 30, last = Math.floor(scene.duration * fps + 1e-7)
  const entries = shots.map(s => ({ ...s, frame: Math.round(s.start * fps) })).sort((a, b) => a.frame - b.frame)
  if (!entries.length || entries.length > 64 || entries[0].frame !== 0) throw new Error('Begin with a shot at zero.')
  const evaluator = createSceneEvaluator({ ...scene, layers: scene.layers.filter(l => l.type !== 'camera') })
  const frames: SceneKeyframe[] = []
  for (const [i, shot] of entries.entries()) {
    const { targets, at } = framing(scene, evaluator, shot)
    const stop = entries[i + 1] ? entries[i + 1].frame - 1 : last
    if (!Number.isFinite(stop) || Math.min(stop, lastPicture(fps * scene.duration)) <= shot.frame || stop > last || !MOVES.includes(shot.move)) throw new Error('Invalid shot span.')
    const span = stop - shot.frame
    const times = shotSamples(targets, shot.move, shot.frame, stop, fps)
    checkVisibility(targets, times, evaluator, fps * scene.duration)
    for (const frame of times) {
      const time = frame / fps
      const point = at(time, (frame - shot.frame) / span)
      frames.push({ id: 'framing-' + frame, time, ...point, rotation: 0, opacity: 1, curve: frame === stop ? 'hold' : 'linear' })
    }
  }
  return frames
}
function samples(move: Move, duration: number) {
  if (move === 'wide') return 1
  if (move === 'follow') return Math.min(72, Math.ceil(duration * 5))
  if (move === 'medium' || move === 'close') return 2
  return move === 'accent' ? 10 : 8
}
export function planCamera(scene: AnimatorScene, shots: Shot[], id: string, name: string): AnimatorLayer {
  const keyframes = shotFrames(scene, shots)
  const pose = ({ x, y, scale, rotation, opacity }: SceneKeyframe) => ({ x, y, scale, rotation, opacity })
  const start = pose(keyframes[0]), end = pose(keyframes[keyframes.length - 1])
  return {
    id, name, type: 'camera', visible: true, source: '', z: scene.layers.length * 10,
    transform: { ...start },
    animation: { start, end, duration: scene.duration, curve: 'linear', keyframes },
  }
}
/** Keep previous cameras intact so the user can switch back to another take. */
export function addCamera(scene: AnimatorScene, camera: AnimatorLayer): AnimatorScene {
  if (scene.layers.length >= 500 || scene.layers.some(l => l.id === camera.id || (l.type === 'camera' && l.visible && l.locked))) return scene
  const [fresh] = normalizeScene2DLayers({ ...scene, layers: [camera] }).layers
  const layers = scene.layers.map(l => l.type === 'camera' && l.visible ? { ...l, visible: false } : l)
  return { ...scene, layers: [...layers, { ...fresh, z: camera.z }] }
}
