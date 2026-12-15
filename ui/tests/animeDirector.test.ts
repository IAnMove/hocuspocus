import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { canPaintShot, celStarter } from '../src/lib/scene2d/cel/studio'
import { flight } from '../src/lib/scene2d/cel/fireflies'
import { brushTrail } from '../src/lib/scene2d/cel/brush'
import { parseCel } from '../src/lib/scene2d/cel/contract'
import { backbone, orbit, whaleWindow } from '../src/lib/scene2d/cel/whale'
import { actorOffset } from '../src/lib/scene2d/cel/stride'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' })
Object.assign(globalThis, { window: dom.window, document: dom.window.document, Event: dom.window.Event,
  localStorage: dom.window.localStorage, sessionStorage: dom.window.sessionStorage })
const { readScript, recordDraft, rehearse, retakeDraft, scriptFields, takesFor, timeGesture } = await import('../src/features/scene2d/cel/animeDirector')
const { actorScript, rememberScript } = await import('../src/features/scene2d/cel/lastScript')
const original = globalThis.fetch
test.afterEach(() => { globalThis.fetch = original; localStorage.clear() })

const source = { story: { title: 'Moon', lines: [{ who: 'A', text: 'Ready?' }] } }

test('a running or walking entrance reaches the same standing mark on both sides of the frame', () => {
  for (const [action, anchorTime] of [['run', 1.5], ['walk', 2.75]] as const) {
    for (const facing of ['left', 'right'] as const) {
      const layer = celStarter(1280, 720).layers.find(l => l.cel?.kind === 'actor')!
      layer.cel = { kind: 'actor', facing, anchorTime, inPlace: false, beats: [
        { time: 0, action }, { time: anchorTime, action: 'rest' },
      ] }
      assert.ok(actorOffset(layer, 0, 24)!.x * (facing === 'left' ? 1 : -1) > 0)
      assert.equal(actorOffset(layer, anchorTime, 24)!.x, 0)
      assert.equal(actorOffset(layer, anchorTime + 1, 24)!.x, 0)
    }
  }
})

test('a whale crosses the frame in either direction and its joints are seekable', () => {
  assert.doesNotThrow(() => parseCel({ kind: 'whale', wind: -1, period: 16 }))
  const normal = orbit(3, 16, 1778, 1)
  assert.equal(orbit(3, 16, 1778, -1).x, -normal.x)
  assert.equal(orbit(8, 16, 1778, 1).x, 0)
  assert.ok(orbit(9, 16, 1778, 1).x < 0 && normal.x > 0)
  assert.deepEqual(normal, orbit(19, 16, 1778, 1))
  assert.notEqual(backbone(7).tip, backbone(7.5).tip)
  assert.deepEqual(backbone(9), backbone(9))
})

test('the preview follows the whole whale and its wake at both edges without resizing the surface', () => {
  for (const aspect of [9 / 16, 1, 16 / 9]) {
    for (const wind of [-1, 1]) {
      const plate = { kind: 'whale' as const, wind, period: 16, shift: -2 }
      const start = whaleWindow(plate, 2, aspect)
      for (const t of [.5, 3, 7, 9.5, 15]) {
        const box = whaleWindow(plate, 2 + t, aspect)
        const pose = orbit(t, 16, aspect * 1000, wind)
        assert.equal(box.width, start.width)
        assert.equal(box.height, start.height)
        for (const x of [-520, 610, 1325]) {
          const pixel = (pose.x + x * pose.size * wind) / (aspect * 1000)
          assert.ok(Math.abs(pixel - box.x) < box.width / 2)
        }
      }
      const still = { ...plate, reducedMotion: true }
      assert.deepEqual(whaleWindow(still, 2, aspect), whaleWindow(plate, 10, aspect))
    }
  }
})

const image = {
  key: 'background', command: { version: 2, operation: 'generation.image', intent_id: 'anime-' + 'a'.repeat(32),
    input: { workspace: 'moon', params: { model_type: 'qwen_image_21_turbo', prompt: 'The sea', seed: 33,
      resolution: '1536x864', num_inference_steps: 8, guidance_scale: 1 } } },
}
const speech = {
  key: 'voice-01', command: { version: 2, operation: 'generation.speech', intent_id: 'anime-' + 'b'.repeat(32),
    input: { workspace: 'moon', params: { model_type: 'qwen3_tts_customvoice', model_mode: 'vivian', prompt: 'Ready?',
      alt_prompt: 'Quiet', duration_seconds: 25, seed: 34, temperature: .72, audio_prompt_type: '', resolution: '1280x720',
      num_inference_steps: 0, guidance_scale: 1, generation_mode: 'audio', video_length: 0, image_mode: 0, _audio_sub_mode: 'speech' } } },
}
function prepared(media: unknown[] = []) {
  return Response.json({ status: 'completed', result: { state: 'prepared', document: celStarter(480, 270), warnings: [],
    mode: 'rehearsal', cuts: [{ start: 0 }], media } })
}

function admission(replayed = false) {
  const cmd = speech.command
  return { receipt: { version: 1, commandVersion: 2, fingerprintVersion: 2, contentFingerprint: 'd'.repeat(64),
    commandId: cmd.intent_id, operation: cmd.operation, status: 'queued', taskIds: ['task-1'], entities: [],
    artifacts: [], pipelineIds: [], result: { task_id: 'task-1', job_id: 'job-1', workspace: 'moon', status: 'queued' } },
  replayed }
}

test('a visible reflected light option stays opt-in when changing the moment or rehearsing again', () => {
  const box = document.createElement('fieldset')
  box.innerHTML = '<select name="moment"><option>fireflies</option></select><input name="reflectedLight" type="checkbox">'
  const checkbox = box.querySelector('input')!
  assert.equal(scriptFields(box).get('moment'), 'fireflies')
  assert.equal(scriptFields(box).has('reflectedLight'), false)
  checkbox.checked = true
  assert.equal(scriptFields(box).has('reflectedLight'), true)
  checkbox.checked = false
  assert.equal(scriptFields(box).has('reflectedLight'), false)
  checkbox.remove()
  assert.equal(scriptFields(box).has('reflectedLight'), false)
})

test('the editor accepts a small dialogue or JSON, keeping the workspace out of the imported script', () => {
  assert.deepEqual(readScript('A: Ready?\r\n', { story: { title: 'Moon' } }, 'bad'), source)
  assert.deepEqual(readScript(JSON.stringify(source.story), {}, 'bad'), source)
  const wrapped = { operation: 'scenes.anime.direct', input: { ...source, full: true, workspace: 'elsewhere' } }
  assert.deepEqual(readScript(JSON.stringify(wrapped), {}, 'bad'), source)
  const sample = readScript('{"story":"anime-sky","workspace":"elsewhere","seed":25}', {}, 'bad')
  assert.equal((sample.story as { lines: unknown[] }).lines.length, 9)
  assert.equal(sample.seed, 25)
  assert.equal(sample.workspace, undefined)
  assert.throws(() => readScript('{"story":"../file.json"}', {}, 'bad'))
  assert.throws(() => readScript('A: One\nmissing role', {}, 'bad'))
  assert.throws(() => readScript('A: Two\n'.repeat(21), {}, 'bad'))
  rememberScript('moon', source)
  assert.deepEqual(actorScript('moon'), source)
  assert.equal(actorScript('other'), undefined)
})

test('rehearsal stays read-only and optional synthesis submits just the selected family', async () => {
  const calls: string[] = []
  const controller = new AbortController()
  globalThis.fetch = async (url, init) => {
    const path = String(url).split('?')[0]
    calls.push(path)
    if (path === '/api/v1/generation/commands') {
      assert.deepEqual(JSON.parse(String(init?.body)), speech.command)
      return Response.json(admission())
    }
    if (path.endsWith('/receipt')) {
      return Response.json({ ...admission(), path: 'real.wav', task: { id: 'task-1', status: 'completed' } })
    }
    const { input, operation } = JSON.parse(String(init?.body))
    assert.equal(operation, 'scenes.anime.direct')
    assert.equal(input.full, true)
    assert.equal(input.workspace, 'moon')
    if (calls.length > 1) assert.deepEqual(input.assets, { takes: ['real.wav'] })
    return prepared(calls.length === 1 ? [image, speech] : [image])
  }
  const draft = await rehearse(source, 'moon', controller.signal)
  assert.equal(calls.length, 1)
  const edit = await recordDraft(draft, 'moon', false, true, controller.signal, () => undefined)
  assert.equal(edit.media.length, 1)
  assert.deepEqual(calls, ['/api/v1/scenes/templates/commands', '/api/v1/generation/commands',
    '/api/v1/generation/commands/receipt', '/api/v1/scenes/templates/commands'])
})

for (const replayed of [true, false]) {
  test('cancellation while awaiting acknowledgement respects ownership, replayed=' + replayed, async () => {
    const controller = new AbortController()
    let cancels = 0
    globalThis.fetch = async url => {
      if (String(url).endsWith('/templates/commands')) return prepared([speech])
      if (String(url).includes('/tasks/task-1/cancel?workspace=moon')) {
        cancels++
        return Response.json({ task: {} })
      }
      controller.abort()
      return Response.json(admission(replayed))
    }
    const draft = await rehearse(source, 'moon', controller.signal)
    await assert.rejects(recordDraft(draft, 'moon', false, true, controller.signal, () => undefined), /abort/i)
    assert.equal(cancels, replayed ? 0 : 1)
  })
}

test('job plans cannot jump workspaces or change providers', async () => {
  const wrong = structuredClone(speech)
  wrong.command.input.workspace = 'other'
  globalThis.fetch = async () => prepared([wrong])
  await assert.rejects(rehearse(source, 'moon', new AbortController().signal), /Unexpected/)
  wrong.command.input.workspace = 'moon'
  wrong.command.input.params.model_type = 'qwen3_tts_base'
  await assert.rejects(rehearse(source, 'moon', new AbortController().signal), /Invalid anime voice/)
})

test('recording one pickup keeps the other voices and paintings unchanged, even after undo', async () => {
  const signal = new AbortController().signal
  const before = { ...source, story: { ...source.story, lines: [{ who: 'B', text: 'Wait.' }, ...source.story.lines] },
    language: 'en', cast: { A: { name: 'Lou' } }, assets: { background: 'night.png', takes: ['b.wav', 'a.wav'] } }
  const snapshot = structuredClone(before)
  let submissions = 0
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('/receipt')) {
      return Response.json({ ...admission(), path: 'a2.wav', task: { id: 'task-1', status: 'completed' } })
    }
    const body = JSON.parse(String(init?.body))
    if (String(url).endsWith('/generation/commands')) {
      submissions++
      assert.deepEqual(body, speech.command)
      return Response.json(admission())
    }
    const { story, assets } = body.input
    assert.equal(assets.background, 'night.png')
    if (!assets.takes) {
      assert.equal(story.lines.some((row: { take?: number }) => row.take === 2), true)
      return prepared([image, speech, { ...speech, key: 'voice-02' }])
    }
    const json = await prepared().json()
    json.result.mode = 'recorded'
    return Response.json(json)
  }
  const draft = await rehearse(before, 'moon', signal)
  assert.equal(takesFor(draft)[1].speaker, 'Lou')
  const change = await retakeDraft(draft, 'moon', 1, signal)
  assert.deepEqual(takesFor(change).map(row => row.file), ['b.wav', 'a2.wav'])
  assert.equal(takesFor(change)[1].take, 2)
  assert.deepEqual(draft.source, snapshot)
  await assert.rejects(retakeDraft(draft, 'moon', 2, signal))
  await assert.rejects(retakeDraft(draft, 'moon', 0, signal))
  assert.equal(submissions, 1)
})

test('a repeated line uses one generation receipt and keeps both speech positions', async () => {
  const { signal } = new AbortController()
  let jobs = 0
  const repeat = { ...speech, key: 'voice-02' }
  globalThis.fetch = async (url, init) => {
    const path = String(url).split('?')[0]
    if (path === '/api/v1/generation/commands') { jobs++; return Response.json(admission()) }
    if (path.endsWith('/receipt')) {
      return Response.json({ ...admission(), path: 'echo.wav', task: { id: 'task-1', status: 'completed' } })
    }
    if (jobs) assert.deepEqual(JSON.parse(String(init?.body)).input.assets.takes, ['echo.wav', 'echo.wav'])
    return prepared(jobs ? [] : [speech, repeat])
  }
  const draft = await rehearse({ story: { ...source.story, lines: [...source.story.lines, ...source.story.lines] } }, 'moon', signal)
  await recordDraft(draft, 'moon', false, true, signal, () => undefined)
  assert.equal(jobs, 1)
})

test('a bounded pressure stroke starts and stops in place and preserves its geometry when seeking', () => {
  const stroke = [{ x: -.4, y: .2, pressure: .3 }, { x: 0, y: -.6, pressure: .8 }, { x: .6, y: .2, pressure: 0 }]
  assert.doesNotThrow(() => parseCel({ kind: 'brush', stroke }))
  assert.throws(() => parseCel({ kind: 'snow', stroke }))
  assert.throws(() => parseCel({ kind: 'brush', stroke: [stroke[0]] }))
  assert.throws(() => parseCel({ kind: 'brush', stroke: [...stroke, { x: 0, y: 1.1 }] }))
  assert.throws(() => parseCel({ kind: 'brush', stroke: [...stroke, { x: 0, y: 0, href: 'file.txt' }] }))
  const path = brushTrail(stroke, 1)
  const halfway = brushTrail(stroke, .5)
  assert.deepEqual(path.slice(0, halfway.length), halfway)
  assert.deepEqual(brushTrail(stroke, -1), path.slice(0, 1))
  assert.equal(halfway.at(-1)?.y, -150)
  assert.equal(path.at(-1)?.radius, 0)
  assert.equal(path.at(-1)?.x, 150)
})

test('the shot monitor accepts exact local paintings but never requests arbitrary URLs', () => {
  const scene = celStarter(480, 270)
  const layer = scene.layers[0]
  Object.assign(layer, { type: 'image', source: '/api/v1/file/plate.png?workspace=moon' })
  assert.ok(canPaintShot(scene))
  layer.source = 'https://example.com/plate.png'
  assert.equal(canPaintShot(scene), false)
})

test('key lighting is optional and flight is deterministic, seekable and starts at the anchor', () => {
  assert.throws(() => parseCel({ kind: 'actor', lighting: 'unknown' }))
  assert.deepEqual(parseCel({ kind: 'actor', lighting: 'dawn' }), { kind: 'actor', lighting: 'dawn' })
  const a = flight(5, 0, 0, 12, 1800, .7)
  assert.equal(a.x, 0)
  assert.equal(a.alpha, 0)
  const b = flight(5, 2, 8, 12, 1800, .7)
  assert.ok(b.alpha > .5)
  assert.deepEqual(flight(5, 2, 8, 12, 1800, .7), b)
  assert.notDeepEqual(flight(85, 2, 8, 12, 1800, .7), b)
})


test('retime one gesture on existing takes and anchor shot notes only after checking the new cut', async () => {
  const signal = new AbortController().signal
  const scene = celStarter(480, 270), frames = Math.round(scene.duration * 24)
  const prior = 'a'.repeat(64), next = 'b'.repeat(64)
  const overrides = [{ shot: 1, motion: 'hold' }]
  const assets = { takes: ['voice.wav'] }
  const input = { ...source, assets, director: { revision: prior, overrides } }
  let calls = 0, angle = 'close'
  globalThis.fetch = async (target, init) => {
    calls++
    assert.equal(target, '/api/v1/scenes/templates/commands')
    const command = JSON.parse(String(init?.body))
    assert.equal(command.operation, 'scenes.anime.direct')
    assert.deepEqual(command.input.assets, assets)
    const delayed = command.input.story.lines[0].afterPause
    const revision = delayed ? next : prior
    const notes = command.input.director
    if (notes.overrides.length) {
      assert.deepEqual(notes.overrides, overrides)
      assert.equal(notes.revision, revision)
    } else assert.equal(notes.revision, undefined)
    const shot = { shot: 1, line: 1, lines: [1], startFrame: 0, endFrame: frames, angle,
      review: { issues: [], checkedFrames: frames }, motion: 'hold',
      ...(delayed && { gestureCue: { source: 'voice', frame: 24 } }) }
    const director = { shots: [shot], revision, fps: 24, frames, style: 'auto', scenery: 'auto' }
    return Response.json({ status: 'completed', result: { state: 'prepared', document: scene,
      mode: 'recorded', warnings: [], cuts: [{ start: 0 }], media: [], director } })
  }
  const draft = await rehearse(input, 'moon', signal)
  const timed = await timeGesture(draft, 1, 'moon', signal)
  assert.deepEqual(timed.director?.shots[0].gestureCue, { source: 'voice', frame: 24 })
  assert.deepEqual(timed.source.director, { revision: next, overrides })
  assert.deepEqual(draft.source, input)
  assert.equal(calls, 3)
  const original = await timeGesture(timed, 1, 'moon', signal)
  assert.deepEqual(original.source, input)
  assert.equal(calls, 5)
  angle = 'two'
  await assert.rejects(timeGesture(draft, 1, 'moon', signal))
  assert.equal(calls, 6)
})
