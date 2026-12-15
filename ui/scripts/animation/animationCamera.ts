/** Stage one camera for an entire cut. Individual blinks and steps never move the camera. */
import type { SceneKeyframe } from '../../src/types'
import { withSceneKeyframes } from '../../src/lib/sceneTimeline'
import type { SceneEvaluator } from '../../src/lib/scene2d/evaluate'
import type { AnimatorLayer } from '../../src/lib/scene2d/types'
import { clamp, mix, smooth } from '../../src/lib/scene2d/cel/acting'
import { envelope, project, safeFrame, type Bounds, type Projection, type SampledShot } from './framingReview'
import type { Board, StoryShot } from '../../src/lib/scene2d/cel/storyboard'

export function keyed(layer: AnimatorLayer, frames: SceneKeyframe[], duration: number): AnimatorLayer {
  const keys = [...frames, { ...frames[frames.length - 1], id: layer.id + '-last', time: duration }]
  const next = withSceneKeyframes(layer, keys, duration)
  return { ...next, transform: { ...next.transform, ...next.animation.start } }
}

function glide(board: Board, shot: StoryShot) {
  const seconds = (shot.endFrame - shot.startFrame) / board.fps
  const strength = board.style === 'dramatic' ? 1.28 : board.style === 'calm' ? .6 : 1
  // Leave the first and last few frames to the performance on longer shots.
  const pause = Math.min(.13, .24 / seconds)
  const amount = Math.min(1, seconds / 2.8) * strength
  return { amount, progress: (t: number) => smooth(clamp((t - pause) / (1 - 2 * pause))) }
}

function sweep(e: SceneEvaluator, board: Board, shot: StoryShot) {
  const start = shot.startFrame, span = shot.endFrame - start - 1
  const mid = e.cameraState((start + span / 2) / board.frames)
  const travel = shot.motion === 'left' ? -1 : shot.motion === 'right' ? 1 : 0
  const dolly = shot.motion === 'push' || shot.motion === 'pull'
  const { amount, progress } = glide(board, shot)
  const lateral = travel * amount * 3.8
  const change = dolly ? amount * (shot.angle === 'push' ? .24 : .105) : 0
  const min = Math.max(1, mid.scale * (1 - change))
  const max = Math.min(8, Math.max(mid.scale * (1 + change), min * (1 + change * 1.5)))
  const steps = Math.min(span, shot.motion === 'hold' ? 1 : 10)
  const keys = []
  for (let i = 0; i <= steps; i++) {
    const age = Math.round(span * i / Math.max(1, steps))
    const t = progress(age / Math.max(1, span)), frame = start + age
    const scale = Math.max(1 + .021 * Math.abs(lateral), mix(min, max, shot.motion === 'pull' ? 1 - t : t))
    const x = mid.x + lateral * (2 * t - 1) / scale
    const curve = i === steps ? 'hold' as const : 'linear' as const
    keys.push({ id: 'framing-' + frame, time: frame / board.fps, x, y: mid.y, scale, rotation: 0, opacity: 1, curve })
  }
  return keys
}

function fit(frame: Bounds, views: Projection[], safe: Bounds) {
  const projected = envelope(views.map(view => project(frame, view)))
  const width = (safe.right - safe.left - 1) / (projected.right - projected.left)
  const height = (safe.bottom - safe.top - 1) / (projected.bottom - projected.top)
  const k = Math.min(1, width, height)
  for (const p of views) p.scale = Math.max(1, p.scale * k)
  const box = envelope(views.map(view => project(frame, view)))
  const dx = Math.min(0, box.left - safe.left - .3) + Math.max(0, box.right - safe.right + .3)
  const dy = Math.min(0, box.top - safe.top - .3) + Math.max(0, box.bottom - safe.bottom + .3)
  for (const p of views) {
    p.x += dx / p.scale
    p.y += dy / p.scale
  }
  return k < 1 || dx !== 0 || dy !== 0
}

export function animateShot(e: SceneEvaluator, board: Board, take: SampledShot) {
  const keys = sweep(e, board, take.shot)
  const marks = take.frames.flatMap(frame => frame.marks)
  const safe = { ...safeFrame }
  if (take.reverse === 'left') safe.left = 36
  if (take.reverse === 'right') safe.right = 64
  const reframed = !!marks.length && fit(envelope(marks), keys, safe)
  return { keys, reframed }
}
