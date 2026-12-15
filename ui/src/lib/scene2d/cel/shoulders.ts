/** Cut-specific foreground drawings use standard layers with hold keys. They can be removed,
 * retimed or repainted independently. Never duplicate a recording or its lip-sync bindings. */
import { createSceneEvaluator, type SceneEvaluator } from '../evaluate'
import type { AnimatorLayer, AnimatorScene } from '../types'
import type { Actor } from './contract'
import type { Shot } from './shots'
import { costume } from './face'
import { tint } from './ink'

type Interval = { start: number; end: number }
type Reverse = { actor: AnimatorLayer; left: boolean; intervals: Interval[] }

function angle(scene: AnimatorScene, e: SceneEvaluator, shot: Shot, range: Interval) {
  if (!shot.partner || !['close', 'medium', 'push', 'pull'].includes(shot.move)) return
  const actor = scene.layers.find(l => l.id === shot.partner && l.visible && l.cel?.kind === 'actor')
  if (!actor || actor.id === shot.target) return
  const times = [range.start, (range.start + range.end) / 2, range.end - 1 / (scene.fps ?? 30)]
  const boxes = times.map(t => e.renderedLayerStates(actor, t / scene.duration)[0])
  // A listener already in the frame must not appear twice.
  const outside = boxes.every(b => b.opacity && Math.abs(50 - b.x) > 50 + 10 * b.scale * scene.height / scene.width)
  if (outside) return { actor, left: boxes[0].x < 50 }
}

function reverseDrawing(actor: Actor, left: boolean): Actor {
  const a = costume(actor)
  const shade = (color: string) => tint(color, '#10102b', .36)
  return {
    ...actor, seated: false, facing: left ? 'right' : 'left', skin: shade(a.skin), jacket: shade(a.jacket),
    accent: shade(a.accent), hairColor: shade(a.hair), wind: .18, inPlace: true,
    beats: [{ time: 0, view: 'back', action: 'rest', lookX: left ? .54 : -.54 }],
    speech: undefined, cues: undefined,
  }
}

function foreground(scene: AnimatorScene, reverse: Reverse, id: string, label: string): AnimatorLayer {
  const { actor, left, intervals } = reverse
  const scale = Math.min(4.7, 2.67 * scene.width / scene.height)
  // Anchor the listener at eye height. The layer centre is below the picture in this close-up.
  const pose = { x: left ? 5 : 95, y: 33, scale, rotation: 0 }
  const times = [0, ...intervals.flatMap(s => [s.start, s.end]), scene.duration]
  const keyframes = [...new Set(times)].sort((a, b) => a - b).map((time, index) => ({
    ...pose, time, id: id + '-' + index, curve: 'hold' as const,
    opacity: Number(intervals.some(s => s.start <= time && time < s.end)),
  }))
  const start = { ...pose, opacity: keyframes[0].opacity }, end = { ...pose, opacity: 0 }
  return {
    type: 'cel', id, name: label + ' · ' + actor.name, z: scene.layers.length * 10, visible: true, source: '',
    parallax: 0, parallaxZoom: true, focus: { x: 50, y: 18.2 }, cel: reverseDrawing(actor.cel as Actor, left), transform: start,
    animation: { start, end, duration: scene.duration, keyframes, curve: 'hold' },
  }
}

export function addShoulders(scene: AnimatorScene, shots: Shot[], label: string) {
  const e = createSceneEvaluator(scene), fps = scene.fps ?? 30
  const cuts = [...shots].sort((a, b) => a.start - b.start)
  const groups = new Map<string, Reverse>()
  const snap = (t: number) => Math.round(t * fps) / fps
  cuts.forEach((shot, i) => {
    const range = { start: snap(shot.start), end: cuts[i + 1] ? snap(cuts[i + 1].start) : scene.duration }
    const match = angle(scene, e, shot, range)
    if (!match) return
    const key = String(match.left) + ':' + match.actor.id
    if (!groups.has(key)) groups.set(key, { ...match, intervals: [] })
    groups.get(key)!.intervals.push(range)
  })
  let index = 0
  for (const group of groups.values()) {
    let id: string
    do { id = 'cel-shoulder-' + (++index) } while (scene.layers.some(l => l.id === id))
    scene.layers.push(foreground(scene, group, id, label))
  }
}
