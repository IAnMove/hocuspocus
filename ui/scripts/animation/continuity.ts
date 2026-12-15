/** Two spoken turns can share a single sky view. Match a held camera to a neighbour
 * without deleting either dialogue anchor or following a moving head frame by frame. */
import { type Board, type StoryShot } from '../../src/lib/scene2d/cel/storyboard'
import { animateShot } from './animationCamera'
import { project, safeFrame, type Projection, type SampledShot } from './framingReview'
import type { SceneEvaluator } from '../../src/lib/scene2d/evaluate'

export function sharedView(a: StoryShot | undefined, b: StoryShot | undefined) {
  return a?.angle === 'sky' && b?.angle === 'sky' && a.stage === b.stage && a.view === b.view
}

type Lens = ReturnType<typeof animateShot>
function match(take: SampledShot, lens: Lens, target: Projection) {
  for (const sample of take.frames) {
    for (const p of sample.marks) {
      const area = project(p, target)
      if (area.left < safeFrame.left || area.top < safeFrame.top ||
          area.right > safeFrame.right || area.bottom > safeFrame.bottom) return
    }
  }
  for (const key of lens.keys) {
    key.x = target.x
    key.y = target.y
    key.scale = target.scale
  }
}

function last(lens: Lens) {
  return lens.keys[lens.keys.length - 1]
}

export function planLenses(e: SceneEvaluator, board: Board, takes: SampledShot[]) {
  const lenses = takes.map(take => animateShot(e, board, take))
  const shots = board.shots
  // Lead into a movement from its first pose, then let a hold inherit the end of the preceding move.
  for (let i = shots.length - 2; i >= 0; i--) {
    if (shots[i].motion === 'hold' && sharedView(shots[i], shots[i + 1])) {
      match(takes[i], lenses[i], lenses[i + 1].keys[0])
    }
  }
  return lenses.map((lens, i) => {
    if (!sharedView(shots[i - 1], shots[i])) return { ...lens, linked: false }
    const a = last(lenses[i - 1])
    if (shots[i].motion === 'hold') match(takes[i], lens, a)
    const b = lens.keys[0]
    return { ...lens, linked: a.x === b.x && a.y === b.y && a.scale === b.scale }
  })
}
