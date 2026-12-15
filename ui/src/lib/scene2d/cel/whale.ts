/** Inked humpback, seen from below. A travelling wave bends the peduncle.
 * The flukes follow the tangent of that wave, the pectorals bank independently. */
import { fxRandom as noise } from '../../../features/sceneFx/types'
import { mix, smooth, TAU, wrap } from './acting'
import type { Plate } from './contract'
import { type Ctx, glow, line, oval, path, ramp, tint } from './ink'

const contour = '#192444'
const pearl = '#fff3ce'

export function orbit(t: number, period: number, width: number, wind: number) {
  const age = wrap(t / period)
  const direction = wind < 0 ? -1 : 1
  const heading = (.5 - age) * (width + 1460)
  const roll = TAU * age
  return {
    x: direction * heading, y: 272 - 70 * Math.sin(age * Math.PI) + 32 * Math.cos(2 * roll),
    turn: .023 + .13 * Math.sin(roll) + .048 * Math.sin(roll * 2.5),
    size: (.83 + .22 * Math.sin(Math.PI * age)) * Math.min(1, width / 990),
    direction, age,
  }
}

export function backbone(t: number) {
  const angle = TAU * t / 4.9
  const mid = 28 * Math.sin(angle - .9)
  const tip = 82 * Math.sin(angle - 1.86) - 24
  const angleAtTip = Math.atan2(tip - mid, 192)
  return { mid, tip, angleAtTip, angle, fin: Math.sin(angle * .74 - .33) }
}

type Motion = ReturnType<typeof backbone>

function flukes(c: Ctx, m: Motion, color: string) {
  c.save()
  c.translate(426, m.tip)
  c.rotate(m.angleAtTip)
  c.scale(1, .7 + Math.sin(m.angle - 1.1) * .17)
  path(c, 'M-19 -15 Q16 -113 129 -152 C121 -113 100 -36 32 -2 Q51 18 105 27 Q169 36 198 127 C136 82 43 112 -15 12Z',
    ramp(c, -124, 95, tint(color, pearl, .76), color, '#314169', '#192a50'), contour, 3)
  path(c, 'M-3 -7 Q23 -106 126 -149 C85 -121 94 -105 71 -92 C35 -72 48 -34 -3 -7', '#fff8d99c')
  path(c, 'M-4 9 C42 83 145 77 191 119 C144 61 79 74 40 41 Q22 24 -4 9', '#77bfca')
  line(c, 'M23 -11 Q81 -57 121 -140 M18 14 Q48 41 110 50 Q148 59 176 95', '#b9f1e7a0', 2)
  c.restore()
}

function wing(c: Ctx, m: Motion, near: boolean, color: string) {
  c.save()
  if (near) {
    c.translate(-119, 43)
    c.rotate(.31 + .45 * m.fin)
  } else {
    c.translate(-194, 31)
    c.rotate(1.46 - .24 * m.fin)
    c.scale(.72, .68)
  }
  path(c, 'M-18 17 C9 49 87 76 151 71 C253 61 282 105 345 86 Q362 78 342 67 C291 25 218 5 163 6 Q92 8 54 -22',
    ramp(c, 4, 87, tint(color, contour, .57), '#365781', '#88bdcc'), contour, 3)
  path(c, 'M-18 17 Q38 27 119 35 Q245 41 344 84 C284 100 252 58 151 70 Q49 71 -18 17', '#bfe8df')
  path(c, 'M67 1 Q142 20 195 14 Q246 15 325 60 Q228 20 179 28 Q125 30 67 1', '#69accc')
  line(c, 'M142 19 Q259 13 339 70', '#ffe8c599', 2.8)
  for (let i = 0; i < 17; i++) {
    const x = 70 + i * 15, y = 16 + 34 * noise(12, i) + .0007 * (x - 96) ** 2
    oval(c, x, y, 4 * noise(29, i) + 1, 1.9, '#f4f9d6a5', .1)
  }
  c.restore()
}

function body(c: Ctx, m: Motion, hue: string) {
  const { mid, tip } = m
  // The dorsal fin, belly and two tendons at the tail meet the same moving landmarks.
  const back = `M-503 -25 Q-460 -57 -422 -64 Q-401 -78 -362 -77
    Q-296 -120 -172 -114 Q-12 -118 87 -75 Q151 -44 177 ${mid - 59}
    Q199 ${mid - 86} 232 ${mid - 74} Q210 ${mid - 52} 239 ${mid - 44}
    C320 ${mid - 11} 364 ${tip - 22} 443 ${tip - 15}
    L451 ${tip + 15} Q341 ${tip + 21} 250 ${mid + 36}
    C148 ${mid + 49} 85 107 -128 113
    Q-339 134 -458 48 Q-519 7 -503 -25Z`
  path(c, back, ramp(c, -125, 108, tint(hue, pearl, .52), tint(hue, contour, .17), '#263d75', '#191f4a'), contour, 3.2)
  const belly = `M-499 1 Q-435 30 -304 5 Q-227 -11 -155 14 Q-11 82 164 ${mid + 35}
    Q256 ${mid + 15} 437 ${tip + 3} L451 ${tip + 15} Q346 ${tip + 20} 250 ${mid + 36}
    C148 ${mid + 49} 85 107 -128 113 Q-339 134 -458 48 Q-490 23 -499 1`
  path(c, belly, ramp(c, 9, 111, '#8099b9', '#bedbd7', '#ffe6ba'))
  path(c, `M-500 -25 Q-457 -56 -420 -62 Q-402 -76 -361 -75 Q-293 -119 -171 -112
    Q-21 -114 85 -73 Q164 ${mid - 43} 192 ${mid - 60} Q127 ${mid - 23} 20 -64
    Q-136 -109 -248 -77 L-217 -92 Q-353 -71 -381 -51 L-371 -61 Q-460 -44 -500 -25`, '#e0f9e6aa')
  path(c, `M-485 -31 Q-439 -56 -365 -69 Q-269 -106 -192 -112 Q-312 -111 -366 -79 Q-436 -71 -485 -31`, pearl)
  line(c, `M102 -62 Q266 ${mid + 45} 431 ${tip - 6}`, '#77cdec66', 3)
  line(c, 'M-485 9 Q-445 16 -339 5 Q-257 -8 -186 5', '#1d2346', 3)
  c.save()
  c.clip(new Path2D(belly))
  for (let i = 0; i < 13; i++) {
    const d = 19 * i
    line(c, `M${-486 + d} -8 Q${-402 + d} ${85 - i * 5} ${-186 + d * 1.54} ${138 - i * 4}`, '#43647f9d', 1.8)
  }
  c.restore()
}

function markings(c: Ctx, t: number, seed: number) {
  for (let i = 0; i < 95; i++) {
    const x = mix(-429, 86, noise(seed, i))
    const y = -34 - 46 * noise(seed, i + 120) + (x + 163) ** 2 * .00058
    const radius = 1.2 + 5.3 * noise(seed, i + 99) ** 3
    oval(c, x, y, radius, radius * .57, i % 4 ? '#dbf0e866' : '#dbfffaaf', (x + 204) * .0014)
    if (i % 7 === 0) glow(c, x, y, radius * 3, '#aff5ff', .33 + Math.sin(t * 3.2 + i) * .23)
  }
  path(c, 'M-332 -18 Q-281 -39 -213 -11 Q-234 1 -266 2 Q-307 -8 -332 -18', '#91e6da')
  const open = smooth(Math.abs(wrap(t / 6.3) - .42) * 58)
  oval(c, -263, -15, 13, 1 + open * 8, contour)
  oval(c, -265, -15, 8, open * 7, '#c79453')
  oval(c, -266, -15, 5, open * 6, '#101f3e')
  oval(c, -269, -18, 2.8, open * 2.5, '#fffce1')
  line(c, 'M-281 -17 Q-256 -30 -242 -12', contour, 2.3)
  line(c, 'M-293 -27 Q-264 -38 -242 -27', '#65adcb', 3)
}

function wake(c: Ctx, m: Motion, t: number, seed: number, amount: number) {
  for (let i = 0; i < 80 * amount; i++) {
    const age = wrap(t / (2 + 2.6 * noise(seed, i + 71)) + noise(seed, i))
    const y = Math.sin(m.angle - 1.86 - age * 3.8) * 84 - 32 + (noise(seed, i + 736) - .5) * (96 + age * 326)
    const size = (.68 + 2.35 * noise(seed, i + 924)) * Math.sin(Math.PI * age)
    const x = 420 + age * 891
    if (size > 1.25) glow(c, x, y, 14, '#8eeefc', .14 * size)
    oval(c, x, y, size * 2, size, i % 3 ? '#faffe8' : '#9afaff')
  }
}

function sample(p: Plate, t: number, width: number) {
  const period = p.period ?? 16
  const age = p.reducedMotion ? period * .5 : t
  return { age, pose: orbit(age, period, width, p.wind ?? 1) }
}

/** Follow the swimmer with a fixed-size preview surface instead of allocating the entire
 * swim path. Include the nose at -520, the wake out to +1325 and room for banking. */
export function whaleWindow(p: Plate, localTime: number, aspect: number) {
  const { pose } = sample(p, localTime + (p.shift ?? 0), 1000 * aspect)
  const unit = Math.min(1, aspect / .99)
  return {
    x: (pose.x / 1000 + .4 * unit * pose.direction) / aspect, y: pose.y / 1000 - .5,
    width: 2.25 * unit / aspect, height: 1.35 * unit,
  }
}

export function whale(c: Ctx, p: Plate, t: number, width: number) {
  const seed = p.seed ?? 41
  const { pose, age } = sample(p, t, width)
  const m = backbone(age)
  const color = p.color ?? '#409bbb'
  c.save()
  c.translate(pose.x, pose.y)
  c.scale(pose.direction * pose.size, pose.size)
  c.rotate(pose.turn)
  c.globalAlpha *= smooth(pose.age * 12) * smooth((1 - pose.age) * 10)
  wake(c, m, age, seed, p.intensity ?? 1)
  wing(c, m, false, color)
  flukes(c, m, color)
  body(c, m, color)
  markings(c, age, seed)
  wing(c, m, true, color)
  glow(c, -299, -101, 156, '#fff3d4', .21)
  glow(c, -297, -102, 39, '#ffffec', .44 + .34 * Math.sin(age * 2.1))
  c.restore()
}
