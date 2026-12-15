/** Geometrical checks only. The original drawing and its articulation supply all landmarks. */
import type { SceneEvaluator } from '../../src/lib/scene2d/evaluate'
import type { AnimatorLayer, AnimatorScene } from '../../src/lib/scene2d/types'
import { actorFrame } from '../../src/lib/scene2d/cel/acting'
import { headMarks } from '../../src/lib/scene2d/cel/landmarks'
import { stagePrefix, type Board, type ShotIssue, type ShotReview, type StoryShot } from '../../src/lib/scene2d/cel/storyboard'

export type Bounds = { left: number; right: number; top: number; bottom: number }
export type Sample = { frame: number; marks: Bounds[]; entering: Bounds[]; backs: number; hidden: boolean }
export type SampledShot = { shot: StoryShot; frames: Sample[]; reverse?: 'left' | 'right' }
export type Projection = { x: number; y: number; scale: number }
export const safeFrame = { left: 6, right: 94, top: 7, bottom: 87 }

export function envelope(points: Bounds[]) {
  const edges = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity }
  for (const p of points) {
    edges.left = Math.min(edges.left, p.left)
    edges.right = Math.max(edges.right, p.right)
    edges.top = Math.min(edges.top, p.top)
    edges.bottom = Math.max(edges.bottom, p.bottom)
  }
  return edges
}
export function project(p: Bounds, camera: Projection) {
  return {
    left: 50 + (p.left - camera.x) * camera.scale, right: 50 + (p.right - camera.x) * camera.scale,
    top: 50 + (p.top - camera.y) * camera.scale, bottom: 50 + (p.bottom - camera.y) * camera.scale,
  }
}
function outside(p: Bounds) {
  return p.left < safeFrame.left - .001 || p.right > safeFrame.right + .001 ||
    p.top < safeFrame.top - .001 || p.bottom > safeFrame.bottom + .001
}

function sample(scene: AnimatorScene, e: SceneEvaluator, board: Board, actors: AnimatorLayer[], frame: number) {
  const seconds = frame / board.fps
  const marks: Bounds[] = [], entering: Bounds[] = []
  let backs = 0, hidden = false
  for (const layer of actors) {
    const cel = layer.cel
    if (cel?.kind !== 'actor') continue
    const state = e.layerState(layer, frame / board.frames)
    if (!layer.visible || state.opacity <= 0) { hidden = true; continue }
    const f = actorFrame(cel, layer, seconds, board.fps, scene.audioTracks)
    const points = headMarks(f, state, scene.width / scene.height)
    // Keep scenery off an entering face without chasing it off screen with the camera.
    if (cel.anchorTime && seconds < cel.anchorTime) entering.push(...points)
    else {
      if (f.beat.view === 'back') backs++
      marks.push(...points)
    }
  }
  return { frame, marks, entering, backs, hidden }
}

export function sampleShot(scene: AnimatorScene, e: SceneEvaluator, board: Board, shot: StoryShot): SampledShot {
  const prefix = stagePrefix(shot.stage)
  const ids = shot.actors.length ? shot.actors : [prefix + 'A', prefix + 'B']
  const actors = shot.angle === 'detail' ? [] : scene.layers.filter(layer => ids.includes(layer.id))
  const frames = []
  for (let frame = shot.startFrame; frame < shot.endFrame; frame++) {
    frames.push(sample(scene, e, board, actors, frame))
  }
  const reverse = scene.layers.find(layer => layer.id.startsWith(prefix + 'cel-shoulder-') && layer.visible &&
    e.layerState(layer, shot.startFrame / board.frames).opacity > 0)
  return { shot, frames, reverse: reverse && (reverse.transform.x < 50 ? 'left' : 'right') }
}

/** Merge consecutive violations into intervals, preserving single-frame errors at cuts. */
export function flag(review: ShotReview, code: ShotIssue['code'], frame: number) {
  const previous = review.issues.find(i => i.code === code && i.endFrame === frame)
  if (previous) previous.endFrame++
  else review.issues.push({ code, frame, endFrame: frame + 1 })
}
export function reviewShot(e: SceneEvaluator, board: Board, take: SampledShot, reframed: boolean) {
  const review: ShotReview = { checkedFrames: take.frames.length, faceFrames: 0, backFrames: 0,
    landmarks: 0, reframed, issues: [] }
  const screen: Bounds[] = []
  for (const { frame, marks, entering, hidden, backs } of take.frames) {
    if (hidden && take.shot.actors.length) flag(review, 'target_hidden', frame)
    if (!marks.length && !entering.length) continue
    const pose = e.cameraState(frame / board.frames)
    for (const mark of entering) {
      const area = project(mark, pose)
      if (area.left < 100 && area.right > 0 && area.top < 100 && area.bottom > 0) screen.push(area)
    }
    if (!marks.length) continue
    const box = project(envelope(marks), pose)
    if (outside(box)) flag(review, 'face_margin', frame)
    screen.push(box)
    if (backs) review.backFrames++
    if (marks.length > backs) review.faceFrames++
    review.landmarks += marks.length - backs
  }
  return { review, bounds: envelope(screen) }
}
