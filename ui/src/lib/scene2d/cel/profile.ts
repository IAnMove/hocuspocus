/** Profile artwork uses its own silhouette. The lower lip and chin follow the voice. */
import { type Acting } from './acting'
import { eyes, iris, mouthSize, type Fabric } from './face'
import { pony } from './hair'
import { sideEye, profileLip } from './landmarks'
import { type Ctx, ink, line, oval, path, ramp, tint } from './ink'

function profileEye(c: Ctx, f: Acting, a: Fabric) {
  const [height, inner, outer, up] = eyes[f.beat.expression]
  const open = height * (1 - f.blink) * (a.pilot ? 1 : .86)
  c.save()
  c.translate(sideEye.x, sideEye.y)
  path(c, `M-20 ${-17 + up + outer} Q-9 ${-23 + up + outer} 11 ${-18 + up + inner} v2.8 Q-9 ${-19 + up + outer} -20 ${-17 + up + outer}Z`, a.dark)
  c.translate(0, f.blink * 4)
  if (open < .13) path(c, 'M-17 0 Q-8 7 11 0 Q-5 10 -16 3 L-12 2Z', ink)
  else {
    c.scale(1, open)
    const shape = 'M-14 -4 Q-4 -14 10 -7 Q14 -2 9 10 Q-6 10 -14 -4Z'
    path(c, shape, ramp(c, -10, 5, '#ab98b8', '#fff2e5', '#fffef5'))
    c.save(); c.clip(new Path2D(shape))
    c.translate(3, 0); c.scale(.69, 1)
    iris(c, a, f, false)
    c.restore()
    path(c, 'M-21 -10 L-15 -8 L-17 -12 L-12 -8 Q-2 -15 12 -8 L12 -3 Q-2 -11 -14 -2 L-12 -5 L-19 -5 L-14 -6Z', ink)
    line(c, 'M-3 8 Q3 10 8 9 L11 8 M-13 -6 L-19 -11', '#723749', 1)
  }
  c.restore()
  if (a.glasses) {
    line(c, 'M-27 -57 L22 -66 M47 -65 L56 -65', ink, 2.4)
    oval(c, 44, -62, 10.7, 18, '#aeffff20', -.12)
    c.strokeStyle = ink; c.lineWidth = 2.2; c.stroke()
    line(c, 'M37 -68 L41 -75', '#fff9d8', 2)
  }
}

function jaw(c: Ctx, f: Acting, a: Fabric) {
  const [w, h] = mouthSize[f.mouth]
  const rise = ({ neutral: 0, angry: 2, happy: -3, worried: 2, surprised: 0, sleepy: 1 })[f.beat.expression]
  const lower = 8.3 * h
  const lip = profileLip(f)
  const chin = -1 + lower * .65
  const shape = `M-47 -78 Q-36 -149 18 -133 Q62 -116 55 -77 L53 -64 Q56 -55 67 -46 L57 -41
    Q55 -36 ${lip} -29 L${lip - 1} -26 L${lip} ${-25 + lower} Q52 ${-19 + lower} 52 ${-12 + lower}
    Q52 ${chin + 3} 42 ${chin} L22 ${chin - 3} Q-13 -10 -40 -38Z`
  path(c, shape, ramp(c, -118, 0, a.shade, a.skin, a.skin, tint(a.skin, '#ffeec7', .25)), ink, 2)
  c.save()
  c.clip(new Path2D(shape))
  path(c, 'M-71 -124 H61 V-82 L53 -89 L52 -72 L44 -93 L43 -85 L37 -94 Q27 -77 14 -74 L7 -66 L4 -42 L-5 -56 Q-10 -25 28 0 L-55 -4Z', a.shade)
  path(c, 'M50 -88 Q51 -46 65 -46 L56 -40 L52 -51 L53 -40 L60 -21 L80 -41 L62 -99Z', '#fff1be')
  oval(c, 23, -42, 16, 5.3, a.blush, -.1)
  line(c, 'M18 -45 l-2 4 M24 -46 l-2 4 M30 -46 l-2 4 M54 -42 l3 1', a.shade, 1.2)
  profileEye(c, f, a)
  c.restore()
  if (!w) {
    line(c, `M${lip} -26 Q50 -24 42 ${-26 + rise}`, '#6b3540', f.mouth === 'M' ? 2.4 : 1.5)
  } else {
    const gap = `M${lip} -27 Q49 -28 ${lip - 18 * w} ${-25 + rise} Q49 ${-21 + lower} ${lip} ${-25 + lower}Z`
    path(c, gap, '#642038', '#5b2438', 1)
    c.save(); c.clip(new Path2D(gap))
    if (f.mouth !== 'U' && f.mouth !== 'O') path(c, 'M38 -28 H62 V-24 Q42 -24 38 -26Z', '#fff6db')
    if (f.mouth === 'F' || f.mouth === 'I') path(c, 'M39 -22 Q48 -21 58 -23 V-17 H37Z', '#fff3de')
    else oval(c, 49, f.mouth === 'L' ? -19 : -15, 9.5, 5, '#f58685')
    c.restore()
  }
  line(c, `M45 ${-19 + lower} l4 1`, a.shade, 1.3)
}

function locks(c: Ctx, f: Acting, a: Fabric) {
  const long = a.hairType === 'bob'
  const pins = long || a.hairType === 'pony'
  const tail = Math.round(f.wind * 20)
  const crown = a.hairType === 'tousled'
    ? 'M-60 -27 L-75 -58 L-68 -52 L-82 -91 L-75 -87 L-88 -115 L-63 -111 L-64 -139 L-43 -133 Q-34 -154 -2 -161 L-9 -150 Q24 -164 47 -143 L37 -141 L71 -126 L65 -118 L77 -91'
    : 'M-62 -26 Q-94 -128 -34 -143 Q25 -168 61 -124 L71 -91'
  const fringe = pins
    ? ' L75 -76 L66 -80 L69 -57 Q54 -80 53 -101 L49 -86 L39 -107 L37 -94 L28 -107 Q22 -85 6 -76 L9 -86 Q-6 -73 -7 -37 L-19 -59'
    : ' L67 -97 L67 -73 L52 -95 L54 -85 L33 -106 L34 -97 L20 -116 Q18 -88 -1 -78 L1 -86 L-9 -77 L-15 -43 L-23 -61'
  const nape = long
    ? ` L-15 -21 L-4 0 L-28 -8 L-24 7 Q-56 5 ${-80 - tail} -2 L${-66 - tail} -5 L${-96 - tail} -17 Q-69 -20 -70 -55`
    : ' Q-27 -31 -16 -18 L-29 -22 L-34 -5 L-44 -20 L-52 -11 L-52 -35 L-59 -23'
  path(c, crown + fringe + nape + 'Z', ramp(c, -150, -14, a.hair, a.hair, a.dark), ink, 2.2)
  path(c, 'M-68 -71 Q-43 -48 -17 -95 L-24 -78 L-9 -90 L-18 -63 L-44 -40 L-54 -49 L-58 -40Z M18 -135 Q23 -117 5 -95 L21 -109 L14 -97 L31 -117Z', a.dark)
  path(c, 'M-61 -99 L-50 -119 L-48 -113 Q-26 -134 9 -130 L-2 -126 L14 -127 L3 -118 Q-17 -121 -35 -111 L-36 -117Z M36 -124 L52 -118 L49 -115 L62 -106 L39 -114Z', a.sheen)
  line(c, 'M-70 -77 Q-72 -126 -26 -144 M-16 -146 Q24 -157 52 -126 M62 -115 L68 -97', a.rim, 2)
  line(c, 'M14 -145 Q44 -141 56 -126 M52 -116 L56 -112', '#ffe6ad', 1.5)
  if (pins) path(c, 'M-24 -89 L0 -97 L1 -93 L-23 -85Z M-21 -82 L3 -90 L4 -86 L-20 -78Z', '#ffdc7f', '#803c3a', .8)
  path(c, 'M-18 -60 C-38 -79 -48 -50 -25 -38 L-14 -42', a.skin, ink, 1.7)
  line(c, 'M-32 -56 Q-28 -65 -21 -54 L-26 -53 L-22 -46', a.shade, 2)
  oval(c, -22, -39, 3.5, 3.5, '#ffe189')
}
export function sideHead(c: Ctx, f: Acting, a: Fabric) {
  if (a.hairType === 'pony') pony(c, f, a)
  path(c, 'M-63 -66 L-51 -12 L-28 -6 L-20 -21 L6 -93Z', a.dark, ink, 1.8)
  jaw(c, f, a)
  locks(c, f, a)
}
