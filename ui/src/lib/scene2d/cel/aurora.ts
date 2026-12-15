/** A billowing solar curtain. Folds can cross in X, so columns accumulate light
 * where the veil turns towards the lens. One shared clock drives the sea below. */
import { fxRandom as noise } from '../../../features/sceneFx/types'
import { clamp, smooth, TAU } from './acting'
import type { Plate } from './contract'
import { type Ctx, glow, oval, ramp, tint } from './ink'
import { flare } from './sky'

function meridian(u: number, phase: number, span: number) {
  const phi = u * TAU
  const curl = phi * 2.65 + Math.sin(phi * 2 + phase) * .79 - phase * 1.24
  const fold = Math.cos(curl * 1.11 + phase * .47)
  const x = span * (u + .034 * Math.sin(curl) + .008 * Math.sin(2.4 * curl + phase))
  const y = 305 + 92 * Math.sin(phi + phase * .62) + 35 * fold + 16 * Math.sin(curl * 2)
  const rise = 225 + 87 * Math.sin(phi * 2 - phase * 1.6) + 42 * fold
  return { x, y, rise }
}

function veil(c: Ctx, width: number, color: string, seed: number, phase: number, open: number) {
  const sum = c.globalAlpha, count = 352, pitch = 1.45 * width / count
  // Lay down a continuous lip before adding the individual translucent threads.
  const satin = new Path2D()
  for (let i = 0; i <= count; i++) {
    const { x, y } = meridian((i / count - .5) * 1.45, phase, width)
    if (i === 0) satin.moveTo(x, y)
    else satin.lineTo(x, y)
  }
  c.save()
  const envelope = c.createLinearGradient(-width * open, 0, width * open, 0)
  envelope.addColorStop(0, color + '00')
  envelope.addColorStop(.21, color)
  envelope.addColorStop(.85, color)
  envelope.addColorStop(1, color + '00')
  c.strokeStyle = envelope
  for (const [dy, size, a] of [[-25, 82, .09], [-18, 53, .16], [-7, 21, .22], [-2, 7, .54], [1, 2, .71]]) {
    c.save()
    c.translate(0, dy)
    c.lineWidth = size
    c.globalAlpha = sum * a
    c.stroke(satin)
    c.restore()
  }
  c.restore()
  // Local coordinates for each strand run from the magenta tips to the green lip.
  const silk = ramp(c, -1.35, .29, '#b45dff00', '#bc73ff35', '#7278ea58', color + 'b0', color + 'fa', color + '00')
  const core = ramp(c, -.79, .08, color + '00', color + '31', color + '75', '#b9fff4d9', color + '00')
  for (let i = 0; i <= count; i++) {
    const u = (i / count - .5) * 1.45
    const { x, y, rise } = meridian(u, phase, width)
    const spread = smooth((open * 1.47 - Math.abs(u - .13)) * 1.72)
    if (!spread) continue
    const streak = noise(seed, i + 72)
    const roll = .68 + .27 * Math.sin(48 * u - phase * 4.26) + .05 * Math.cos(232 * u + phase * 3)
    const length = rise * (.88 + streak * .38)
    const slope = x * .041 - 32 * Math.cos(phase * .73 + u * 1.46)
    c.save()
    c.transform(1, 0, slope, length, x, y)
    c.globalAlpha = sum * spread * roll * .28
    c.fillStyle = silk
    c.fillRect(-pitch * 2.35, -1.35, pitch * 4.7, 1.64)
    c.fillStyle = core
    c.globalAlpha = sum * spread * roll * (.18 + .52 * streak)
    c.fillRect(-pitch * .57, -.79, pitch * 1.14, .87)
    if (i % 3 === 1) {
      c.globalAlpha *= .57
      c.fillStyle = silk
      c.fillRect(-.83, -1.32, 1.66, 1.27)
    }
    c.restore()
  }
}

function reflection(c: Ctx, p: Plate, color: string, phase: number, w: number, t: number) {
  const seed = p.seed ?? 48, alpha = c.globalAlpha
  c.save()
  for (let i = 0; i < 136; i++) {
    const u = noise(seed, i + 510) - .5, d = noise(seed, i + 700)
    const wave = Math.sin(i * 19.5 + 2.6 * t)
    const x = meridian(u, phase, w).x + wave * 15, y = 684 + 139 * d * d
    c.globalAlpha = alpha * .52 * (1 - d) * (.63 + .36 * wave)
    oval(c, x, y, 4 + 30 * noise(seed, i + 988), 1.38, i % 4 ? color : '#e3b2ff')
  }
  c.restore()
}

function curtain(p: Plate, time: number) {
  const t = p.reducedMotion ? 5 : Math.max(0, time), seed = p.seed ?? 48
  const open = smooth(t / 2.65), color = p.color ?? '#55ffc4'
  const phase = TAU * (noise(seed, 371) + t * (p.wind ?? .65) / (p.period ?? 14))
  return { t, seed, open, phase, color, strength: clamp((p.intensity ?? 1) * open) }
}

export function auroraSources(p: Plate, time: number, w: number) {
  const { phase, color, open, strength } = curtain(p, time)
  return [-.32, 0, .32].map(u => ({ ...meridian(u * open, phase, w), color, strength }))
}

export function aurora(c: Ctx, p: Plate, time: number, w: number) {
  const { t, seed, open, phase, color, strength } = curtain(p, time)
  if (open <= 0) return
  c.save()
  c.globalCompositeOperation = 'source-over'
  c.globalAlpha *= strength
  glow(c, w * .07, 279, 427, color, .24)
  c.save()
  c.translate(0, 62)
  c.scale(-1, .6)
  c.globalAlpha *= .38
  veil(c, w, tint(color, '#ab6aff', .82), seed + 369, phase * .55 + 1.6, open)
  c.restore()
  veil(c, w, color, seed, phase, open)
  for (let i = 0; i < 67; i++) {
    const x = (noise(seed, i + 875) - .5) * w, y = 34 + noise(seed, i + 177) * 355
    const size = 1.3 + Math.max(0, Math.sin(t * 1.9 + i * 7.47)) ** 4 * 5.2
    if (i % 6 === 1) flare(c, x, y, size * 2, '#fffada')
    oval(c, x, y, size * .29, size * .29, '#c7ffff')
  }
  reflection(c, p, color, phase, w, t)
  c.restore()
}
