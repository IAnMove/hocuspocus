/** Three-quarter anime portrait. Origin at the base of the chin. */
import type { Expression, Viseme } from '../../../features/scene3d/speech/types'
import type { Actor } from './contract'
import type { Acting } from './acting'
import { eyePosition, lips } from './landmarks'
import { type Ctx, ink, line, oval, path, ramp, tint } from './ink'

export function costume(a: Actor) {
  const pilot = a.costume !== 'courier'
  const skin = a.skin ?? '#ffd7c0'
  const hair = a.hairColor ?? '#29264d'
  const jacket = a.jacket ?? (pilot ? '#f3e9d5' : '#215176')
  const accent = a.accent ?? (pilot ? '#ea4249' : '#efaf3d')
  return {
    pilot, hoodie: a.costume === 'hoodie', glasses: a.glasses, skin, shade: tint(skin, '#8e375c', .32), blush: tint(skin, '#cb5361', .21),
    eyes: a.eyes ?? '#129ca7', hair, hairType: a.hair ?? (pilot ? 'bob' : 'crop'),
    dark: tint(hair, '#0f1027', .58), sheen: tint(hair, '#a59fef', .32), rim: tint(hair, '#ffbe9d', .56),
    jacket, fold: tint(jacket, '#372d59', .36), deep: tint(jacket, '#201936', .62), accent, trim: tint(accent, '#521941', .43),
  }
}
export type Fabric = ReturnType<typeof costume>
export const eyes: Record<Expression, [height: number, innerBrow: number, outerBrow: number, browY: number]> = {
  neutral: [1, 0, 0, 0], happy: [.86, -1, 2, 0], worried: [.88, -5, 3, 0],
  angry: [.76, 6, -6, 3], surprised: [1.19, -3, -1, -6], sleepy: [.42, 0, -1, 2],
}

export function iris(c: Ctx, fabric: Fabric, f: Acting, right: boolean) {
  const { eyes } = fabric
  const dx = (right ? -1 : 1) * (f.gazeX * 5 + (right ? -.5 : 2))
  const dy = f.gazeY * 4
  c.save()
  c.translate(dx, dy)
  const size = f.beat.expression === 'surprised' ? .82 : 1
  c.scale(size, size)
  oval(c, 0, 0, 10.1, 12.85, ink)
  oval(c, 0, .35, 8.95, 11.6, ramp(c, -7, 11, '#211c44', tint(eyes, ink, .4), eyes, tint(eyes, '#ffe49c', .55)))
  oval(c, 0, -1, 4.65, 8.25, '#15162f')
  line(c, 'M-6.7 4 Q-4.9 10 1.8 9 M4 8.3 L5.3 7', tint(eyes, '#ffeba6', .72), 1.35)
  oval(c, right ? 4 : -4, -5.1, 3.9, 3.1, '#fffdf0', .23)
  oval(c, right ? -4 : 4, 3.2, 1.6, 1.5, '#fff8d2')
  oval(c, .4, 7.8, .86, 1.14, '#fff')
  c.restore()
}
function eye(c: Ctx, f: Acting, fabric: Fabric, right: boolean) {
  const [height, inner, outer, up] = eyes[f.beat.expression]
  const wide = fabric.pilot ? 1 : .93
  const openness = (1 - f.blink) * height * (fabric.pilot ? 1 : .8)
  const unit = right ? -.73 + f.yaw * .105 : 1 + f.yaw * .03
  c.save()
  const anchor = eyePosition(f, right)
  c.translate(anchor.x, anchor.y)
  c.scale(unit * wide, 1)
  path(c, `M-20 ${-17 + outer + up} Q-12 ${-23 + outer + up} 14 ${-18 + inner + up} l1 2.8 Q-9 ${-19.8 + outer + up} -20 ${-17 + outer + up}`, fabric.dark)
  c.translate(0, f.blink * 4)
  if (openness < .13) {
    path(c, 'M-22 -3 Q-4 5 15 -1 Q-7 9 -20 1 L-16 0 Z', ink)
  } else {
    c.scale(1, openness)
    const shape = 'M-18 -6 Q-5 -16 8 -7 Q14 -4 16 1 Q13 9 2 10 Q-14 11 -18 -6Z'
    path(c, shape, ramp(c, -10, 5, '#a599b7', '#fff2e5', '#fffef5'))
    c.save()
    c.clip(new Path2D(shape))
    iris(c, fabric, f, right)
    c.restore()
    path(c, 'M-24 -11 L-18 -9 Q-2 -18 13 -5 L16 1 Q3 -14 -15 -5 L-19 -1 L-18 -5 L-23 -7 L-18 -7Z', ink)
    line(c, 'M-12 6 Q-8 9 -2 9.6 M9 8 L11.4 6.8', '#773b4c', 1)
    if (fabric.pilot) line(c, 'M-17 -8 l-4 -5 M-12 -10 l-2 -4', ink, 1.6)
  }
  c.restore()
}
export const mouthSize: Record<Viseme, [number, number]> = {
  rest: [0, 0], M: [0, 0], A: [1, 1], E: [1.11, .59], I: [1.12, .36],
  O: [.68, 1.1], U: [.42, .69], F: [.86, .36], L: [.81, .7],
}
function mouth(c: Ctx, f: Acting, fabric: Fabric) {
  c.save()
  const anchor = lips(f)
  c.translate(anchor.x, anchor.y)
  const smile = ({ happy: 4.6, neutral: .7, angry: -2.7, worried: -2.2, sleepy: -.65, surprised: .05 })[f.beat.expression]
  const [w, h] = mouthSize[f.mouth]
  const isM = f.mouth === 'M'
  if (!w) {
    const bend = isM ? -.8 : smile
    const lipInk = tint(fabric.skin, isM ? '#310d28' : '#351329', .82)
    line(c, `M-10 ${-bend / 2} Q-4 ${bend + 1} 2 ${bend / 2} L8 ${-bend / 2}`, lipInk, isM ? 2.2 : 1.72)
    line(c, 'M-3 4 Q0 5 2 4.5', tint(fabric.shade, '#ffffff', .23), 1.2)
  } else {
    c.scale(w, h)
    const lip = `M-11 ${-3 - smile * .4} Q-2 -6 9 ${-4 - smile * .4} Q9 9 -.5 9 Q-8 9 -11 ${-3 - smile * .4}Z`
    path(c, lip, '#682339', '#552134', 1.2)
    c.save(); c.clip(new Path2D(lip))
    if (f.mouth !== 'U' && f.mouth !== 'O') path(c, 'M-12 -7 H11 V-2 Q2 .2 -12 -2Z', '#fff3df')
    if (f.mouth === 'F' || f.mouth === 'I') path(c, 'M-11 0 Q1 3 10 -.6 V11 H-11Z', '#fff5e8')
    else oval(c, -2, f.mouth === 'L' ? 5 : 10, 9.5, 6.3, '#fc8482')
    c.restore()
  }
  c.restore()
}
function glasses(c: Ctx, f: Acting) {
  c.save()
  c.translate(f.yaw * 5, -63)
  line(c, 'M-60 -3 L-35 -7 M9 -3 Q18 -9 26 -3 M56 -6 L62 -9', ink, 2.6)
  for (const [x, r] of [[-13, 22], [41, 15.6]]) {
    oval(c, x, 0, r, 18, '#b7ebff18')
    c.strokeStyle = ink; c.lineWidth = 2.1; c.stroke()
    line(c, 'M' + (x - r * .8) + ' -6 l6 -6', '#fffdeb', 2)
  }
  c.restore()
}
export function paintFace(c: Ctx, f: Acting, fabric: Fabric) {
  const { skin, shade, blush } = fabric
  const chin = 16 + f.yaw * 6
  const outline = `M-55 -75 Q-57 -130 0 -134 Q61 -134 58 -74 L55 -42 Q51 -21 ${chin + 7} -2 Q${chin} 3 ${chin - 7} 0 Q-34 -15 -45 -43Z`
  path(c, outline, ramp(c, -113, 0, shade, skin, skin, tint(skin, '#fff2d6', .18)), ink, 2)
  c.save()
  c.clip(new Path2D(outline))
  path(c, 'M-68 -116 H64 V-60 L50 -78 L53 -56 Q39 -79 27 -89 Q30 -78 32 -74 L12 -92 Q-8 -68 -39 -57 Q-40 -20 13 3 L-73 -4Z', shade)
  path(c, 'M44 -106 Q54 -80 53 -41 L44 -27 L50 -30 L66 -44 L65 -118Z', '#fff3bc')
  oval(c, -21, -42, 16, 5.3, blush, -.14)
  oval(c, 46, -44, 9, 4, blush, -.1)
  line(c, 'M-27 -44 l-2 4 M-21 -45 l-2 4 M-15 -46 l-2 4 M44 -46 l-2 4 M48 -46 l-2 4', tint(shade, '#d44a59', .35), .88)
  eye(c, f, fabric, true)
  eye(c, f, fabric, false)
  if (fabric.glasses) glasses(c, f)
  c.save()
  c.translate(23.5 + f.yaw * 7, -43)
  path(c, 'M2 -9 L5 1 L-2 4 L1 0Z', shade)
  line(c, 'M3 0 l-1.6 1.8', '#853d43', 1.14)
  c.restore()
  mouth(c, f, fabric)
  c.restore()
  path(c, 'M-43 -61 C-64 -82 -70 -55 -51 -41 Q-43 -34 -38 -43', skin, ink, 1.7)
  line(c, 'M-55 -58 Q-51 -65 -46 -54 Q-52 -54 -48 -47', shade, 2.3)
  oval(c, -48, -41, 3.5, 3.5, '#ffdf8a')
}
