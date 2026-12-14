/** Reverse three-quarter view. Reuse the silhouette, rig and costume colours, with
 * original drawings of the nape, jacket yoke, hood, strap and the back of each hairstyle. */
import type { Acting } from './acting'
import type { Fabric } from './face'
import { pony } from './hair'
import { type Ctx, ink, line, oval, path, ramp, tint } from './ink'

export function rearCoat(c: Ctx, a: Fabric) {
  path(c, 'M-77 289 L-35 276 Q0 283 35 276 L76 290 L77 319 Q9 344 -77 318Z', a.fold, a.deep, 2.2)
  line(c, 'M-71 315 Q0 338 70 316 M4 341 L-2 425 M-71 453 L-26 464 M75 429 L44 449', a.deep, 1.7)
  path(c, 'M-87 470 Q-10 481 85 470 L76 494 L5 500 L-71 494Z', a.fold, ink, 2)
  line(c, 'M-72 482 Q12 492 76 481', a.deep, 4)
  if (a.hoodie) {
    path(c, 'M-86 268 Q-82 221 -39 235 Q0 252 54 233 Q90 230 80 275 L58 323 L31 346 L5 364 L-47 342 L-74 309Z', a.fold, ink, 3)
    path(c, 'M-77 273 L-57 282 Q-24 295 -7 325 Q-25 316 -51 313 L4 357 L42 333 L-4 344 L-46 299Z', a.deep)
    path(c, 'M-71 253 Q-17 280 72 249 L61 267 Q20 288 -60 270Z', a.accent)
    line(c, 'M6 281 L4 315 L12 356 M68 283 L45 294 L22 314', a.deep, 2)
  } else if (a.pilot) {
    path(c, 'M-60 241 C-42 222 4 238 41 231 L55 263 Q2 298 -57 272Z', a.accent, ink, 2.8)
    path(c, 'M-52 257 Q-7 265 42 247 L7 264 L46 258 Q-7 289 -46 270Z', a.trim)
    line(c, 'M-66 349 L-17 360 L0 383 L18 359 L65 348 M-45 368 L-19 374 M43 367 L20 373', a.fold, 5)
    path(c, 'M-14 361 L0 337 L14 361 L0 355Z', a.accent, a.deep, 1.8)
  } else {
    path(c, 'M-46 238 Q-4 266 50 231 L54 273 Q8 294 -49 268Z', a.deep, ink, 2)
    line(c, 'M-42 246 Q-6 267 46 243', a.accent, 3)
    path(c, 'M-77 458 L-61 472 L64 273 L42 268Z', '#343048', ink, 2.3)
    line(c, 'M-70 457 L52 270 M23 328 L31 333', '#796571', 2)
    path(c, 'M-15 351 L4 363 L-6 379 L-24 367Z', '#b6a799', ink)
  }
}

function crown(c: Ctx, f: Acting, a: Fabric) {
  const wild = a.hairType === 'tousled'
  const contour = wild
    ? 'M-72 -51 L-82 -73 L-74 -71 L-86 -106 L-69 -94 Q-71 -113 -82 -120 L-57 -120 L-60 -140 L-37 -132 Q-34 -154 -6 -159 L-11 -150 Q16 -166 41 -149 L35 -145 L68 -131 L61 -127 Q76 -115 79 -89 L68 -98 L72 -72'
    : 'M-69 -54 C-98 -181 55 -173 67 -108 Q73 -88 67 -60'
  const tail = Math.round(f.wind * 20)
  const nape = a.hairType === 'bob'
    ? ` L61 -45 Q66 -8 87 2 Q64 6 55 -6 L61 7 L31 1 L39 11 Q-19 2 -49 14 L-41 5 Q${-62 - tail} 16 ${-89 - tail} 2 Q${-76 - tail} 1 ${-71 - tail} -6 L${-97 - tail} -9 Q-73 -16 -69 -54Z`
    : ' L61 -40 L55 -47 L50 -29 L45 -38 L36 -18 L32 -24 L16 -11 L19 -22 L1 -7 L-3 -18 L-13 -6 L-24 -19 L-29 -6 L-43 -22 L-55 -13 L-53 -29 L-65 -24 L-60 -42 L-69 -33Z'
  path(c, contour + nape, ramp(c, -150, 0, tint(a.hair, a.sheen, .24), a.hair, a.dark), ink, 2.6)
  line(c, 'M-60 -117 Q-8 -174 48 -129 M-69 -85 L-65 -102 M44 -133 Q62 -122 66 -102', a.rim, 2.2)
  path(c, 'M-68 -85 Q-65 -63 -41 -45 L-47 -50 Q-25 -33 -7 -28 Q-35 -26 -51 -38 L-44 -29 Q-61 -38 -68 -85Z M38 -39 Q46 -60 58 -75 L55 -58 L61 -65 Q55 -45 38 -39Z', a.dark)
  path(c, 'M-63 -103 L-47 -117 L-49 -112 Q-35 -124 -7 -121 L-15 -117 L0 -118 L-12 -111 Q-38 -111 -40 -104 L-43 -109Z M9 -119 Q43 -121 58 -104 L33 -110 L30 -108 L16 -110 L21 -115Z', a.sheen)
  line(c, 'M43 -93 Q38 -58 18 -44 M19 -102 Q12 -71 2 -57 M-48 -100 Q-43 -72 -18 -53', a.dark, 1.2)
  line(c, 'M-36 -130 Q-3 -147 23 -137 M51 -100 Q59 -89 59 -84', a.sheen, 1.2)
}

export function rearHead(c: Ctx, f: Acting, a: Fabric) {
  path(c, 'M-38 -64 L69 -99 Q75 -52 60 -34 L55 -19 L29 -7 L28 13 L-24 13Z', a.shade, ink, 1.8)
  oval(c, 56, -53, 12, 19, a.skin, .27)
  line(c, 'M57 -55 Q70 -68 61 -44', a.shade, 2)
  if (a.glasses) line(c, 'M54 -61 L77 -63 L76 -51', ink, 3.2)
  crown(c, f, a)
  if (a.hairType === 'pony') {
    c.save()
    c.translate(25, 16)
    pony(c, f, a)
    c.restore()
  }
}
