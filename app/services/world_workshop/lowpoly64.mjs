// The editor stays closed. Call the local project's public, data-only object API.
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const [root, folder] = process.argv.slice(2)
const entry = pathToFileURL(join(root, 'object-api.js'))
const { capabilities, compile, sampleMotion } = await import(entry.href)
const { Matrix4, Quaternion, Vector3 } = createRequire(entry)('three')
const request = JSON.parse(readFileSync(join(folder, 'request.json'), 'utf8'))

function catalog() {
  const { templates, shapes, components, limits } = capabilities({ compact: true })
  return { presets: templates.map(t => t.id), shapes, components: components.map(c => c.id ?? c), limits }
}

function track(frames, index) {
  const position = new Vector3(), scale = new Vector3(), previous = new Quaternion()
  const rotation = new Quaternion(), matrix = new Matrix4()
  const result = { translation: [], rotation: [], scale: [] }
  for (const { matrices } of frames) {
    matrix.fromArray(matrices[index]).decompose(position, rotation, scale)
    rotation.normalize()
    if (previous.dot(rotation) < 0) rotation.set(...rotation.toArray().map(n => -n))
    previous.copy(rotation)
    result.translation.push(position.toArray())
    result.rotation.push(rotation.toArray())
    result.scale.push(scale.toArray())
  }
  return result
}

function motion(design) {
  const { duration } = sampleMotion(design, { times: [0] })
  if (!duration) return null
  const count = Math.min(180, Math.max(12, Math.ceil(duration * 12)))
  const times = Array.from({ length: count + 1 }, (_, i) => duration * i / count)
  const { pieces, frames, ok } = sampleMotion(design, { times })
  if (!ok) throw new Error('motion')
  return { times, tracks: Object.fromEntries(pieces.map((id, i) => [id, track(frames, i)])) }
}

function make({ design, animate }) {
  const model = compile(design)
  if (!model.ok) return { error: 'design', issues: model.issues?.slice(0, 4).map(issue => issue.code) }
  const { materials, bounds, pieces, triangles, joints } = model
  return { materials, bounds, triangles,
    pieces: pieces.map(({ id, mesh, material, transform }) => ({ id, mesh, material, transform })),
    motion: animate && joints.length ? motion(design) : null }
}

let result
try {
  result = request.catalog ? catalog() : make(request)
} catch {
  result = { error: 'design' }
}
writeFileSync(join(folder, 'report.json'), JSON.stringify(result))
