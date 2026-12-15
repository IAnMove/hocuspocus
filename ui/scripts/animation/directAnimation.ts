/** The bridge calls this once, after all sets have been spliced onto the voice clock. */
import { createSceneEvaluator, type SceneEvaluator } from '../../src/lib/scene2d/evaluate'
import type { AnimatorLayer, AnimatorScene } from '../../src/lib/scene2d/types'
import { keyed } from './animationCamera'
import { planLenses } from './continuity'
import { flag, reviewShot, sampleShot } from './framingReview'
import { frameListener } from './reverseAngles'
import { foreground, type Staging } from './setDressing'
import { type Board, stagePrefix } from '../../src/lib/scene2d/cel/storyboard'

export type FramingRequest = { document: AnimatorScene; board: Board }

function coverage(e: SceneEvaluator, background: AnimatorLayer, board: Board, take: Staging) {
  const { startFrame, endFrame } = take.shot
  let factor = 1
  for (let frame = startFrame; frame < endFrame; frame++) {
    const pose = e.renderedLayerStates(background, frame / board.frames)[0]
    if (pose.opacity <= 0) { flag(take.review, 'background_edge', frame); continue }
    const edge = Math.max(Math.abs(pose.x - 50), Math.abs(pose.y - 50))
    factor = Math.max(factor, (1.004 + edge / 50) / pose.scale)
  }
  if (factor > 1) take.review.backgroundAdjusted = true
  return factor
}

function coverStage(layer: AnimatorLayer, e: SceneEvaluator, board: Board, takes: Staging[]) {
  if (!layer.id.endsWith('art-background') && layer.cel?.kind !== 'sky') return layer
  const local = takes.filter(t => [stagePrefix(t.shot.stage) + 'art-background', stagePrefix(t.shot.stage) + 'cel-sky'].includes(layer.id))
  const extra = Math.max(1, ...local.map(t => coverage(e, layer, board, t)))
  if (extra === 1) return layer
  // A single overscan for the whole painting preserves its drift through each cut.
  const scale = <T extends { scale: number }>(p: T) => ({ ...p, scale: p.scale * extra })
  const anim = layer.animation
  return {
    ...layer, transform: scale(layer.transform),
    animation: { ...anim, start: scale(anim.start), end: scale(anim.end),
      ...(anim.keyframes ? { keyframes: anim.keyframes.map(scale) } : {}) },
  }
}

export function directAnimation({ document: scene, board }: FramingRequest) {
  const original = createSceneEvaluator(scene)
  const camera = original.activeCameraLayer()
  if (!camera || !board.shots.length || board.frames !== Math.round(scene.duration * board.fps)) {
    throw new Error('Invalid camera timeline.')
  }
  const takes = board.shots.map(shot => sampleShot(scene, original, board, shot))
  const lenses = planLenses(original, board, takes)
  const edited = keyed(camera, lenses.flatMap(l => l.keys), scene.duration)
  const layers = scene.layers.map(layer => layer === camera ? edited : layer)
  const e = createSceneEvaluator({ ...scene, layers })
  const shots = takes.map((take, i) => ({
    ...reviewShot(e, board, take, lenses[i].reframed), shot: take.shot, keys: lenses[i].keys,
  }))
  lenses.forEach((lens, i) => { if (lens.linked) shots[i].review.linked = true })
  const plates = layers.map(layer => coverStage(frameListener(scene, layer, e, board, shots), e, board, shots))
  const document = { ...scene, layers: [...plates, ...foreground(scene, e, board.scenery, shots)] }
  return { document, warnings: [], reviews: shots.map(s => s.review) }
}
