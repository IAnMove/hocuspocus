/** Keep the upper half clear for a reveal. Buildings, reflected light and the foreground
 * rail meet the same vanishing point in landscape, portrait and square compositions. */
import { fxRandom as noise } from '../../../features/sceneFx/types'
import type { Plate } from './contract'
import { type Ctx, glow, line, oval, path, ramp, rect, tint } from './ink'
import { type Light, flare, lightFor } from './sky'

function skyline(c: Ctx, w: number, l: Light, seed: number, band: number) {
  const pitch = [11, 22, 38, 65][band], floor = [545, 580, 657, 750][band]
  const dark = tint(l.cloud, l.land, .26 * band), near = tint(l.light, dark, .32 + .19 * band)
  for (let i = 0; i < w / pitch + 2; i++) {
    const n = seed + band * 405
    const x = (i - .75) * pitch - w / 2, dx = (x - w * .0819) / w
    const key = noise(n, i + 257), r = noise(n, i)
    const y = floor - 18 - (43 + 22 * band) * r - (45 + band * 47) * Math.abs(dx) * key
    const width = pitch * (.92 + key * .68)
    const shade = tint(near, l.far, .38 * r)
    rect(c, x, y, width, 817 - y, shade)
    rect(c, x, y, width * .38, 817 - y, tint(shade, l.land, .26))
    rect(c, x, y, width, 1 + .38 * band, l.light + 'aa')
    if (i % 3 === 1) rect(c, x + width * .22, y - pitch * .21, width * .43, pitch * .21, shade)
    if (i % 4 === 2) rect(c, x + 3, y - pitch * .49, 1.25, pitch * .49, near)
    if (band > 0) windows(c, x, y, width, l, n + i)
  }
}

function windows(c: Ctx, x: number, y: number, w: number, l: Light, seed: number) {
  for (let j = 0; j < 5; j++) {
    const top = y + (j + .58) * w * .15
    rect(c, x + w * .04, top, w * .27, w * .061, l.land + '78')
    for (let k = 0; k < 4; k++) {
      const color = noise(seed, k + j * 41) < .24 ? l.light + 'eb' : l.land + '63'
      rect(c, x + w * (.42 + k * .125), top, w * .087, w * .079, color)
    }
  }
}

function mast(c: Ctx, x: number, l: Light, t: number) {
  c.save()
  c.translate(x, 516)
  const steel = tint(l.far, l.land, .54)
  path(c, 'M-44 133 L-8 -25 H8 L44 133 H27 L0 -1 L-27 133Z', steel)
  line(c, 'M-31 114 L25 82 L-18 51 L12 22 L-8 -9 M31 114 L-25 82 L18 51 L-12 22 L8 -9', steel, 3)
  line(c, 'M-23 45 H23 M-15 -28 H15 M0 -116 V-24', steel, 5)
  rect(c, -14, -33, 28, 12, '#a35c58')
  rect(c, -16, -33, 32, 3, l.light)
  rect(c, -5, -81, 10, 48, '#ab6058')
  rect(c, -4, -62, 8, 11, l.light)
  const blink = .5 + .5 * Math.sin(t * 3)
  oval(c, 0, -117, 3, 3, '#ffe4ba')
  glow(c, 0, -117, 22, '#ff5734', blink)
  c.restore()
}

function ledge(c: Ctx, w: number, l: Light, seed: number) {
  const front = tint(l.land, '#1e1631', .58), edge = tint(l.far, l.light, .16)
  rect(c, -w / 2, 766, w, 234, ramp(c, 768, 1020, edge, l.land, front))
  const sunX = w * .082
  for (let i = -10; i <= 10; i++) {
    const x = sunX + i * w * .16
    c.save()
    c.translate(x, 805)
    c.transform(1, 0, (x - sunX) / 495, 1, 0, 0)
    rect(c, 0, 0, 3.2, 206, front + 'aa')
    rect(c, 3.2, 0, 2, 206, l.light + '33')
    rect(c, 42, 0, 16, 200, front + '61')
    c.restore()
  }
  for (const y of [833, 907]) {
    rect(c, -w / 2, y, w, 3, front + '89')
    rect(c, -w / 2, y + 3, w, 1.8, l.light + '59')
  }
  for (let i = 0; i < 245; i++) {
    const x = w * (noise(seed, i + 611) - .5), y = 811 + noise(seed, i + 833) * 190
    oval(c, x, y, 1 + 8 * noise(seed, i + 13), .89, i % 5 ? front + '46' : l.light + '92', .04)
  }
  rect(c, -w / 2, 742, w, 66, ramp(c, 745, 803, l.land, front))
  rect(c, -w / 2, 743, w, 8, edge)
  rect(c, -w / 2, 743, w, 2.4, l.light)
  for (let x = -w / 2 + 13; x <= w / 2; x += 159) {
    rect(c, x - 5, 556, 13, 191, front)
    rect(c, x - 9, 732, 22, 16, front)
    rect(c, x + (x < sunX ? 5 : -5), 557, 3, 172, edge)
    oval(c, x + 1, 736, 3.1, 2.6, edge)
  }
  for (const y of [555, 636, 698]) {
    rect(c, -w / 2, y, w, 15, ramp(c, y, y + 14, l.light, l.land, front))
    rect(c, -w / 2, y + 1, w, 1.75, l.light + 'cc')
    for (let k = 0; k < 35; k++) {
      const x = (noise(seed + y, k) - .5) * w
      rect(c, x, y + k % 5, 1 + k % 13, 2 + k % 4, '#a3583478')
    }
  }
}

function cables(c: Ctx, w: number, l: Light) {
  const iron = tint(l.land, '#1a1b29', .62)
  c.save()
  c.translate(w / 2 - 38, 680)
  line(c, 'M57 -126 Q-42 -2 -169 -124 M57 -126 Q-41 13 -169 -124 M57 -99 Q-37 -45 -169 -124', iron, 3.8)
  line(c, 'M-160 -124 V-312 M-202 -282 L-113 -292 M-195 -271 L-125 -279', iron, 4)
  line(c, 'M-168 -134 L-165 -190 H-154 L-151 -134 M-173 -154 H-146', iron, 3.4)
  rect(c, -172, -127, 24, 21, iron)
  c.restore()
}

export function terrace(c: Ctx, p: Plate, t: number, w: number) {
  const l = lightFor(p), seed = p.seed ?? 91
  for (let band = 0; band < 4; band++) {
    skyline(c, w, l, seed, band)
    if (band === 1) mast(c, -w * .344, l, t)
  }
  glow(c, .082 * w, 475, 403, l.light, p.palette === 'night' ? .19 : .85)
  for (let i = 0; i < 68; i++) {
    const x = w * (noise(seed, i + 234) - .5), y = 538 + noise(seed, i + 473) * 181
    const radius = 4.7 + 4.6 * Math.sin(i + t * 1.3)
    glow(c, x, y, radius * 2.7, l.light, .65)
    if (i % 5 === 3) flare(c, x, y, radius, l.sun)
  }
  ledge(c, w, l, seed)
  cables(c, w, l)
  glow(c, .082 * w, 556, 103, l.light, .39)
  flare(c, .082 * w, 556, 15, l.sun)
}
