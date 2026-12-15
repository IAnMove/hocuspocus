/** Near-field botanical and carriage drawings. Each object has a fixed root or hanging point. */
import { fxRandom as noise } from '../../../features/sceneFx/types'
import { TAU, clamp } from './acting'
import type { Plate } from './contract'
import { type Ctx, line, oval, path, ramp, tint } from './ink'

function light(c: Ctx, p: Plate, t: number, period: number) {
  c.save()
  c.globalAlpha *= clamp(p.intensity ?? 1)
  const seed = p.seed ?? 41
  const night = p.palette === 'night'
  return {
    phase: TAU * t / (p.period ?? period) + seed * .23, seed,
    wind: Math.max(-1, Math.min(1, p.wind ?? .65)),
    dark: night ? '#10182e' : '#242035', green: night ? '#1b4152' : '#2c5e55',
    rim: night ? '#7dd0d9' : p.palette === 'dawn' ? '#ffd5ab' : '#ffba72',
  }
}
type Light = ReturnType<typeof light>

function leaf(c: Ctx, sky: Light, x: number, y: number, a: number, size: number) {
  c.save()
  c.translate(x, y)
  c.rotate(a)
  c.scale(size, size)
  path(c, 'M0 0C-8-26 20-76 102-61Q91 5 0 0Z', ramp(c, -65, 0, sky.green, sky.dark), sky.dark, 2)
  path(c, 'M0 0Q48-18 102-61Q82-12 0 0Z', sky.green)
  line(c, 'M1 0Q42-13 81-46M47-20L76-27M29-13L56-14', tint(sky.green, sky.rim, .3), 2)
  line(c, 'M87-62L101-61L98-51', sky.rim, 2.2)
  c.restore()
}

function cluster(c: Ctx, sky: Light, index: number, x: number, y: number, scale: number, color: string) {
  const phase = sky.phase + x / 310 + index * .3
  c.save()
  c.translate(x, y)
  c.scale(scale, scale)
  c.rotate(sky.wind * (.084 * Math.sin(phase) + .032 * Math.sin(2 * phase)))
  line(c, 'M0 0Q6 132-5 236T1 481', sky.dark, 4)
  for (let i = 0; i < 26; i++) {
    const variation = noise(sky.seed + index * 97, i)
    const s = 1.24 - i * .037, side = i % 2 ? 1 : -1
    const base = tint(color, sky.dark, .15 + variation * .6)
    c.save()
    c.translate(-3 + 4 * Math.cos(.27 * i), 47 + i * 16)
    c.scale(s * side, s)
    c.rotate(.31 + .4 * variation + .11 * sky.wind * Math.sin(phase - i * .1))
    path(c, 'M0 0C12-17 49-18 52 3C65 13 54 46 33 53Q25 37 15 31Q-2 24 0 0Z', base)
    path(c, 'M6 17Q18-8 43-6Q66 9 40 33Q26 21 6 17Z', tint(base, '#ffbafd', .38))
    path(c, 'M36-4Q50-9 54 3Q45 13 31 16Z', tint(base, sky.rim, .66))
    oval(c, 25, 16, 5, 3.2, '#fff3bb')
    c.restore()
  }
  c.restore()
}
export function wisteria(c: Ctx, p: Plate, t: number) {
  const sky = light(c, p, t, 5.6)
  const flowers = p.color ?? (p.palette === 'night' ? '#766ab8' : '#9469bc')
  path(c, 'M-332-86Q-244 83-50 74T315-71L263-85Q158 65-42 30T-234-105Z', sky.dark)
  line(c, 'M-247-25C-170 61-21 75 84 70S195-12 287-25', sky.green, 13)
  for (const [i, x, y, size] of [[0,-172,23,.68], [1,152,45,.92], [2,67,47,.57], [3,-74,54,1.08], [4,219,8,.56]]) {
    cluster(c, sky, i, x, y, size, flowers)
  }
  for (let i = 0; i < 21; i++) {
    const x = (noise(sky.seed, i) - .5) * 405
    const blink = sky.wind * .12 * Math.sin(sky.phase - .01 * x + i)
    const angle = (i % 2 ? .82 : 2.24) + blink + noise(sky.seed + 8, i)
    const y = 31 + 34 * Math.cos(x * .011) + i * 1.6
    leaf(c, sky, x, y, angle, .6 + .68 * noise(sky.seed + 9, i))
  }
  c.restore()
}

function rush(c: Ctx, sky: Light, i: number) {
  const size = .48 + noise(sky.seed, i) * .5
  const x = (noise(sky.seed + 27, i) - .5) * 420
  const sway = .105 * Math.sin(sky.phase + x / 180) + .046 * Math.sin(sky.phase * 2 + i * .11)
  const grass = tint(sky.dark, sky.green, noise(sky.seed, i + 99))
  c.save()
  c.translate(x, 1000)
  c.rotate(-x / 980 + sky.wind * sway)
  c.scale(size, size)
  path(c, 'M-4 35Q-50-178 12-485Q-29-201 5 32Z M-1-52Q23-230 135-340Q43-280 0-8Z', grass)
  line(c, 'M-6 28Q-43-179 11-476', tint(grass, sky.rim, .4), 2.6)
  if (i % 3 === 1) {
    c.translate(10, -472)
    c.rotate(.15 + sky.wind * sway)
    for (let k = 0; k < 18; k++) {
      const dx = (k % 2 ? 1 : -1) * (18 - .76 * k)
      const y = -k * 6
      oval(c, dx, y, 4.7, 22, tint(grass, sky.rim, .35 + .024 * k), dx * .036)
      oval(c, dx * 1.5, y - 10, 1.3, 16, sky.rim, dx * .044)
    }
  }
  c.restore()
}
export function reeds(c: Ctx, p: Plate, t: number) {
  const sky = light(c, p, t, 4.7)
  if (p.color) sky.rim = p.color
  for (let i = 0; i < 23; i++) rush(c, sky, i)
  c.restore()
}

function handle(c: Ctx, sky: Light, x: number, size: number, phase: number) {
  c.save()
  c.translate(x, 0)
  c.scale(size, size)
  c.rotate(sky.wind * (.103 * Math.sin(phase) + .02 * Math.sin(phase * 2)))
  path(c, 'M-27-124H27V286Q0 324-27 286Z', ramp(c, 0, 298, sky.dark, '#504256', sky.dark), sky.dark, 5)
  line(c, 'M-21-115V271L-11 287', '#c69a7f', 3)
  for (const y of [195, 234]) {
    oval(c, 0, y, 12, 12, sky.dark)
    oval(c, 0, y, 9, 9, ramp(c, y - 10, y + 9, sky.rim, '#9d736c', '#f4c899'))
  }
  const grip = 'M-22 285L-97 427Q-116 460-73 460H73Q115 460 97 427L22 285Z'
  line(c, grip, sky.dark, 44)
  line(c, grip, ramp(c, 280, 474, '#ae8983', '#dbc2a4', '#fff1cb', '#c18e78'), 36)
  line(c, 'M-21 286L-97 431M23 285L95 421M-74 450H72', '#fff7dd', 5)
  path(c, 'M-39 254H39V315H-39Z', ramp(c, 249, 315, '#8e6765', sky.rim, '#bf7e68', '#553e4f'), sky.dark, 4)
  line(c, 'M-31 266H27M-30 297H32', '#694352', 3)
  c.restore()
}
export function straps(c: Ctx, p: Plate, t: number) {
  const sky = light(c, p, t, 3.4)
  handle(c, sky, -158, .61, sky.phase - .37)
  handle(c, sky, 53, 1, sky.phase)
  c.restore()
}
