import assert from 'node:assert/strict'
import test from 'node:test'
import { composeCels } from '../src/lib/scene2d/cel/compose.ts'
import { directAnimation } from '../scripts/animation/directAnimation.ts'
import { createSceneEvaluator } from '../src/lib/scene2d/evaluate.ts'
import { readBoard, editMotion, forRetake } from '../src/features/scene2d/cel/cameraNotes.ts'
import { parseSceneFile, serializeSceneFile } from '../src/lib/sceneFile.ts'
import { flag } from '../scripts/animation/framingReview.ts'
import { cels } from '../src/lib/scene2d/cel/studio.ts'
import { parseCel } from '../src/lib/scene2d/cel/contract.ts'
import type { Board, Motif, ShotReview, StoryShot } from '../src/lib/scene2d/cel/storyboard.ts'
import type { AnimeDraft } from '../src/features/scene2d/cel/animeDirector.ts'

const shot: StoryShot = { startFrame: 0, endFrame: 48, angle: 'wide', actors: ['A'], lines: [1], line: 1,
  view: 'front', motion: 'left', reason: 'note', stage: 1, set: 'roof', shot: 1 }
const board: Board = { fps: 24, frames: 48, shots: [shot], scenery: 'auto', style: 'auto', revision: 'd'.repeat(64), crossingLines: [] }

function stage(x: number, view: 'front' | 'profile' | 'back' = 'front') {
  return composeCels({ duration: 2, width: 1280, height: 720, fps: 24, layers: [
    { preset: 'cel-sky', scale: .88 }, { preset: 'cel-pilot', id: 'A', x, y: 58, cel: { inPlace: true, beats: [{ time: 0, view }] } },
  ] })
}

test('reframing protects moving facial landmarks and covers the painting at every rendered frame', () => {
  const input = stage(.1)
  const before = structuredClone(input)
  const result = directAnimation({ document: input, board })
  const review = result.reviews[0]
  assert.deepEqual(input, before)
  assert.deepEqual(review.issues, [])
  assert.equal(review.landmarks, 3 * 48)
  assert.ok(review.reframed && review.backgroundAdjusted)
  assert.equal(review.side, 'right')
  const saved = parseSceneFile(serializeSceneFile(result.document))
  const e = createSceneEvaluator(saved)
  const prop = saved.layers.find(l => l.cel?.kind === 'chime')!
  assert.ok(prop)
  for (let frame = 0; frame < 48; frame++) {
    const { x, y, scale } = e.renderedLayerStates(saved.layers[0], frame / 48)[0]
    assert.ok(Math.max(Math.abs(x - 50), Math.abs(y - 50)) <= (scale - 1) * 50)
  }
  assert.ok(e.cameraState(0).x > e.cameraState(47 / 48).x)
  assert.ok(e.layerState(prop, 0).x < e.layerState(prop, 47 / 48).x)
})

test('the review counts a profile once and never infers a mouth through the back of a head', () => {
  const side = directAnimation({ document: stage(50, 'profile'), board })
  const back = directAnimation({ document: stage(50, 'back'), board })
  assert.equal(side.reviews[0].landmarks, 2 * 48)
  assert.equal(back.reviews[0].backFrames, 48)
  assert.equal(back.reviews[0].landmarks, 0)
  assert.equal(back.reviews[0].faceFrames, 0)
  assert.equal(back.reviews[0].reframed, false)
})

test('catalogue drawings survive save, seek and a hard cut. Inserts never carry foreground art', () => {
  for (const kind of ['chime', 'straps', 'reeds', 'wisteria'] as Motif[]) {
    const preset = cels.find(l => l.id === 'cel-' + kind)!
    assert.equal(parseCel(preset.cel)?.kind, kind)
    const shots = [{ ...shot, endFrame: 19 }, { ...shot, shot: 2, startFrame: 19, angle: 'detail', motion: 'hold' as const }]
    const { document, reviews } = directAnimation({ document: stage(50), board: { ...board, shots, scenery: kind } })
    const e = createSceneEvaluator(document)
    const prop = document.layers.find(l => l.cel?.kind === kind)!
    assert.equal(reviews[0].scenery, kind)
    assert.equal(reviews[1].omitted, 'detail')
    assert.equal(e.layerState(prop, 19 / 48).opacity, 0)
    assert.equal(e.layerState(prop, 18 / 48).opacity, 1)
    assert.equal(e.layerState(prop, 40 / 48).opacity, 0)
    assert.equal(e.cameraState(19 / 48).x, e.cameraState(46 / 48).x)
  }
})

test('merge contiguous warnings, including isolated single frames and concurrent causes', () => {
  const r: ShotReview = { issues: [], checkedFrames: 16, reframed: false, landmarks: 0, faceFrames: 0, backFrames: 0 }
  for (let frame = 3; frame < 11; frame++) {
    flag(r, 'face_margin', frame)
    if (frame === 5 || frame === 9) flag(r, 'target_hidden', frame)
  }
  assert.deepEqual(r.issues, [
    { code: 'face_margin', frame: 3, endFrame: 11 },
    { code: 'target_hidden', frame: 5, endFrame: 6 },
    { code: 'target_hidden', frame: 9, endFrame: 10 },
  ])
})

test('Studio carries only line notes across a new recording and checks the incoming clock', () => {
  const doc = stage(50)
  const { reviews } = directAnimation({ document: doc, board })
  const cut = { ...shot, review: reviews[0] }
  const directed = { ...board, shots: [cut] }
  const source = { story: {}, director: { revision: board.revision, overrides: [{ shot: 1, motion: 'hold' }] } }
  const draft: AnimeDraft = { source, document: doc, director: directed, mode: 'rehearsal', cuts: [{ start: 0 }], media: [], energy: false }
  assert.equal(readBoard(directed, draft.cuts, 2), directed)
  assert.throws(() => readBoard(directed, draft.cuts, 1))
  assert.throws(() => readBoard(directed, [{ start: 1 }], 2))
  assert.deepEqual(forRetake(draft).director, { overrides: [{ line: 1, motion: 'hold' }] })
  assert.deepEqual(editMotion(draft, cut, 'pull'), { overrides: [{ line: 1, motion: 'pull' }] })
  assert.deepEqual(editMotion(draft, cut), { overrides: [] })
  const arrival = { ...cut, line: undefined }
  assert.deepEqual(editMotion(draft, arrival, 'left'), { revision: board.revision, overrides: [{ shot: 1, motion: 'left' }] })
  assert.deepEqual(forRetake({ ...draft, director: { ...directed, shots: [arrival] } }).director, { overrides: [] })
  assert.deepEqual(source.director.overrides, [{ shot: 1, motion: 'hold' }])
})
