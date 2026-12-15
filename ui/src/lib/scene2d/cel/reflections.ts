/** The visible plate and the light on the cast share one phase, even when seeking or moving a cut. */
import { sceneTimeToLayerTime } from '../../sceneTimeline'
import type { AnimatorLayer, LayerState } from '../types'
import { clamp, smooth, wrap } from './acting'
import { auroraSources } from './aurora'
import type { Plate } from './contract'
import { swarm } from './fireflies'
import { tint } from './ink'
import { answeringLight } from './lighthouse'

type Size = { width: number; height: number }
type Layer = { layer: AnimatorLayer; state: LayerState }
type Point = { x: number; y: number }
export type LightSource = Point & { radius: number; power: number; color: string }
export type Spill = Point & { amount: number; color: string }

export function cometHead(p: Plate, t: number, w: number) {
  const age = wrap(t / (p.period ?? 7))
  const dir = (p.wind ?? 1) < 0 ? -1 : 1
  const x = w * (.62 - 1.24 * age) * dir, y = 55 + 258 * age + 59 * age * age
  const strength = smooth(age * 8) * smooth((1 - age) * 7) * clamp(p.intensity ?? 1)
  return { age, x, y, dir, color: p.color ?? '#abf7ff', strength }
}

export function signalLamp(p: Plate, t: number) {
  const amount = answeringLight(wrap(t / (p.period ?? 6)) * 6)
  return { amount, color: p.color ?? '#ffe58c', strength: amount * clamp(p.intensity ?? 1) }
}

function emit(p: Plate, t: number, w: number, add: (point: Point, color: string, power: number, radius: number) => void) {
  switch (p.kind) {
    case 'fireflies':
      swarm(p, t, w, (bug, color) => add(bug, color, bug.alpha * bug.size * (.027 + .062 * bug.light), 296))
      break
    case 'aurora':
      for (const fold of auroraSources(p, t, w)) add(fold, fold.color, .8 * fold.strength, 1280)
      break
    case 'signal': {
      const lamp = signalLamp(p, t)
      add({ x: 0, y: 500 }, lamp.color, 1.45 * lamp.strength, 1470)
      break
    }
    case 'comet': {
      const head = cometHead(p, t, w)
      add(head, head.color, 2.45 * head.strength, 1480)
    }
  }
}

/** Collect once per frame after camera, parallax, mirroring, opacity and the edit have been applied. */
export function reflectedSources(size: Size, stack: Layer[], seconds: number) {
  const lights: LightSource[] = []
  if (!stack.some(({ layer, state }) => layer.cel?.kind === 'actor' && layer.cel.reflectedLight && state.opacity > 0)) return lights
  for (const { layer, state } of stack) {
    const p = layer.cel
    if (!p || p.kind === 'actor' || state.opacity <= 0 || state.scale <= 0) continue
    const unit = size.height * state.scale / 1000
    const angle = state.rotation * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle)
    const time = (p.reducedMotion ? 0 : sceneTimeToLayerTime(layer, seconds)) + (p.shift ?? 0)
    emit(p, time, size.width * 1000 / size.height, (point, color, power, radius) => {
      if (power <= 0) return
      const x = point.x * unit * (state.flip === 'x' ? -1 : 1)
      const y = (point.y - 500) * unit * (state.flip === 'y' ? -1 : 1)
      lights.push({
        x: state.x * size.width / 100 + x * cos - y * sin,
        y: state.y * size.height / 100 + x * sin + y * cos,
        color, power: power * state.opacity, radius: radius * unit,
      })
    })
  }
  return lights
}

/** Mix nearby emitters into one continuous direction. Never pick a new brightest insect on each frame. */
export function illuminate(sources: LightSource[], head: Point, unit: number): Spill | undefined {
  let total = 0, x = 0, y = 0, color = '#ffffff'
  for (const source of sources) {
    const dx = source.x - head.x, dy = source.y - head.y
    const weight = source.power / (1 + (dx ** 2 + dy ** 2) / source.radius ** 2) ** 2
    total += weight
    x += dx * weight
    y += dy * weight
    color = tint(color, source.color, weight / total)
  }
  if (total < .001) return
  // A soft minimum distance stops the rim flipping as a firefly crosses the actor's face.
  const norm = Math.hypot(x, y, unit * 97 * total)
  return { x: x / norm, y: y / norm, color, amount: 1 - Math.exp(-total) }
}
