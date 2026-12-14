import assert from 'node:assert/strict'
import test from 'node:test'
import { FINISH_PRESETS, gradeFilter, grainSeed, parseFinish } from '../src/lib/scene2d/finish.ts'
import { beatEnvelope, editSequenceSources, parseSequence, pathPoint, sequenceFrame } from '../src/lib/scene2d/motion.ts'
import { exportedPicture, loadSequenceImages, localSequenceSource } from '../src/features/scene2d/sequenceMedia.ts'
import { normalizeScene2D } from '../src/lib/scene2d/normalize.ts'

test('finish presets stay inside the grade limits and grain follows the frame', () => {
  const finish = parseFinish({ grade: { exposure: 4, contrast: 0, saturation: 0, temperature: 0, tint: 0, fade: 0 }, texture: { kind: 'nope', amount: 1 } })
  assert.equal(finish?.grade?.exposure, 1)
  assert.equal(finish?.texture, undefined)
  assert.equal(parseFinish(FINISH_PRESETS.oldDoc)?.grain?.amount, FINISH_PRESETS.oldDoc.grain?.amount)
  assert.match(gradeFilter(FINISH_PRESETS.warmCinema.grade!), /brightness\(/)
  assert.equal(grainSeed(0), 0)
  assert.equal(grainSeed(1), 30)
})

test('paths, frame sequences and beat envelopes are deterministic', () => {
  const straight = pathPoint({ points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], orient: true }, 0.5)
  assert.ok(Math.abs(straight.x - 50) < 8)
  assert.ok(Math.abs(straight.rotation) < 20)
  const uneven = pathPoint({ points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 110, y: 0 }], orient: false }, 0.5)
  assert.ok(uneven.x > 30)
  const frames = parseSequence({ kind: 'frames', sources: ['a', 'b', 'c'], fps: 1, loop: 'pingpong' })
  assert.equal(frames && sequenceFrame(frames, 3), 1)
  assert.equal(sequenceFrame({ kind: 'frames', sources: ['a', 'b', 'c'], fps: 1, loop: 'once' }, 9), 2)
  assert.equal(beatEnvelope({ bpm: 120, beats: [1] }, 1), 1)
  assert.equal(beatEnvelope(undefined, 1), 0)
  assert.equal(beatEnvelope({ bpm: 120, beats: [1] }, 1.2), 0)
})

test('a sheet sequence can start late and play mirrored; the rest keep their clock', () => {
  const sheet = { kind: 'sheet', source: 's.png', columns: 4, rows: 1, count: 4, fps: 2 } as const
  const late = parseSequence({ ...sheet, loop: 'once', start: 3, mirror: true })
  assert.deepEqual(late, { ...sheet, loop: 'once', start: 3, mirror: true })
  assert.equal(late && sequenceFrame(late, 2), 0, 'before its start it shows the first cell')
  assert.deepEqual([3, 3.5, 4, 5, 9].map(time => late && sequenceFrame(late, time)), [0, 1, 2, 3, 3], 'a once sheet counts from its start')
  const pingpong = parseSequence({ ...sheet, loop: 'pingpong', start: 1 })!
  assert.deepEqual([1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5].map(time => sequenceFrame(pingpong, time)), [0, 1, 2, 3, 2, 1, 0, 1])
  assert.deepEqual(parseSequence({ ...sheet, loop: 'loop', start: -2, mirror: false }), { ...sheet, loop: 'loop' }, 'a bad start and a false mirror are dropped')
  assert.equal(sequenceFrame({ ...sheet, loop: 'loop' }, 1.5), 3, 'without a start the clock is the scene\'s, as before')
})

test('anchored emitters break cycles instead of following each other', () => {
  const cycled = normalizeScene2D({
    version: 1, name: 'cycle', width: 320, height: 180, fps: 24, duration: 1,
    layers: ['a', 'b'].map(id => ({
      id, name: id, type: 'effect', source: '', visible: true, z: 0,
      transform: { x: 50, y: 50, scale: 1, opacity: 1 },
      animation: { start: { x: 50, y: 50, scale: 1 }, end: { x: 50, y: 50, scale: 1 }, duration: 1, curve: 'linear' },
      atmosphere: { kind: 'smoke', density: 8, speed: 0.2, size: 1, wind: 0, color: '#cccccc', emitter: { mode: 'layer', targetLayerId: id === 'a' ? 'b' : 'a', direction: 0, spread: 20, rate: 4, lifetime: 1, speed: 12, gravity: 0 } },
    })),
  })
  assert.ok(cycled.layers.every(layer => layer.atmosphere?.emitter?.mode === 'frame'))
})

test('sequence edits keep timing, grid and facing while replacing an asset', () => {
  const sheet = { kind: 'sheet', columns: 6, rows: 4, count: 24, start: 5, mirror: true, fps: 12, loop: 'once', source: '/examples/a.png' } as const
  assert.deepEqual(editSequenceSources(sheet, '  /examples/b.png\n'), { ...sheet, source: '/examples/b.png' })
  assert.equal(editSequenceSources(sheet, ' \n'), undefined)
  const list = editSequenceSources(sheet, ' /examples/a.png \n /examples/b.png ')
  assert.deepEqual(list, { kind: 'frames', sources: ['/examples/a.png', '/examples/b.png'], fps: 12, loop: 'once' })
  assert.deepEqual(editSequenceSources(list, ' /examples/c.png '), { kind: 'frames', sources: ['/examples/c.png'], fps: 12, loop: 'once' })
  assert.deepEqual(editSequenceSources(undefined, ' /examples/c.png '), { kind: 'frames', sources: ['/examples/c.png'], fps: 12, loop: 'loop' })
})

test('sheet and frame clocks survive conversion to progress, still switching at the boundary', () => {
  const a = '/examples/a.png', b = '/examples/b.png'
  const list = { kind: 'frames' as const, sources: [a, b], fps: 12, loop: 'loop' as const }
  const sheet = { kind: 'sheet' as const, columns: 6, rows: 4, count: 24, fps: 12, loop: 'loop' as const, source: a }
  const first = {} as HTMLImageElement, second = {} as HTMLImageElement
  const images = new Map([[a, first], [b, second]])
  for (const duration of [2, 3, 10]) {
    for (const fps of [24, 30, 60]) {
      for (let frame = 0; frame < duration * fps; frame++) {
        const time = (frame / fps / duration) * duration
        const cell = Math.floor(frame * 12 / fps)
        assert.equal(sequenceFrame(sheet, time), cell % 24)
        assert.equal(exportedPicture(images, list, time), cell % 2 ? second : first)
      }
    }
  }
  assert.equal(sequenceFrame(sheet, 11 / 12 - .000001), 10)
  assert.equal(exportedPicture(images, sheet, 4), first)
  assert.equal(exportedPicture(images, undefined, 0), undefined)
})

test('frame sources in imported scenes stay local', async () => {
  for (const url of ['/api/v1/file/poses.png?workspace=series', '/api/v1/uploads/a.webp', '/examples/a.png', 'data:image/png;base64,eg==']) {
    assert.equal(localSequenceSource(url), url)
  }
  for (const url of ['//example.org/file', 'https://example.org/a.png', 'data:text/html,test', 'file:///image.png']) {
    assert.equal(localSequenceSource(url), undefined)
  }
  const [untrusted] = normalizeScene2D({ version: 1, duration: 1, layers: [{ id: 'frames', type: 'image', source: '',
    sequence: { kind: 'frames', sources: ['https://example.org/1.png'] } }] }).layers
  await assert.rejects(loadSequenceImages([untrusted]), /workspace images/)
  assert.equal((await loadSequenceImages([{ ...untrusted, visible: false }])).size, 0)
})
