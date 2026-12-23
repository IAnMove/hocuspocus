// A foam puppet keeps its card. Video 3D sews the cloth, the fur and the mouth from it; every other program
// sees the plain foam shape written here.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const COARSE = 2

function cards(folder) {
  const path = join(folder, 'cards.json')
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {}
}

async function studio(root) {
  const folder = join(root, 'src/modules/puppets')
  if (!existsSync(join(folder, 'puppet.js'))) return null
  const load = name => import(pathToFileURL(join(folder, name)).href)
  const [{ createPuppet }, { CAST }, { puppetFromCard, readCard }, { puppetGuide }] =
    await Promise.all(['puppet.js', 'cast.js', 'card.js', 'guide.js'].map(load))
  return { createPuppet, CAST, puppetFromCard, readCard, puppetGuide, cards: cards(folder) }
}

export async function puppetList(root) {
  const kit = await studio(root)
  if (!kit) return []
  return [...kit.CAST.map(({ id, name, what }) => ({ id, name, what: what[1] })),
    ...Object.entries(kit.cards).map(([id, card]) => ({ id, name: card.name, what: card.en?.what ?? card.what }))]
}

export async function puppetGuide(root) {
  const kit = await studio(root)
  return kit && kit.puppetGuide('the language of the request')
}

// The same bending as the cloth shader, for one point and its normal.
function mouthBend({ uBoca, uTajada }) {
  const { x: y, y: z, z: up, w: down } = uBoca.value, { x: slice, y: curve } = uTajada.value
  const smooth = v => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t) }
  return (p, n) => {
    const y0 = y + curve * p.x * p.x, dz = p.z - z, dy = p.y - y0, f = Math.atan2(dy, dz)
    const s = Math.min(1, Math.max(-1, f / (slice * 0.7))) * (1 - smooth((Math.abs(f) - 1.3) / 1.6))
    const turn = s * (s > 0 ? up : down), c = Math.cos(turn), e = Math.sin(turn)
    p.set(p.x, y0 + dz * e + dy * c, z + dz * c - dy * e)
    n.set(n.x, n.z * e + n.y * c, n.z * c - n.y * e)
  }
}

function sleeveBend({ uB, uLargo }) {
  const [a, b, c, d] = uB.value, length = uLargo.value
  return (p, n) => {
    const t = Math.min(1, Math.max(0, -p.y / length)), u = 1 - t, rest = -p.y - t * length
    const centre = a.clone().multiplyScalar(u * u * u).addScaledVector(b, 3 * u * u * t)
      .addScaledVector(c, 3 * u * t * t).addScaledVector(d, t * t * t)
    const along = b.clone().sub(a).multiplyScalar(u * u).addScaledVector(c.clone().sub(b), 2 * u * t)
      .addScaledVector(d.clone().sub(c), t * t).normalize()
    const across = a.clone().set(0, 0.02, 1).cross(along).normalize(), front = along.clone().cross(across)
    const { x, z } = p, normal = n.clone()
    p.copy(centre).addScaledVector(across, x).addScaledVector(front, z).addScaledVector(along, rest)
    n.set(0, 0, 0).addScaledVector(across, normal.x).addScaledVector(along, -normal.y).addScaledVector(front, normal.z)
  }
}

function bendOf(uniforms) {
  if (uniforms?.uBoca) return mouthBend(uniforms)
  return uniforms?.uB ? sleeveBend(uniforms) : () => {}
}

function piece(mesh, id) {
  const { position, normal, aCol } = mesh.geometry.attributes, index = mesh.geometry.index
  const bend = bendOf(mesh.userData.u), colour = mesh.material.color
  const point = mesh.position.clone(), facing = point.clone()
  const turned = mesh.normalMatrix.getNormalMatrix(mesh.matrixWorld)
  const round = values => values.map(value => Math.round(value * 1e4) / 1e4)
  const vertices = [], normals = [], colors = []
  for (let i = 0; i < position.count; i++) {
    bend(point.fromBufferAttribute(position, i), facing.fromBufferAttribute(normal, i))
    vertices.push(round(point.applyMatrix4(mesh.matrixWorld).toArray()))
    normals.push(round(facing.applyMatrix3(turned).normalize().toArray()))
    colors.push(round(aCol ? [aCol.getX(i), aCol.getY(i), aCol.getZ(i)] : colour.toArray()))
  }
  const triangles = []
  for (let i = 0; i < index.count; i += 3) triangles.push([index.getX(i), index.getX(i + 1), index.getX(i + 2)])
  return { id, vertices, normals, colors, triangles }
}

function recipe(kit, { preset, card }) {
  if (card) return { stored: { card: kit.readCard(card) } }
  const made = kit.CAST.find(({ id }) => id === preset)
  return made ? { stored: { cast: preset }, made } : { stored: { card: kit.cards[preset] } }
}

export async function puppetReport(root, request) {
  const kit = await studio(root)
  const { stored, made } = recipe(kit, request)
  const figure = made ?? kit.puppetFromCard(stored.card)
  const coarse = part => part && { ...part, cell: (part.cell ?? 0.03) * COARSE }
  const { root: body, arms, ...puppet } = kit.createPuppet(
    { ...figure, place: [0, 0, 0], phase: 0, head: coarse(figure.head), body: coarse(figure.body) })
  for (let i = 0; i < 60; i++) puppet.step(1 / 30, 0)
  for (const { rod } of arms) rod.visible = false
  body.updateMatrixWorld(true)
  const pieces = []
  body.traverseVisible(mesh => {
    const { attributes, index } = mesh.geometry ?? {}
    // Fur strips have no foam under them, and the shadow skin repeats the cloth.
    if (!mesh.isMesh || attributes.iP || !index || mesh.customDepthMaterial) return
    pieces.push(piece(mesh, `part-${pieces.length}`))
  })
  return { puppet: { version: 1, ...stored }, pieces }
}
