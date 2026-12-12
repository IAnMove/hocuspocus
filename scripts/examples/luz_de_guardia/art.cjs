// Vector puppets in a 500 by 500 design space. Every pose is drawn at the shutter time.
const { createCanvas, Path2D } = require('@napi-rs/canvas')
const sin = Math.sin,
  cos = Math.cos,
  pi = Math.PI,
  tau = 2 * pi
const clamp = (v, l = 0, h = 1) => Math.min(h, Math.max(l, v))
const ease = (t) => ((t = clamp(t)), t * t * (3 - 2 * t))
const mix = (a, b, t) => a + (b - a) * t
const ink = '#102337',
  cream = '#fff0c1'
let c
function use(ctx) {
  c = ctx
  c.lineJoin = c.lineCap = 'round'
}
function save(x = 0, y = 0, r = 0, sx = 1, sy = sx) {
  c.save()
  c.translate(x, y)
  if (r) c.rotate(r)
  c.scale(sx, sy)
}
function back() {
  c.restore()
}
function path(d, fill, edge, w = 2) {
  const p = new Path2D(d)
  if (fill) {
    c.fillStyle = fill
    c.fill(p)
  }
  if (edge) {
    c.strokeStyle = edge
    c.lineWidth = w
    c.stroke(p)
  }
}
function el(x, y, rx, ry, col, edge, w = 2, r = 0) {
  c.beginPath()
  c.ellipse(x, y, rx, ry, r, 0, tau)
  if (col) {
    c.fillStyle = col
    c.fill()
  }
  if (edge) {
    c.strokeStyle = edge
    c.lineWidth = w
    c.stroke()
  }
}
function grad(g, colors) {
  colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v))
  return g
}
function lin(x, y, a, b, ...colors) {
  return grad(c.createLinearGradient(x, y, a, b), colors)
}
function rad(x, y, r, ...colors) {
  return grad(c.createRadialGradient(x, y, 0, x, y, r), colors)
}
function rect(x, y, w, h, col) {
  c.fillStyle = col
  c.fillRect(x, y, w, h)
}
function round(x, y, w, h, r, col, edge, l = 2) {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fillStyle = col
  c.fill()
  if (edge) {
    c.lineWidth = l
    c.strokeStyle = edge
    c.stroke()
  }
}
function shine(x, y, r, col) {
  if (r > 0) el(x, y, r, r, rad(x, y, r, col, col.slice(0, 7) + '00'))
}
function cross(x, y, r, col) {
  save(x, y, 0, r / 10)
  path('M0 -15 Q1 -1 10 0 Q1 1 0 15 Q-1 1 -10 0 Q-1 -1 0 -15', col)
  back()
}
const brass = (x, y, n) => lin(x, y, x + n, y + n, '#fff2b0', '#ffc46a', '#bb602d', '#703131', '#d89144')
const blue = (x, y, n) => lin(x, y, x + n * 0.58, y + n, '#439a9f', '#1f667b', '#12374f', '#0a1c37')
const red = (x, y, n) => lin(x, y, x, y + n, '#ffb362', '#f45839', '#c32e37', '#721e3e')
function eye(x, y, r, b, dx, dy, joy = false, lit = false) {
  save(x, y, 0, 1, Math.max(0.075, 1 - b * 0.96))
  if (joy) path('M-13 3 Q0 -14 13 3', null, lit ? '#bbfff9' : ink, 6)
  else {
    if (lit) {
      shine(dx, dy, 38, '#46ffe96a')
      el(dx, dy, r * 0.83, r * 1.35, '#9bfff1')
      el(dx - 2, dy - 5, r * 0.56, r * 0.64, '#edffff')
    } else {
      el(dx, dy, r * 0.88, r * 1.32, ink)
      el(dx - r * 0.25, dy - r * 0.6, r * 0.35, r * 0.39, '#fffbea')
      el(dx + r * 0.32, dy + r * 0.52, r * 0.14, r * 0.16, '#65aaa5')
    }
  }
  back()
}
function lips(x, y, a, o, col, sad = false) {
  save(x, y)
  if (a < 0.14) {
    path(sad ? 'M-15 4 Q0 -4 15 4' : 'M-14 -1 Q0 11 14 -1', null, col, 4.2)
  } else {
    const w = (1 - o * 0.5) * (16 + 9 * a),
      h = 2 + 15 * a
    el(0, 2, w, h, '#431c31', col, 3)
    el(1, h * 0.52 + 2, w * 0.68, h * 0.38, '#ff8971')
    if (a > 0.45) path('M-9 -4 Q0 -7 9 -4', null, '#fff7d3', 3)
  }
  back()
}
function nilo(s) {
  const { t, blink, bob, look, up, a, o, nod, mood, shot } = s
  const arm = shot === 'rescue' || shot === 'here' || shot === 'pier',
    sad = shot === 'pause' || shot === 'me' || shot === 'signal'
  const raised = arm ? ease(s.u * 4) * (1 - ease((s.u - 0.75) * 5)) : 0
  const bend = 0.018 * sin(t * 3) + nod * 0.055
  // Boots and telescoping knees stay rooted during a nod.
  for (const x of [-55, 55]) {
    round(x - 20, 349, 40, 103, 10, ink)
    for (let i = 0; i < 5; i++) round(x - 22, 381 + i * 8, 44, 4, 2, '#326177')
    round(x - 29, 417, 60, 37, 11, brass(x - 30, 412, 62), ink, 4)
    round(x - 37, 438, 89, 35, 16, blue(x - 31, 432, 47), ink, 4)
    rect(x - 32, 465, 79, 6, '#081931')
    path('M' + (x - 22) + ' 447h30', null, '#6db3b5', 3)
  }
  save(0, 372, bend)
  save(0, -372 + bob * 0.35 + nod * 3)
  // Wind pulls a scarf behind the shoulders.
  const wave = sin(t * 5) * 11
  path(
    'M-46 267 C-125 235 -146 ' +
      (310 + wave) +
      ' -222 ' +
      (265 - wave) +
      ' L-203 ' +
      (289 - wave) +
      ' -224 ' +
      (309 - wave) +
      ' C-155 338 -120 283 -76 304Z',
    red(0, 246, 85),
    ink,
    4,
  )
  path('M-203 ' + (283 - wave) + ' Q-166 ' + (307 + wave) + ' -124 280', null, '#ff9654', 4)
  for (const side of [-1, 1]) {
    save(side * 82, 297, side === 1 ? -0.22 - 1.6 * raised - 0.12 * a : 0.24 + 0.06 * sin(t * 3), side, 1)
    round(-15, 0, 48, 81, 18, blue(-18, 10, 56), ink, 4)
    for (let j = 0; j < 4; j++) round(-10, 26 + 8 * j, 40, 4, 2, '#558692')
    round(-22, 53, 64, 23, 10, brass(-28, 44, 58), ink, 3)
    el(11, 86, 28, 30, blue(-13, 56, 52), ink, 4)
    el(-8, 75, 12, 16, '#347187', ink, 3)
    back()
  }
  path('M-89 269 Q-100 328 -88 387 Q-18 417 90 386 Q100 320 79 270Z', blue(-94, 260, 150), ink, 5)
  path('M-87 371 Q8 395 90 371 L90 391 Q11 420 -88 391Z', '#101e35')
  round(-17, 374, 47, 26, 6, brass(-18, 366, 47), ink, 3)
  round(-6, 381, 25, 11, 3, ink)
  path('M-25 279 L-13 363 M-69 297L-69 349', null, '#559693', 3)
  for (let j = 0; j < 3; j++) el(-26, 308 + j * 21, 4, 4, '#ffc471')
  el(45, 328, 30, 30, brass(15, 295, 54), ink, 4)
  el(45, 328, 23, 23, '#0e3346', ink, 2)
  for (let j = 0; j < 8; j++) {
    const v = (j * pi) / 4
    el(45 + 18 * cos(v), 328 + 18 * sin(v), 1.6, 1.6, cream)
  }
  save(45, 328, sin(t * 1.45) * 0.34 + 0.3)
  path('M0 -19L6 0L0 19L-6 0Z', cream)
  path('M0 -19L6 0L-6 0Z', '#f34e32')
  back()
  round(-109, 244, 218, 49, 22, red(-99, 241, 50), ink, 4)
  path('M-83 258 Q-25 289 88 257', null, '#ff8b4e', 5)
  save(0, 242, 0.036 * sin(2 * t) + nod * 0.08 - up * 0.11 + look * 0.045)
  // Cast brass helmet and nine bolts.
  for (let side of [-1, 1]) {
    round(side * 132 - 21, -108, 42, 76, 15, brass(side * 132 - 18, -107, 62), ink, 4)
    round(side * 147 - 10, -95, 20, 50, 8, blue(side * 147 - 13, -85, 38), ink, 3)
  }
  round(-139, -171, 278, 201, 87, brass(-137, -173, 225), ink, 6)
  round(-130, -163, 260, 182, 76, lin(-55, -161, 40, 21, '#ffd56d', '#df662b', '#913538'), null)
  save(look * 11, -73 - up * 8)
  round(-114, -70, 228, 147, 65, '#311e26', ink, 4)
  round(-109, -65, 218, 136, 59, rad(-42, -53, 155, '#206363', '#103949', '#071b2f'), '#ffaf50', 3)
  path('M-91 -20 Q-78 -57 -31 -57 L23 -57 Q-40 -46 -80 -13Z', '#77ece432')
  for (let j = 0; j < 2; j++) {
    const x = j * 92 - 46
    eye(x, -5, 13, blink, look * 8, -up * 9, mood === 'joy' && a > 0.15, true)
    if (sad || mood === 'tension' || mood === 'surprise') {
      const k = j === 0 ? 1 : -1
      save(x + look * 7, -35 - up * 6, sad ? -0.33 * k : mood === 'tension' ? 0.29 * k : 0.08 * k)
      round(-16, -3, 32, 5, 3, '#94ecdd')
      back()
    }
  }
  for (let x of [-72, 72]) {
    el(x, 22, 15, 5, '#ff987761')
  }
  save(look * 6, 28 - up * 6, 0, 0.78)
  lips(0, 0, a, o, '#95f9eb', sad)
  back()
  back()
  for (let j = 0; j < 7; j++) {
    let angle = (j / 6) * pi
    const x = 124 * cos(angle),
      y = -71 + 89 * sin(angle)
    if (Math.abs(x) > 100 || j === 3) {
      el(x, y, 4.7, 4.7, '#683734')
      el(x - 1, y - 1, 2.25, 2.25, '#ffc575')
    }
  }
  // Squared sailor cap, brass badge, stitched visor.
  save(-8, -158, -0.085)
  path('M-120 9 Q-149 -48 -87 -59 Q-11 -85 61 -59 Q112 -49 116 -3 L90 29 L-82 29Z', blue(-97, -86, 138), ink, 5)
  path('M-96 -43 Q-7 -74 72 -47 M-86 -7L96 -12', null, '#60a6a6', 3)
  round(-109, -12, 220, 35, 12, '#102941', ink, 4)
  path('M-100 12 Q0 -8 146 6 Q146 24 95 26 L-72 27Z', blue(-10, -8, 40), ink, 4)
  path('M-70 23 Q20 9 135 14', null, '#f3a043', 4)
  el(12, -15, 25, 25, brass(-10, -36, 38), ink, 3)
  el(12, -15, 18, 18, '#143650')
  path('M12 -26V-4 M5 -20H19 M0 -13Q12 2 24 -13', null, cream, 3)
  el(12, -25, 3, 3, cream)
  back()
  back()
  back()
  back()
}
function pipa(s) {
  const { t, u, look, up, nod, blink, a, shot } = s
  const flap = sin(t * (shot === 'dive' ? 18 : 10)),
    high = shot === 'alert' || shot === 'answer'
  save(
    0,
    280,
    0.09 * sin(t * 3.1) + nod * 0.13 + (shot === 'dive' ? -1.21 * ease((u - 0.22) * 3) : 0),
    look > 0 ? -1 : 1,
    1,
  )
  for (let i of [0, 1]) {
    save(70 + i * 21, 16, (i ? 0.2 : -0.23) + flap * 0.04)
    path('M3 8Q62 -30 130 -38Q108 45 12 41Z', blue(0, 0, 70), ink, 5)
    path('M75 -13L81 20L91 12L90 -22Z', '#67b7b2')
    back()
  }
  for (let i of [-1, 1]) {
    save(16 + 42 * i, 80, -0.5 - 0.2 * i + flap * 0.11)
    path('M0 0 L0 38 L-32 48 L-4 57 Q15 53 13 44 L13 3Z', '#ff8a36', ink, 4)
    back()
  }
  el(0, 21, 111, 95, lin(0, -48, 42, 134, '#fff8dd', '#ffe0a6', '#ec9770'), ink, 5)
  path('M-71 39Q-31 114 60 86 Q9 131 -42 106Z', '#f9b37c')
  for (let x of [-47, -27, -7]) path('M' + x + ' 57q9 12 14 -1', null, '#d58f6c', 3)
  save(59, 0, -0.52 + flap * 0.65 + nod * 0.18)
  path(
    'M-8 -22 Q42 -64 140 17 Q155 39 109 33 Q130 63 81 53 Q92 85 38 60 Q-28 29 -8 -22Z',
    lin(0, -30, 42, 62, '#7cdecf', '#258fa4', '#204b75'),
    ink,
    5,
  )
  path('M105 0 Q20 -43 1 -14 M99 29L70 16 M76 48L52 28', null, '#a6efdb', 5)
  back()
  path('M-91 -10 Q-22 25 86 -14 L77 21Q-19 60 -85 21Z', red(0, -5, 42), ink, 4)
  el(3, 29, 14, 14, brass(-12, 10, 31), ink, 3)
  save(-36, -88, flap * 0.014 + up * 0.23)
  path(
    'M-97 -39 Q-135 52 -70 82Q-9 106 75 78 Q132 54 109 -23 Q97 -69 73 -83 L90 -119Q56 -121 39 -102 Q28 -138 -17 -142 L-23 -106 Q-79 -103 -97 -39Z',
    lin(-47, -95, -10, 116, '#fffef1', '#ffefc7', '#f0b37c'),
    ink,
    5,
  )
  path('M-86 -49 Q29 -63 108 -26 L105 -47 Q6 -91 -82 -71Z', '#793f30')
  for (let i of [-1, 1]) {
    save(i * 50 - 11, -74 + i * 6, 0.16)
    el(0, 0, 44, 33, brass(-38, -31, 68), ink, 4)
    el(0, 0, 34, 24, lin(-20, -15, 16, 21, '#58d4ce', '#126784', '#07253a'), ink, 3)
    path('M-22 4 Q-20 -17 4 -14L13 -12 Q-3 -9 -16 6Z', '#e7fff8aa')
    back()
  }
  for (let x of [-70, 21]) {
    eye(x, 4, 13, blink, -6, -up * 9, shot === 'joke' && u > 0.46)
    save(x, -29, high ? -0.23 : 0.08)
    path('M-13 2Q-4 -5 11 0', null, ink, 4)
    back()
  }
  for (let x of [-83, 55]) el(x, 33, 21, 9, '#ee745890')
  save(-46, 31, 0.055)
  path('M-14 -5 L32 3 Q41 24 7 28 Q-12 25 -15 7Z', '#7e272c', ink, 3)
  if (a > 0.1) path('M-50 3L26 1L-14 ' + (19 + 24 * a) + 'Z', '#612736')
  save(26, 3, -0.43 * a)
  path('M-73 4 Q-57 26 -18 25Q0 24 2 0Z', lin(-53, 2, -44, 28, '#ffcb42', '#ec572a'), ink, 3)
  back()
  path('M-53 4Q-32 -30 1 -15L36 5 Q16 14 -53 4Z', lin(0, -20, 1, 8, '#ffea70', '#ff8b27'), ink, 3)
  el(-9, -7, 4, 2, '#7a3d24')
  back()
  back()
  back()
}
function luma(s) {
  const { t, blink, look, up, a, o, nod, shot } = s
  save(0, 250, 0.1 * sin(t * 2.8) + nod * 0.13)
  const D =
    'M-33 -140Q0 -228 34 -143 L74 -69L161 -55Q226 -47 172 9L111 72L124 148 Q137 214 66 178 L0 143L-72 179Q-146 212 -126 129L-111 67L-175 5Q-220 -49 -150 -57L-69 -72Z'
  save(0, 8)
  path(D, '#c84f25', ink, 8)
  back()
  path(D, rad(-23, -62, 246, '#fffeae', '#ffdf45', '#ff9d26', '#ff7047'), '#fff09a', 7)
  path('M-154 -36L-60 -54L-95 -24Z M-21 -121 Q1 -185 14 -122L-2 -59Z M86 116L91 149L50 119Z', '#fffbd0')
  for (let i = 0; i < 17; i++) {
    let x = sin(i * 17) * 84,
      y = cos(i * 13.8) * 90
    el(x, y, 2 + (i % 4), 2 + (i % 4), '#ffaa3566')
  }
  for (let x of [-46, 46]) {
    eye(x, 5, 14, blink, look * 7, -up * 7, shot === 'up' && s.u > 0.6)
    el(x * 1.5, 35, 21, 10, '#fb735a9a')
    if (shot === 'ouch') {
      save(x, -30, x < 0 ? 0.29 : -0.29)
      round(-14, -4, 28, 6, 3, '#8e4a36')
      back()
    }
  }
  lips(look * 9, 34, a, o, ink, shot === 'ouch')
  cross(-72, -61, 14 + 4 * sin(t * 5), '#fffceb')
  cross(118, -9, 6 + 3 * cos(t * 5), '#fff9b8')
  back()
}
const actors = { nilo, pipa, luma }
function sprite(id, s, size = 700) {
  let img = createCanvas(size, size)
  use(img.getContext('2d'))
  save(size / 2, 0, 0, size / 500)
  actors[id](s)
  back()
  return img
}
module.exports = {
  use,
  save,
  back,
  path,
  el,
  grad,
  lin,
  rad,
  rect,
  round,
  shine,
  cross,
  clamp,
  ease,
  mix,
  ink,
  cream,
  sprite,
}
