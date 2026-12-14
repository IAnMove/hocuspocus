/** Bounded Catmull–Rom stroke. Evaluate from time, so scrubbing never loses the wet edge. */
import { fxRandom as noise } from '../../../features/sceneFx/types'
import { clamp, mix, smooth } from './acting'
import type { BrushPoint, Plate } from './contract'
import { type Ctx, glow, tint } from './ink'

const crescent: BrushPoint[] = [
  { x: .01, y: -.86, pressure: .02 }, { x: -.42, y: -.46, pressure: .65 },
  { x: -.48, y: .09, pressure: .96 }, { x: -.12, y: .55, pressure: .92 },
  { x: .42, y: .66, pressure: .5 }, { x: .9, y: .37, pressure: 0 },
]
function cubic(a: number, b: number, c: number, d: number, u: number) {
  if (u === 1) return c
  const v = (c - a) * .5, w = (d - b) * .5, delta = c - b
  return b + u * (v + u * (3 * delta - 2 * v - w + u * (-2 * delta + v + w)))
}
function sample(path: BrushPoint[], fraction: number) {
  const t = clamp(fraction) * (path.length - 1), i = Math.min(path.length - 2, Math.floor(t))
  const a = path[Math.max(0, i - 1)], b = path[i], c = path[i + 1], d = path[Math.min(i + 2, path.length - 1)]
  const x = 250 * cubic(a.x, b.x, c.x, d.x, t - i)
  const y = 250 * cubic(a.y, b.y, c.y, d.y, t - i)
  const radius = 85 * mix(b.pressure ?? .32, c.pressure ?? .32, t - i)
  return { x, y, radius }
}
export function brushTrail(path: BrushPoint[], fraction: number) {
  const steps = Math.max(72, path.length * 5), last = Math.ceil(steps * clamp(fraction))
  return Array.from({ length: last + 1 }, (_, i) => {
    const t = Math.min(i / steps, clamp(fraction))
    const { x, y, radius } = sample(path, t)
    const a = sample(path, t - .002), b = sample(path, t + .002)
    const angle = Math.atan2(b.y - a.y, b.x - a.x)
    return { x, y, radius, nx: -Math.sin(angle), ny: Math.cos(angle) }
  })
}
type Trail = ReturnType<typeof brushTrail>

function edge(c: Ctx, line: Trail, side: number, seed: number) {
  const step = Math.sign(side)
  for (let i = side > 0 ? 0 : line.length - 1; i >= 0 && i < line.length; i += step) {
    const p = line[i]
    const r = side * p.radius * (.972 + .056 * noise(seed, i))
    c.lineTo(p.x + r * p.nx, p.y + r * p.ny)
  }
}
function bristles(c: Ctx, trail: Trail, seed: number, color: string) {
  for (let strand = 0; strand < 34; strand++) {
    const u = (strand - 16) / 15
    c.beginPath()
    for (const [i, p] of trail.entries()) {
      const r = u * p.radius + 3 * noise(seed + strand, i)
      c.lineTo(p.x + r * p.nx, p.y + r * p.ny)
    }
    const dry = noise(seed, strand + 120)
    c.lineWidth = 1.4 + 5.2 * dry
    c.strokeStyle = tint(color, dry > .51 ? '#ffffff' : '#9b572d', .28) + '85'
    c.stroke()
  }
}
export function brush(c: Ctx, p: Plate, t: number) {
  const progress = p.reducedMotion ? 1 : smooth(t / (p.period ?? 1.8))
  if (progress <= 0 || p.intensity === 0) return
  const trail = brushTrail(p.stroke ?? crescent, progress)
  const seed = p.seed ?? 41, color = p.color ?? '#fff2a1'
  c.save()
  c.translate(0, 500)
  c.globalAlpha *= clamp(p.intensity ?? 1)
  c.beginPath()
  edge(c, trail, 1, seed)
  edge(c, trail, -1, seed + 138)
  c.fillStyle = color
  c.fill()
  bristles(c, trail, seed, color)
  const tip = trail[trail.length - 1]
  glow(c, tip.x, tip.y, 72 + tip.radius, color, Math.sin(progress * Math.PI) * .55)
  c.restore()
}
