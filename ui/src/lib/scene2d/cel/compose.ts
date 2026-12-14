/** The compact shot list is expanded once. A saved scene needs no interpreter or per-frame model calls. */
import { parseMouthCues } from '../../../features/scene3d/speech/track'
import i18n from '../../../i18n'
import { parseCel, type Cel, type Voice } from './contract'
import { cels, composeFor } from './studio'
import { planCamera, type Shot } from './shots'
import type { AnimatorLayer, AnimatorScene } from '../types'

type Drawing = {
  preset: string; id?: string; name?: string; x?: number; y?: number; scale?: number; parallax?: number
  showFrom?: number; hideAt?: number; cel?: Partial<Cel>
}
type Line = {
  id?: string; filename: string; actor: string; text?: string; startTime: number; volume?: number
  driver?: Voice['driver']; cues: unknown[]
}
export type Direction = {
  name?: string; width?: number; height?: number; duration?: number; fps?: 24 | 30 | 60
  layers: Drawing[]; shots?: Shot[]; lines?: Line[]
}

function exposure(layer: AnimatorLayer, spec: Drawing, duration: number) {
  const { showFrom = 0, hideAt = duration } = spec
  if (!(0 <= showFrom && showFrom < hideAt && hideAt <= duration)) throw new Error('Invalid visibility span for ' + layer.id)
  if (showFrom === 0 && hideAt === duration) return
  const times = [...new Set([0, showFrom, hideAt, duration])]
  layer.animation.keyframes = times.map((time, index) => ({
    ...layer.transform, id: layer.id + '-frame-' + index, time, rotation: 0,
    opacity: Number(time >= showFrom && (time < hideAt || hideAt === duration)), curve: 'hold' as const,
  }))
  const keys = layer.animation.keyframes
  layer.transform.opacity = layer.animation.start.opacity = keys[0].opacity
  layer.animation.end.opacity = keys[keys.length - 1].opacity
}
function drawingFor(spec: Drawing, aspect: number) {
  const preset = cels.find(l => l.id === spec.preset)
  if (!preset?.cel) throw new Error('Unknown cel preset.')
  const layer = composeFor(structuredClone(preset), aspect)
  layer.name = spec.name ?? preset.name
  layer.id = spec.id ?? preset.id
  if (spec.parallax !== undefined) layer.parallax = spec.parallax
  if (spec.cel?.kind && spec.cel.kind !== preset.cel.kind) throw new Error('Cannot replace a preset kind.')
  layer.cel = parseCel({ ...layer.cel, ...spec.cel })
  if (layer.cel.kind !== 'actor' && spec.showFrom && !('shift' in (spec.cel ?? {}))) layer.cel.shift = -spec.showFrom
  return layer
}
function draw(scene: AnimatorScene, spec: Drawing) {
  const layer = drawingFor(spec, scene.width / scene.height)
  layer.z = scene.layers.length * 10
  const { x = layer.transform.x, y = layer.transform.y, scale = layer.transform.scale } = spec
  layer.transform = { ...layer.transform, x, y, scale }
  layer.animation = { start: { x, y, scale }, end: { x, y, scale }, duration: scene.duration, curve: 'linear' }
  exposure(layer, spec, scene.duration)
  if (scene.layers.some(l => l.id === layer.id) || layer.id === 'cel-camera') throw new Error('Duplicate or reserved layer id ' + layer.id)
  scene.layers.push(layer)
}

function speak(scene: AnimatorScene, line: Line, index: number) {
  const actor = scene.layers.find(layer => layer.id === line.actor)?.cel
  const tracks = scene.audioTracks ??= []
  const id = line.id ?? 'speech-' + (index + 1)
  if (actor?.kind !== 'actor') throw new Error('Unknown dialogue actor ' + line.actor)
  if (line.startTime >= scene.duration) throw new Error('Dialogue starts after the scene.')
  if (tracks.some(t => t.id === id)) throw new Error('Duplicate audio id ' + id)
  const cues = parseMouthCues(line.cues)
  const voice: Voice = { trackId: id, filename: line.filename, driver: line.driver ?? 'manual', cues }
  actor.speech = [...(actor.speech ?? []), voice]
  tracks.push({ id, name: line.text || line.filename, kind: 'speech', filename: line.filename,
    startTime: line.startTime, volume: line.volume ?? 1, prompt: line.text })
}

/** Input bounds and allowed keys are checked by cel_composition.validated_input before the Node process starts. */
export function composeCels(input: Direction) {
  const scene: AnimatorScene = {
    version: 1, name: input.name ?? i18n.t('scene3d:cel.studio'), width: input.width ?? 1280, height: input.height ?? 720,
    duration: input.duration ?? 8, fps: input.fps ?? 24, generationPolicy: 'provided_only', layers: [],
  }
  input.layers.forEach(layer => draw(scene, layer))
  input.lines?.forEach((line, i) => speak(scene, line, i))
  const shots: Shot[] = input.shots ?? [{ start: 0, move: 'wide' }]
  scene.layers.push(planCamera(scene, shots, 'cel-camera', i18n.t('scene3d:cel.camera')))
  return scene
}
