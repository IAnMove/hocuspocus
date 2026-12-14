import catalog from '../../../../../app/shared/scene_cels.json' with { type: 'json' }
import { normalizeScene2D, normalizeScene2DLayers, normalizeZ } from '../normalize'
import type { AnimatorLayer, AnimatorScene } from '../types'
import { planCamera } from './shots'
import { actingAt, neutralBeat } from './acting'
import { seatMarks } from './carriage'
import type { Actor, Beat, Cel, Voice } from './contract'
import { sceneTimeToLayerTime } from '../../sceneTimeline'

type Entry = { id: string; name: string; layer?: AnimatorLayer; document?: AnimatorScene }
const templates = catalog.entries as unknown as Entry[]
export const cels = templates.flatMap(entry => entry.layer ? [entry.layer] : [])
const sample = templates.find(entry => entry.id === 'cel-platform')!.document!

export function stagePainting(layer: AnimatorLayer) {
  return layer.visible && layer.type === 'image' && !layer.sequence &&
    /^\/api\/v1\/file\/[^/?#\\]+\.(?:png|webp|jpe?g)\?workspace=[A-Za-z0-9_-]+$/i.test(layer.source)
}

export function canPaintShot(scene: AnimatorScene) {
  return scene.layers.every(l => !l.visible || ['cel', 'effect', 'camera'].includes(l.type) || stagePainting(l))
}
function fixedLayer(layer: AnimatorLayer, x: number, y: number, scale: number) {
  const pos = { x, y, scale }
  return { ...layer, transform: { ...layer.transform, ...pos }, animation: { ...layer.animation, start: pos, end: pos } }
}
export function composeFor(layer: AnimatorLayer, aspect: number) {
  if (layer.cel?.kind === 'actor' && layer.cel.seated) {
    const { scale, offset } = seatMarks(aspect)
    const right = layer.cel.facing === 'left'
    const size = scale * (right ? .947 : .93)
    return fixedLayer(layer, 50 + (right ? 100 : -100) * offset, 94 - size * 46.5, size)
  }
  if (aspect >= 1.4) return layer
  if (layer.cel?.kind === 'actor') {
    const right = layer.cel.facing === 'left'
    const size = Math.min(1, aspect / .86) * (right ? .926 : .91)
    return fixedLayer(layer, right ? 72 : 28, 94 - size * 46.5, size)
  }
  if (layer.cel?.kind === 'platform') return fixedLayer(layer, 50, 50, 1)
  return layer
}
/** The eight-second rehearsal is also returned verbatim by scenes.catalog in landscape. */
export function celStarter(width: number, height: number) {
  const scene = structuredClone(sample)
  scene.width = width
  scene.height = height
  const aspect = width / height
  if (aspect < 1.4) {
    scene.layers = scene.layers.filter(l => l.type !== 'camera').map(l => composeFor(l, aspect))
    scene.layers.push(planCamera(scene, [
      { start: 0, move: 'wide' }, { start: 1.5, move: 'push', target: 'cel-pilot' },
      { start: 4, move: 'close', target: 'cel-courier' }, { start: 6.25, move: 'wide' },
    ], 'cel-camera', 'Camera'))
  }
  return normalizeScene2D(scene)
}
const backdrop = ['sky', 'comet', 'harbor', 'aurora', 'lighthouse', 'pier', 'train', 'platform', 'roof', 'terrace', 'carriage']
function rank(cel?: Cel) {
  if (!cel || cel.kind === 'actor') return backdrop.length
  const depth = backdrop.indexOf(cel.kind)
  return depth < 0 ? backdrop.length + 1 : depth
}
export function insertCel(scene: AnimatorScene, preset: AnimatorLayer, id: string, name: string) {
  if (scene.layers.length >= 500 || scene.layers.some(layer => layer.id === id)) return scene
  const layer = composeFor(structuredClone(preset), scene.width / scene.height)
  layer.name = name
  layer.id = id
  layer.animation.duration = scene.duration
  // Put new scenery behind existing actors without changing the order of the existing layers.
  const sorted = normalizeZ(scene.layers)
  const index = sorted.findIndex(l => l.type !== 'camera' && rank(l.cel) > rank(layer.cel))
  const at = index < 0 ? sorted.length : index
  const [fresh] = normalizeScene2DLayers({ ...scene, layers: [layer] }).layers
  const layers = normalizeZ([...sorted, { ...fresh, z: at * 10 - 1 }])
  return { ...scene, layers }
}
export function localFrame(layer: AnimatorLayer, seconds: number, fps: number) {
  const t = sceneTimeToLayerTime(layer, seconds)
  // Marker buttons seek to exact source times, including beats between export frames.
  const marker = layer.cel?.kind === 'actor' && layer.cel.beats?.find(b => Math.abs(b.time - t) < 1e-6)
  if (marker) return marker.time
  return Math.min(layer.animation.duration, Math.round(t * fps) / fps)
}
export function writeBeat(actor: Actor, time: number, update: Partial<Beat>): Actor {
  const existing = (actor.beats ?? []).find(b => Math.abs(b.time - time) < 1e-6)
  const base = existing ?? { ...neutralBeat, ...actingAt(actor, time).next, transition: .32 }
  const beat = { ...base, ...update, time }
  const beats = [...(actor.beats ?? []).filter(b => b !== existing), beat].sort((a, b) => a.time - b.time)
  return beats.length > 512 ? actor : { ...actor, beats }
}
export function setCel(scene: AnimatorScene, id: string, cel: Cel): AnimatorScene {
  const target = scene.layers.find(layer => layer.id === id)
  if (target?.type !== 'cel' || target.locked) return scene
  return { ...scene, layers: scene.layers.map(layer => layer === target ? { ...layer, cel } : layer) }
}

/** Audio analysis can finish after a take has been removed. Keep unrelated acting edits and new takes. */
export function bindVoice(scene: AnimatorScene, id: string, trackId: string, line?: Voice): AnimatorScene {
  const actor = scene.layers.find(layer => layer.id === id)?.cel
  if (actor?.kind !== 'actor') return scene
  const matches = (v: Voice) => scene.audioTracks?.some(t => t.id === v.trackId && t.filename === v.filename)
  if (line && (line.trackId !== trackId || !matches(line))) return scene
  const speech = (actor.speech ?? []).filter(v => v.trackId !== trackId && matches(v))
  if (line) speech.push(line)
  if (speech.length > 64) return scene
  const updated = setCel(scene, id, { ...actor, speech })
  if (!line || updated === scene || !scene.audioTracks?.some(t => t.id === trackId && t.kind === 'audio')) return updated
  return { ...updated, audioTracks: scene.audioTracks.map(t => t.id === trackId ? { ...t, kind: 'speech' } : t) }
}
