/** Coastal signal, drawn with its optical centre at the layer pivot. */
import { clamp, smooth, wrap } from './acting'
import type { Plate } from './contract'
import { glow, ink, line, oval, path, ramp, rect, tint, type Ctx } from './ink'
import { flare, lightFor } from './sky'

export function answeringLight(age: number) {
  const pulse = (a: number, b: number) => smooth((age - a) / .16) * smooth((b - age) / .24)
  return pulse(.1, .63) + pulse(.9, 1.43) + pulse(1.7, 2.23) + pulse(2.62, 4.93)
}
function rocks(c: Ctx, fill: string, light: string) {
  path(c, 'M-207 241 L-166 229 L-142 211 L-120 216 L-106 199 L-71 190 L-62 181 L7 177 L77 197 L108 193 L128 217 L166 213 L201 233 L246 243Z', fill, ink)
  path(c, 'M-168 231 L-142 214 L-122 218 L-140 222 L-147 232 M-110 215 L-103 201 L-69 191 L-72 197 L-95 204 L-99 215 M104 196 L127 220 L163 217 L138 225 L113 221Z', light)
  line(c, 'M-180 241 H198 M-68 246 H5 M-181 244 H-108 M87 247 H207', light, 2.6)
  path(c, 'M26 144 H85 V198 H26Z', '#454766', ink)
  path(c, 'M28 148 L52 127 H72 L94 148Z', '#823e4d', ink)
  rect(c, 56, 156, 17, 18, '#ffd79c')
  line(c, 'M64 156 V178 M54 165 H74 M34 178 H85', ink, 2)
}
function gallery(c: Ctx) {
  path(c, 'M-41 19 H42 L28 32 H-29Z', '#3b3959', ink)
  path(c, 'M-25 16 V-19 H25 V16Z', '#917888', ink)
  rect(c, -18, -16, 36, 31, ramp(c, -16, 15, '#905b58', '#fff196', '#d97550'))
  line(c, 'M-11 -18 V18 M12 -18 V18 M-43 18 H43 M0 -54 V-33', ink, 3.4)
  line(c, 'M-40 18 V5 H40 V18 M-34 7 V17 M-16 7 V17 M3 7 V17 M20 7 V17 M34 7 V17', ink, 1.7)
  path(c, 'M-31 -18 L-24 -22 Q0 -53 24 -22 L30 -18Z', '#a94650', ink, 2.5)
  path(c, 'M-19 -23 Q-8 -34 0 -33 L-9 -23Z', '#ffc089')
  oval(c, 0, -53, 3.4, 3.4, ink)
}
function lantern(c: Ctx, color: string, gain: number, age: number) {
  c.save(); c.globalAlpha *= gain
  c.rotate(.065 * Math.sin(age * 1.1))
  const shaft = c.createLinearGradient(-480, 0, 480, 0)
  for (const [k, alpha] of ['00', '18', '92', '18', '00'].entries()) shaft.addColorStop(k / 4, color + alpha)
  path(c, 'M-480 -57 L0 -3 L480 -57 V47 L0 4 L-480 47Z', shaft)
  glow(c, 0, 0, 217, color, .58)
  glow(c, 0, 0, 97, color, .95)
  oval(c, 0, 0, 148, 1.3, '#fff0d9')
  flare(c, 0, 0, 31, '#fffbd9')
  oval(c, 0, 0, 9.5, 9.5, '#ffffff')
  c.restore()
}
export function lighthouse(c: Ctx, p: Plate, t: number) {
  const l = lightFor(p), age = wrap(t / (p.period ?? 6)) * 6
  c.save(); c.translate(0, 500)
  rocks(c, tint(ink, l.far, .25), l.far)
  const lit = tint('#fff0d8', l.light, .16)
  const wall = c.createLinearGradient(-41, 0, 37, 0)
  wall.addColorStop(0, lit); wall.addColorStop(.52, tint(lit, l.cloud, .36)); wall.addColorStop(.58, l.far); wall.addColorStop(1, l.land)
  path(c, 'M-24 22 H24 L42 191 Q0 203 -42 191Z', wall, ink, 2.7)
  path(c, 'M-27 56 Q0 62 27 56 L31 93 Q0 100 -31 93Z M-34 128 Q0 135 34 128 L38 159 Q0 167 -38 159Z', '#ae444d', ink, 1.8)
  path(c, 'M1 60 L28 57 L31 93 L3 96Z M3 132 L34 128 L37 158 L6 162Z', '#4b2b4d')
  for (const y of [42, 75, 110, 142, 175]) {
    const x = y % 2 ? -14 : -4
    path(c, `M${x} ${y + 6}v-11q4 -7 8 0v11Z`, '#ffda96', ink, 2)
  }
  gallery(c)
  lantern(c, p.color ?? '#ffcd72', clamp(p.intensity ?? 1) * answeringLight(age), age)
  c.restore()
}
