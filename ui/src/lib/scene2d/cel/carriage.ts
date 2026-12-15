/** Side view of a coastal night train. The window stays transparent to the sky and harbour layers. */
import { fxRandom as noise } from '../../../features/sceneFx/types'
import { clamp, TAU, wrap } from './acting'
import type { Plate } from './contract'
import { glow, ink, line, oval, path, ramp, rect, tint, type Ctx } from './ink'
import { lightFor } from './sky'

function panel(c: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient, stroke = ink, lw = 3) {
  c.beginPath(); c.roundRect(x, y, w, h, r)
  c.fillStyle = fill; c.fill()
  c.strokeStyle = stroke; c.lineWidth = lw; c.stroke()
}
function passingHouses(c: Ctx, width: number, t: number, p: Plate) {
  const l = lightFor(p), seed = p.seed ?? 67
  // Different traversal periods give stationary hills, a slower town and fast posts by the tracks.
  const length = width + 280
  for (let i = 0; i < 32; i++) {
    const x = (wrap(i / 32 - t * .5) - .5) * length
    const h = 35 + noise(seed, i) ** 2 * 93, y = 614 - h
    const w = length / 32 + 6
    const color = tint(l.land, l.far, .58 * noise(seed, i + 25))
    rect(c, x, y, w, 625 - y, color)
    rect(c, x, y, w, 2, l.light + 'aa')
    rect(c, x + 7, y - 10, w * .26, 10, color)
    if (i % 5 === 0) line(c, `M${x + 14} ${y}v-37h-12m12 0h15`, color, 3)
    for (let j = 0; j < 4; j++) {
      if (noise(seed, i * 6 + j) > .3) rect(c, x + 7 + j * 12, y + 11, 8, 5, j % 3 ? '#ffda99' : '#f6f0dc')
    }
    rect(c, x + 8, y + 25, w * .3, 5, '#aeb5df')
  }
  rect(c, -width / 2, 568, width, 16, '#302648')
  rect(c, -width / 2, 568, width, 2, '#c0938e')
  for (let i = 0; i < 3; i++) {
    const x = (wrap((i + .5) / 3 - t * 5 / 3) - .5) * length
    rect(c, x, 578, 17, 47, ink)
    oval(c, x + 10, 585, 6, 3, '#ffb290')
  }
}
function passingMasts(c: Ctx, width: number, t: number, glare: number) {
  const x = (wrap(.16 - 2 * t) - .5) * (width + 560)
  c.save(); c.translate(x, 0)
  rect(c, -16, 0, 32, 660, '#151332')
  rect(c, 9, 0, 6, 640, '#61597b')
  path(c, 'M-19 220 L-109 95 H-98 L-18 194Z M17 338 L131 104 L141 104 L16 372Z', ink)
  rect(c, -36, 404, 66, 12, '#251e3c')
  panel(c, -22, 415, 44, 58, 8, '#201a38')
  oval(c, 0, 444, 10, 10, '#ffc58f')
  glow(c, 0, 444, 72, '#ff9467', glare * .76)
  c.restore()
}
function windowGlass(c: Ctx, half: number, t: number, p: Plate) {
  const glare = clamp(p.intensity ?? 1)
  c.save()
  c.beginPath(); c.roundRect(-half, 117, half * 2, 491, 24); c.clip()
  passingHouses(c, half * 2, t, p)
  passingMasts(c, half * 2, t, glare)
  rect(c, -half, 110, half * 2, 512, ramp(c, 116, 615, '#131737a5', '#282c522a', '#8aefff0e', '#15133193'))
  c.globalAlpha *= glare
  for (const side of [-1, 1]) {
    c.save(); c.scale(side, 1); c.translate(half * .65, 0)
    path(c, 'M-34 18 H74 L-172 700 H-295Z M92 21 H114 L-123 702 H-145Z', '#ffedca12')
    panel(c, -242, 138, 402, 8, 4, '#fff8dc65', '#fff8dc40', 1)
    panel(c, -212, 152, 321, 3, 1, '#fffad961', '#fff6db26', 1)
    c.restore()
  }
  c.restore()
}
function seat(c: Ctx, x: number, y: number, scale: number, p: Plate) {
  c.save(); c.translate(x, y); c.scale(scale, scale)
  const l = lightFor(p), warm = tint('#c88375', l.light, .48)
  const cushion = ramp(c, -390, -10, '#648b98', '#385d76', '#253450', '#18213e')
  path(c, 'M105 -407 Q154 -403 155 -356 L139 12 L128 104 L51 104 L49 68 L81 20Z', '#14162c', ink, 5)
  path(c, 'M86 -397 Q140 -420 144 -368 L134 -24 L114 28 L68 9 Q92 -86 78 -196 L64 -349Z', cushion, ink, 4)
  line(c, 'M76 -382 Q104 -397 105 -362 L113 -115 L98 -11', warm, 4)
  panel(c, 61, -390, 72, 131, 16, ramp(c, -392, -259, '#e5ccad', '#9390a4', '#676780'))
  line(c, 'M71 -378 V-274 M83 -345 H104 M84 -339 H102', '#ffdfb6', 3)
  path(c, 'M118 33 L107 193 L-6 202 L-81 167 L-99 39Z', '#26304c', ink, 4)
  path(c, 'M-61 25 H104 L68 146 L-23 160Z', '#181a35')
  panel(c, -139, 4, 277, 67, 25, '#17182f')
  panel(c, -132, -20, 264, 76, 26, ramp(c, -19, 53, '#7995a0', '#41617a', '#283552'))
  line(c, 'M-129 25 Q-118 34 -76 34 H106 Q129 34 130 21', warm, 4)
  line(c, 'M-123 45 Q-112 58 -89 58 H96', '#8ba3b5', 2)
  panel(c, -72, 97, 134, 13, 6, '#10142e')
  c.restore()
}
function roofRail(c: Ctx, width: number, t: number, warm: string) {
  const left = -width / 2
  rect(c, left, 0, width, 68, ramp(c, 0, 67, ink, '#56546d', '#88839a', '#2c2844'))
  rect(c, left, 14, width, 16, '#fff1c8')
  rect(c, left, 53, width, 10, '#161b38')
  panel(c, -106, 34, 212, 64, 10, '#262041', '#858097', 4)
  rect(c, -85, 63, 170, 3, warm)
  for (const x of [-82, -41, 0, 41, 82]) {
    oval(c, x, 65, 9, 9, x ? '#d9be98' : '#ff764e')
    oval(c, x, 65, 4, 4, ink)
  }
  glow(c, 0, 65, 38, '#ff8b67', .58)
  for (const side of [-1, 1]) {
    c.save(); c.translate(width * .325 * side, 44); c.rotate(.05 * Math.sin(t * TAU * 3 + side * .6))
    panel(c, -9, 0, 18, 83, 6, '#706986')
    path(c, 'M-29 153 L-8 119 Q0 107 8 119 L29 153 Q36 167 20 168 H-20 Q-36 167 -29 153Z', null, ink, 13)
    path(c, 'M-29 153 L-8 119 Q0 107 8 119 L29 153 Q36 167 20 168 H-20 Q-36 167 -29 153Z', null, '#e3ceb5', 8)
    c.restore()
  }
}
/** Reserve the reach of a bent leg and a shoe on each side, even on a phone. */
export function seatMarks(aspect: number) {
  const scale = Math.min(1, aspect / 1.16)
  const offset = Math.min(.25, Math.max(.16, .284 / aspect))
  return { scale, offset }
}
export function carriage(c: Ctx, p: Plate, seconds: number, width: number) {
  const half = width * .435, l = lightFor(p), warm = tint(l.light, '#ffbf8b', .51)
  const t = seconds * (p.wind ?? 1) / (p.period ?? 8)
  const left = -width / 2, trim = tint('#78788a', l.light, .3)
  c.beginPath(); c.rect(left, 0, width, 1000); c.roundRect(-half, 117, half * 2, 491, 24)
  c.fillStyle = ramp(c, 0, 880, '#383751', trim, '#c6a69e', '#514969', '#22213b')
  c.fill('evenodd')
  for (const [pad, stroke, weight] of [[17, ink, 19], [6, trim, 11], [0, ink, 7]] as const) {
    c.beginPath(); c.roundRect(-half - pad, 117 - pad, half * 2 + pad * 2, 491 + 2 * pad, 24 + pad)
    c.strokeStyle = stroke; c.lineWidth = weight; c.stroke()
  }
  windowGlass(c, half, t, p)
  rect(c, left, 628, width, 35, ramp(c, 628, 660, warm, '#8e7890', '#242646', '#1d1b3c'))
  rect(c, left, 770, width, 230, ramp(c, 770, 1000, '#151533', '#51415b', '#221e3c'))
  rect(c, left, 763, width, 7, '#c59f8b')
  for (let i = -4; i <= 4; i++) line(c, `M${width * i * .112} 771 L${width * i * .178} 1000`, '#141531', 3)
  const { scale, offset } = seatMarks(width / 1000)
  const mark = width * offset
  for (const sign of [-1, 1]) {
    c.save(); c.scale(sign, 1)
    oval(c, mark, 923, scale * 217, 33, '#110f267d')
    seat(c, mark, 941 - 215 * scale, scale, p)
    c.restore()
  }
  roofRail(c, width, t, warm)
}
