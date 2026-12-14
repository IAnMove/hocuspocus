/** A radio cutaway in ink and enamel. The loudspeaker centre is a mark for the echo cel. */
import { fxRandom as noise } from '../../../features/sceneFx/types'
import { TAU, wrap } from './acting'
import type { Plate } from './contract'
import { type Ctx, type Paint, glow, ink, line, oval, path, ramp, rect } from './ink'
import { flare, lightFor } from './sky'

function panel(c: Ctx, x: number, y: number, w: number, h: number, radius: number, color: Paint) {
  c.beginPath()
  c.roundRect(x, y, w, h, radius)
  c.fillStyle = color
  c.fill()
}

function distance(c: Ctx, p: Plate, t: number, w: number) {
  const l = lightFor(p), seed = p.seed ?? 41, sun = -.276 * w
  rect(c, -w / 2, 0, w, 1000, ramp(c, -70, 650, l.sky[1], l.sky[2], l.sky[3], l.light, l.far))
  for (let i = 0; i < 54; i++) {
    const x = w * (noise(seed, i) - .5), y = 247 + noise(seed, i + 81) * 311
    rect(c, x - 65, y, 53 + noise(seed, i + 157) * 127, 740, l.cloud + '62')
  }
  for (let i = -4; i <= 4; i++) {
    rect(c, i * 390 - 76, 158, 33, 814, l.land + '99')
    rect(c, i * 390 - 78, 162, 5, 800, l.light + 'aa')
  }
  rect(c, -w / 2, 145, w, 32, ramp(c, 145, 177, l.light, l.far, l.land))
  rect(c, -w / 2, 444, w, 12, l.land + 'b0')
  for (let i = 0; i < 143; i++) {
    const x = w * (noise(seed, i + 420) - .5), y = 290 + noise(seed, i + 670) * 380
    const r = 3 + noise(seed, i + 800) ** 3 * 28, hue = i % 2 ? l.sun : l.light
    oval(c, x, y, r, r, hue + '68')
    glow(c, x, y, r * 2.4, hue, .27 + .19 * Math.cos(i * 35 + t * 1.8))
  }
  glow(c, sun, 243, 630, l.light, .91)
  glow(c, sun, 243, 282, l.sun, .9)
  oval(c, sun, 243, 82, 82, l.sun)
}

function crate(c: Ctx, seed: number) {
  path(c, 'M-1300 1020 L-420 593 L1233 705 V1020Z', '#784544', ink, 5)
  path(c, 'M-870 815 L-420 593 L1210 706 L603 966Z', ramp(c, 620, 960, '#f4b571', '#e9975b', '#a66144'), '#582f38', 4)
  c.save()
  c.clip(new Path2D('M-870 815 L-420 593 L1210 706 L603 966Z'))
  c.transform(1, .088, -1.73, .84, -364, 582)
  for (let j = 0; j < 5; j++) {
    rect(c, -260, 66 * j, 2100, 5, '#66353b')
    rect(c, -260, 4 + 66 * j, 2100, 3, '#ffe08b')
    for (let i = 0; i < 22; i++) {
      const n = i + 22 * j
      rect(c, noise(seed, n) * 1950 - 165, j * 66 + 6 + noise(seed, n + 134) * 58,
        noise(seed, n + 425) * 295, 1 + noise(seed, n + 330) * 1.45, i % 2 ? '#763b394f' : '#ffeaba86')
    }
  }
  c.restore()
  path(c, 'M-870 815 L603 966 L604 1001 L-870 872Z', '#995142', '#5a3039', 4)
  line(c, 'M-861 817 L597 965 L1101 757', '#ffdf95', 6)
  line(c, 'M-603 853 L278 944 M-803 883 L534 1009 M-420 963 L184 1013', '#532e37', 4)
  for (const x of [-407, 337]) {
    const y = 877 + x * .1
    oval(c, x, y, 14, 7, '#57383a')
    oval(c, x, y - 2, 12, 6, '#d7985d')
    line(c, 'M' + (x - 6) + ' ' + (y + 1) + ' l12 -6', '#683b3e', 2)
  }
  path(c, 'M-207 784 L-9 664 L795 729 L560 885 L127 829Z', '#41243b87')
  oval(c, 70, 789, 295, 41, '#35192f86', .053)
}

function aerial(c: Ctx, t: number) {
  c.save()
  c.translate(-101, 456); c.rotate(.68)
  line(c, 'M0 0 V-461', ink, 11)
  line(c, 'M0 0 V-461', '#cec1b5', 7)
  line(c, 'M-2 0 V-457', '#fffce2', 2.6)
  for (let i = 0; i < 3; i++) {
    const y = -150 * i
    rect(c, -9, y - 8, 18, 12, ink)
    rect(c, -6, y - 7, 11, 8, '#d4c6bf')
    line(c, 'M-4 ' + (y - 6) + ' v6', '#fffcd9', 3)
  }
  oval(c, 0, -461, 10, 12, ink)
  oval(c, -1, -462, 7, 8, '#e8d2ba')
  const s = 2 + 20 * Math.max(0, Math.sin(t * 3.8)) ** 16
  flare(c, -5, -466, s, '#fffdea')
  glow(c, -5, -466, s * 3, '#ffefab', .72)
  c.restore()
}

function enamel(c: Ctx) {
  for (const x of [-184, 107]) panel(c, x, 764, 72, 33, 12, ink)
  path(c, 'M-190 465 L-139 447 L207 449 Q259 449 259 505 V720 Q259 769 215 776 L159 787Z',
    ramp(c, 449, 725, '#b72f40', '#831c34', '#4b1b31'), ink, 7)
  path(c, 'M-199 469 L-142 447 L200 448 Q235 448 244 464 L176 487Z', '#fc7551', ink, 3)
  panel(c, -224, 461, 425, 330, 49, ink)
  panel(c, -218, 466, 412, 318, 44, ramp(c, 453, 778, '#ffb364', '#fa4b38', '#c72133', '#851630'))
  panel(c, -212, 474, 396, 299, 39, ramp(c, 465, 784, '#e83d33', '#c22230', '#991329'))
  line(c, 'M-210 642 V513 Q-210 476 -170 476 H104 M-172 455 H-43', '#ffce80', 5)
  line(c, 'M-208 749 Q-202 771 -175 772 H140 Q185 771 185 722 V572', '#5d1732', 4)
  line(c, 'M201 519 Q201 483 176 472 L218 456', '#ff8648', 3)
  oval(c, 236, 557, 19, 39, ink)
  oval(c, 240, 554, 15, 31, '#664258')
  oval(c, 244, 548, 8, 23, '#c48775')
}

function dial(c: Ctx, t: number) {
  panel(c, -190, 498, 351, 74, 15, ink)
  panel(c, -185, 502, 342, 64, 13, ramp(c, 502, 565, '#fff4bd', '#daa673', '#88616a'))
  panel(c, -179, 508, 330, 52, 8, ramp(c, 509, 562, '#141e33', '#21505d', '#143345'))
  rect(c, -163, 538, 290, 1.8, '#ffca76')
  for (let i = 0; i <= 40; i++) rect(c, -159 + i * 7, 518, 2, i % 5 === 0 ? 14 : 6, '#ffebad')
  const needle = -44 + Math.sin(t * 2) * 6 + Math.sin(t * 5.11) * 1.5
  rect(c, needle - 2, 512, 5, 43, '#ff6742')
  glow(c, needle, 535, 42, '#ffc558', .88)
  path(c, 'M-139 511 H-71 L-111 556 H-179Z M-59 511 H-49 L-87 556 H-97Z', '#fff7b748')
  const led = .48 + .39 * Math.sin(t * 6.2) + .1 * Math.sin(t * 14)
  oval(c, 136, 545, 7, 7, '#ffd965')
  glow(c, 136, 545, 28, '#ffca52', led)
}

function receiver(c: Ctx, t: number) {
  panel(c, -190, 581, 211, 166, 25, '#ff9b5b')
  panel(c, -191, 579, 211, 165, 25, '#5b1d31')
  oval(c, -85, 661, 80, 80, ink)
  oval(c, -85, 661, 65, 65, '#352132')
  for (let i = 0; i < 12; i++) {
    const w = i === 0 || i === 11 ? 157 : 188
    panel(c, -84 - w / 2, 591 + i * 12.1, w, 6, 3, '#af2632')
    rect(c, -84 - w / 2, 591 + i * 12.1, w, 1.75, '#ec6543')
  }
  c.save()
  c.translate(104, 661)
  oval(c, 2, 7, 75, 76, '#61152d')
  oval(c, 0, 0, 73, 73, ink)
  oval(c, 0, 0, 69, 69, ramp(c, -65, 64, '#fffcce', '#deba8d', '#ab6d58'))
  for (let i = 0; i < 32; i++) {
    c.rotate(TAU / 32)
    rect(c, -1.6, -64, 3, i % 4 === 0 ? 13 : 7, '#5c3941')
  }
  oval(c, 0, 0, 48, 48, ink)
  oval(c, 0, 0, 44, 44, ramp(c, -45, 50, '#f9f0c1', '#988888', '#474560'))
  oval(c, -3, -4, 38, 38, ramp(c, -41, 32, '#fbefca', '#e1c49b', '#be8c7c'))
  c.rotate(.68 + .065 * Math.cos(t * 2))
  line(c, 'M0 -40 V-21', ink, 7)
  c.restore()
}

export function radio(c: Ctx, p: Plate, t: number, w: number) {
  const seed = p.seed ?? 41
  distance(c, p, t, w)
  crate(c, seed)
  c.save()
  c.translate(0, 661)
  c.scale(Math.min(w / 624, 1), 1)
  c.transform(1, .052, -.012, 1, 3, -656)
  aerial(c, t)
  enamel(c)
  dial(c, t)
  receiver(c, t)
  c.restore()
  for (let i = 0; i < 38; i++) {
    const x = w * (noise(seed, i + 1176) - .5) + Math.cos(i + t) * 27
    const y = 1000 * wrap(noise(seed, i + 1409) - t * .05)
    glow(c, x, y, i % 4 ? 6 : 14, '#ffe5a7', .48 + .38 * Math.sin(t * 3 + i))
  }
  if (p.palette === 'night') rect(c, -w / 2, 0, w, 1000, '#14225d57')
}
