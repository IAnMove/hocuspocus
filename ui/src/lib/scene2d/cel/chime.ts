/** A glass fūrin with a fired enamel whale, a clapper and a second, lightly twisted pivot. */
import { TAU, clamp } from './acting'
import type { Plate } from './contract'
import { type Ctx, glow, ink, line, oval, path, ramp, tint } from './ink'

function enamel(c: Ctx, blue: string) {
  c.save()
  c.rotate(-.16)
  path(c, 'M-116 12C-99-35-64-58-21-52C25-45 39-8 75-7Q97-6 106-27Q95-59 72-61Q100-75 117-43Q142-63 162-52Q143-41 124-21Q116 36 42 46Q-72 70-116 12Z',
    ramp(c, -53, 55, '#1c3e6e', blue, '#61c2c2'), '#194263', 3)
  path(c, 'M-115 12Q-55 28-28 6Q56 55 107 8C73 58-72 84-115 12Z', ramp(c, 5, 60, '#fbfff7', '#b2d8d6'))
  line(c, 'M-114 11Q-65 41-36 32M-91 29Q-69 45-47 43', '#4f9fa2', 2)
  path(c, 'M-16 10Q0 29 30 55Q-17 63-33 27Z M-50-40Q-31-66-1-55L-5-43Z', '#21517a')
  oval(c, -73, -7, 5, 4, '#0f233e')
  oval(c, -74, -9, 1.6, 1.6, '#fffce7')
  line(c, 'M-89-48Q-89-71-107-77 M-85-52Q-80-82-65-80', '#fffeea', 3.6)
  c.restore()
}

function sparkle(c: Ctx, x: number, y: number, size: number, color: string) {
  glow(c, x, y, size * 2.5, color, .65)
  c.save()
  c.translate(x, y)
  c.scale(size, size)
  path(c, 'M0-1Q.06-.08.75 0Q.06.055 0 1Q-.06.055-.75 0Q-.06-.08 0-1Z', '#fffce7')
  c.restore()
}

function glass(c: Ctx, blue: string, light: string, phase: number) {
  const shape = 'M-151 92C-176 36-194-27-159-112C-135-170-77-211 0-211C93-211 150-157 168-93C189-23 169 51 149 92Q0 132-151 92Z'
  const body = c.createRadialGradient(35, -74, 8, -2, -37, 202)
  const colors = ['#ffefcc20', '#fff2c033', '#99dece50', '#527d99ac', '#142645e9']
  colors.forEach((v, i) => body.addColorStop([0, .44, .74, .94, 1][i], v))
  path(c, shape, body, '#223247e8', 5)
  c.save()
  c.clip(new Path2D(shape))
  path(c, 'M-196-173Q-30-141 186-184L186-245H-191Z', ramp(c, -218, -160, '#152847cc', '#85dee222'))
  path(c, 'M-188 8C-160 0-124 104-20 77S98-16 194 24V140H-184Z', ramp(c, 28, 120, '#32647f06', '#305788cb'))
  line(c, 'M-153 57Q-82-21 48 15Q130 57 178 13', light + '66', 7)
  line(c, 'M-139-78L-95-116L-51-86L-15-134L36-101L89-144', light, 2.2)
  for (const [x, y, r] of [[-139,-78,9], [-95,-116,15], [-51,-86,7], [-15,-134,8], [36,-101,10], [89,-144,14]]) {
    sparkle(c, x, y, r, light)
  }
  enamel(c, blue)
  path(c, 'M-144-60C-149-122-73-189-7-191Q-88-151-114-63Q-123-44-144-60Z', light + '80')
  path(c, 'M117-115C160-66 148-13 128 8Q134-52 104-94Z', '#effff3be')
  line(c, 'M-135-80Q-122-129-57-168', '#ffffec', 10)
  line(c, 'M-157-67C-178-6-144 57-139 66M153-84Q187-12 143 66', '#e3ffffba', 5)
  c.restore()
  oval(c, 0, 89, 153, 24, ink)
  oval(c, 0, 89, 149, 21, '#7ed0db')
  oval(c, 0, 89, 145, 17, '#253b54')
  line(c, 'M-148 91Q-117 108-52 110M24 111Q107 112 146 93', light, 4)
  sparkle(c, -125, -98, 18 + 7 * Math.cos(phase), light)
  sparkle(c, 138, 48, 14 - 5 * Math.cos(phase), '#afebff')
}
function paper(c: Ctx, blue: string, wind: number, phase: number) {
  c.translate(0, 83)
  c.rotate(wind * (.23 * Math.sin(phase - .82) + .11 * Math.sin(phase * 2 - 1.3)))
  line(c, 'M0 0V94', ink, 8)
  line(c, 'M0 0V94', '#f09465', 4)
  oval(c, 0, 9, 19, 20, ramp(c, -5, 28, '#ffb859', '#c64330', '#7c2231'))
  oval(c, -7, 2, 6, 3, '#fff6db')
  c.translate(0, -83)
  c.scale(1 - .45 * Math.abs(wind) * (1 + Math.cos(2 * phase - 1)), 1)
  const tag = 'M-47 161L47 157Q68 273 36 388C29 428 53 509 23 563L-69 562C-39 496-72 446-61 392Q-26 223-47 161Z'
  path(c, tag, ramp(c, 148, 574, '#113758', blue, tint(blue, '#bcffcd', .5), blue, '#173f69'), ink, 4)
  c.clip(new Path2D(tag))
  path(c, 'M-80 143L-23 134Q-4 300-51 421L-24 600L-98 588Z', '#cfedc54a')
  line(c, 'M-61 182L64 178M-72 550L65 551M-80 558L49 558', '#f9d09e', 4)
  oval(c, 3, 272, 32, 32, ramp(c, 240, 300, '#ffe184', '#fa755b'))
  path(c, 'M-65 290Q-23 268 6 280T73 271L57 297L-64 300Z', '#234d72')
  line(c, 'M-64 288q35 9 61 2t61-4 M-64 304q35 9 61 2t61-4 M-64 320q35 9 61 2t61-4', '#fee0ab', 3)
  path(c, 'M-42 457Q-29 484-16 465Q-11 447 18 452Q-6 472-15 493Q-29 482-42 457Z', '#fff2c6')
  sparkle(c, 19, 212, 14, '#ffefe1')
  oval(c, 0, 173, 9, 9, ink)
}

export function chime(c: Ctx, p: Plate, t: number) {
  const light = p.palette === 'night' ? '#bce9ff' : p.palette === 'dawn' ? '#ffebd4' : '#ffe59b'
  const blue = p.color ?? (p.palette === 'night' ? '#266ea7' : '#087b90')
  const wind = Math.max(-1, Math.min(1, p.wind ?? .65))
  const phase = TAU * t / (p.period ?? 3.8) + (p.seed ?? 17)
  c.save()
  c.globalAlpha *= clamp(p.intensity ?? 1)
  c.rotate(wind * (.087 * Math.sin(phase) + .022 * Math.sin(phase * 2 + 1)))
  c.translate(0, 309)
  c.scale(.56, .56)
  line(c, 'M0-730V90', ink, 9)
  line(c, 'M0-730V90', '#ec7855', 5)
  for (const y of [-267, -242, -225]) oval(c, 0, y, 16, 13, ramp(c, y - 11, y + 13, '#ffbe6b', '#d54e45', '#77213c'))
  path(c, 'M-16-224L-30-201H30L16-224Z', '#d58348', ink, 3)
  glass(c, blue, light, phase)
  paper(c, blue, wind, phase)
  c.restore()
}
