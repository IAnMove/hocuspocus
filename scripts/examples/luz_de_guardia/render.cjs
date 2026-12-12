// The same scene evaluator, painter and speech track as the interactive studio.
const { createCanvas, loadImage } = require('@napi-rs/canvas')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const fs = require('node:fs')
const { LAB, EP } = process.env
const { createSceneEvaluator, paintScene2D, amplitudeCues, cueAt } = require(LAB + '/engine.cjs')
const {
  sprite,
  use,
  save,
  back,
  el,
  shine,
  cross,
  rect,
  round,
  rad,
  clamp,
  ease,
  mix,
  cream,
} = require('./art.cjs')
const { canvas, plate, sceneFrame, overlay, wide } = require('./world.cjs')
const shots = require(LAB + '/plan.json'),
  frames = require(LAB + '/orbit/paths.json')
const { sin, cos, PI: pi } = Math
function camera(keys, t) {
  if (!keys) return { x: 0, y: 0, zoom: 1 }
  const i = keys.findIndex((k) => k.at > t)
  if (i < 1) return keys.at(-1)
  const a = keys[i - 1],
    b = keys[i],
    u = (t - a.at) / (b.at - a.at)
  return { x: mix(a.x, b.x, u), y: mix(a.y, b.y, u), zoom: mix(a.zoom, b.zoom, u) }
}
async function lighthouse(name, u) {
  const phase = name === 'harbour' ? u * 0.76 : name === 'sky' ? 1 - u * 0.97 : 0.1 + 0.9 * u
  const source = await loadImage(frames[Math.round(phase * (frames.length - 1))])
  const img = createCanvas(source.width, source.height),
    c = img.getContext('2d')
  c.drawImage(source, 0, 0)
  const pixels = c.getImageData(0, 0, img.width, img.height),
    d = pixels.data
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i],
      g = d[i + 1],
      b = d[i + 2]
    // Remove only the neutral floor, shadow and unlit sky of this particular stage.
    if (r < 34 && g < 34 && b < 34) d[i + 3] = 0
  }
  c.putImageData(pixels, 0, 0)
  return img
}
function mouth(line) {
  const buf = fs.readFileSync(LAB + '/audio/' + line.file),
    offset = buf.indexOf('data') + 8
  if (offset < 8 || buf.readUInt16LE(22) !== 1 || buf.readUInt16LE(34) !== 16) throw Error('Expected mono PCM16')
  const samples = Float32Array.from(
    new Int16Array(buf.buffer, buf.byteOffset + offset, buf.readUInt32LE(offset - 4) / 2),
    (s) => s / 32768,
  )
  const sampleRate = buf.readUInt32LE(24)
  return amplitudeCues({ getChannelData: () => samples, sampleRate, duration: samples.length / sampleRate })
}
function title(out, name, u) {
  const c = out.getContext('2d')
  use(c)
  if (name === 'harbour') {
    const alpha = ease((u - 0.05) * 4) * (1 - ease((u - 0.78) * 5))
    save(360, 257 + 15 * (1 - alpha))
    c.globalAlpha = alpha
    el(0, 12, 510, 295, rad(0, 0, 411, '#0a143bc0', '#15255087', '#11234700'))
    c.textAlign = 'center'
    c.shadowColor = '#122347'
    c.shadowBlur = 6
    c.shadowOffsetY = 3
    c.fillStyle = '#ffedb7'
    c.font = 'bold 83px "DejaVu Serif"'
    c.fillText('Luz de', 0, -15)
    c.fillText('guardia', 0, 66)
    c.fillStyle = '#fff7d9'
    c.font = 'bold 20px "DejaVu Sans"'
    c.fillText('01    /    L A   R E S P U E S T A', 0, 139)
    c.shadowBlur = 0
    c.shadowOffsetY = 0
    for (const x of [-157, 23]) round(x, 95, 134, 2, 1, '#ffecaa')
    cross(0, 96, 10, '#fff0cf')
    cross(0, -117, 18, '#ffdf8d')
    for (const x of [-31, 31]) cross(x, -111, 5, '#ffdf8d')
    back()
    c.globalAlpha = 1 - ease(u * 8)
    rect(0, 0, 1280, 720, '#070d26')
    c.globalAlpha = 1
  }
  if (name === 'coda') {
    c.globalAlpha = ease((u - 0.45) * 2.1)
    rect(0, 0, 1280, 720, '#060f29')
    c.globalAlpha = ease((u - 0.56) * 5) * (1 - ease((u - 0.92) * 12))
    c.font = 'bold 54px "DejaVu Serif"'
    c.fillStyle = cream
    c.textAlign = 'center'
    c.fillText('FIN', 640, 365)
    for (const x of [515, 765]) cross(x, 344, 11, '#ffd688')
    c.font = '16px "DejaVu Sans"'
    c.fillText('L U Z   D E   G U A R D I A', 640, 414)
    c.globalAlpha = 1
  }
}
function draw(shot) {
  const { name, duration, index, cast, direction, lines } = shot,
    base = plate(name, index)
  for (const line of lines) line.cues = mouth(line)
  const count = Math.round(duration * 24)
  return async (i) => {
    const time = i / 24,
      t = shot.at + time,
      u = i / (count - 1),
      cam = camera(direction?.camera.keys, time)
    const images = {},
      layers = []
    function layer(id, img, x = 50, y = 50, scale = 1) {
      const tf = { x, y, scale, opacity: 1, rotation: 0 }
      layers.push({
        id,
        z: layers.length + 1,
        visible: true,
        type: 'image',
        transform: tf,
        animation: { duration, start: tf, end: tf, curve: 'hold' },
      })
      images[id] = img
    }
    const sea = sceneFrame(base, shot, t, u, cam, index)
    layer('sea', sea)
    for (const actor of cast) {
      const { id, height: h } = actor,
        pose = direction.positions[id]
      let x = mix(pose.x, pose.to, u),
        y = actor.feet - h / 2,
        look = actor.facing === 'right' ? 1 : -1
      const phase = t * 3 + id.charCodeAt(0) * 1.25,
        bob = sin(phase) * 4
      if (id !== 'nilo') y += bob * 0.61
      let nod = 0,
        up = ['answer', 'here'].includes(name) ? 1 : name === 'up' ? ease((u - 0.46) * 3) : 0
      for (const g of direction.gestures) {
        if (g.id !== id || time < g.at || time >= g.until) continue
        const amount = sin((pi * (time - g.at)) / (g.until - g.at))
        if (g.kind === 'lift') up += amount * 0.78
        else nod += (g.kind === 'emphasis' ? -0.7 : 1) * amount
      }
      const p = (t * 1.04 + id.charCodeAt(0) * 0.47) % 3.03
      let blink = clamp(1 - Math.abs(p - 1.6) / 0.112)
      if (name === 'dive') {
        const v = clamp((u - 0.24) * 2)
        x -= 26 * v - 20 * v * v
        y += 99 * v * v - 13 * sin(pi * v)
      }
      if (name === 'rise') {
        y += 91 * (1 - ease(u * 1.95))
        x -= 5 * (1 - ease(u * 2))
      }
      if (name === 'joke' && u > 0.6) y -= 6 * Math.abs(sin((u - 0.6) * 6 * pi)) * (1 - u) * 2
      if (name === 'pause' && id === 'nilo') {
        blink = Math.max(blink, ease((u - 0.32) * 8) * (1 - ease((u - 0.68) * 8)))
        nod = ease(u * 3) * 1.8
      }
      if (name === 'answer' && id === 'luma') {
        y -= 23 * ease(u)
        x += 4 * ease(u)
      }
      const line = lines.find((l) => l.who === id && l.start <= time && time < l.end)
      let a = 0,
        o = 0
      if (line) {
        const offset = time - line.start,
          k = Math.floor(offset * 48),
          sound = cueAt(line.cues, offset)
        const energy = (line.amp[k] || 0) * 0.52 + (line.amp[k + 1] || 0) * 0.26 + (line.amp[k - 1] || 0) * 0.22
        a = sound === 'rest' ? 0 : clamp(energy * 4.3 + (sound === 'A' ? 0.34 : 0.12))
        o = (0.5 + 0.5 * cos(offset * 14)) * 0.93
      }
      const cx = 50 + (x - 50) * cam.zoom + cam.x,
        cy = 50 + (y - 50) * cam.zoom + cam.y,
        k = (h / 100) * cam.zoom
      use(sea.getContext('2d'))
      if (id === 'nilo') el(cx * 12.8, cy * 7.2 + 319 * k, 189 * k, 23 * k, '#0a0c29a6')
      if (id === 'luma') {
        shine(cx * 12.8, cy * 7.2, 422 * k, '#ffaa44a8')
        el(cx * 12.8, 646, k * 188, k * 17, '#ffb03d26')
      }
      const img = sprite(
        id,
        { t, u, blink, bob, look, up, a, o, nod, mood: shot.mood, shot: name },
        Math.ceil(k * 800),
      )
      layer(id, img, cx, cy, k)
    }
    const top = canvas()
    overlay(top, shot, t, u, cast, wide.includes(name) ? await lighthouse(name, u) : null)
    title(top, name, u)
    layer('light', top)
    const scene = { width: 1280, height: 720, duration, layers, texts: [] },
      img = canvas()
    paintScene2D(img, scene, u, createSceneEvaluator(scene), (l) => images[l.id])
    return img
  }
}
async function main() {
  const target = process.argv[2]
  if (target === '--proof') {
    const sheet = createCanvas(1280, 900),
      ctx = sheet.getContext('2d')
    for (const shot of shots) {
      const img = await draw(shot)(Math.round(shot.duration * 24 * (shot.name === 'sky' ? 0.75 : 0.5)))
      fs.writeFileSync(LAB + '/art/' + shot.name + '.png', img.toBuffer('image/png'))
      ctx.drawImage(img, (shot.index % 4) * 320, Math.floor(shot.index / 4) * 180, 320, 180)
    }
    fs.writeFileSync(LAB + '/proof.png', sheet.toBuffer('image/png'))
    return
  }
  const shot = shots.find((s) => s.name === target),
    frame = draw(shot)
  const ff = spawn(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-s',
      '1280x720',
      '-r',
      '24',
      '-i',
      '-',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-threads',
      '3',
      '-crf',
      '15',
      '-pix_fmt',
      'yuv420p',
      LAB + '/shots/' + target + '.tmp.mp4',
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  )
  const done = once(ff, 'close')
  for (let i = 0; i < Math.round(shot.duration * 24); i++) {
    const output = await frame(i)
    if (!ff.stdin.write(Buffer.from(output.data()))) await once(ff.stdin, 'drain')
    if (i % 8 === 7) global.gc?.()
  }
  ff.stdin.end()
  const [code] = await done
  if (code !== 0) throw Error('Encoder failed with code ' + code)
}
main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
