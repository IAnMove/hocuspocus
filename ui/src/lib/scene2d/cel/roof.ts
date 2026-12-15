/** Loopable foreground for tracking shots. One bay is 1.52 times the layer height. */
import type { Plate } from './contract'
import { type Ctx, rect, path, oval, line, tint, ramp } from './ink'
import { lightFor, type Light } from './sky'
import { wrap } from './acting'

function cistern(c: Ctx, l: Light) {
  const edge = tint(l.far, l.light, .68)
  const steel = tint(l.land, l.sky[1], .64)
  for (const x of [-96, 90]) {
    rect(c, x, 466, 15, 319, l.land)
    rect(c, x, 466, 3, 312, edge)
  }
  line(c, 'M-87 494 L97 757 M96 494 L-86 757 M-86 618 H92', l.land, 9)
  path(c, 'M-130 295 V479 Q-3 513 130 479 V295Z', ramp(c, 282, 499, edge, steel, l.land), l.land, 3)
  path(c, 'M-129 314 Q-103 315 -60 321 L-72 481 L-123 474Z', l.light + '58')
  path(c, 'M53 319 L130 298 V476 L69 487Z', l.land + 'ab')
  oval(c, 0, 295, 130, 23, steel, 0)
  line(c, 'M-130 297 Q-7 339 130 297 M-131 364 Q-7 405 131 364 M-131 448 Q-7 489 131 448', l.land, 6)
  line(c, 'M-125 292 Q-4 252 126 293 M-115 368 Q-67 382 -18 381', edge, 3)
  line(c, 'M86 489 V227 M124 480 V231 M98 456 H116 M99 419 H117', l.land, 5)
  for (let i = 0; i < 10; i++) rect(c, 84, 235 + 25 * i, 41, 5, l.land)
  path(c, 'M-11 287 H60 V271 L33 265 H-11Z', l.land)
  line(c, 'M-7 273 V222 H-63', steel, 11)
}

function rails(c: Ctx, l: Light) {
  for (let x = 0; x < 1520; x += 95) {
    rect(c, x, 576, 7, 210, l.land)
    rect(c, x, 576, 2, 196, l.light + 'b2')
    for (let i = 1; i < 4; i++) rect(c, x + 24 * i, 599, 2, 154, l.land)
  }
  for (const y of [572, 598, 732]) {
    rect(c, 0, y, 1520.5, 6, l.land)
    rect(c, 0, y, 1520.5, 1.6, l.light)
  }
  rect(c, 0, 749, 1520.5, 42, l.land)
  rect(c, 0, 749, 1520.5, 6, tint(l.light, l.far, .43))
  for (const x of [126, 882]) {
    rect(c, x, 642, 122, 59, l.land)
    rect(c, x + 3, 645, 116, 53, l.far)
    path(c, 'M' + (x + 31) + ' 668 h37 v-12 l27 15 -27 16 v-12 h-37 Z', l.sun)
  }
}
function rooftopTile(c: Ctx, l: Light) {
  const shade = tint(l.land, l.sky[0], .46)
  c.save()
  c.translate(465, 0)
  cistern(c, l)
  c.restore()
  path(c, 'M981 759 V476 L1154 435 L1375 476 V777Z', shade, l.land, 3)
  path(c, 'M981 477 L1154 437 V777 H981Z', l.far)
  line(c, 'M974 477 L1154 430 L1383 476', l.land, 11)
  line(c, 'M974 471 L1155 425 L1385 471', l.light, 3)
  line(c, 'M1218 450 V219 M1129 283 L1312 246 M1151 299 L1294 270 M1218 309 L1169 436 M1218 309 L1303 465', l.land, 3.2)
  rect(c, 1024, 527, 90, 234, l.land)
  rect(c, 1031, 534, 77, 58, tint(l.sky[3], l.light, .43))
  rect(c, 1063, 534, 4, 59, l.land)
  for (let y = 520; y < 570; y += 9) rect(c, 1241, y, 97, 6, l.sky[2])
  rails(c, l)
  rect(c, 0, 790, 1520.5, 210, ramp(c, 790, 1000, l.far, shade))
  rect(c, 0, 790, 1520.5, 3, l.light)
  for (let x = 0; x < 1520; x += 304) {
    line(c, 'M' + x + ' 790 l-110 210', shade, 3.5)
    line(c, 'M' + (x + 3) + ' 790 l-110 210', l.light + '75', 1.3)
    path(c, 'M' + x + ' 790 h13 l-163 109 h-16Z', shade + '85')
  }
  for (const y of [818, 892, 990]) rect(c, 0, y, 1520.5, 2, shade)
}

export function roof(c: Ctx, p: Plate, t: number, width: number) {
  const l = lightFor(p)
  const shift = wrap(t * (p.wind ?? 1) / (p.period ?? 2))
  for (let x = -width / 2 - shift * 1520; x < width / 2; x += 1520) {
    c.save()
    c.translate(x, 0)
    rooftopTile(c, l)
    c.restore()
  }
}
