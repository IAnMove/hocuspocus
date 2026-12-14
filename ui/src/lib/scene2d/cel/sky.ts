/** Analytic light, wind and seeded silhouettes. Nothing here needs a WebGL context. */
import { fxRandom as noise } from '../../../features/sceneFx/types'
import { clamp, TAU, wrap } from './acting'
import type { Plate } from './contract'
import { type Ctx, glow, line, oval, path, ramp, rect, tint } from './ink'

const palettes = {
  dusk: { sky: ['#202256', '#42589f', '#b27cad', '#ff947b', '#ffe29b'], light: '#ffcb81', sun: '#fffee0', cloud: '#895289', sea: '#453e77', land: '#393459', far: '#a96786' },
  night: { sky: ['#080e31', '#182862', '#375496', '#794f90', '#d9829f'], light: '#87deff', sun: '#eaffff', cloud: '#403a79', sea: '#172556', land: '#171c3a', far: '#6f578d' },
  dawn: { sky: ['#14416f', '#2686b3', '#65bacc', '#ffb694', '#ffefc4'], light: '#ffddb3', sun: '#ffffed', cloud: '#6281b3', sea: '#29668a', land: '#294767', far: '#887ba0' },
}
export const lightFor = (p: Plate) => palettes[p.palette ?? 'dusk']
export type Light = ReturnType<typeof lightFor>

export function flare(c: Ctx, x: number, y: number, size: number, color: string) {
  c.save()
  c.translate(x, y); c.scale(size, size)
  path(c, 'M-1 0 Q-.075 -.04 0 -1.35 Q.06 -.05 1 0 Q.06 .055 0 1.35 Q-.07 .055 -1 0Z', color)
  c.restore()
}
function stars(c: Ctx, t: number, width: number, seed: number, night: boolean) {
  c.save()
  c.globalAlpha *= night ? .94 : .62
  for (let i = 0; i < 204; i++) {
    const x = (noise(seed, i) - .5) * width, y = noise(seed, i + 300) ** 1.4 * 383
    const radius = (.45 + noise(seed, i + 740) * 1.35) * (.8 + .2 * Math.sin(t * 2.8 + i))
    if (i % 25 === 0) { glow(c, x, y, 13, '#d4fdff', .62); flare(c, x, y, 5, '#ffffff') }
    else oval(c, x, y, radius, radius, i % 4 ? '#f8f2ff' : '#ffc99e')
  }
  c.restore()
}
/** A bank of small overlapping billows, backlit on the upper edge and broken up at the base. */
function cloud(c: Ctx, k: number, l: Light, y: number) {
  const size = 55 + noise(k, 75) * 115
  const depth = clamp(y / 520)
  const base = tint(l.cloud, l.far, depth)
  const sunward = tint(l.light, '#fff3de', .24)
  const shadow = tint(l.cloud, l.sky[1], .38)
  const body = ramp(c, -size, 12, sunward, base, shadow)
  const lobes = Array.from({ length: 14 }, (_, j) => {
    const r = (Math.sin(j / 13 * Math.PI) + .09) * (.22 + .37 * noise(k, 200 + j)) * size
    return { x: (j - 6.5) * size * .29, y: -r * (.4 + noise(k, j) * .64), r }
  })
  for (const { x, y, r } of lobes) oval(c, x - 1, y - 3, r * 1.65, r, sunward)
  for (const { x, y, r } of lobes) oval(c, x, y, r * 1.68, r, body)
  for (let i = 0; i < 23; i++) {
    const dx = (noise(k, i + 40) - .5) * size * 4.8
    const h = Math.sin(i * 42) * 8 + 6
    const r = size * (.13 + noise(k, i + 60) * .95)
    oval(c, dx, h, r, 1 + noise(k, i + 95) * 3, i % 4 ? shadow : sunward)
  }
}
function cloudscape(c: Ctx, p: Plate, t: number, width: number, l: Light) {
  const seed = p.seed ?? 11, wind = p.wind ?? .6
  for (let i = 0; i < 9; i++) {
    const y = 206 + noise(seed, 10 + i) * 304
    const x = (wrap(noise(seed, 120 + i) + t * wind * (.0011 + .00019 * i)) - .5) * (width + 1120)
    c.save()
    c.globalAlpha *= (.25 + i * .058) * clamp(p.intensity ?? 1)
    c.translate(x, y); c.scale(1.09, i % 3 ? .49 : .83)
    cloud(c, 27 * seed + 3 * i, l, y)
    c.restore()
  }
}
function haze(c: Ctx, width: number, t: number, l: Light, seed: number) {
  for (let i = 0; i < 52; i++) {
    const x = width * (noise(seed, i + 1250) - .5) + Math.sin(t * .07 + i) * 45
    const y = 268 + noise(seed, i + 1842) * 284
    const r = 6 + 144 * noise(seed, i + 1200)
    oval(c, x, y, r, 1 + noise(seed, 2700 + i) * 2.9, i % 3 ? l.light + '6c' : '#fffadbae', -.018)
  }
}
export function sky(c: Ctx, p: Plate, t: number, width: number) {
  const l = lightFor(p), night = p.palette === 'night', seed = p.seed ?? 11
  rect(c, -width / 2, 0, width, 1000, ramp(c, 0, 568, ...l.sky))
  stars(c, t, width, seed, night)
  const x = width * .063, y = night ? 265 : 454
  glow(c, x, y, 420, l.light, .82)
  glow(c, x, y, 172, l.sun, .81)
  oval(c, x, y, 47, 47, l.sun)
  cloudscape(c, p, t, width, l)
  haze(c, width, t, l, seed)
  // High, distant vapour trail.
  line(c, `M${-width / 2} 390 Q-350 202 ${width / 2} 55`, '#ffedcb61', 2.2)
  line(c, `M${-width / 2} 397 Q-350 204 ${width / 2} 58`, '#ffefcc31', 4)
}
function ridge(c: Ctx, width: number, seed: number, pass: number, fill: string) {
  c.beginPath(); c.moveTo(-width / 2, 672)
  for (let i = 0; i <= 144; i++) {
    const u = i / 144
    const slope = 175 * Math.abs(u - .56)
    const trace = 29 * Math.sin(u * TAU * 2.2 + pass) + 10 * Math.sin(u * 72 + pass * 33)
    const y = 527 + pass * 41 - slope + trace - noise(seed + pass, i) * 14
    c.lineTo((u - .5) * width, y)
  }
  c.lineTo(width / 2, 672); c.closePath(); c.fillStyle = fill; c.fill()
}
function hillside(c: Ctx, width: number, seed: number, l: Light) {
  for (let i = 0; i < 154; i++) {
    const x = (i / 153 - .5) * width, r = noise(seed, 236 + i)
    const y = 624 - (28 + 172 * r) * (Math.abs(x / width - .075) + .078)
    const w = 9 + noise(seed, i) * 26
    const fill = tint(l.land, l.far, r * .83)
    rect(c, x, y, w, 655 - y, fill)
    rect(c, x + 1, y, w - 1, 1.5, l.light + 'ae')
    if (i % 4 === 1) rect(c, x + w * .5, y - 12, 1, 12, fill)
    if (i % 6 === 1) rect(c, x + w * .25, y - 5, w * .55, 5, fill)
    for (let j = 0; j < 5; j++) {
      if (noise(seed, i * 19 + j) > .43) rect(c, x + 3 + j % 2 * 6, y + 4 + j * 4, 3.8, 2.3, j % 3 ? '#ffda8b' : '#f5b191')
    }
  }
}
export function harbor(c: Ctx, p: Plate, t: number, width: number) {
  const l = lightFor(p), seed = p.seed ?? 7
  ridge(c, width, seed, 0, tint(l.far, l.light, .3))
  ridge(c, width, seed, 1, l.far)
  ridge(c, width, seed, 2, tint(l.far, l.land, .43))
  hillside(c, width, seed, l)
  rect(c, -width / 2, 636, width, 364, ramp(c, 635, 936, tint(l.sea, l.far, .55), l.sea, l.land))
  const sun = .063 * width
  glow(c, sun, 568, 290, l.light, .53)
  c.save()
  c.globalAlpha *= clamp(p.intensity ?? 1)
  for (let i = 0; i < 320; i++) {
    const v = noise(seed, i + 1440)
    const x = (noise(seed, i + 500) - .5) * width + Math.sin(i + t * 1.7) * (4 + 8 * v)
    const y = 638 + 338 * v ** 1.7
    const bright = Math.abs(x - sun) < 55 + 87 * v + Math.cos(i) * 52
    const length = (.34 + v) * (6 + noise(seed, i + 835) * 42)
    const peak = Math.sin(t * 3 + 4.7 * i) * .5 + .5
    oval(c, x, y, length * (.45 + peak), .65 + 1.65 * peak, bright ? l.sun : i % 5 ? l.light + '55' : '#d6dafa72')
    if (peak > .91 && bright) flare(c, x, y, peak * 8, l.sun)
  }
  c.restore()
}
