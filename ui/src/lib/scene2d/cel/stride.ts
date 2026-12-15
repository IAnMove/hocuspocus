import type { SceneLayer } from '../../../types'
import { sceneTimeToLayerTime } from '../../sceneTimeline'
import { clamp, DEG, jump, SEAT_DROP, smooth, TAU, wrap, type Acting } from './acting'
import type { Action, Actor } from './contract'
import type { Fabric } from './face'
import { type Ctx, ink, line, path, rect, tint } from './ink'

function gait(run: boolean) {
  return run ? { period: .60, speed: 760, contact: .39, lift: 120 } : { period: 1, speed: 322, contact: .56, lift: 68 }
}
function distanceFor(action: Action, age: number) {
  if (action === 'jump') return jump(age).distance
  return action === 'walk' || action === 'run' ? age * gait(action === 'run').speed : 0
}

/** Integrate in layer time from the authored beats, never from the previous render call. */
export function travel(actor: Actor, seconds: number) {
  if (actor.seated) return { x: 0, y: SEAT_DROP }
  let action: Action = 'rest', distance = 0, last = 0
  for (const beat of actor.beats ?? []) {
    if (beat.time >= seconds) break
    if (!beat.action || action === beat.action) continue
    distance += distanceFor(action, beat.time - last)
    last = beat.time
    action = beat.action
  }
  const age = seconds - last
  const step = actor.inPlace ? 0 : distance + distanceFor(action, age)
  const lift = action === 'jump' ? jump(age).lift : 0
  return { x: actor.facing === 'left' ? -step : step, y: -lift }
}
export function actorOffset(layer: SceneLayer, seconds: number, fps: number) {
  const actor = layer.cel
  if (layer.type !== 'cel' || actor?.kind !== 'actor' || (actor.reducedMotion && !actor.seated)) return
  const tick = (actor.exposure ?? 2) / fps
  const offset = travel(actor, Math.floor(sceneTimeToLayerTime(layer, seconds) / tick + 1e-7) * tick)
  // Keep the blocking mark at the end of the entrance independent of gait, scale and aspect.
  if (actor.anchorTime && !actor.inPlace && !actor.seated) offset.x -= travel(actor, actor.anchorTime).x
  return offset
}

function leap(age: number) {
  const { arc, load, impact, lift } = jump(age)
  return {
    hip: 506 + 68 * load + 76 * impact - 14 * arc,
    lift,
    target: (side: number) => ({
      x: side * 72 + arc * (side < 0 ? 226 : -283),
      y: 932 - arc * (side < 0 ? 144 : 114),
      tilt: arc * (side < 0 ? 8 : 54),
    }),
  }
}

export function stride(f: Acting) {
  if (f.sink) return { hip: 506, lift: 0, target: (side: number) => ({
    x: side < 0 ? 135 : 225, y: 932 - f.sink, tilt: 0,
  }) }
  if (!f.still && f.beat.action === 'jump') return leap(f.strideTime)
  const run = f.beat.action === 'run'
  const g = gait(run)
  const moving = !f.still && (run || f.beat.action === 'walk')
  const phase = wrap(f.strideTime / g.period)
  const bob = moving ? (run ? 17 : 6) * Math.sin(2 * TAU * phase) + (run ? 12 : 0) : 0
  const target = (side: number) => {
    const rest = side * 72
    if (!moving) return { x: rest, y: 932, tilt: 0 }
    const p = wrap(phase + (side < 0 ? .5 : 0))
    const swing = clamp((p - g.contact) / (1 - g.contact))
    const span = g.speed * g.period * g.contact
    // While the shoe bears weight the world travel exactly cancels the local backward stroke.
    const delta = p < g.contact ? span * (.5 - p / g.contact) : span * (smooth(swing) - .5)
    const lift = Math.sin(swing * Math.PI)
    return { x: side * 27 + delta, y: 932 - g.lift * lift, tilt: lift * (run ? 59 : 28) }
  }
  return { hip: 506 + bob, target, lift: 0 }
}

/** Bend towards the leading side. Equal length links meet at a point on the normal bisector. */
export function knee(x: number, y: number) {
  const d = Math.max(.001, Math.hypot(x, y))
  const h = Math.sqrt(Math.max(0, 218 ** 2 - (d / 2) ** 2))
  return { x: x / 2 + h * y / d, y: y / 2 - h * x / d }
}
function link(c: Ctx, x: number, y: number, dx: number, dy: number, thigh: boolean, color: string) {
  c.save()
  c.translate(x, y); c.rotate(-Math.atan2(dx, dy)); c.scale(1, Math.hypot(dx, dy) / 218)
  const shape = thigh
    ? 'M-42 -16 Q-52 60 -27 201 L-29 218 Q0 248 27 219 L33 199 L30 197 Q59 58 40 -18Z'
    : 'M-28 0 Q-38 48 -22 164 L-26 187 L-19 218 L21 218 L20 185 L25 171 Q37 70 27 -3 Q-4 -21 -28 0Z'
  path(c, shape, color, ink, 2.4)
  path(c, thigh ? 'M-40 23 L-33 114 L-16 189 L5 200 L-13 144 L-5 75Z' : 'M-27 4 L-24 112 L-17 163 L7 169 L-13 150 L-8 66 L-2 17 L15 6Z', ink + '96')
  path(c, 'M19 11 L24 31 L21 134 L17 108Z', '#b7b0ea41')
  line(c, 'M-16 192 L6 196 L18 190', ink, 1.7)
  c.restore()
}
function shoe(c: Ctx, a: Fabric, near: boolean) {
  path(c, 'M-25 -45 L19 -42 L23 -9 Q31 4 54 11 Q66 14 67 25 L65 32 L-26 32 Q-32 19 -28 8Z', near ? '#322b4a' : '#211e35', ink, 2.4)
  path(c, 'M-26 19 H10 L20 23 H66 L64 32 L-26 32Z', near ? '#ebd6c2' : '#a599a1', ink, 1.7)
  path(c, 'M-27 -17 L20 -13 L15 -4 L-27 -9Z', a.accent)
  line(c, 'M25 -3 L14 5 M30 2 L20 9 M35 6 L26 13', '#f2d5ae', 2)
  rect(c, -28, 29, 22, 4, ink)
}
export function leg(c: Ctx, side: number, s: ReturnType<typeof stride>, a: Fabric) {
  const foot = s.target(side)
  const x = side * 37
  const dx = foot.x - x, dy = foot.y - s.hip
  const joint = knee(dx, dy)
  const color = side < 0 ? tint(a.deep, ink, .6) : tint(a.deep, ink, .84)
  link(c, x, s.hip, joint.x, joint.y, true, color)
  link(c, x + joint.x, s.hip + joint.y, dx - joint.x, dy - joint.y, false, color)
  c.save()
  c.translate(foot.x, foot.y)
  c.rotate(foot.tilt * DEG)
  shoe(c, a, side < 0)
  c.restore()
}
