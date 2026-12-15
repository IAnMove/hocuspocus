import type { Actor } from './contract'
import { DEG, type Acting } from './acting'
import { type Ctx, ink, line, oval, path, ramp, rect, tint } from './ink'
import { costume, paintFace, type Fabric } from './face'
import { backHair, frontHair } from './hair'
import { leg, stride } from './stride'
import { rearCoat, rearHead } from './reverse'
import { sideHead } from './profile'
import { neck, spine } from './landmarks'

function hand(c: Ctx, f: Acting, a: Fabric, near: boolean) {
  const action = near ? f.beat.action : 'rest'
  const spread = ['wave', 'listen', 'reach', 'heart', 'point'].includes(action)
  if (spread) {
    c.save()
    c.rotate(action === 'reach' ? -.19 : 0)
    path(c, 'M-12 -3 Q-19 25 -11 35 L11 35 Q18 18 12 -3Z', a.skin, ink, 1.7)
    const lengths = [20, 26, 29, 26]
    for (let i = 0; i < 4; i++) {
      const bent = action === 'point' && i !== 3
      c.save()
      c.translate(i * 6.8 - 10.1, 28)
      c.rotate((1.5 - i) * (action === 'wave' ? .19 : .054))
      const l = bent ? 10 : lengths[i] + (action === 'point' ? 5 : 0)
      path(c, `M-3.8 1 L-3.1 ${l} Q0 ${l + 6} 3 ${l} L3.7 1`, bent ? a.shade : a.skin, ink, 1.23)
      c.restore()
    }
    path(c, 'M12 14 L22 23 Q25 28 20 29 L11 25', a.skin, ink, 1.45)
    c.restore()
  } else {
    path(c, 'M-12 -4 L-14 18 L-11 38 L1 46 L13 41 L14 19 L10 -4Z', a.skin, ink, 1.9)
    line(c, 'M10 15 L4 29 L9 32 M-10 33 L0 38 L11 35 M-4 23 L-5 30', a.shade, 2)
  }
}
function sleeve(c: Ctx, a: Fabric, near: boolean) {
  path(c, 'M-28 1 C-29 -40 19 -46 30 -9 L36 34 L32 94 L37 108 L30 128 L-28 133 L-35 104 L-29 85Z', near ? a.jacket : a.fold, ink, 2.4)
  path(c, 'M-24 -6 L-9 13 L-18 65 L-12 95 L-25 91 L-6 114 L-28 125 L-32 106 L-27 90Z', near ? a.fold : a.deep)
  path(c, 'M-8 -28 Q14 -32 23 -10 L26 19 L21 8 Q14 -23 -8 -28Z', '#fff2ca')
  if (near) {
    c.save(); c.translate(-3, 35)
    path(c, 'M-17 1 L-2 -5 L16 1 L13 20 L0 30 L-14 20Z', ink, a.fold, 2.8)
    path(c, 'M-11 15 L1 1 L11 15 L2 10 L0 21 L-2 10Z', a.accent)
    line(c, 'M-20 35 L18 35 M-11 39 L16 39', a.fold, 2)
    c.restore()
  }
}
function arm(c: Ctx, f: Acting, a: Fabric, near: boolean) {
  const upper = f.pose[near ? 4 : 2], lower = f.pose[near ? 5 : 3]
  c.save()
  const sideways = f.beat.view === 'profile'
  c.translate((near ? -72 : 68) * (sideways ? .35 : 1), 308 + f.breath)
  c.rotate(-upper * DEG)
  sleeve(c, a, near)
  c.translate(0, 121)
  c.rotate((upper - lower) * DEG)
  path(c, 'M-30 -3 Q-10 -25 28 -6 L32 23 L25 51 L29 78 L20 102 L-21 102 L-32 73 L-28 56 L-34 25Z', near ? a.jacket : a.fold, ink, 2.3)
  path(c, 'M-30 -1 L-5 15 L-21 20 L-13 25 L-16 51 L5 60 L-19 59 L-2 88 L-21 95 L-30 73 L-25 56Z', near ? a.fold : a.deep)
  line(c, 'M27 72 L16 87 M-10 7 L7 4 M-18 79 L12 90', a.deep, 1.6)
  c.translate(0, 114)
  hand(c, f, a, near)
  path(c, 'M-24 -20 H23 L20 0 H-23Z', a.trim, ink, 2)
  rect(c, -19, -17, 39, 9, a.accent)
  c.restore()
}
function ribbon(c: Ctx, f: Acting, a: Fabric) {
  if (!a.pilot) return
  const breeze = Math.sin(f.t * 6.4 + 1.3) * .11
  c.save()
  c.translate(-26, 256)
  c.rotate(-.94 + f.wind * .68 + breeze)
  const lift = f.wind * 18
  path(c, `M0 0 Q-75 ${12 - lift} -129 22 T-240 ${3 - lift} L-219 ${31 - lift} L-241 ${40 - lift} Q-183 87 -120 54 T-8 33Z`, a.accent, ink, 2)
  path(c, `M-25 20 Q-101 18 -154 47 Q-190 51 -220 ${27 - lift} Q-189 73 -124 53Z`, a.trim)
  line(c, `M-60 ${9 - lift * .67} Q-111 ${18 - lift * .18} -139 28 M-201 ${23 - lift} l-10 32`, '#ffbe82', 3)
  c.restore()
}
function hood(c: Ctx, a: Fabric) {
  path(c, 'M-71 305 Q-138 232 -74 219 L-31 228 L-31 248 L23 257 L45 232 Q109 246 65 310 L28 352 L-54 317Z', a.fold, ink, 2.8)
  path(c, 'M-98 260 Q-33 261 26 302 Q48 267 74 260 L56 306 L24 338 L-72 298Z', a.accent, ink, 2)
  path(c, 'M-56 392 H64 Q57 424 74 453 L64 466 H-65 L-79 445 Q-58 418 -56 392Z', a.fold, a.deep, 2)
  line(c, 'M-52 396 L-61 421 L-71 435 M63 398 L64 419 L72 438 M-14 297 L-18 375 M37 309 L39 360', a.trim, 3.2)
  line(c, 'M-18 375 V364 M39 360 V349 M-60 401 H65', a.accent, 4)
  path(c, 'M-2 355 L17 339 L16 353 H27 L8 376 L11 356Z', a.accent)
}
function coat(c: Ctx, a: Fabric, back: boolean) {
  const { jacket, fold, deep, accent, pilot } = a
  path(c, 'M-79 440 H69 L81 524 L13 548 L-77 529Z', '#26243c', ink, 2.6)
  path(c, 'M-51 272 Q-29 259 -24 228 L18 220 L34 266 L52 288 L32 330 L-55 311Z', a.shade, ink, 2.1)
  path(c, 'M-79 280 L-43 265 L8 284 L43 265 L76 278 L88 358 L74 410 L89 478 L76 497 L-71 497 L-91 477 L-70 407 L-88 355Z', ramp(c, 265, 488, jacket, jacket, tint(jacket, deep, .16)), ink, 3)
  path(c, 'M-85 295 L-49 364 L-59 407 L-21 427 L-66 425 L-29 467 L-83 473 L-68 405Z M81 344 L69 417 L81 456 L46 435 L64 430 L28 419 L67 403Z', fold)
  if (back) return rearCoat(c, a)
  if (a.hoodie) return hood(c, a)
  path(c, 'M-50 267 L-22 250 Q2 273 35 255 L55 277 L23 357Z', '#202039', ink)
  line(c, 'M21 347 L18 482 M29 347 L27 480 M-52 425 L-35 456 M65 421 L51 451', deep, 2)
  path(c, 'M-83 469 L23 478 L83 469 L75 493 L19 499 L-69 493Z', fold, ink)
  path(c, 'M-72 477 L16 485 L79 476 L78 484 L20 494 L-69 486Z', deep)
  path(c, 'M-37 270 L19 334 L-3 328 L-16 344 L-47 292Z M49 267 L27 338 L55 317 L54 303 L69 292Z', jacket, deep, 2)
  path(c, 'M-29 354 L-2 354 L-3 368 L-30 368Z', deep)
  rect(c, -25, 357, 16, 5, accent)
  if (pilot) {
    path(c, 'M-48 233 Q-10 255 40 242 L47 267 Q24 292 -30 282 L-57 262Z', accent, ink, 2.3)
    path(c, 'M-48 250 Q-20 270 21 256 L-2 266 L45 257 Q-16 298 -48 259Z', a.trim)
    line(c, 'M-30 246 L-17 251 M2 250 L28 248', '#ffbc8f', 2)
  } else {
    path(c, 'M-42 230 L-4 251 L12 311 L-47 265Z M43 235 L17 251 L21 311 L52 272Z', deep, ink, 2)
    line(c, 'M-37 238 L-9 254 L-4 270 M39 242 L23 253 L24 263', accent, 4)
    path(c, 'M-54 269 L-34 266 L82 464 L64 475Z', '#343048', ink, 2)
    line(c, 'M-45 274 L65 463', '#66576a', 2)
    path(c, 'M-5 364 L21 348 L31 365 L5 381Z', '#b6a799', ink)
    line(c, 'M3 366 L20 356 M7 373 L24 363', '#383047', 3)
  }
}
export function paintActor(c: Ctx, actor: Actor, f: Acting) {
  const a = costume(actor)
  const body = stride(f)
  c.scale(f.side, 1)
  if (body.lift < 30) oval(c, actor.seated ? 181 : 24, 963 + body.lift - f.sink, actor.seated ? 113 : 171 - body.lift * 2, 13 - body.lift * .4, '#17142852')
  leg(c, 1, body, a)
  leg(c, -1, body, a)
  c.translate(0, body.hip)
  c.rotate(f.pose[0] * DEG)
  c.translate(0, -spine)
  const back = f.beat.view === 'back'
  if (!back) ribbon(c, f, a)
  arm(c, f, a, false)
  if (back) arm(c, f, a, true)
  c.save()
  if (f.beat.view === 'profile') c.scale(.75, 1)
  coat(c, a, back)
  c.restore()
  if (back && !a.hoodie) ribbon(c, f, a)
  c.save()
  const pivot = neck(f)
  c.translate(pivot.x, pivot.y)
  c.rotate(f.pose[1] * DEG)
  if (back) rearHead(c, f, a)
  else if (f.beat.view === 'profile') sideHead(c, f, a)
  else {
    backHair(c, f, a)
    paintFace(c, f, a)
    frontHair(c, f, a)
  }
  c.restore()
  if (!back) arm(c, f, a, true)
}
