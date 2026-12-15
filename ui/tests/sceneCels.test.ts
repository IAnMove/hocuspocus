import assert from 'node:assert/strict'
import test from 'node:test'
import { actorFrame, actingAt, jump } from '../src/lib/scene2d/cel/acting.ts'
import { sheetIndex, sheetPlan, sheetScene } from '../src/lib/scene2d/cel/actingSheet.ts'
import { designFile, readDesign } from '../src/lib/scene2d/cel/design.ts'
import { assembleDialogue, rehearsalCast, rehearsalTakes, type Reading, type Stage } from '../src/lib/scene2d/cel/rehearsal.ts'
import { composeCels } from '../src/lib/scene2d/cel/compose.ts'
import { ACTIONS, COSTUMES, DRIVERS, HAIR, PALETTES, PLATES, VIEWS, parseCel, type Actor } from '../src/lib/scene2d/cel/contract.ts'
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

test('sustained eyelids blend, survive a cut and leave the syllable clock running', () => {
  const { actor, layer, track } = voiced()
  const held: Actor = { ...actor, exposure: 1, beats: [
    { time: .5, eyelids: 1, transition: .5 }, { time: 1, view: 'profile' },
    { time: 1.5, eyelids: 0, transition: .5 },
  ] }
  const frame = (t: number) => actorFrame(held, layer, t, 24, [track])
  assert.ok(frame(.58).eyelids > 0 && frame(.58).eyelids < 1)
  assert.equal(frame(.8).blink, 1)
  assert.equal(frame(1.09).beat.view, 'profile')
  assert.deepEqual([frame(1.02).mouth, frame(1.09).mouth], ['M', 'A'])
  assert.equal(frame(1.09).blink, 1)
  assert.equal(frame(1.8).eyelids, 0)
  assert.equal(actorFrame({ ...held, reducedMotion: true }, layer, 1.09, 24, [track]).blink, 1)
  assert.equal(actorFrame({ ...held, reducedMotion: true }, layer, 1.8, 24, [track]).blink, 0)
  const half = writeBeat(held, 1, { eyelids: .5 })
  assert.equal(actingAt(half, 1.2).next.eyelids, .5)
  assert.deepEqual(parseCel(half), half)
  for (const eyelids of [-.01, 1.1, '1', true, null, NaN]) {
    assert.throws(() => parseCel({ kind: 'actor', beats: [{ time: 0, eyelids }] }))
  }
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
  const starter = celStarter(1280, 720)
  const layer = starter.layers.find(l => l.id === 'cel-pilot')!
  const exact = localFrame(layer, 1.55, 24)
  assert.equal(exact, 1.55, 'choosing an off-grid preset beat edits it in place')
  const before = layer.cel as Actor
  assert.equal(writeBeat(before, exact, { expression: 'angry' }).beats?.length, before.beats?.length)
  const cut = parseCel({ kind: 'actor', exposure: 3, beats: [{ time: .51, view: 'back' }, { time: 1.2, view: 'profile' }],
    cues: [{ start: 0, end: 2, viseme: 'F' }] }) as Actor
  const sample = (t: number) => actorFrame(cut, layer, t, 24)
  assert.equal(sample(.51).beat.view, 'back')
  assert.equal(sample(.51).mouth, 'rest')
  assert.equal(sample(.5).beat.view, 'front')
  assert.equal(sample(1.2).beat.view, 'profile')
  assert.equal(sample(1.2).mouth, 'F')
  assert.throws(() => parseCel({ ...cut, beats: [{ time: 0, view: 'unknown' }] }))
})

test('catalog, shared command contract and browser accept the same artwork', () => {
  const [actor, plate] = schema.oneOf.map(v => v.properties)
  assert.deepEqual(actor.beats!.items.properties.action.enum, ACTIONS)
  assert.deepEqual(actor.beats!.items.properties.view.enum, VIEWS)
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

test('camera anticipates short leaps even in long takes and refuses an invisible or missing partner', () => {
  for (const move of ['medium', 'close', 'push', 'follow'] as const) {
    for (const preset of ['cel-runner', 'cel-pilot']) {
      const scene = composeCels({ duration: 8, fps: 24,
        layers: [{ preset, x: 35, cel: { exposure: 2, beats: [{ time: 1.5, action: 'jump' }] } }],
        shots: [{ move, target: preset, start: 0 }] })
      const e = createSceneEvaluator(scene)
      for (let frame = 0; frame <= 72; frame++) {
        const b = e.renderedLayerStates(scene.layers[0], frame / 192)[0]
        const eye = b.y - 31.8 * b.scale
        assert.ok(eye > 5 && eye < 85 && b.x > 8 && b.x < 92, [move, preset, frame, b.x, eye].join(' '))
      }
      const keys = scene.layers.at(-1)!.animation.keyframes!
      assert.equal(keys.length, new Set(keys.map(k => k.time)).size)
      assert.ok(keys.length < 60)
    }
  }
  const layers = [{ preset: 'cel-runner', showFrom: 3 }, { preset: 'cel-scholar' }]
  assert.throws(() => composeCels({ layers, shots: [
    { start: 0, move: 'close', target: 'cel-runner' }, { start: 3, move: 'wide' },
  ] }), /visible/)
  assert.throws(() => composeCels({ layers, shots: [
    { start: 0, move: 'two', target: 'cel-scholar', partner: 'cel-runner' }, { start: 3, move: 'wide' },
  ] }), /visible/)
  assert.doesNotThrow(() => composeCels({ layers, shots: [
    { start: 0, move: 'wide' }, { start: 3, move: 'two', target: 'cel-scholar', partner: 'cel-runner' },
  ] }))
})

test('dialogue direction turns voice takes alone into staggered acting and an editable cut', () => {
  const cues = [{ start: 0, end: 1.9, value: 'C' }, { start: 1.9, end: 2, value: 'X' }]
  const input = {
    direction: 'dialogue' as const, layers: [{ preset: 'cel-pilot' }, { preset: 'cel-courier' }],
    lines: [
      { actor: 'cel-courier', filename: 'first.wav', duration: 2.4, text: '¿Eres tú?', cues },
      { actor: 'cel-pilot', filename: 'second.wav', text: '¡Sí!', cues },
      { actor: 'cel-courier', filename: 'last.wav', text: 'Qué bien…', cues },
    ],
  }
  const doc = composeCels(input)
  const [pilot, courier, camera] = doc.layers
  const tracks = doc.audioTracks!
  assert.ok(tracks[0].startTime > 0 && tracks[1].startTime >= tracks[0].startTime + 2.4)
  assert.ok(tracks[2].startTime >= tracks[1].startTime + 2)
  assert.ok(doc.duration >= tracks[2].startTime + 2.5)
  assert.ok(camera.animation.keyframes!.filter(k => k.curve === 'hold').length >= 3)
  const a = parseCel(pilot.cel) as Actor, b = parseCel(courier.cel) as Actor
  assert.ok(a.beats!.some(beat => beat.action === 'listen' && beat.time < tracks[1].startTime))
  assert.ok(b.beats!.some(beat => beat.action === 'nod'))
  assert.ok(actingAt(a, .01).next.lookX > 0 && actingAt(b, .01).next.lookX < 0)
  assert.equal(actorFrame(a, pilot, tracks[1].startTime + .3, 24, tracks).mouth, 'E')
  assert.equal(actorFrame(b, courier, tracks[1].startTime + .3, 24, tracks).mouth, 'rest')
  assert.deepEqual(doc, composeCels(input))
  const reverse = composeCels({ ...input, overShoulder: true })
  const shoulders = reverse.layers.filter(l => l.id.startsWith('cel-shoulder-'))
  assert.equal(shoulders.length, 2)
  assert.deepEqual(reverse.audioTracks, doc.audioTracks)
  const e = createSceneEvaluator(reverse)
  const seen = (time: number) => shoulders.filter(l => e.renderedLayerStates(l, time / reverse.duration)[0].opacity > 0)
  assert.equal(seen(0).length, 0)
  assert.equal(seen(2).length, 1)
  assert.equal(seen(4).length, 1)
  assert.notEqual(seen(2)[0].id, seen(4)[0].id)
  for (const layer of shoulders) {
    const body = parseCel(layer.cel) as Actor
    assert.equal(body.beats![0].view, 'back')
    assert.equal(body.speech, undefined)
    assert.equal(layer.parallax, 0)
    assert.equal(layer.parallaxZoom, true)
  }
  const loaded = parseSceneFile(serializeSceneFile(reverse))
  assert.equal(loaded.layers.filter(l => l.id.startsWith('cel-shoulder-')).length, shoulders.length)
  const recipe = parseSceneRecipe(JSON.parse(JSON.stringify(sceneToRecipe(loaded))))
  const restored = compileSceneRecipe(recipe, {}, () => { throw Error('A shoulder is a drawing.') })
  for (const layer of shoulders) {
    assert.ok(layer.transform.y >= 0 && layer.transform.y <= 100, 'the foreground subject is anchored in frame')
    const copy = restored.layers.find(l => l.id === layer.id)!
    assert.deepEqual(copy.focus, { x: 50, y: 18.2 })
    const box = e.renderedLayerStates(layer, 2 / reverse.duration)[0]
    assert.ok(Math.abs(box.y - box.scale * 31.8 - 33) < 1e-6, 'the eye line stays at the upper third')
  }
  const beats = [{ time: 0, action: 'heart' as const }]
  const manual = composeCels({ ...input, shots: [{ start: 0, move: 'wide' }],
    layers: [{ preset: 'cel-pilot', cel: { beats } }, { preset: 'cel-courier' }] })
  assert.deepEqual((manual.layers[0].cel as Actor).beats, beats)
  assert.equal(manual.layers[2].animation.keyframes!.length, 2)
  assert.throws(() => composeCels({ ...input, duration: 3 }), /duration/i)
  assert.throws(() => composeCels({ ...input, lines: [] }), /line/i)
  assert.throws(() => composeCels({ ...input, direction: undefined }), /startTime/)
})

test('rehearsal keeps unassigned audio, mixing, designs and hand corrections without mutating the old scene', () => {
  const { scene, actor, track } = voiced()
  actor.hair = 'tousled'
  actor.speech![0].cues[0].manual = true
  scene.audioMix = { duckDb: 17 }
  scene.duration = 12
  const reply = { ...track, id: 'later', filename: 'adios.wav', prompt: '¿Adiós?', startTime: 2, volume: .62, model: 'recording' }
  const background = [
    { ...track, id: 'space', kind: 'audio' as const, filename: 'waves.wav', startTime: 3.2 },
    { ...track, id: 'score', kind: 'music' as const, filename: 'quiet.wav', volume: .13 },
    { ...track, id: 'muted', filename: 'unused.wav', volume: 0 },
  ]
  scene.audioTracks = [track, reply, ...background]
  const before = structuredClone(scene)
  const [a, b] = rehearsalCast(scene)
  const options: Stage = { a, b, palette: 'dawn', set: 'roof', reverse: true }
  const [first, second, other] = rehearsalTakes(scene)
  assert.deepEqual([first.role, second.role, other.role], ['a', 'b', 'keep'])
  assert.deepEqual(first.voice, actor.speech![0])
  const inputs: Reading[] = [
    { ...second, duration: 2.85, voice: { ...first.voice!, trackId: reply.id, filename: reply.filename } },
    { ...first, voice: first.voice!, duration: 1.52 },
  ]
  const draft = assembleDialogue(scene, inputs, options)
  assert.deepEqual(scene, before)
  assert.equal(draft.duration, scene.duration)
  assert.deepEqual(draft.audioTracks!.slice(2), background)
  assert.ok(draft.audioTracks![0].startTime > draft.audioTracks![1].startTime + 2.85)
  assert.deepEqual(draft.audioTracks![1], { ...reply, startTime: draft.audioTracks![1].startTime })
  assert.equal(draft.audioMix?.duckDb, 17)
  const lead = draft.layers.find(l => l.id === 'cast-a')!.cel as Actor
  assert.deepEqual(lead.speech, actor.speech)
  assert.equal(lead.hair, 'tousled')
  assert.notDeepEqual(lead.beats, actor.beats)
  assert.equal(draft.generationPolicy, 'provided_only')
  assert.ok(draft.layers.some(l => l.cel?.kind === 'roof'))
  assert.doesNotThrow(() => parseSceneFile(serializeSceneFile(draft)))
  assert.throws(() => assembleDialogue(scene, [{ ...inputs[1], voice: inputs[0].voice }], options), /Stale/)
  scene.layers[0].locked = true
  assert.throws(() => assembleDialogue(scene, inputs, options), /Cannot replace/)
})

test('carriage blocking keeps seated shoes apart and profiles in dialogue follow the cut, including on mobile', () => {
  for (const [width, height] of [[1920, 1080], [1080, 1920], [1024, 1024], [1440, 1024]]) {
    const doc = composeCels({
      direction: 'dialogue', overShoulder: true, width, height,
      layers: [
        { preset: 'cel-sky' }, { preset: 'cel-lighthouse' }, { preset: 'cel-carriage' },
        { preset: 'cel-pilot', id: 'a', cel: { seated: true, exposure: 3 } },
        { preset: 'cel-courier', id: 'b', cel: { seated: true, beats: [{ time: 0, view: 'back' }] } },
      ],
      shots: [{ move: 'two', start: 0, target: 'a', partner: 'b' },
        { move: 'close', start: 1.25, target: 'a', partner: 'b' }, { move: 'wide', start: 2 }],
      lines: [{ actor: 'a', filename: 'hola.wav', startTime: 0, cues: [{ start: 0, end: 2.5, value: 'D' }] }],
    })
    const [a, b] = doc.layers.slice(3, 5)
    const at = (t: number) => actorFrame(a.cel as Actor, a, t, 24, doc.audioTracks)
    assert.equal(at(1.24).beat.view, 'profile')
    assert.equal(at(1.24).mouth, 'A')
    assert.equal(at(1.25).beat.view, 'front')
    assert.equal(at(2).beat.view, 'profile')
    assert.deepEqual((b.cel as Actor).beats, [{ time: 0, view: 'back' }])
    const fit = createSceneEvaluator(doc)
    const left = fit.layerState(a, 0), right = fit.layerState(b, 0)
    const sole = stride(at(.5)).target(1).x + 67
    assert.ok(left.x + left.scale * sole / 10 * height / width < right.x - right.scale * sole / 10 * height / width)
    const seated: Actor = { kind: 'actor', seated: true, beats: [{ time: 0, action: 'jump' }] }
    assert.deepEqual(travel(seated, .625), { x: 0, y: 188 })
    assert.deepEqual(travel(seated, .625), travel({ ...seated, reducedMotion: true }, .625))
    assert.equal(stride(at(1)).target(-1).y + at(1).sink, 932)
    assert.ok(doc.layers.filter(l => l.id.startsWith('cel-shoulder')).every(l => !(l.cel as Actor).seated))
    assert.doesNotThrow(() => parseSceneFile(serializeSceneFile(doc)))
  }
})

test('automatic dialogue opens up around an entrance or exit and never needs an invisible listener', () => {
  const cues = [{ start: 0, end: 3, value: 'C' }]
  const directed = composeCels({
    duration: 5, direction: 'dialogue', overShoulder: true,
    layers: [{ preset: 'cel-pilot' }, { preset: 'cel-courier', showFrom: .5, hideAt: 2 }],
    lines: [{ startTime: .75, actor: 'cel-pilot', filename: 'question.wav', cues }],
  })
  const camera = directed.layers.find(l => l.type === 'camera')!
  const keys = camera.animation.keyframes!
  assert.equal(keys[0].scale, 1)
  assert.ok(keys.some(k => k.scale > 2), 'the visible speaker still gets a close shot')
  assert.equal(keys.at(-1)!.scale, 1)
  assert.ok(!directed.layers.some(l => l.id.startsWith('cel-shoulder')))
  assert.equal(directed.audioTracks!.length, 1)
  // An authored cut retains the strict target check.
  assert.throws(() => shotFrames(directed, [
    { start: 0, move: 'wide' }, { start: 3, move: 'two', target: 'cel-pilot', partner: 'cel-courier' },
  ]), /visible/)
})

test('camera cuts require two actual output frames and visibility before the endpoint', () => {
  for (const fps of [24, 30, 60] as const) {
    for (const extra of [0, .49, .5, .51]) {
      const duration = 2 + extra / fps, count = 2 * fps + (extra > .5 ? 1 : 0)
      const layers = [{ preset: 'cel-pilot' }]
      const shots = (last: number) => [{ move: 'wide' as const, start: 0 },
        { move: 'close' as const, target: 'cel-pilot', start: (count - last) / fps }]
      assert.throws(() => composeCels({ duration, fps, layers, shots: shots(1) }), /span/)
      assert.doesNotThrow(() => composeCels({ duration, fps, layers, shots: shots(2) }))
    }
  }
  assert.throws(() => composeCels({ duration: 2, fps: 24,
    layers: [{ preset: 'cel-pilot', showFrom: 1.99 }],
    shots: [{ move: 'close', target: 'cel-pilot', start: 0 }] }), /visible/)
})

test('acting sheets follow the edited voice at picture rate and leave private takes behind', () => {
  const { scene, layer, actor, track } = voiced()
  const take = { scene, layer, actor, seconds: 1 }
  const plan = sheetPlan(take, 6)
  assert.equal(plan.fps, scene.fps)
  assert.equal(plan.first, scene.fps)
  const data = sheetIndex(take, plan, 'wave.png')
  assert.deepEqual(data.frames.map(frame => frame.mouth), ['M', 'M', 'A', 'A', 'A', 'rest'])
  track.startTime = 3
  assert.ok(sheetIndex(take, plan, 'wave.png').frames.every(frame => frame.mouth === 'rest'))
  const doc = sheetScene(take, plan, 'work 1', 'pilot')
  const text = serializeSceneFile(doc)
  assert.doesNotMatch(text + JSON.stringify(data), /hola\.wav|Hola|audioTracks|mouthCues|speech|cel-pilot|cel-scholar/)
  const ready = parseSceneFile(text)
  assert.equal(ready.generationPolicy, 'provided_only')
  assert.equal(ready.layers[0].source, '/api/v1/file/pilot-pose.png?workspace=work%201')
  assert.deepEqual(ready.layers[0].sequence, { kind: 'sheet', columns: 6, rows: 1, count: 6, fps: 24,
    source: '/api/v1/file/pilot-sheet.png?workspace=work%201', loop: 'once' })
})

test('acting sheets respect holds and stop on the last rendered frame', () => {
  const { scene, layer, actor } = voiced()
  delete actor.speech
  const take = { scene, layer, actor, seconds: 0 }
  const auto = sheetPlan(take)
  assert.deepEqual([auto.columns, auto.rows, auto.count, auto.fps, auto.duration], [6, 4, 24, 8, 3])
  assert.deepEqual(auto.samples.slice(0, 3), [0, .125, .25])
  const partial = sheetPlan({ ...take, seconds: 5.125 }, 999, 2)
  assert.deepEqual([partial.count, partial.columns, partial.rows, partial.duration], [11, 6, 2, .875])
  assert.equal(partial.samples.at(-1), 143 / 24)
  const single = sheetPlan({ ...take, seconds: 6 })
  assert.deepEqual(single.samples, [143 / 24])
  assert.ok(single.duration >= .1)
  assert.equal(sheetPlan({ ...take, seconds: -1 }, 0).count, 1)
  assert.equal(sheetPlan({ ...take, scene: { ...scene, duration: 24.5 / 24 }, seconds: 90 }).first, 23)
})
