/** Recheck the listener after the final camera move. A simultaneous second listener breaks the shot. */
import type { SceneEvaluator } from '../../src/lib/scene2d/evaluate'
import type { AnimatorLayer, AnimatorScene } from '../../src/lib/scene2d/types'
import { stagePrefix, type Board, type StoryShot } from '../../src/lib/scene2d/cel/storyboard'
import { keyed } from './animationCamera'
import type { Staging } from './setDressing'

function alreadyInFrame(scene: AnimatorScene, e: SceneEvaluator, board: Board, shot: StoryShot) {
  const prefix = stagePrefix(shot.stage)
  const other = scene.layers.find(layer => layer.visible && [prefix + 'A', prefix + 'B'].includes(layer.id) &&
    !shot.actors.includes(layer.id))
  if (!other) return false
  for (let frame = shot.startFrame; frame < shot.endFrame; frame++) {
    const pose = e.renderedLayerStates(other, frame / board.frames)[0]
    if (pose.opacity > 0 && Math.abs(50 - pose.x) <= 50 + 10 * pose.scale * scene.height / scene.width) return true
  }
  return false
}

export function frameListener(scene: AnimatorScene, layer: AnimatorLayer, e: SceneEvaluator, board: Board, takes: Staging[]) {
  if (!/^(?:s[2-4]-)?cel-shoulder-\d+$/.test(layer.id)) return layer
  const aspect = scene.width / scene.height
  let changed = false
  const keys = takes.map(({ shot, review, bounds }) => {
    const { x, y, scale, rotation, opacity } = e.layerState(layer, shot.startFrame / board.frames)
    const key = { x, y, scale, rotation, opacity, time: shot.startFrame / board.fps,
      curve: 'hold' as const, id: layer.id + '-shot-' + shot.shot }
    if (!opacity) return key
    if (alreadyInFrame(scene, e, board, shot)) {
      changed = true
      review.shoulder = 'hidden'
      return { ...key, opacity: 0 }
    }
    // A tall crop should show a nape and shoulder, never a miniature full-length listener.
    const left = x < 50
    const size = Math.max(scale, 3.6)
    const reach = 10 * size / aspect
    const margin = Math.min(32, (left ? bounds.left : 100 - bounds.right) - 4)
    const edge = Math.min(left ? x : 100 - x, margin - reach)
    if (size === scale && edge === (left ? x : 100 - x)) return key
    changed = true
    review.shoulder = 'moved'
    return { ...key, x: left ? edge : 100 - edge, y: Math.min(44, y + 6 * (size - scale)), scale: size }
  })
  return changed ? keyed(layer, keys, scene.duration) : layer
}
