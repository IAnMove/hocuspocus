import assert from 'node:assert/strict'
import test from 'node:test'
import { playbackFrame } from '../src/lib/scene2d/cel/shots.ts'
import { composeCels } from '../src/lib/scene2d/cel/compose.ts'
import { cameraFile, parseCameraFile, readCameraFile, StaleCamera } from '../src/lib/scene2d/cel/cameraFile.ts'
import { changed, changeMotion, withNotes, type Defaults } from '../scripts/animation/offlineBoard.ts'
import { directAnimation } from '../scripts/animation/directAnimation.ts'
import { createSceneEvaluator } from '../src/lib/scene2d/evaluate.ts'
import { readBoard, editMotion, forRetake } from '../src/features/scene2d/cel/cameraNotes.ts'
import { parseSceneFile, serializeSceneFile } from '../src/lib/sceneFile.ts'
import { coveredFraction, recordCover, type FaceCheck } from '../src/lib/scene2d/cel/faceCoverage.ts'
import { flag } from '../scripts/animation/framingReview.ts'
import { cels } from '../src/lib/scene2d/cel/studio.ts'
import { parseCel } from '../src/lib/scene2d/cel/contract.ts'
import type { Board, Motif, ShotReview, StoryShot } from '../src/lib/scene2d/cel/storyboard.ts'
import type { AnimeDraft } from '../src/features/scene2d/cel/animeDirector.ts'

test('a rounded audio seek cannot send a repeating shot back into the previous cut', () => {
  assert.equal(playbackFrame(202, 8.416666, 24), 202)
  for (const fps of [24, 25, 30, 50, 60]) {
    for (let frame = 0; frame < 1128; frame++) {
      const truncated = Math.floor(frame / fps * 1e6) / 1e6
      assert.equal(playbackFrame(frame, truncated, fps), frame)
      assert.equal(playbackFrame(frame, (frame + 1) / fps, fps), frame + 1)
    }
  }
  assert.equal(playbackFrame(0, 0, 24), 0)
  assert.equal(playbackFrame(202, 10.1, 24), 242)
})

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

test('opacity uses the visible intersection and groups an eight-frame obstruction by actor', () => {
  const ctx = { canvas: { width: 10, height: 10 },
    getImageData(x: number, y: number, w: number, h: number) {
      assert.deepEqual([x, y, w, h], [0, 8, 2, 1])
      return { data: [25, 30, 42, 0, 25, 30, 42, 255] }
    },
  } as unknown as CanvasRenderingContext2D
  assert.equal(coveredFraction(ctx, { left: -20, right: 20, top: 80, bottom: 90 }), .5)
  assert.equal(coveredFraction(ctx, { left: -20, right: -1, top: 80, bottom: 90 }), 0)
  const result: FaceCheck = { checkedFrames: 20, landmarks: 40, issues: [] }
  for (let frame = 2; frame < 10; frame++) {
    recordCover(result, 'A', frame, frame === 6 ? .73 : .25)
    recordCover(result, 'B', frame, frame === 4 ? .8 : .2)
  }
  assert.deepEqual(result.issues, [
    { actor: 'A', frame: 2, endFrame: 10, peakPercent: 73 },
    { actor: 'B', frame: 4, endFrame: 5, peakPercent: 80 },
  ])
})

test('in a tall reverse angle the face keeps a clear side and an already visible partner has no double', () => {
  const doc = stage(39)
  doc.height = 1920
  doc.width = 1080
  const actor = doc.layers.find(l => l.id === 'A')!
  const shoulder = { ...actor, id: 'cel-shoulder-1', z: 80, parallax: 0, parallaxZoom: true }
  doc.layers.push(shoulder)
  const first = directAnimation({ document: doc, board })
  const listener = first.document.layers.find(l => l.id === shoulder.id)!
  assert.equal(first.reviews[0].shoulder, 'moved')
  assert.equal(first.reviews[0].omitted, 'shoulder')
  assert.ok(listener.transform.scale >= 3.6 && listener.transform.x < 0)
  assert.deepEqual(first.reviews[0].issues, [])
  doc.layers.push({ ...actor, id: 'B' })
  const second = directAnimation({ document: doc, board })
  assert.equal(second.reviews[0].shoulder, 'hidden')
  assert.equal(second.document.layers.find(l => l.id === shoulder.id)?.transform.opacity, 0)
})

test('a shared sky continues into a pull without losing either cut or resetting the decoration', () => {
  const film = stage(50)
  const shots: StoryShot[] = [
    { ...shot, angle: 'sky', view: 'back', endFrame: 19, motion: 'hold' },
    { ...shot, angle: 'sky', view: 'back', shot: 2, line: 2, startFrame: 19, motion: 'pull' },
  ]
  const { document, reviews } = directAnimation({ document: film, board: { ...board, shots } })
  const e = createSceneEvaluator(document)
  const frame = (n: number) => e.cameraState(n / 48)
  assert.equal(reviews[0].omitted, 'sky')
  assert.equal(reviews[1].linked, true)
  assert.equal(reviews[1].omitted, 'sky')
  assert.equal(frame(0).scale, frame(18).scale)
  assert.deepEqual(frame(18), frame(19))
  assert.ok(frame(19).scale > frame(47).scale)
  assert.ok(e.activeCameraLayer()?.animation.keyframes?.some(k => k.time === 19 / 24))
  const explicit = directAnimation({ document: film, board: { ...board, shots, scenery: 'chime' } })
  assert.equal(explicit.reviews[0].scenery, 'chime')
})

const motions: Defaults = {
  auto: ['left', 'push'], still: ['hold', 'hold'], calm: ['hold', 'hold'], dramatic: ['left', 'pull'],
}

test('offline camera files round trip with Studio, retaining only marked shots across styles', () => {
  const opening = { ...shot, reason: 'arrival', line: undefined }
  const base = { ...board, shots: [opening, { ...shot, shot: 2, motion: 'push' as const }] }
  const original = structuredClone(base)
  const moved = changeMotion(base, motions, 0, 'right')
  const file = cameraFile(moved)
  assert.deepEqual(file, {
    revision: base.revision, style: 'auto', scenery: 'auto',
    overrides: [{ shot: 1, motion: 'right' }, { line: 1, motion: 'push' }],
  })
  const read = parseCameraFile('\ufeff' + JSON.stringify(file), base)
  const still = withNotes(base, motions, { ...read, style: 'still', scenery: 'reeds' })
  assert.equal(still.scenery, 'reeds')
  assert.deepEqual(still.shots.map(s => s.motion), ['right', 'push'])
  const automatic = changeMotion(still, motions, 1)
  assert.equal(automatic.shots[1].motion, 'hold')
  assert.deepEqual(cameraFile(automatic).overrides, [file.overrides[0]])
  assert.equal(changed(withNotes(base, motions, cameraFile(automatic)), base, 1), true)
  assert.equal(changed(withNotes(base, motions, cameraFile(base)), base, 1), false)
  assert.deepEqual(base, original)
})

test('camera files reject stale edits, scripts, conflicts, non-integer targets and moving detail inserts', async () => {
  const file = cameraFile(board)
  const parse = (patch: object) => parseCameraFile(JSON.stringify({ ...file, ...patch }), board)
  assert.throws(() => parse({ revision: '2'.repeat(64) }), StaleCamera)
  for (const patch of [
    { style: 'custom' }, { scenery: true }, { operation: 'other' }, { overrides: null },
    { overrides: [{ line: '1', motion: 'hold' }] }, { overrides: [{ shot: 1, motion: 'move' }] },
    { overrides: [{ line: 1, motion: 'left', x: .5 }] }, { overrides: [{ line: 1, shot: 1, motion: 'hold' }] },
    { overrides: [{ line: 1, motion: 'hold' }, { shot: 1, motion: 'hold' }] },
  ]) assert.throws(() => parse(patch))
  const detail = { ...board, shots: [{ ...shot, angle: 'detail', motion: 'hold' as const }] }
  assert.throws(() => parseCameraFile(JSON.stringify(file), detail))
  assert.throws(() => changeMotion(detail, motions, 0, 'right'))
  await assert.rejects(readCameraFile({ size: 16385 } as File, board), /16 KiB/)
})
