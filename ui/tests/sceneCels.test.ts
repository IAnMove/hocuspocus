import assert from 'node:assert/strict'
import test from 'node:test'
import { actorFrame, actingAt, jump } from '../src/lib/scene2d/cel/acting.ts'
import { designFile, readDesign } from '../src/lib/scene2d/cel/design.ts'
import { composeCels } from '../src/lib/scene2d/cel/compose.ts'
import { ACTIONS, COSTUMES, DRIVERS, HAIR, PALETTES, PLATES, parseCel, type Actor } from '../src/lib/scene2d/cel/contract.ts'
import { MOVES, addCamera, planCamera, shotFrames } from '../src/lib/scene2d/cel/shots.ts'
import { knee, stride, travel } from '../src/lib/scene2d/cel/stride.ts'
import { bindVoice, cels, celStarter, insertCel, localFrame, setCel, writeBeat } from '../src/lib/scene2d/cel/studio.ts'
import { createSceneEvaluator } from '../src/lib/scene2d/evaluate.ts'
import { parseSceneFile, serializeSceneFile } from '../src/lib/sceneFile.ts'
import { compileSceneRecipe, parseSceneRecipe } from '../src/lib/sceneRecipe.ts'
import { sceneToRecipe } from '../src/lib/sceneToRecipe.ts'
import { audioPreview } from '../src/features/scene2d/cel/previewSound.ts'
import schema from '../../app/shared/cel_schema.json' with { type: 'json' }

function voiced() {
  const scene = composeCels({
    duration: 6,
    layers: [
      { preset: 'cel-sky' },
      { preset: 'cel-pilot', id: 'lia', x: 41, cel: { exposure: 3, beats: [{ time: 0, action: 'nod' }, { time: 2, expression: 'happy' }] } },
      { preset: 'cel-scholar', id: 'teo', x: 66 },
      { preset: 'cel-petals', showFrom: 1, hideAt: 4, parallax: 0 },
    ],
    shots: [{ move: 'wide', start: 0 }, { move: 'push', start: 2, target: 'lia' }, { move: 'two', start: 4, target: 'lia', partner: 'teo' }],
    lines: [{ actor: 'lia', filename: 'hola.wav', text: 'Hola', startTime: 1, cues: [
      { start: 0, end: .06, value: 'A' }, { start: .06, end: .2, value: 'D' },
    ] }],
  })
  const layer = scene.layers[1], actor = layer.cel as Actor
  return { scene, layer, actor, track: scene.audioTracks![0] }
}

test('scene file and Wizard round trip preserve the drawings, keyframes, track bindings, depth and dialogue mix', () => {
  const { scene, actor } = voiced()
  scene.audioMix = { duckDb: 7 }
  scene.layers[1].parallaxZoom = true
  const saved = parseSceneFile(serializeSceneFile(scene))
  const recipe = parseSceneRecipe(JSON.parse(JSON.stringify(sceneToRecipe(saved))))
  assert.deepEqual(recipe.assets, [])
  const copy = compileSceneRecipe(recipe, {}, () => { throw Error('A cel never needs a media URL') })
  assert.equal(copy.generationPolicy, 'provided_only')
  assert.deepEqual(copy.layers[1].cel, actor)
  assert.equal(copy.layers[1].parallaxZoom, true)
  assert.deepEqual(copy.layers.at(-1)?.animation.keyframes?.map(k => [k.time, k.x, k.curve]), scene.layers.at(-1)?.animation.keyframes?.map(k => [k.time, k.x, k.curve]))
  assert.equal(copy.audioTracks?.[0].filename, 'hola.wav')
  assert.equal(copy.audioMix?.duckDb, 7)
})

test('design transfer between episodes cannot replace the performance, voice or personal data', () => {
  const { actor } = voiced()
  const file = designFile(actor)
  const design = readDesign(file)
  assert.equal(design.hair, 'bob')
  assert.equal(design.glasses, false)
  assert.doesNotMatch(file, /hola|speech|voice|beat|seed|facing|http/)
  const other: Actor = { kind: 'actor', hair: 'pony', glasses: true, beats: [{ time: 0, action: 'wave' }], facing: 'left' }
  const dressed = { ...other, ...design }
  assert.equal(designFile(dressed), file)
  assert.equal(dressed.beats, other.beats)
  assert.equal(dressed.facing, 'left')
  for (const patch of [{ speech: actor.speech }, { hair: 'url(file)' }, { kind: 'actor' }, { jacket: 'red' }]) {
    assert.throws(() => readDesign(JSON.stringify({ version: 1, cel: { ...design, ...patch } })))
  }
  assert.throws(() => readDesign(' '.repeat(5000) + file))
})

test('the actor holds on threes while each syllable follows its own audio clock', () => {
  const { actor, layer, track } = voiced()
  const frame = (t: number, patch = {}) => actorFrame(actor, layer, t, 24, [{ ...track, ...patch }])
  const first = frame(1.02), next = frame(1.09)
  assert.equal(first.t, next.t)
  assert.deepEqual(first.pose, next.pose)
  assert.equal(first.mouth, 'M')
  assert.equal(next.mouth, 'A')
  assert.equal(frame(1.09, { volume: 0 }).mouth, 'rest')
  assert.equal(frame(1.09, { filename: 'replacement.wav' }).mouth, 'rest')
  assert.equal(frame(1.09, { startTime: 2 }).mouth, 'rest')
  assert.equal(frame(2.09, { startTime: 2 }).mouth, 'A')
  assert.deepEqual(frame(1.02), first)
  const quiet = actorFrame({ ...actor, reducedMotion: true }, layer, 1.09, 24, [track])
  assert.deepEqual([quiet.breath, quiet.wind, quiet.blink, quiet.mouth], [0, 0, 0, 'A'])
})

test('local beats support trim, loops and a change of speed without shifting bound audio', () => {
  const { layer, actor, track } = voiced()
  layer.animation = { ...layer.animation, offset: .5, trimStart: .25, trimEnd: 1.25, loop: true, speed: 2 }
  assert.equal(localFrame(layer, .625, 24), .5)
  assert.equal(localFrame(layer, 1.125, 24), .5)
  const f = actorFrame(actor, layer, 1.09, 24, [track])
  assert.equal(f.mouth, 'A')
  assert.equal(f.t, .375)
  const dubbed: Actor = { ...actor, speech: [], cues: [{ start: .25, end: .43, viseme: 'F' }] }
  assert.equal(actorFrame(dubbed, layer, 1.08, 24).mouth, 'F')
  assert.equal(actorFrame(dubbed, layer, 1.1, 24).mouth, 'rest')
})

test('asynchronous voice results respect deleted tracks and locked layers, audio becomes speech when linked', () => {
  const { scene, layer, track, actor } = voiced()
  const voice = actor.speech![0]
  assert.equal(bindVoice({ ...scene, audioTracks: [] }, layer.id, track.id, voice).audioTracks?.length, 0)
  const replaced = { ...scene, audioTracks: [{ ...track, filename: 'different.wav' }] }
  assert.equal(bindVoice(replaced, layer.id, track.id, voice), replaced)
  const raw = { ...scene, audioTracks: [{ ...track, kind: 'audio' as const }] }
  const linked = bindVoice(raw, layer.id, track.id, voice)
  assert.equal(linked.audioTracks![0].kind, 'speech')
  assert.equal(raw.audioTracks[0].kind, 'audio')
  const unlinked = bindVoice(linked, layer.id, track.id)
  assert.deepEqual((unlinked.layers[1].cel as Actor).speech, [])
  layer.locked = true
  assert.equal(bindVoice(raw, layer.id, track.id, voice), raw)
  assert.equal(setCel(scene, layer.id, actor), scene)
})

test('preview ducks foreground effects at speech and preserves explicit mix choices', () => {
  const { scene } = voiced()
  assert.equal(audioPreview(scene, 1.05, false).active, false)
  assert.equal(audioPreview(scene, 1.05, true).fx, 10 ** (-12 / 20))
  assert.equal(audioPreview(scene, 3, true).fx, 1)
  for (const duckDb of [0, 4, 17, 30]) {
    scene.audioMix = { duckDb }
    const gain = audioPreview(scene, 1.05, true).fx
    assert.ok(Math.abs(gain - 10 ** (-duckDb / 20)) < 1e-8, 'duckDb=' + duckDb)
    assert.equal(parseSceneRecipe(sceneToRecipe(scene)).scene.audioMix?.duckDb, duckDb)
  }
  assert.throws(() => parseSceneRecipe({ ...sceneToRecipe(scene), scene: { ...sceneToRecipe(scene).scene, audioMix: { duckDb: 31 } } }))
})

test('stance cancels travel in world space, gait survives expression-only beats and jumping settles', () => {
  const { layer } = voiced()
  for (const action of ['walk', 'run'] as const) {
    const actor: Actor = { kind: 'actor', exposure: 1, beats: [{ time: 0, action }, { time: .08, expression: 'angry' }] }
    const offset = (t: number) => travel(actor, t).x + stride(actorFrame(actor, layer, t, 24)).target(1).x
    assert.ok(Math.abs(offset(1 / 24) - offset(4 / 24)) < 1e-7, action)
    assert.equal(travel({ ...actor, facing: 'left' }, 1).x, -travel(actor, 1).x)
    assert.equal(travel({ ...actor, inPlace: true }, 1).x, 0)
    assert.ok(stride(actorFrame(actor, layer, 4 / 24, 24)).target(-1).y < 900)
  }
  const actor: Actor = { kind: 'actor', beats: [{ time: 0, action: 'jump' }, { time: .4, lookY: .6 }, { time: 1.5, action: 'rest' }] }
  assert.equal(jump(.25).lift, 0)
  assert.equal(jump(.625).lift, 201)
  assert.equal(travel(actor, 1).y, -0)
  assert.equal(travel(actor, 5).x, 467)
  assert.equal(travel({ ...actor, inPlace: true }, .625).y, -201)
  const joint = knee(37, 376)
  assert.ok(Math.abs(Math.hypot(joint.x, joint.y) - 218) < 1e-8)
  assert.ok(Math.abs(Math.hypot(37 - joint.x, 376 - joint.y) - 218) < 1e-8)
})

test('a gesture inserted between two beats inherits the pose and keeps later beats intact', () => {
  const { actor } = voiced()
  const next = writeBeat(writeBeat(actor, 1, { lookX: -.75 }), 1, { expression: 'angry' })
  assert.equal(next.beats?.length, 3)
  assert.equal(actor.beats?.length, 2)
  assert.deepEqual(next.beats?.map(b => b.time), [0, 1, 2])
  assert.equal(actingAt(next, 1).next.lookX, -.75)
  assert.equal(actingAt(next, 1.5).next.action, 'nod')
  assert.equal(actingAt(next, 2).next.expression, 'happy')
})

test('catalog, shared command contract and browser accept the same artwork', () => {
  const [actor, plate] = schema.oneOf.map(v => v.properties)
  assert.deepEqual(actor.beats!.items.properties.action.enum, ACTIONS)
  assert.deepEqual(actor.hair!.enum, HAIR)
  assert.deepEqual(actor.costume!.enum, COSTUMES)
  assert.deepEqual(actor.speech!.items.properties.driver.enum, DRIVERS)
  assert.deepEqual(plate.palette!.enum, PALETTES)
  assert.deepEqual(plate.kind.enum, PLATES)
  assert.equal(cels.length, PLATES.length + 4)
  for (const layer of cels) assert.equal(parseCel(layer.cel), layer.cel)
  const scene = celStarter(1280, 720)
  const sky = cels.find(l => l.id === 'cel-sky')!
  const created = insertCel(scene, sky, 'new-sky', 'Afternoon')
  assert.ok(created.layers.findIndex(l => l.id === 'new-sky') < created.layers.findIndex(l => l.cel?.kind === 'actor'))
  assert.equal(insertCel(created, sky, 'new-sky', 'Other'), created)
  assert.equal(scene.layers.some(l => l.id === 'new-sky'), false)
})

test('unknown paths, source URLs, unsafe style fields and ambiguous clocks are rejected before rendering', () => {
  for (const item of [{ kind: 'actor', path: 'M 0 0' }, { kind: 'sky', color: 'url(a)' }, { kind: 'sky', seed: 1.3 },
    { kind: 'actor', beats: [{ time: 1 }, { time: 1 }] }, { kind: 'actor', cues: [{ start: 0, end: .2, viseme: 'A' }, { start: .1, end: .2, viseme: 'O' }] }]) {
    assert.throws(() => parseCel(item))
  }
  const { scene, layer } = voiced()
  for (const patch of [{ source: 'example.svg' }, { sequence: {} }, { cel: undefined }]) {
    assert.throws(() => parseSceneFile(JSON.stringify({ ...scene, layers: [{ ...layer, ...patch }] })))
  }
})

test('camera edits preserve previous takes and cut on a whole frame without sliding between targets', () => {
  const { scene, layer } = voiced()
  const e = createSceneEvaluator(scene)
  assert.equal(e.cameraState(47 / 144).scale, 1)
  assert.ok(e.cameraState(48 / 144).scale > 2)
  const shots = [{ start: 0, move: 'close' as const, target: layer.id }]
  const next = planCamera(scene, shots, 'next', 'Camera 2')
  const added = addCamera(scene, next)
  assert.equal(added.layers.at(-2)?.visible, false)
  assert.equal(scene.layers.at(-1)?.visible, true)
  assert.equal(added.layers.at(-1)?.id, 'next')
  assert.equal(addCamera(added, next), added)
  scene.layers.at(-1)!.locked = true
  assert.equal(addCamera(scene, next), scene)
  assert.throws(() => shotFrames(scene, [{ start: 0, move: 'close', target: 'missing' }]))
  assert.throws(() => shotFrames(scene, [{ start: 0, move: 'two', target: layer.id, partner: layer.id }]))
  assert.throws(() => shotFrames(scene, [{ start: 0, move: 'wide' }, { start: .01, move: 'wide' }]))
  assert.throws(() => shotFrames(scene, [{ start: 2, move: 'wide' }]))
  assert.throws(() => shotFrames(scene, [{ start: 0, move: 'close', target: 'cel-petals' }]))
})

test('eye lines stay in frame on every lens, including both actors on portrait and landscape two-shots', () => {
  for (const [width, height] of [[1280, 720], [1080, 1080], [720, 1280]]) {
    for (const move of MOVES) {
      const scene = composeCels({ duration: 2, width, height,
        layers: [{ preset: 'cel-pilot' }, { preset: 'cel-courier' }],
        shots: [{ move, start: 0, target: 'cel-pilot', partner: 'cel-courier' }],
      })
      const camera = createSceneEvaluator(scene)
      for (const seconds of [0, .6, 1.33, 2]) {
        for (const layer of scene.layers.slice(0, move === 'two' ? 2 : 1)) {
          const box = camera.renderedLayerStates(layer, seconds / scene.duration)[0]
          const eye = box.y - 31.8 * box.scale
          const label = [width, height, move, seconds, layer.id, Math.round(box.x), Math.round(eye)].join(' ')
          assert.ok(box.x > 6 && box.x < 94 && eye > 5 && eye < 85, label)
          if (move === 'follow') assert.ok(box.y + 46.5 * box.scale <= 100, 'feet ' + label)
        }
      }
    }
  }
})

test('a follow move travels with the runner, while a held cut and scene-layer cues keep exact boundaries', () => {
  const scene = composeCels({ duration: 3, layers: [
    { preset: 'cel-runner', cel: { beats: [{ time: 0, action: 'run' }] } },
    { preset: 'cel-speed', showFrom: .5, hideAt: 1.5 },
  ], shots: [{ start: 0, move: 'follow', target: 'cel-runner' }] })
  const e = createSceneEvaluator(scene)
  const [runner, lines] = scene.layers
  const x = e.renderedLayerStates(runner, 0)[0].x
  for (const frame of [54, 7, 24, 0, 54]) {
    const box = e.renderedLayerStates(runner, frame / 72)[0]
    assert.ok(Math.abs(box.x - x) < .1, 'frame ' + frame)
  }
  assert.deepEqual([.49, .5, 1.49, 1.5].map(t => e.layerState(lines, t / 3).opacity), [0, 1, 1, 0])
  assert.equal(lines.cel?.kind === 'speed' && lines.cel.shift, -.5)
})
