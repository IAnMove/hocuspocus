/** A swarm takes off from one point, disperses and then recedes into a band of lights. */
import { fxRandom as noise } from '../../../features/sceneFx/types'
import { clamp, mix, smooth, TAU } from './acting'
import type { Plate } from './contract'
import { type Ctx, glow, oval } from './ink'

export function flight(seed: number, i: number, t: number, span: number, width: number, wind: number) {
  const phase = noise(seed, i + 210) * TAU
  const depth = noise(seed, i + 330)
  const speed = .68 + .46 * noise(seed, i + 72)
  const age = t - Math.min(7, span * .48) * (i === 0 ? 0 : noise(seed, i) ** 1.63)
  const rise = smooth(age / 1.28)
  const u = smooth(age * speed / Math.max(1, span))
  const expand = smooth(age / 4.7)
  const spread = Math.sin(phase * 2.19) * width * .38
  const inclination = Math.sin(phase * 7) * 114
  const steady = Math.sin(phase + age * 1.12)
  const drift = Math.sin(phase * 2 + age * .56) * 54
  const heading = wind < 0 ? -1 : 1
  const x = mix(44 * steady * rise + expand * (spread + drift), heading * width * (.27 - depth * .44), u)
  const y = mix(500 - rise * 119 + expand * inclination, 510 + depth * 190 + Math.cos(depth * 7) * 48, u)
  const bob = (10 + 16 * depth) * Math.sin(age * 2.8 + phase) * rise
  const light = .23 + .77 * (.5 + .5 * Math.sin(phase + age * (2.6 + depth))) ** 2
  const size = mix(1.05 + depth * 2.28, .54 + depth * 1.12, u)
  return { x, y: y + bob, size, light, age, phase, alpha: smooth(age / .46) }
}

function bug(c: Ctx, point: ReturnType<typeof flight>, color: string) {
  const { x, y, size, light, alpha, phase, age } = point
  if (alpha <= 0) return
  c.save()
  c.translate(x, y)
  c.globalAlpha *= alpha
  glow(c, 0, 0, size * (9 + light * 3), color, light * .51)
  c.rotate(.42 * Math.sin(age * 3 + phase))
  c.scale(size, size)
  if (size > 2.12) {
    const flap = .53 + .46 * Math.cos(age * 25 + phase)
    oval(c, 0, -1.5, .76, 1.34, '#372238')
    oval(c, -1, -1.3, 1.85 * flap, .46, '#ffefadc4', .63)
    oval(c, 1, -1.3, 1.85 * flap, .46, '#ffefadc4', -.63)
  }
  oval(c, 0, 0, 1.26, 1.58, color)
  oval(c, 0, 0, .54 + .47 * light, .92 + .4 * light, '#fffce1')
  c.restore()
}

export function swarm(p: Plate, t: number, width: number, visit: (point: ReturnType<typeof flight>, color: string) => void) {
  const seed = p.seed ?? 41, color = p.color ?? '#ffcd48', period = p.period ?? 12
  const time = p.reducedMotion ? period * .49 : Math.max(0, t)
  const count = Math.round(68 * clamp((p.intensity ?? 1) / 2) * 2)
  for (let i = 0; i < count; i++) visit(flight(seed, i, time, period, width, p.wind ?? .6), color)
}

export function fireflies(c: Ctx, p: Plate, t: number, width: number) {
  swarm(p, t, width, (point, color) => bug(c, point, color))
}
