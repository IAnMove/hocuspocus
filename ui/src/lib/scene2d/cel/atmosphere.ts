/** Cross a set with a moving shadow or mark an off-screen sound at a precise point. */
import { clamp, smooth, TAU, wrap } from './acting'
import type { Plate } from './contract'
import { type Ctx, glow, rect } from './ink'

export function shadow(c: Ctx, p: Plate, t: number, width: number) {
  const age = p.reducedMotion ? .36 : wrap(t / (p.period ?? 8))
  const wind = p.wind ?? .8, color = p.color ?? '#15193f'
  const span = 1.18 * width + 280
  const centre = (wind < 0 ? -1 : 1) * (1 - 2 * age) * (width / 2 + span + 185)
  const gradient = c.createLinearGradient(centre - span, 0, centre + span, 0)
  for (const [i, alpha] of ['00', '2b', 'ae', 'd4', 'ee', 'fd', 'eb', 'd2', 'c5', '34', '00'].entries()) {
    gradient.addColorStop(i / 10, color + alpha)
  }
  c.save()
  c.globalAlpha *= clamp((p.intensity ?? 1) * .68)
  c.translate(0, 500)
  c.transform(1, 0, Math.min(.38, Math.max(-.38, wind * .32)), 1, 0, 0)
  rect(c, centre - span, -500, span * 2, 1000, gradient)
  c.restore()
}

function wave(c: Ctx, color: string, age: number, index: number) {
  if (age <= 0 || age >= 1) return
  const radius = 73 + age * 232
  c.save()
  c.globalAlpha *= smooth(age * 8) * (1 - age) ** 1.23
  c.strokeStyle = color
  const first = -2.95 + age * .43 + index * .15
  c.lineWidth = 2.85 - age * 1.6
  c.beginPath()
  c.arc(0, 0, radius, first, first + 1.28)
  c.stroke()
  c.lineWidth *= .64
  c.beginPath()
  c.arc(0, 0, radius, first + 1.43, first + TAU - .87)
  c.stroke()
  c.restore()
}

export function echo(c: Ctx, p: Plate, t: number) {
  const age = p.reducedMotion ? .61 : wrap(t / (p.period ?? 2))
  const color = p.color ?? '#ffefbf'
  c.save()
  c.translate(0, 500)
  c.scale(.97, 1)
  c.globalAlpha *= clamp((p.intensity ?? 1) * .64)
  glow(c, 0, 0, 130, color, Math.sin(Math.PI * smooth(age * 2.4)) * .45)
  for (let i = 0; i < 3; i++) wave(c, color, (age - i * .12) / .76, i)
  c.restore()
}
