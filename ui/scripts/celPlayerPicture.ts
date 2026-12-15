import type { Plate } from '../src/lib/scene2d/cel/contract'
import { actorFrame } from '../src/lib/scene2d/cel/acting'
import { lastPicture } from '../src/lib/scene2d/cel/shots'
import { createSceneEvaluator } from '../src/lib/scene2d/evaluate'
import { normalizeScene2D } from '../src/lib/scene2d/normalize'
import { paintScene2D, paintSceneFrame } from '../src/lib/scene2d/paint'
import type { AnimatorLayer, AnimatorScene } from '../src/lib/scene2d/types'
import { getSceneKeyframes, layerTimeToSceneTime } from '../src/lib/sceneTimeline'
import { heldFrameTime, holdBlock, motionStepOf, shiftHeldFrame, stopMotionOffset } from '../src/features/stopMotion'

export const groups = {
  camera: ['Cámara', 'Camera'], cast: ['Personajes', 'Cast'], set: ['Decorado', 'Set'],
  fx: ['Efectos', 'Effects'], titles: ['Textos', 'Titles'],
} as const
export type Group = keyof typeof groups
export type Clip = { scene: AnimatorScene; audio: string; art?: Record<string, string> }
declare const WITH_SCREEN_FX: boolean
const paint = WITH_SCREEN_FX ? paintScene2D : paintSceneFrame

// Exhaustive so new animation effects never silently disappear into the set.
const plateGroup: Record<Plate['kind'], 'set' | 'fx'> = {
  chime: 'set', wisteria: 'set', reeds: 'set', straps: 'set',
  sky: 'set', harbor: 'set', pier: 'set', platform: 'set', train: 'set', carriage: 'set',
  terrace: 'set', roof: 'set', lighthouse: 'set', radio: 'set',
  aurora: 'fx', comet: 'fx', fireflies: 'fx', whale: 'fx', shadow: 'fx', echo: 'fx', brush: 'fx',
  speed: 'fx', rays: 'fx', signal: 'fx', light: 'fx', petals: 'fx', rain: 'fx', snow: 'fx',
}

function group(layer: AnimatorLayer): Group {
  if (layer.type === 'camera') return 'camera'
  if (layer.cel?.kind === 'actor') return 'cast'
  if (layer.type === 'effect') return 'fx'
  return layer.cel ? plateGroup[layer.cel.kind] : 'set'
}

function cuts(scene: AnimatorScene, fps: number, last: number) {
  const starts = new Set([0])
  const lens = createSceneEvaluator(scene).activeCameraLayer()
  if (lens) {
    const keys = getSceneKeyframes(lens)
    keys.forEach((key, i) => {
      if (keys[i - 1]?.curve !== 'hold') return
      const frame = Math.round(layerTimeToSceneTime(lens, key.time) * fps)
      if (frame > 0 && frame <= last) starts.add(frame)
    })
  }
  return [...starts]
}

function dialogue(scene: AnimatorScene) {
  return scene.layers.flatMap(layer => {
    if (layer.cel?.kind !== 'actor') return []
    return (layer.cel.speech ?? []).flatMap(voice => {
      const track = scene.audioTracks?.find(t => t.id === voice.trackId && t.filename === voice.filename)
      const span = voice.cues.at(-1)?.end
      if (!track?.prompt || !span || track.volume <= 0) return []
      return [{ start: track.startTime, end: track.startTime + span, text: layer.name + ' · ' + track.prompt }]
    })
  })
}

function isolate(original: AnimatorScene, hidden: Set<Group>) {
  const scene = { ...original, layers: original.layers.map(l => hidden.has(group(l)) ? { ...l, visible: false } : l) }
  if (hidden.has('fx')) { scene.sfx = []; delete scene.finish }
  if (hidden.has('titles')) { scene.texts = []; delete scene.lyrics }
  return scene
}

export function picture(canvas: HTMLCanvasElement, clip: Clip, hidden: Set<Group>, maxEdge: number,
  images?: Map<string, HTMLImageElement>) {
  const original = normalizeScene2D(clip.scene)
  const { width, height } = original
  const factor = Math.min(1, maxEdge / Math.max(width, height))
  canvas.width = Math.round(width * factor)
  canvas.height = Math.round(height * factor)
  const { duration } = clip.scene
  const fps = original.fps ?? 30
  const last = Math.max(0, lastPicture(fps * duration))
  const starts = cuts(original, fps, last)
  const lines = dialogue(original)
  const scene = isolate({ ...original, width: canvas.width, height: canvas.height }, hidden)
  const evaluator = createSceneEvaluator(scene)
  const step = motionStepOf(scene.motionStep)
  const seconds = (frame: number) => heldFrameTime(frame / fps, fps, step)

  function draw(frame: number) {
    const t = seconds(frame)
    paint(canvas, scene, t / scene.duration, evaluator, layer => images?.get(layer.source) ?? null)
    const context = canvas.getContext('2d')
    if (context && step && scene.stopMotionJitter) {
      shiftHeldFrame(context, canvas.width, canvas.height, stopMotionOffset(holdBlock(t, fps, step), scene.stopMotionJitter))
    }
  }

  function performanceAt(frame: number) {
    const t = seconds(frame)
    const zoom = evaluator.cameraState(t / scene.duration).scale
    const cast = scene.layers.flatMap(layer => {
      const actor = layer.cel
      if (actor?.kind !== 'actor' || !layer.visible || evaluator.layerState(layer, t / scene.duration).opacity <= .01) return []
      const { beat, mouth } = actorFrame(actor, layer, t, fps, scene.audioTracks)
      return [{ name: layer.name, beat, mouth }]
    })
    return { zoom, cast }
  }

  function caption(frame: number) {
    const time = frame / fps
    return lines.filter(line => line.start <= time && time < line.end).map(line => line.text).join('\n')
  }

  return { name: original.name, fps, duration, last, starts, hasCaptions: !!lines.length, draw, performanceAt, caption }
}
