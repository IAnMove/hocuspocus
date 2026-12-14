import type { Plate } from './contract'
import { clamp, wrap } from './acting'
import { type Ctx, glow, line, oval, path, ramp, rect } from './ink'
import { lightFor, type Light } from './sky'

function wires(c: Ctx, width: number) {
  const edge = width / 2
  for (const [y, sag, weight] of [[35, 185, 3.2], [62, 158, 1.6], [101, 80, 2.4], [239, -76, 1.5]]) {
    line(c, `M${-edge} ${y} Q${-.07 * width} ${y + sag} ${edge} ${y - 128}`, '#2e254b', weight)
  }
  for (let i = 1; i < 12; i++) {
    const u = i / 12
    const x = width * (u - .5 - .14 * u * (1 - u))
    const top = 35 + 370 * u * (1 - u) - 128 * u * u
    const bottom = 101 + 160 * u * (1 - u) - 128 * u * u
    line(c, `M${x} ${top} V${bottom}`, '#2e254b', 1.6)
  }
}
function mast(c: Ctx, x: number, mirror: boolean, l: Light) {
  c.save(); c.translate(x, 0)
  if (mirror) c.scale(-1, 1)
  rect(c, -31, -1, 57, 893, '#171933')
  rect(c, 9, -1, 17, 893, l.land)
  rect(c, 24, -1, 3, 848, l.light)
  rect(c, -5, -1, 4, 872, '#090e26')
  for (let i = 0; i < 15; i++) {
    const y = 33 + i * 58
    rect(c, -31, y, 56, 3, '#4d4263')
    rect(c, -30, y + 3, 57, 4, '#121125')
    oval(c, 16, y + 19, 3.2, 3.2, '#121125')
  }
  path(c, 'M0 66 H201 L211 73 H245 V90 H124 L5 245 V204 L97 90 H0Z', '#25223e', '#151430', 2)
  line(c, 'M30 212 L125 89 H244 M28 74 H203', '#79607a', 2)
  for (let i = 0; i < 2; i++) {
    const dx = 124 + i * 70
    rect(c, dx, 77, 5, 65, '#242038')
    for (let j = 0; j < 5; j++) oval(c, dx + 2, 97 + j * 7, 11 - j, 3.6, '#51415d')
  }
  rect(c, -43, 772, 76, 98, '#201b39')
  rect(c, -52, 848, 96, 38, '#17152f')
  line(c, 'M32 772 V847 H44 V880', l.far, 2)
  c.restore()
}
function lamp(c: Ctx, x: number, l: Light) {
  c.save(); c.translate(x, 0)
  line(c, 'M-8 850 L-8 333 Q-8 315 14 315 H68', '#1d1b32', 11)
  line(c, 'M-4 850 V346', '#856079', 2.7)
  path(c, 'M24 305 H110 L120 329 H20Z', '#252137', '#13122e', 2)
  rect(c, 27, 328, 84, 6, '#fff7bd')
  glow(c, 62, 333, 93, '#ffb372', .48)
  path(c, 'M27 334 H110 L209 830 H-70Z', ramp(c, 334, 697, l.light + '36', l.light + '00'))
  c.restore()
}
function platformFloor(c: Ctx, width: number, l: Light) {
  const left = -width / 2
  rect(c, left, 805, width, 195, ramp(c, 805, 1020, '#302940', l.land, '#241e3c'))
  rect(c, left, 822, width, 19, '#ef985e')
  rect(c, left, 823, width, 3, '#ffe697')
  rect(c, left, 849, width, 4, l.far)
  rect(c, left, 924, width, 2, '#1c1835')
  rect(c, left, 926, width, 1, '#5f5272')
  for (let i = -22; i <= 22; i++) {
    const x = (i + .4) * width / 23
    line(c, `M${x} 806 L${x * 1.68} 1000`, '#15172e99', 2.2)
    for (let j = 0; j < 6; j++) rect(c, x + width * j / 138, 828, width / 210, 8, '#b76453')
  }
  path(c, `M-12 806 L${width * .11} 806 L${.29 * width} 1000 H${.035 * width}Z`, l.light + '1b')
}
export function platform(c: Ctx, p: Plate, width: number) {
  const l = lightFor(p)
  wires(c, width)
  lamp(c, -.345 * width, l)
  for (let i = -8; i <= 8; i++) {
    const x = i * width / 15 + 43
    rect(c, x, 705, 9, 107, '#191b33')
    rect(c, x, 705, 2, 107, '#de8f70')
  }
  for (const y of [703, 748, 783]) {
    rect(c, -width / 2, y, width, y === 703 ? 9 : 4, '#25203e')
    rect(c, -width / 2, y, width, 1.5, '#ffc484')
  }
  platformFloor(c, width, l)
  mast(c, -width * .42, false, l)
  mast(c, width * .44, true, l)
  c.save(); c.translate(width * .44 - 87, 206)
  rect(c, 0, 0, 83, 11, '#211c34')
  rect(c, -55, -34, 86, 88, '#152039')
  rect(c, -52, -30, 80, 81, '#f3ddb8')
  path(c, 'M-47 -25 H23 V46 H-47Z', '#283253')
  oval(c, -12, 10, 17, 24, '#ffeebd')
  oval(c, -12, 10, 9, 16, '#283253')
  glow(c, 0, 0, 97, '#ffe1a3', .21)
  c.restore()
}
function carriage(c: Ctx, x: number, index: number, l: Light, color: string) {
  c.save(); c.translate(x, 0)
  path(c, 'M-3 424 Q-3 387 31 387 H611 Q637 387 637 419 V794 H-3Z', ramp(c, 387, 795, '#696485', '#262750', '#35335b', '#15162b'), '#12142a', 4)
  line(c, 'M12 401 H624 M1 732 H630', l.light, 4)
  rect(c, 3, 685, 628, 19, color)
  for (let j = 0; j < 6; j++) {
    const big = j === 1 || j === 4
    const left = 20 + j * 103
    if (big) {
      rect(c, left - 12, 461, 102, 306, '#131b34')
      rect(c, left - 8, 464, 94, 299, '#494664')
    }
    const y = 484
    rect(c, left - 4, y - 5, 85, 130, '#161b36')
    rect(c, left, y, 77, 119, ramp(c, y, 612, '#fff6bc', '#f7be84', '#bf7d73'))
    path(c, `M${left} 581 l58 -97 h19 v28 l-53 91 h-24Z`, '#fff3d941')
    if (big) rect(c, left + 35, y - 23, 6, 304, '#272644')
    else if ((index + j) % 3 !== 2) {
      oval(c, left + 51, 574, 12, 15, '#60445a')
      oval(c, left + 51, 601, 21, 17, '#60445a')
    }
    glow(c, left + 39, 513, 105, '#ffc979', .32)
  }
  c.restore()
}
export function train(c: Ctx, p: Plate, t: number, width: number) {
  const phase = wrap(t / (p.period ?? 10))
  const x = width / 2 + 114 - (width + 4 * 654 + 228) * phase
  const l = lightFor(p)
  const color = p.color ?? '#ff745c'
  c.save()
  c.globalAlpha *= clamp(p.intensity ?? 1)
  if ((p.wind ?? 1) < 0) c.scale(-1, 1)
  for (let i = 0; i < 4; i++) {
    const pos = x + i * 654
    if (pos > width / 2 + 80 || pos < -width / 2 - 690) continue
    carriage(c, pos, i, l, color)
    if (i < 3) rect(c, pos + 635, 428, 18, 336, '#10162b')
  }
  if (x + 94 > -width / 2) {
    oval(c, x + 5, 692, 12, 20, '#ffffdb')
    glow(c, x + 5, 692, 143, '#ffce80', .95)
  }
  c.restore()
}
