import { fxRandom as noise } from '../../../features/sceneFx/types'
import { clamp, smooth, TAU, wrap } from './acting'
import { type Plate } from './contract'
import { type Ctx, glow, line, oval, path, rect } from './ink'
import { flare, harbor, sky } from './sky'
import { platform, train } from './station'
import { terrace } from './terrace'
import { roof } from './roof'
import { pier } from './pier'
import { fireflies } from './fireflies'
import { brush } from './brush'
import { aurora } from './aurora'
import { radio } from './radio'
import { whale } from './whale'
import { shadow, echo } from './atmosphere'
import { chime } from './chime'
import { reeds, straps, wisteria } from './scenery'
import { carriage } from './carriage'
import { lighthouse, answeringLight } from './lighthouse'

type Painter = (c: Ctx, plate: Plate, t: number, width: number) => void

const comet: Painter = (c, p, t, w) => {
  const age = wrap(t / (p.period ?? 7))
  const color = p.color ?? '#abf7ff'
  const dir = (p.wind ?? 1) < 0 ? -1 : 1
  const x = w * (.62 - 1.24 * age) * dir, y = 55 + 258 * age + 59 * age * age
  c.save()
  c.translate(x, y); c.scale(dir, 1)
  c.globalAlpha *= smooth(age * 8) * smooth((1 - age) * 7) * clamp(p.intensity ?? 1)
  c.rotate(-Math.atan2(258 + 118 * age, w * 1.24))
  const tail = c.createLinearGradient(0, 0, 508, 0)
  tail.addColorStop(0, color); tail.addColorStop(.24, color + '93'); tail.addColorStop(1, color + '00')
  path(c, 'M0 -3 Q196 -10 515 -36 V55 Q145 0 0 3Z', tail)
  path(c, 'M0 -2 Q219 0 421 -11 L0 2Z', '#fff9e6')
  for (let i = 0; i < 36; i++) {
    const s = wrap(i * .816 + t * .58)
    oval(c, s * 337, (noise(p.seed ?? 6, i) - .5) * s * 77, 3.2 * (1 - s), 1.7 * (1 - s), color)
  }
  glow(c, 0, 0, 126, color, .56); glow(c, 0, 0, 36, color, 1)
  flare(c, 0, 0, 22, '#ffffff'); oval(c, 0, 0, 9, 6, '#ffffff')
  c.restore()
}
const petals: Painter = (c, p, t, width) => {
  const seed = p.seed ?? 8, wind = p.wind ?? .65, color = p.color ?? '#ffcad3'
  for (let i = 0; i < 42 * (p.intensity ?? 1); i++) {
    const z = .45 + noise(seed, i) ** 2 * 1.14
    const age = t * z / (p.period ?? 9)
    const phase = i * 7 + t * (2 + z)
    const x = (wrap(noise(seed, i + 120) - wind * age) - .5) * (width + 110) + Math.cos(phase) * 26
    const y = wrap(noise(seed, i + 235) + .77 * age) * 1090 - 45 + Math.sin(phase * .7) * 19
    c.save()
    c.globalAlpha *= .47 + .22 * z
    c.translate(x, y); c.rotate(phase * .58); c.scale(z, z * Math.cos(phase))
    path(c, 'M-8 0 Q-3 -7 8 -3 L6 -1 L8 0 Q5 5 -8 0Z', color)
    line(c, 'M-6 .1 Q-2 -1 4 -1', '#fff2de', .92)
    c.restore()
  }
}
// Snow drifts in depth. Out-of-focus flakes are largest near the lens.
const snow: Painter = (c, p, time, width) => {
  const seed = p.seed ?? 31, color = p.color ?? '#fffcf0'
  const t = time / (p.period ?? 12), wind = p.wind ?? .58
  for (let i = 0; i < 175 * (p.intensity ?? 1); i++) {
    const z = .35 + 1.4 * noise(seed, i) ** 2
    const age = t * z, sway = Math.sin(i * 5 + t * 11) * 29
    const x = (wrap(noise(seed, i + 232) - wind * .55 * age) - .5) * (width + 116) + sway
    const y = wrap(noise(seed, i + 521) + age * .75) * 1070 - 35
    const radius = 1.1 + z ** 3 * 1.12
    c.save()
    c.globalAlpha *= .36 + .22 * (1 + Math.cos(i + age * 12))
    if (z > 1.39) glow(c, x, y, radius * 2.8, color, .86)
    else oval(c, x, y, radius, radius * .84, color, age * 6)
    c.restore()
  }
}
const rain: Painter = (c, p, t, w) => {
  const seed = p.seed ?? 8, tilt = -.14 * (p.wind ?? 1)
  const color = p.color ?? '#cbe5ff'
  const t0 = t / (p.period ?? 1.8)
  for (let i = 0; i < 185 * (p.intensity ?? 1); i++) {
    const z = .7 + noise(seed, i) * .91, phase = wrap(noise(seed, i + 720) + t0 * z)
    const y = phase * 1160 - 85, x = (noise(seed, i + 1321) - .5) * (w + 350) + tilt * (y - 500)
    c.save()
    c.globalAlpha *= z * .29
    line(c, `M${x} ${y} l${tilt * z * 30} ${z * 30}`, color, z * .8)
    if (i % 6 === 0) {
      c.globalAlpha *= 1 - phase
      c.beginPath()
      c.ellipse(x, 877 + noise(seed, i + 1721) * 123, 32 * phase, 6 * phase, 0, 0, TAU)
      c.stroke()
    }
    c.restore()
  }
}
/** Radial and parallel ink strokes, with a quiet centre and without brightness flashes. */
const streaks: Painter = (c, p, t, w) => {
  const seed = p.seed ?? 8, step = Math.floor(t * 12) / 12
  const radial = p.kind === 'rays', color = p.color ?? '#fff3cd'
  const phase = step / (p.period ?? .68)
  c.translate(0, 500)
  if ((p.wind ?? 1) < 0) c.scale(-1, 1)
  for (let i = 0; i < 72 * (p.intensity ?? 1); i++) {
    const a = noise(seed, i), b = noise(seed, i + 222), u = wrap(phase + b)
    c.save()
    c.globalAlpha *= (.25 + a * .59) * Math.sin(u * Math.PI)
    if (radial) {
      c.scale(w / 1000, 1); c.rotate(TAU * a)
      c.translate(475 + b * 128 - u * 237, 0)
      path(c, `M0 0 L535 ${-b * 9} L535 ${b * 16}Z`, color)
    } else {
      c.translate((u - .5) * w * 1.9, (i % 2 ? 1 : -1) * (255 + a * 247))
      path(c, `M0 0 L${-w * (.18 + .4 * b)} ${-2 * b} L${-.42 * w} ${2 + 5 * a}Z`, color)
    }
    c.restore()
  }
}
/** Three soft glints followed by a sustained answering light. */
const signal: Painter = (c, p, t) => {
  const age = wrap(t / (p.period ?? 6)) * 6
  const amount = answeringLight(age)
  const color = p.color ?? '#ffe58c'
  c.save()
  c.translate(0, 500)
  c.globalAlpha *= amount * clamp(p.intensity ?? 1)
  glow(c, 0, 0, 135, color, .68)
  glow(c, 0, 0, 45, color, .91)
  flare(c, 0, 0, 18 + amount * 12, '#ffffff')
  oval(c, 0, 0, 67, 1.36, '#fff0d4')
  for (let i = 0; i < 28; i++) {
    const x = Math.sin(i * 873) * (5 + i) + 9 * Math.sin(i + t * 5)
    oval(c, x, 20 + i * 6, 2 + i * .72, 1.9, color + 'b3')
  }
  c.restore()
}
/** A moving shaft of warm light through a window. The dust is lit only inside the beam. */
const light: Painter = (c, p, t, w) => {
  const seed = p.seed ?? 27, color = p.color ?? '#ffcd83'
  const u = wrap(t / (p.period ?? 5)), wind = p.wind ?? 1
  const x = (wind < 0 ? -1 : 1) * (w + 1300) * (.5 - u)
  c.save()
  c.globalAlpha *= (p.intensity ?? 1) * .46
  c.translate(x, 500)
  c.transform(1, 0, -.32 * wind, 1, 0, 0)
  const gradient = c.createLinearGradient(-480, 0, 480, 0)
  for (const [i, alpha] of ['00', '11', '49', '83', '51', '03', '1d', '10', '00'].entries()) {
    gradient.addColorStop(i / 8, color + alpha)
  }
  rect(c, -480, -500, 960, 1000, gradient)
  for (let i = 0; i < 56; i++) {
    const dx = (noise(seed, i) - .5) * 635 + Math.cos(i * 19 + t * 1.3) * 21
    const y = wrap(noise(seed, i + 81) - t * .028) * 1100 - 550
    const radius = 1.6 + noise(seed, i + 55) * 4
    glow(c, dx, y, radius * 2.4, color, 1 - Math.abs(dx) / 410)
  }
  c.restore()
}
const painters: Record<Plate['kind'], Painter> = {
  chime, wisteria, reeds, straps,
  sky, harbor, lighthouse, pier, roof, terrace, carriage, platform: (c, p, _t, w) => platform(c, p, w), train, petals, comet, rain, snow, fireflies, radio, aurora, whale, echo, shadow, brush, rays: streaks, speed: streaks, signal, light,
}
export function paintPlate(c: Ctx, plate: Plate, seconds: number, width: number) {
  painters[plate.kind](c, plate, seconds + (plate.shift ?? 0), width)
}
