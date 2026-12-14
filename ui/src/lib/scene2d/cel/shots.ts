/** Compile staging decisions once into ordinary editable Video 2D camera keyframes.
 * Cuts land on whole frames. Neither renderer knows about these presets. */
import { createSceneEvaluator, type SceneEvaluator } from '../evaluate'
import { normalizeScene2DLayers } from '../normalize'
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
  // Keep the frame within a unit plate when the camera can do so without losing a travelling actor.
  const pad = 50 / scale
  return { x: move === 'follow' ? x : bound(x, pad, 100 - pad), y: bound(y, pad, 100 - pad), scale }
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
  if (shot.move === 'wide') return () => ({ x: 50, y: 50, scale: 1 })
  const find = (id?: string) => scene.layers.find(layer => layer.id === id && layer.visible && layer.type !== 'camera' && layer.type !== 'effect')
  const target = find(shot.target)
  if (!target) throw new Error('Missing camera target.')
  if (shot.move === 'two') {
    const partner = find(shot.partner)
    if (!partner || target === partner) throw new Error('Select two distinct camera targets.')
    return (time: number) => twoShot(scene, e, [target, partner], time)
  }
  return (time: number, amount: number) => lens(scene, e, target, time, shot.move, amount)
}
export function shotFrames(scene: AnimatorScene, shots: Shot[]): SceneKeyframe[] {
  const fps = scene.fps ?? 30, last = Math.floor(scene.duration * fps + 1e-7)
  const entries = shots.map(s => ({ ...s, frame: Math.round(s.start * fps) })).sort((a, b) => a.frame - b.frame)
  if (!entries.length || entries.length > 64 || entries[0].frame !== 0) throw new Error('Begin with a shot at zero.')
  const evaluator = createSceneEvaluator({ ...scene, layers: scene.layers.filter(l => l.type !== 'camera') })
  const frames: SceneKeyframe[] = []
  for (const [i, shot] of entries.entries()) {
    const sample = framing(scene, evaluator, shot)
    const stop = entries[i + 1] ? entries[i + 1].frame - 1 : last
    if (!Number.isFinite(stop) || stop <= shot.frame || stop > last || !MOVES.includes(shot.move)) throw new Error('Invalid shot span.')
    const span = stop - shot.frame
    const steps = Math.min(span, samples(shot.move, span / fps))
    for (let j = 0; j <= steps; j++) {
      const frame = shot.frame + Math.round(span * j / steps), time = frame / fps
      const point = sample(time, (frame - shot.frame) / span)
      frames.push({ id: 'framing-' + frame, time, ...point, rotation: 0, opacity: 1, curve: j === steps ? 'hold' : 'linear' })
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
