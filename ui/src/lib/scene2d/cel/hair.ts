import type { Acting } from './acting'
import type { Fabric } from './face'
import { type Ctx, ink, line, path, ramp } from './ink'

export function pony(c: Ctx, f: Acting, a: Fabric) {
  c.save()
  c.translate(-58, -101); c.rotate(.28 + f.wind * .29 + Math.sin(f.t * 3.8) * .05)
  path(c, 'M2 -5 C-55 -30 -73 15 -65 76 C-60 133 -78 148 -90 156 Q-68 155 -55 126 Q-42 155 -66 182 Q-16 165 -32 63 Q-36 29 4 14Z', a.hair, ink)
  path(c, 'M-6 10 Q-49 14 -46 55 T-54 123 Q-36 106 -37 66 Q-38 19 -6 15Z', a.dark)
  path(c, 'M-11 -7 Q-52 -14 -61 37 Q-43 4 -11 -3Z', a.sheen)
  line(c, 'M-18 -9 Q-66 -18 -70 60', a.rim, 2.2)
  path(c, 'M-13 -10 L0 -14 L4 14 L-9 10Z', a.accent, ink, 1)
  c.restore()
}
export function backHair(c: Ctx, f: Acting, a: Fabric) {
  if (a.hairType === 'pony') pony(c, f, a)
  if (a.hairType === 'bob') {
    const tail = Math.round(f.wind * 23)
    path(c, `M-71 -88 Q-66 -145 -6 -144 Q62 -154 65 -81 Q62 -36 79 4 Q61 0 56 -11 L63 7 Q38 3 26 -6 Q-9 5 -34 13 L-29 5 Q-54 18 ${-78 - tail} 10 Q-64 8 -63 1 Q${-72 - tail} 7 ${-88 - tail} -4 Q-65 -24 -71 -88Z`, a.dark, ink)
    path(c, `M-61 -92 Q-64 -20 ${-84 - tail} -4 L${-67 - tail} -7 Q-56 -10 -54 -48 L-47 -29 Q-50 -7 ${-66 - tail} 7 Q-40 5 -29 -15Z`, a.hair)
    line(c, `M-68 -68 Q-65 -30 ${-92 - tail} -9`, a.rim, 1.7)
  } else {
    path(c, 'M-66 -94 Q-76 -53 -58 -24 L-60 -14 L-50 -19 L-45 -5 L-37 -15 L-30 4 L-8 -15 L46 -80 Q31 -147 -20 -121Z', a.dark, ink)
  }
}
function bangs(c: Ctx, f: Acting, a: Fabric) {
  const turn = 3.4 * f.yaw
  c.save()
  c.translate(turn, 0)
  c.rotate(f.wind * -.022)
  path(c, 'M-60 -61 C-94 -147 -7 -170 33 -143 Q62 -138 69 -91 L77 -63 L65 -72 L68 -37 Q54 -61 49 -89 L49 -77 Q34 -83 26 -108 Q27 -88 32 -77 Q13 -86 9 -107 Q5 -93 -16 -79 L-8 -92 Q-22 -78 -32 -73 Q-39 -59 -33 -30 Q-46 -41 -46 -64Z', ramp(c, -150, -30, a.hair, a.hair, a.dark), ink)
  path(c, 'M25 -133 Q21 -105 4 -88 Q10 -97 9 -108 Q4 -98 -5 -95 Q12 -109 11 -131Z M50 -107 Q64 -83 63 -55 L56 -70Z', a.dark)
  path(c, 'M-54 -111 L-48 -122 L-48 -117 Q-31 -131 -3 -129 L-14 -125 L-4 -126 L-11 -119 Q-31 -121 -43 -110 L-43 -115Z M25 -126 L39 -124 L36 -121 Q51 -121 54 -112 L34 -117 L35 -119 L23 -120Z', a.sheen)
  line(c, 'M-62 -99 Q-53 -143 -4 -148 M6 -146 Q46 -143 55 -124', a.rim, 2)
  line(c, 'M-20 -144 Q3 -154 20 -143 M35 -139 Q59 -137 66 -100', '#ffecb3', 1.4)
  path(c, 'M-69 -94 Q-70 -55 -48 -40 L-49 -62 L-40 -46 L-33 -75Z', a.hair)
  line(c, 'M-36 -76 Q-38 -57 -31 -39 M18 -113 Q14 -96 30 -79', a.dark, .95)
  c.restore()
  path(c, 'M-56 -84 L-37 -94 L-35 -91 L-54 -81Z M-53 -78 L-36 -87 L-34 -84 L-51 -75Z', '#ffdb80', '#a0473c', .85)
}
function shortHair(c: Ctx, f: Acting, a: Fabric) {
  c.save()
  c.rotate(-.021 * f.wind)
  const crown = a.hairType === 'tousled'
    ? 'M-62 -49 L-76 -72 L-69 -71 L-83 -100 L-69 -95 Q-69 -111 -84 -120 L-57 -120 L-57 -139 L-39 -134 Q-37 -153 -8 -158 L-12 -149 Q18 -169 42 -146 L34 -145 Q68 -139 72 -120 L65 -122 L82 -98 L67 -102 L68 -69'
    : 'M-62 -49 Q-94 -114 -39 -141 Q42 -174 68 -108 L67 -71'
  path(c, crown + ' L52 -95 L56 -79 L31 -99 L35 -85 Q15 -93 7 -116 Q2 -102 -14 -91 L-9 -105 Q-22 -89 -39 -88 L-43 -45 L-53 -65Z', ramp(c, -150, -52, a.hair, a.hair, a.dark), ink)
  path(c, 'M-63 -89 Q-43 -99 -20 -128 L-26 -115 L-4 -127 Q-25 -92 -39 -90 L-46 -61 L-54 -77 L-67 -80Z M30 -129 Q39 -115 55 -106 L40 -108 L47 -99Z', a.dark)
  path(c, 'M-55 -119 L-38 -131 L-40 -126 Q-17 -138 15 -137 L5 -134 L12 -131 Q-17 -131 -24 -125 L-17 -132 L-41 -118 L-40 -123Z M30 -134 L58 -120 L39 -125 L40 -122Z', a.sheen)
  line(c, 'M-29 -142 Q-7 -153 8 -146 M29 -146 Q52 -139 63 -125 M65 -115 L75 -101', a.rim, 2.4)
  line(c, 'M-38 -136 Q-20 -163 3 -157 M11 -150 L35 -148 L32 -144 M43 -142 Q65 -134 69 -124', '#ffe1a3', 1.2)
  c.restore()
}
export function frontHair(c: Ctx, f: Acting, a: Fabric) {
  if (a.hairType === 'bob' || a.hairType === 'pony') bangs(c, f, a)
  else shortHair(c, f, a)
}
