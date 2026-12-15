/** A timber jetty catching the light of the harbour at the water's edge. */
import { fxRandom as noise } from '../../../features/sceneFx/types'
import { clamp } from './acting'
import type { Plate } from './contract'
import { type Ctx, glow, line, oval, path, ramp, rect, tint } from './ink'
import { lightFor, type Light } from './sky'

function boards(c: Ctx, width: number, l: Light, seed: number) {
  const edge = width / 2, shadow = tint(l.land, '#110f28', .57)
  const lit = tint(l.cloud, l.sun, .3)
  rect(c, -edge, 817, width, 185, ramp(c, 817, 1000, l.far, l.land, shadow))
  const rows = [818, 828, 844, 867, 901, 946, 1002]
  for (let i = 0; i < rows.length - 1; i++) {
    const y = rows[i], depth = rows[i + 1] - y, span = (i + 2.8) * 89
    line(c, `M${-edge} ${y}h${width}`, shadow, 2.4)
    line(c, `M${-edge} ${y + 2}h${width}`, lit + '70', 1.8)
    for (let x = -edge + span * noise(seed, i); x < edge; x += span) {
      line(c, `M${x} ${y}l${x * depth / (y - 600)} ${depth}`, shadow, 2.3)
      oval(c, x - 11, y + depth * .4, 3.2, 1.5, shadow)
    }
    for (let j = 0; j < width / 44; j++) {
      const n = 434 * i + j, x = (noise(seed, n) - .5) * width
      const length = 13 + 154 * noise(seed, n + 107)
      oval(c, x, y + depth * noise(seed, n + 51), length, .7, j % 3 ? shadow + '8a' : lit + '48')
    }
  }
}

function post(c: Ctx, x: number, l: Light, lamp: boolean, amount: number) {
  c.save()
  c.translate(x, 0)
  const edge = tint(l.land, '#000016', .61)
  oval(c, 9, 838, 69, 7, edge + 'c9')
  path(c, 'M-17 672h34v161q-12 8-34 0Z', l.land, edge, 3)
  path(c, 'M-15 675h8v145l-8 9Z', l.far)
  rect(c, 5, 676, 11, 157, edge)
  for (const y of [713, 721, 729]) {
    line(c, `M-20 ${y}q11 6 40 0`, edge, 10)
    line(c, `M-20 ${y - 1}q11 6 40 0`, '#a58573', 4.7)
  }
  oval(c, 0, 671, 19, 5.4, l.far)
  if (lamp) {
    path(c, 'M-16 670L-22 613H22L16 670Z', '#ffbc6c', edge, 4)
    path(c, 'M-19 616L-14 662H-3V616Z', '#fff6ad')
    path(c, 'M-29 615L0 594L28 615Z M-21 671V663H21V671Z', edge)
    line(c, 'M7 616V667', l.land, 4)
    glow(c, 0, 634, 132, '#ffb452', .62 * amount)
    glow(c, 0, 634, 45, '#fff3a0', .75 * amount)
    oval(c, -9, 861, 112, 6, '#ffb8773d')
    oval(c, 7, 882, 42, 3, '#ffbb775f')
  }
  c.restore()
}

export function pier(c: Ctx, p: Plate, time: number, width: number) {
  const l = lightFor(p), seed = p.seed ?? 9
  boards(c, width, l, seed)
  const step = Math.min(333, width * .38)
  const n = Math.max(1, Math.round(width / (2 * step)))
  for (let i = -n; i < n; i++) {
    const x = step * (i + .5)
    const sag = 107 + 9 * (p.wind ?? .65) * Math.sin(time * 1.9 + i * 2)
    const rope = `M${x} 720q${step * .51} ${sag} ${step} 0`
    line(c, rope, '#20192c', 7.3)
    line(c, rope, '#ab8370', 3.5)
  }
  for (let i = -n; i < n; i++) post(c, step * (i + .5), l, i === -n || i === n - 1, clamp(p.intensity ?? 1))
}
