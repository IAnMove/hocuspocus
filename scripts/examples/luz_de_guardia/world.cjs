const { createCanvas, GlobalFonts } = require('@napi-rs/canvas')
const {
  use,
  save,
  back,
  path,
  el,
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
} = require('./art.cjs')
const { sin, cos, PI: pi } = Math,
  tau = 2 * pi
const W = 1280,
  H = 720,
  canvas = () => createCanvas(W, H)
function random(n = 38) {
  return () => (n = (n * 16807) % 2147483647) / 2147483647
}
const oceanShots = [
  'pier',
  'alert',
  'rescue',
  'ouch',
  'three',
  'visitor',
  'me',
  'signal',
  'pause',
  'buoy',
  'joke',
  'up',
  'answer',
  'here',
]
const wide = ['harbour', 'sky', 'coda']
let c
function begin(img) {
  c = img.getContext('2d')
  use(c)
}
function cloud(x, y, r, far) {
  save(x, y, 0, r)
  const shape =
    'M-275 17Q-272 -1 -238 -6Q-229 -31 -180 -29Q-156 -90 -91 -84Q-50 -86 -31 -59Q-4 -80 28 -69Q49 -118 119 -108Q177 -104 185 -43Q220 -41 225 -22Q293 -16 289 17Z'
  path(shape, lin(0, -95, 0, 20, ...(far ? ['#55437b', '#956384', '#eb9687'] : ['#1b2b5b', '#36477b', '#d78987'])))
  path(
    'M-177 -31Q-154 -93 -79 -82Q-34 -80 -24 -48Q-69 -94 -123 -65Z M22 -53Q36 -115 120 -108Q163 -105 179 -67Q148 -108 90 -92Z',
    '#ffb18d43',
  )
  for (let j = 0; j < 4; j++) round(-222 + j * 67, 16 + j * 5, 351 - j * 58, 4, 2, '#ffc6a945')
  back()
}
function village(x, y, s) {
  const rnd = random(1099)
  save(x, y, 0, s)
  path(
    'M-425 0L-400 -45L-366 -40L-242 -52L-211 -93L-122 -106L-72 -57L-25 -60L28 -79L133 -60L169 -46L261 -37L314 0Z',
    '#242f58',
  )
  for (let i = 0; i < 34; i++) {
    const x = i * 18 - 350,
      y = -47 + sin(i * 0.28) * 21 + rnd() * 14,
      w = 15 + rnd() * 12,
      h = 12 + rnd() * 30
    rect(x, y - h, w, h + 25, i % 2 ? '#1a3055' : '#262e58')
    path('M' + x + ' ' + (y - h) + ' l' + w / 2 + ' -14 l' + w / 2 + ' 14Z', i % 3 ? '#ac5259' : '#88496a')
    for (let j = 0; j < 2; j++) {
      el(x + 5 + j * 8, y - h + 10, 1.9, 3, '#ffec92')
      shine(x + 5 + j * 8, y - h + 10, 8, '#ffbc4299')
    }
  }
  path('M-445 0Q-356 -15 -328 -21Q-271 -29 -150 -39Q80 -72 261 -20 L346 0Z', '#152b4c')
  back()
}
function plate(name, idx) {
  let bg = canvas()
  begin(bg)
  const rnd = random(62093)
  const wideShot = wide.includes(name),
    water = name === 'water',
    night = idx >= 9
  const h = water ? 116 : wideShot ? 514 : 401
  rect(
    0,
    0,
    W,
    h + 4,
    lin(
      0,
      0,
      0,
      h,
      ...(night
        ? ['#070e2e', '#142853', '#3d4984', '#aa6486', '#e29c89']
        : ['#10234c', '#263868', '#77538a', '#ea8272', '#ffbd83']),
    ),
  )
  const mx = wideShot ? (name === 'harbour' ? 1030 : 222) : 168,
    my = h * 0.32,
    ms = wideShot ? 78 : 60
  if (!water) {
    shine(mx, my, ms * 3.1, '#ffaf8566')
    shine(mx, my, ms * 1.6, '#ffe7b44a')
    el(mx, my, ms, ms, lin(mx, my - ms, mx, my + ms, '#fffada', '#ffce92'))
    el(mx - 12, my + 5, ms * 0.48, ms * 0.42, '#e5a07826')
    for (let i = 0; i < 13; i++) {
      let x = rnd() - 0.5,
        y = rnd() - 0.5
      el(mx + x * ms * 1.36, my + y * ms * 1.25, 2 + rnd() * 10, 2 + rnd() * 10, '#ee946b24')
    }
    for (let j = 0; j < 5; j++) el(mx, my, ms + j * 17, ms + j * 17, null, '#ffdfb326', 1)
    for (let j = 0; j < 32; j++) {
      let x = rnd() * W,
        y = h * (0.4 + rnd() * 0.55)
      round(x - 150, y, 120 + rnd() * 260, 1 + rnd() * 5, 3, '#ffd9a529')
    }
    for (let j = 0; j < 5; j++) cloud(-20 + j * 345 + 21, h * (0.59 + rnd() * 0.13), 0.44 + rnd() * 0.34, true)
    for (let j = 0; j < 5; j++) cloud(-200 + 445 * j + 0, h * (0.74 + rnd() * 0.08), 0.5 + rnd() * 0.44, false)
    for (let j = 0; j < 3; j++) {
      let d = 'M0 ' + h
      for (let i = 0; i < 40; i++) {
        const y = h - 12 - (2 - j) * 17 - (0.5 + 0.5 * cos(i * 0.73 + j * 1.5)) * (24 + rnd() * 31)
        d += ' L' + i * 35 + ' ' + y
      }
      path(d + ' L1340 ' + h + 'Z', ['#634c78', '#443e69', '#343862'][j])
    }
    village(198, h, 0.77)
    village(1235, h, 0.87)
  }
  rect(0, h, W, H - h, lin(0, h, 0, H, '#41979c', '#1d637e', '#17425e', '#0f284c', '#0c1937'))
  for (let i = 0; i < 980; i++) {
    let x = rnd() * W,
      y = rnd() ** 1.5,
      k = h + (H - h) * y
    const glint = Math.abs(mx - x) < 45 + y * 286
    const tone = glint
      ? ['#ffd499ad', '#fc9d8578', '#ffe7a46d']
      : ['#a8ffe394', '#8fc7c763', '#13244a70', '#0e244b8c']
    el(x, k, 1 + rnd() * (8 + 55 * y), 0.4 + rnd() * (1.9 * y + 0.7), tone[i % tone.length])
  }
  if (!water)
    for (let i = 0; i < 32; i++) {
      let x = 1000 + rnd() * 250,
        y = h + 2 + rnd() * 30
      el(x, y, rnd() * 16, 0.8, '#ffcc6faa')
    }
  if (oceanShots.includes(name)) {
    const shift = 35
    save(shift, 0)
    for (let j = 0; j < 4; j++) {
      const x = j * 380 - 192
      path('M' + x + ' 490 q190 109 380 0', null, '#0e2036', 9)
      path('M' + x + ' 488 q190 109 380 0', null, '#9b6158', 2)
    }
    for (let j = 0; j < 6; j++) {
      const x = j * 380 - 192
      round(x - 25, 462, 50, 175, 9, lin(x - 28, 0, x + 24, 0, '#2d4454', '#102639', '#10192f'), ink, 3)
      el(x, 466, 27, 9, '#806556', ink, 3)
      for (let i = 0; i < 4; i++)
        round(x - 29, 480 + i * 6, 58, 8, 4, lin(x - 25, 0, x + 25, 0, '#cb805d', '#633f41'), ink, 1)
    }
    back()
  }
  if (oceanShots.includes(name)) {
    rect(0, 584, W, 150, lin(0, 584, 0, H, '#a6664c', '#583646', '#302539'))
    for (let j = 0; j < 15; j++) {
      const x = j * 136 - 270
      path('M' + x + ' 584L' + (x + (x - 640) * 0.36) + ' 720', null, '#190f26', 6)
      for (let i = 0; i < 7; i++) {
        let t = rnd(),
          xx = x + (x - 640) * 0.36 * t + rnd() * 88,
          yy = 588 + t * 129
        el(xx, yy, rnd() * 26 + 2, 1.4, '#e6a16748')
      }
    }
    for (let y of [593, 633, 692]) {
      rect(0, y, W, 3, '#1b1a2e')
      rect(0, y + 3, W, 2, '#d287555e')
    }
    for (let x = 0; x < 1280; x += 95) el(x, 603, 4, 2, '#21152b')
  }
  if (oceanShots.includes(name)) {
    for (const [x, side] of [
      [-21, 1],
      [1301, -1],
    ]) {
      save(x, 0, 0, side, 1)
      rect(0, 0, 80, 725, lin(0, 0, 80, 0, '#0d192e', '#541f38', '#c34832', '#ff9d59'))
      for (let i = 0; i < 10; i++) {
        round(0, i * 88, 85, 11, 3, '#1a1c32')
        el(69, i * 88 + 5, 3, 3, '#e59742')
      }
      path('M72 0 V201 Q78 63 254 0Z', lin(0, 6, 95, 96, '#10213b', '#0a1a31', '#9b4a39'))
      path('M76 190Q93 56 251 0', null, '#d47241', 3)
      back()
    }
    // Deck lights on a slack catenary.
    path('M-42 -19 Q646 142 1324 -28', null, '#09162c', 4)
    for (let i = 0; i < 14; i++) {
      let x = i * 94 + 27,
        u = (x + 42) / 1366,
        y = -19 + 321 * u * (1 - u) - 8 * u
      rect(x - 5, y, 10, 14, '#2c303e')
      el(x, y + 17, 7, 10, '#ffe194')
      shine(x, y + 18, 51, '#ffac447c')
      el(x, y + 17, 4, 6, '#fffbd1')
    }
  }
  // Printed, fine-grained surface.
  const im = c.getImageData(0, 0, W, H),
    d = im.data
  for (let i = 0; i < d.length; i += 4) {
    let v = (rnd() + rnd() - 1) * 8
    d[i] += v
    d[i + 1] += v
    d[i + 2] += v
  }
  c.putImageData(im, 0, 0)
  return { img: bg, h, mx, my }
}
function sceneFrame(base, p, t, u, cam, idx) {
  const { name } = p,
    broad = wide.includes(name),
    reservoir = name === 'water'
  let out = canvas()
  begin(out)
  const n = random(1093),
    h = base.h,
    drift = sin(0.67 * t) * 4
  const z = 1.044 + Math.max(0, cam.zoom - 1) * 0.52
  save(640 + cam.x * 5, 360 + cam.y * 3, 0, z)
  c.drawImage(base.img, -640 + drift, -360)
  back()
  for (let j = 0; j < 214; j++) {
    const x = n() * W,
      y = n() * h * 0.56,
      r = (0.4 + n() * 1.48) * (0.91 + 0.25 * sin(2 * t + j))
    if ((x - base.mx) ** 2 + (y - base.my) ** 2 < 7900 || reservoir) continue
    if (j % 13 === 0) {
      cross(x, y, r * 3.6, '#fff4c6')
      shine(x, y, r * 10, '#ffdda850')
    } else el(x, y, r, r, '#dcfaffae')
  }
  for (let j = 0; j < 110; j++) {
    const f = n(),
      y = h + (reservoir ? 560 : broad ? 198 : 158) * f
    const x = (n() * W + t * (2 + 10 * f)) % W
    const a = sin((2 + (j % 3)) * t + j * 0.2)
    if (a > 0.16) {
      c.globalAlpha = a * 0.85
      el(x, y, 2 + (6 + f * 10) * a, 0.4 + a * 0.85, Math.abs(x - base.mx) < 106 ? '#ffe6ad' : '#9ae9de')
      c.globalAlpha = 1
    }
  }
  if (reservoir) {
    const fx = 658 + sin(t * 3) * 34,
      fy = 388 + cos(t * 3.3) * 13
    for (let j = 0; j < 4; j++) {
      let v = (u * 3 + j * 0.25) % 1
      el(
        fx,
        fy,
        v * 246,
        v * 63,
        null,
        '#8eede9' +
          Math.round(155 * (1 - v))
            .toString(16)
            .padStart(2, '0'),
        2.1,
      )
    }
    const flash = Math.pow(0.5 + 0.5 * sin(u * 6 * pi - 1.6), 3)
    shine(fx, fy, 148 + 113 * flash, '#ffb73b9f')
    shine(fx, fy, 88, '#fff05e')
    cross(fx, fy, 17 + flash * 39, '#ffffe4')
    for (let i = 0; i < 26; i++) el(fx + sin(i * 79) * 56, fy + 44 + 6 * i, 2 + n() * 37, n() * 2, '#ffe693a5')
  }
  return out
}
function overlay(canvas, shot, t, u, positions, beacon) {
  begin(canvas)
  const n = random(4281),
    name = shot.name
  const show = wide.includes(name)
  if (show) {
    const end = name === 'coda',
      centre = name === 'sky',
      dx = centre ? 640 : end ? 610 : 910,
      height = centre ? 639 : end ? 536 : 721
    const cy = centre ? 297 : end ? 336 : 239
    if (beacon) {
      const w = (height * 4) / 3
      el(dx, cy + height * 0.463, w * 0.39, 28, '#0b214495')
      c.drawImage(beacon, dx - w / 2, cy - height / 2, w, height)
      const fx = dx,
        fy = cy - height * 0.112
      let theta = t * 1.19
      const length = 1160 * cos(theta)
      const g = lin(fx, fy, fx + length, fy, '#fff9cbae', '#ffc56842', '#ffeec500')
      path(
        'M' +
          fx +
          ' ' +
          (fy - 9) +
          ' L' +
          (fx + length) +
          ' ' +
          (fy - 118) +
          ' V' +
          (fy + 133) +
          ' L' +
          fx +
          ' ' +
          (fy + 12) +
          'Z',
        g,
      )
      shine(fx, fy, 134, '#ffae429c')
      shine(fx, fy, 59, '#ffdf7bba')
      for (let i = 0; i < 16; i++)
        el(dx + cos(i * 9 + t) * 33, cy + height * 0.48 + i * 5, 4 + n() * 46, 1.3, '#ffcd8375')
    }
    if (centre || end) {
      let a = centre ? ease(u * 2.7) : 1 - ease((u - 0.35) * 3)
      const nodes = [
        [129, 277],
        [253, 164],
        [376, 204],
        [507, 98],
        [644, 144],
        [699, 86],
        [829, 182],
        [959, 134],
        [1104, 253],
      ]
      for (let i = 0; i < nodes.length; i++) {
        let [x, y] = nodes[i],
          b = centre ? ease((u - 0.11 - i * 0.058) * 9) : a * 0.62
        if (i > 0) {
          c.globalAlpha = b * 0.59
          path('M' + nodes[i - 1].join(' ') + 'L' + x + ' ' + y, null, '#fff3b6', 1.8)
          c.globalAlpha = 1
        }
        const power = b * (0.68 + 0.24 * sin(t * 4 + i))
        shine(x, y, 123 * power, '#ffb942a0')
        shine(x, y, 43 * power, '#ffde7ec5')
        cross(x, y, 2 + power * 25, cream)
      }
      for (let i = 0; i < 120; i++) {
        let x = n() * W,
          y = n() * 360,
          q = ((sin(t * 3 + n() * 30) + 1) / 2) * a
        if (q > 0.45) {
          shine(x, y, 28 * q, '#ffb55283')
          cross(x, y, 1 + 6 * q, cream)
        }
      }
    }
  } else {
    if (oceanShots.includes(name))
      for (let i = 0; i < 35; i++) {
        const x = n() * W + 21 * sin(t + i),
          y = ((n() * 780 - t * (4 + n() * 14) + 900) % 780) - 35,
          r = n() * 3
        shine(x, y, r * 5 + 1, '#ffd26246')
        el(x, y, r / 1.6, r / 1.6, '#ffe986a6')
      }
    if (name === 'dive' || name === 'rise') {
      const z = name === 'dive' ? (u - 0.67) * 4 : u * 2.4
      if (z > 0 && z < 1.1)
        for (let i = 0; i < 75; i++) {
          let k = n() * 2 - 1,
            fy = 656 - (190 + n() * 335) * 4 * z * (1 - z),
            fx = (name === 'dive' ? 710 : 606) + k * z * 420
          el(fx, fy, 3 + n() * 6, 3 + n() * 9, i % 2 ? '#c3fff4' : '#63d1d8', null, 1, k * 0.8)
        }
    }
  }
  const vig = rad(640, 314, 806, '#090a2600', '#060a2400', '#03082280')
  rect(0, 0, W, H, vig)
}
module.exports = { begin, canvas, plate, sceneFrame, overlay, random, wide, oceanShots }
