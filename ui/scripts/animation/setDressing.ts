/** Bake near-plane travel into ordinary keys and keep the new drawings clear of the cast. */
import type { SceneKeyframe } from '../../src/types'
import type { SceneEvaluator } from '../../src/lib/scene2d/evaluate'
import type { AnimatorLayer, AnimatorScene } from '../../src/lib/scene2d/types'
import { keyed } from './animationCamera'
import { sharedView } from './continuity'
import type { Bounds } from './framingReview'
import { stagePrefix, type Motif, type Scenery, type ShotReview, type StoryShot } from '../../src/lib/scene2d/cel/storyboard'
import { cels } from '../../src/lib/scene2d/cel/studio'

const places = { roof: 'chime', coast: 'reeds', platform: 'wisteria', carriage: 'straps' } as const
// Swept ink bounds at full wind, in fractions of a layer's height from its fixed edge.
const sizes = {
  chime: { x: .23, y: .67, scale: .73 }, wisteria: { x: .4, y: .66, scale: .56 },
  reeds: { x: .56, y: .63, scale: .66 }, straps: { x: .29, y: .5, scale: .58 },
}
export type Staging = { shot: StoryShot; review: ShotReview; bounds: Bounds; keys: SceneKeyframe[] }

function dressing(motif: Motif, scene: AnimatorScene, stage: number) {
  const prop = cels.find(l => l.id === 'cel-' + motif)
  const prefix = stagePrefix(stage)
  const actor = scene.layers.find(l => l.id === prefix + 'A' || l.id === prefix + 'B')?.cel
  if (!prop || prop.cel?.kind !== motif || actor?.kind !== 'actor') throw new Error('Missing cel in stage ' + stage)
  const cel = { ...prop.cel, palette: actor.lighting, wind: motif === 'straps' ? .64 : actor.wind }
  return { ...prop, id: 'director-' + stage + '-' + motif, z: 700, cel }
}

function place(kind: Motif, staging: Staging, aspect: number, left: boolean) {
  const { keys, bounds } = staging
  const bottom = kind === 'reeds', box = sizes[kind]
  const lead = kind === 'wisteria' || bottom ? 5 : 12
  const anchor = left ? lead : 100 - lead
  const midX = (keys[0].x + keys[keys.length - 1].x) / 2
  const poses = keys.map(k => {
    const scale = box.scale * Math.min(1, aspect / 1.24) * (1 + .13 * Math.log(k.scale))
    const x = anchor - (k.x - midX) * k.scale * 1.5
    return { ...k, x, y: bottom ? 100 - scale * 50 : scale * 50, scale }
  })
  const safe = poses.every(p => {
    const w = box.x * p.scale * 100 / aspect + 1.4
    const h = box.y * p.scale * 100 + 1.4
    return p.x + w < bounds.left || p.x - w > bounds.right || (bottom ? bounds.bottom < 100 - h : bounds.top > h)
  })
  if (!safe) return
  staging.review.side = left ? 'left' : 'right'
  staging.review.scenery = kind
  return poses
}

function position(scene: AnimatorScene, e: SceneEvaluator, kind: Motif, staging: Staging, openSky: boolean) {
  const { shot, review, keys } = staging
  const reverse = stagePrefix(shot.stage) + 'cel-shoulder-'
  const time = keys[0].time / scene.duration
  // The shoulder already occupies the near plane. Keep this cut on the listener's silhouette.
  if (openSky) review.omitted = 'sky'
  else if (shot.angle === 'detail') review.omitted = 'detail'
  else if (scene.layers.some(l => l.id.startsWith(reverse) && e.layerState(l, time).opacity > 0)) review.omitted = 'shoulder'
  else {
    const aspect = scene.width / scene.height
    const left = kind === 'chime' || kind === 'wisteria'
    const poses = place(kind, staging, aspect, left) ?? place(kind, staging, aspect, !left)
    if (poses) return poses
    review.omitted = 'faces'
  }
  return [{ ...keys[0], curve: 'hold' as const, opacity: 0 }]
}

export function foreground(scene: AnimatorScene, e: SceneEvaluator, scenery: Scenery, shots: Staging[]) {
  const result: AnimatorLayer[] = []
  if (scenery === 'none') return result
  for (const stage of new Set(shots.map(s => s.shot.stage))) {
    const at = shots.filter(s => s.shot.stage === stage)
    const kind = scenery === 'auto' ? places[at[0].shot.set] : scenery
    const layer = dressing(kind, scene, stage)
    const keys = at.flatMap((s, i) => {
      // Keep an uninterrupted reveal clear across dialogue anchors. Respect explicit set dressing.
      const open = scenery === 'auto' && (sharedView(at[i - 1]?.shot, s.shot) || sharedView(s.shot, at[i + 1]?.shot))
      return position(scene, e, kind, s, open)
    })
    if (!keys.some(k => k.opacity)) continue
    if (keys[0].time > 0) keys.unshift({ ...keys[0], time: 0, opacity: 0, curve: 'hold' })
    const until = at[at.length - 1].shot.endFrame / (scene.fps ?? 24)
    if (until < scene.duration) keys.push({ ...keys[0], time: until, opacity: 0, curve: 'hold' })
    result.push(keyed(layer, keys.map((k, i) => ({ ...k, id: layer.id + '-' + i })), scene.duration))
  }
  return result
}
