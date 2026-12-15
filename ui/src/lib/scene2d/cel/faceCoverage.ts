/** Inspect actual foreground ink above eyes and lips, using the same clock, anchors and brush as export. */
import { createSceneEvaluator, type SceneEvaluator } from '../evaluate'
import type { AnimatorLayer, AnimatorScene, LayerState } from '../types'
import { actorFrame } from './acting'
import { headMarks } from './landmarks'
import { paintCel } from './paint'
import { stagePrefix, type StoryShot } from './storyboard'

type Area = ReturnType<typeof headMarks>[number]
export type Covered = { actor: string; frame: number; endFrame: number; peakPercent: number }
export type FaceCheck = { checkedFrames: number; landmarks: number; issues: Covered[] }
type Ink = { layer: AnimatorLayer; pose: LayerState }
type Brush = CanvasRenderingContext2D
const kinds = new Set(['wisteria', 'chime', 'straps', 'reeds'])

export function coveredFraction(ctx: Brush, mark: Area) {
  const { width, height } = ctx.canvas
  const x = Math.max(0, Math.floor(width * mark.left / 100)), y = Math.max(0, Math.floor(height * mark.top / 100))
  const w = Math.min(width, Math.ceil(width * mark.right / 100)) - x
  const h = Math.min(height, Math.ceil(height * mark.bottom / 100)) - y
  if (w <= 0 || h <= 0) return 0
  const pixels = ctx.getImageData(x, y, w, h).data
  let sum = 0
  for (let i = 3; i < pixels.length; i += 4) sum += pixels[i]
  return sum / (w * h * 255)
}

export function recordCover(result: FaceCheck, actor: string, frame: number, fraction: number) {
  if (fraction <= .2) return
  const last = result.issues.find(i => i.actor === actor && i.endFrame === frame)
  const peakPercent = Math.round(fraction * 100)
  if (last) {
    last.endFrame++
    last.peakPercent = Math.max(last.peakPercent, peakPercent)
  } else result.issues.push({ actor, frame, endFrame: frame + 1, peakPercent })
}

function draw(ctx: Brush, scene: AnimatorScene, { layer, pose }: Ink, time: number) {
  const { width, height } = ctx.canvas
  ctx.save()
  ctx.translate(width * pose.x / 100, height * pose.y / 100)
  ctx.rotate(pose.rotation * Math.PI / 180)
  ctx.globalAlpha = pose.opacity
  paintCel(ctx, scene, layer, time, width * pose.scale, height * pose.scale)
  ctx.restore()
}

function visible(e: SceneEvaluator, layers: AnimatorLayer[], t: number) {
  return layers.map(layer => ({ layer, pose: e.renderedLayerStates(layer, t)[0] })).filter(d => d.pose.opacity > 0)
}

function face(scene: AnimatorScene, { layer, pose }: Ink, time: number) {
  if (layer.cel?.kind !== 'actor') return []
  const f = actorFrame(layer.cel, layer, time, scene.fps ?? 24, scene.audioTracks)
  if (f.beat.view === 'back') return []
  return headMarks(f, pose, scene.width / scene.height).filter(p =>
    p.left < 100 && p.right > 0 && p.top < 100 && p.bottom > 0)
}

function brush(scene: AnimatorScene) {
  const canvas = document.createElement('canvas')
  canvas.height = scene.width < scene.height ? 576 : 324
  canvas.width = Math.round(canvas.height * scene.width / scene.height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas 2D not available')
  return ctx
}

/** The caller chooses how many frames to evaluate per turn so Studio can cancel a long check. */
export function coverageReader(scene: AnimatorScene) {
  const e = createSceneEvaluator(scene)
  const ctx = brush(scene)
  const canvas = ctx.canvas
  const near = scene.layers.filter(l => l.visible && l.cel && (kinds.has(l.cel.kind) || l.id.includes('cel-shoulder-')))
  const actors = scene.layers.filter(l => l.visible && l.cel?.kind === 'actor')
  return (shot: StoryShot) => {
    const prefix = stagePrefix(shot.stage)
    const cast = actors.filter(l => l.id === prefix + 'A' || l.id === prefix + 'B')
    const result: FaceCheck = { checkedFrames: 0, landmarks: 0, issues: [] }
    function check(frame: number) {
      result.checkedFrames++
      if (shot.angle === 'detail') return
      const time = frame / (scene.fps ?? 24)
      const t = time / scene.duration
      const ink = visible(e, near, t)
      for (const actor of visible(e, cast, t)) {
        const marks = face(scene, actor, time)
        result.landmarks += marks.length
        if (!marks.length || !ink.length) continue
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        for (const item of ink) if (item.pose.z > actor.pose.z) draw(ctx, scene, item, time)
        const max = Math.max(...marks.map(m => coveredFraction(ctx, m)))
        recordCover(result, actor.layer.id, frame, max)
      }
    }
    return { result, check }
  }
}
