// A glazed enamel lighthouse, its Fresnel drum, keeper's cottage, dock and basalt reef.
import * as T from '../../../ui/node_modules/three/build/three.module.js'
import { GLTFExporter } from '../../../ui/node_modules/three/examples/jsm/exporters/GLTFExporter.js'
import { mergeGeometries } from '../../../ui/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js'
import fs from 'node:fs'
global.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend?.()
  }
}
const scene = new T.Scene(),
  tau = Math.PI * 2
const mats = {},
  parts = {}
function add(g, c, x, y, z, rx = 0, ry = 0, rz = 0) {
  if (g.index) g = g.toNonIndexed()
  g.deleteAttribute('uv')
  g.computeVertexNormals()
  g.rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z)
  ;(parts[c] ??= []).push(g)
}
const red = 0xcd472d,
  cream = 0xffdda2,
  brass = 0xcb8134,
  coal = 0x143348,
  sea = 0x148b92,
  glow = 0xffe887,
  pale = 0xfffcd2
const cyl = (a, b, h, y, c, x = 0, z = 0, n = 48) => add(new T.CylinderGeometry(a, b, h, n), c, x, y, z)
const box = (x, y, z, w, h, d, c, ry = 0, rz = 0) => add(new T.BoxGeometry(w, h, d), c, x, y, z, 0, ry, rz)
const ring = (r, y, w, c) => add(new T.TorusGeometry(r, w, 6, 56), c, 0, y, 0, tau / 4)
const orbit = (n, r, fn) => {
  for (let i = 0; i < n; i++) {
    let a = (tau * i) / n
    fn(r * Math.sin(a), r * Math.cos(a), a, i)
  }
}
let seed = 9182
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
for (let i = 0; i < 115; i++) {
  let a = i * 2.39,
    r = Math.sqrt(rand()) * 1.9,
    s = 0.3 + rand() * 0.5
  let g = new T.DodecahedronGeometry(s).scale(1, 0.7 + rand() * 0.32, 0.8)
  add(
    g,
    [0x1c3455, 0x214663, 0x1c3e54, 0x284959, 0x163850][i % 5],
    Math.cos(a) * r,
    0.63 - r * 0.32,
    Math.sin(a) * r * 0.69,
    rand(),
    rand(),
  )
}
cyl(1.48, 1.56, 0.14, 0.81, 0x154552)
cyl(1.41, 1.52, 0.11, 0.93, 0x2a8582)
cyl(0.77, 0.85, 0.25, 1.06, coal)
cyl(0.69, 0.78, 0.27, 1.27, brass)
for (let i = 0; i < 5; i++) {
  const r = 0.68 - i * 0.054
  cyl(r - 0.054, r, 0.57, 1.66 + 0.57 * i, i % 2 ? red : cream)
  ring(r, 1.38 + i * 0.57, 0.013, brass)
  if (i % 2 === 0)
    orbit(5, r - 0.028, (x, z, a) => {
      box(x, 1.65 + 0.57 * i, z, 0.18, 0.33, 0.06, coal, a)
      box(x * 1.07, 1.65 + 0.57 * i, z * 1.07, 0.113, 0.237, 0.03, glow, a)
      box(x * 1.09, 1.65 + 0.57 * i, z * 1.09, 0.176, 0.02, 0.025, coal, a)
    })
}
for (let i = 0; i < 2; i++) box(i * 0.27 - 0.135, 1.56, 0.673, 0.253, 0.57, 0.047, coal)
box(0, 1.6, 0.707, 0.28, 0.46, 0.05, sea)
box(0, 1.73, 0.741, 0.19, 0.12, 0.02, glow)
cyl(0.72, 0.418, 0.21, 4.29, coal)
cyl(0.77, 0.77, 0.09, 4.43, red)
ring(0.77, 4.47, 0.026, brass)
orbit(24, 0.728, (x, z) => cyl(0.014, 0.014, 0.305, 4.61, brass, x, z, 6))
ring(0.73, 4.75, 0.024, brass)
ring(0.73, 4.58, 0.009, brass)
cyl(0.48, 0.52, 0.245, 4.56, coal)
cyl(0.402, 0.402, 0.6, 4.999, glow)
orbit(10, 0.438, (x, z) => cyl(0.027, 0.027, 0.75, 5, coal, x, z, 8))
for (let i = 0; i < 9; i++) ring(0.405, 4.74 + i * 0.063, 0.016, pale)
cyl(0.62, 0.577, 0.085, 5.35, brass)
cyl(0.078, 0.638, 0.415, 5.589, red)
cyl(0.016, 0.038, 0.39, 5.95, brass)
add(new T.SphereGeometry(0.067, 10, 8), glow, 0, 6.148, 0)
box(0.14, 6.05, 0, 0.29, 0.12, 0.025, red)
for (let side of [-1, 1]) {
  let x = 1.09 * side
  box(x, 1.28, -0.04, 0.587, 0.57, 0.74, cream)
  for (let s of [-1, 1]) box(x + s * 0.18, 1.66, -0.04, 0.466, 0.075, 0.88, red, 0, -s * 0.55)
  box(x, 1.3, 0.345, 0.33, 0.27, 0.07, coal)
  box(x, 1.3, 0.391, 0.26, 0.2, 0.04, glow)
  box(x, 1.3, 0.418, 0.025, 0.236, 0.02, coal)
  cyl(0.06, 0.064, 0.38, 1.74, coal, x + 0.16, -0.18, 7)
  for (let i = 0; i < 7; i++) {
    const h = 0.19 + 0.13 * rand()
    cyl(0.01, 0.118, h * 2, 1.07 + h, 0x16716e, side * (0.91 + i * 0.078), -0.65 + rand() * 0.28, 7)
  }
}
for (let i = 0; i < 15; i++) {
  box(0, 0.958 - i * 0.043, 0.84 + i * 0.089, 0.52, 0.054, 0.096, 0x905032)
  if (i % 3 == 0)
    for (let s of [-1, 1]) cyl(0.028, 0.04, 0.48, 0.9 - i * 0.043, 0.0 + brass, s * 0.27, 0.84 + i * 0.089, 7)
}
for (const [cc, gs] of Object.entries(parts)) {
  const color = +cc,
    m = new T.MeshStandardMaterial({
      color,
      roughness: 0.72,
      metalness: color === brass ? 0.4 : 0.03,
      flatShading: true,
    })
  m.emissive = new T.Color(color)
  m.emissiveIntensity = [glow, pale].includes(color) ? 1.9 : 0.17
  const mesh = new T.Mesh(mergeGeometries(gs), m)
  scene.add(mesh)
}
const buffer = await new GLTFExporter().parseAsync(scene, { binary: true })
fs.writeFileSync(process.env.EP + '/Faro.glb', Buffer.from(buffer))
