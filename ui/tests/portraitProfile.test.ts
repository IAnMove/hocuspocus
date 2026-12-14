import test from 'node:test'
import assert from 'node:assert/strict'
import { createCharacterKit, type CharacterKitAsset } from '../src/lib/characterKit'
import { applyPortrait, changePortrait, portraitFrom, portraitPrompt } from '../src/features/characters/portraitProfile'

const drawing: CharacterKitAsset = { id: 'preview', name: 'result.png', source: '/api/v1/file/result.png',
  reviewState: 'approved', kind: 'image', alphaStatus: 'unknown' }
const portrait = { description: 'Round glasses', photos: ['a', 'b'], drawing }

test('a saved character keeps approved drawings, rig and voice while a new pose awaits review', () => {
  const kit = createCharacterKit('Luma')
  kit.base = { ...drawing, id: 'base' }
  const created = applyPortrait(kit, portrait)
  assert.equal(created.base, kit.base)
  // A readable pose name, not the random asset id; saving again keeps the same pose.
  assert.deepEqual(Object.keys(created.poses), ['portrait'])
  assert.equal(created.poses.portrait.reviewState, 'pending')
  assert.equal(kit.poses.portrait, undefined)
  assert.deepEqual(Object.keys(applyPortrait(created, portrait).poses), ['portrait'])
  const another = applyPortrait(created, { ...portrait, drawing: { ...drawing, id: 'second' } })
  assert.deepEqual(Object.keys(another.poses), ['portrait', 'portrait-2'])
  assert.deepEqual(portraitFrom(created), { description: 'Round glasses', photos: ['a', 'b'] })
  assert.equal(applyPortrait(createCharacterKit('New'), portrait).base?.reviewState, 'pending')
  assert.equal(applyPortrait(created, { photos: [], description: '' }).portraitPhotos, undefined)
})

test('changing the primary reference or appearance invalidates a preview', () => {
  assert.equal(changePortrait(portrait, { photos: ['b', 'a'] }).drawing, undefined)
  assert.equal(changePortrait(portrait, { description: 'Golden jacket' }).drawing, undefined)
  assert.equal(changePortrait(portrait, { photos: ['a'] }).drawing, drawing)
  assert.match(portraitPrompt(portrait, '2d'), /2D.*Round glasses/)
  assert.match(portraitPrompt(portrait, '3d'), /A-pose.*Round glasses/)
})

test('local drawing uses only the chosen portrait, then the mesh receives only the resulting drawing', async t => {
  const { JSDOM } = await import('jsdom')
  const dom = new JSDOM('<!doctype html><html><body /></html>', { url: 'http://localhost/' })
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage,
    sessionStorage: dom.window.sessionStorage, Event: dom.window.Event, CustomEvent: dom.window.CustomEvent })
  window.matchMedia = () => ({ matches: false }) as MediaQueryList
  const { useStore } = await import('../src/stores/useStore')
  const { drawPortrait, meshPortrait } = await import('../src/features/characters/portraitGeneration')
  const original = globalThis.fetch
  t.after(() => { globalThis.fetch = original; dom.window.close() })
  const model = 'qwen_image_edit'
  useStore.setState({ activeWorkspace: 'book', loadOutputs: async () => {},
    models: [{ model_type: model, family: 'qwen', supports_ref_images: true, is_downloaded: true } as never] })
  const posts: Record<string, unknown>[] = []
  globalThis.fetch = async (input, init) => {
    const url = String(input)
    if (init?.method === 'POST') posts.push(JSON.parse(String(init.body)))
    if (url.startsWith('/api/v1/defaults/')) return Response.json({})
    if (url === '/api/v1/generate') return Response.json({ job_id: 'drawing' })
    if (url === '/api/v1/status/drawing') return Response.json({ status: 'completed', output_files: ['turn.png'] })
    if (url === '/api/v1/model3d/generate') return Response.json({ status: 'completed', filename: 'turn.glb' })
    throw new Error('Unexpected request ' + url)
  }
  const controller = new AbortController()
  const draft = { photos: ['a', 'b'].map(id => '/api/v1/uploads/' + id.repeat(32) + '.png'), description: 'Round glasses' }
  const picture = await drawPortrait(draft, '3d', 'book', model, controller.signal)
  assert.deepEqual(posts[0].image_refs, [draft.photos[0]])
  assert.equal(posts[0].canonical_image_refs, true)
  assert.match(String(posts[0].prompt), /Round glasses/)
  await assert.rejects(meshPortrait(picture, 'other', controller.signal, () => {}), /workspace/)
  const mesh = await meshPortrait(picture, 'book', controller.signal, () => {})
  assert.equal(mesh.url, '/api/v1/file/turn.glb?workspace=book')
  assert.deepEqual(posts[1].images, { front: 'turn.png' })
  assert.equal(posts[1].provider, 'local')
  assert.doesNotMatch(JSON.stringify(posts[1]), /uploads|voice/)
})

test('cancelling the mesh also cancels the GPU job, not only the polling', async t => {
  const { JSDOM } = await import('jsdom')
  const dom = new JSDOM('<!doctype html><html><body /></html>', { url: 'http://localhost/' })
  Object.assign(globalThis, { window: dom.window, document: dom.window.document })
  const { meshPortrait } = await import('../src/features/characters/portraitGeneration')
  const original = globalThis.fetch
  t.after(() => { globalThis.fetch = original; dom.window.close() })
  const calls: string[] = []
  globalThis.fetch = async (input, init) => {
    const url = String(input)
    calls.push(`${init?.method ?? 'GET'} ${url}`)
    if (url === '/api/v1/model3d/generate') return Response.json({ job_id: 'mesh-1', status: 'running', progress: 0.37 })
    if (url === '/api/v1/model3d/jobs/mesh-1/cancel') return Response.json({ job_id: 'mesh-1', status: 'cancelled' })
    throw new Error('Unexpected request ' + url)
  }
  const controller = new AbortController()
  const picture = { ...drawing, name: 'turn.png', source: '/api/v1/file/turn.png?workspace=book', workspace: 'book' }
  const seen: number[] = []
  await assert.rejects(meshPortrait(picture, 'book', controller.signal, progress => { seen.push(progress); controller.abort() }))
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.deepEqual(seen, [0.37])
  assert.ok(calls.includes('POST /api/v1/model3d/jobs/mesh-1/cancel'), calls.join(', '))
})


test('aborting a pending status request immediately cancels the portrait mesh once', async t => {
  const { JSDOM } = await import('jsdom')
  const dom = new JSDOM('<!doctype html><html><body /></html>', { url: 'http://localhost/' })
  Object.assign(globalThis, { window: dom.window, document: dom.window.document })
  const { meshPortrait } = await import('../src/features/characters/portraitGeneration')
  const original = globalThis.fetch
  t.after(() => { globalThis.fetch = original; dom.window.close() })
  const controller = new AbortController()
  const picture = { ...drawing, name: 'turn.png', source: '/api/v1/file/turn.png?workspace=book', workspace: 'book' }
  const calls: string[] = []
  let cancellation: RequestInit | undefined
  globalThis.fetch = async (input, init) => {
    const url = String(input)
    calls.push(url)
    if (url.endsWith('/generate')) return Response.json({ job_id: 'busy', status: 'running', progress: 0.1 })
    if (url.endsWith('/status/busy')) {
      assert.equal(init?.signal, controller.signal)
      return new Promise<Response>((_, reject) => {
        controller.signal.addEventListener('abort', () => reject(controller.signal.reason), { once: true })
        controller.abort()
      })
    }
    if (url.endsWith('/busy/cancel')) {
      cancellation = init
      return Response.json({ job_id: 'busy', status: 'cancelled' })
    }
    throw new Error('Unexpected request ' + url)
  }
  await assert.rejects(meshPortrait(picture, 'book', controller.signal, () => {}), { name: 'AbortError' })
  // An already closed editor must never start another mesh.
  await assert.rejects(meshPortrait(picture, 'book', controller.signal, () => {}), { name: 'AbortError' })
  assert.equal(cancellation?.method, 'POST')
  assert.ok(!cancellation?.signal?.aborted)
  assert.deepEqual(calls, ['/api/v1/model3d/generate', '/api/v1/model3d/status/busy', '/api/v1/model3d/jobs/busy/cancel'])
})

test('photo labels follow their URL through reordering, deletion and clearing', () => {
  const kit = createCharacterKit('Luma')
  const saved = applyPortrait(kit, { description: '', photos: ['a', 'b'], tags: { a: { view: 'front' }, b: { style: '3d' } } })
  const reordered = applyPortrait(saved, { ...portraitFrom(saved), photos: ['b', 'a'] })
  assert.deepEqual(reordered.portraitTags, saved.portraitTags)
  const removed = applyPortrait(reordered, { ...portraitFrom(reordered), photos: ['b'] })
  assert.deepEqual(removed.portraitTags, { b: { style: '3d' } })
  assert.deepEqual(applyPortrait(removed, { ...portraitFrom(removed), tags: {} }).portraitTags, {})
})

test('personality stays separate from art prompts and old drawings resolve against their owner', async () => {
  const { profileArtwork } = await import('../src/features/characters/characterProfile')
  const kit = createCharacterKit('Luz', 'cutout')
  kit.base = { ...drawing, source: 'old drawing.png' }
  const value = { ...portrait, personality: 'Patient and kind' }
  const saved = applyPortrait(kit, value)
  assert.equal(portraitFrom(saved).personality, 'Patient and kind')
  assert.equal(portraitPrompt(value, '2d').includes('Patient'), false)
  assert.equal(applyPortrait(saved, { ...value, personality: '' }).personality, undefined)
  assert.equal(profileArtwork('story', kit)?.source, '/api/v1/file/old%20drawing.png?workspace=story')
  kit.base = { ...drawing, workspace: 'original' }
  assert.equal(profileArtwork('story', kit)?.source, '/api/v1/file/result.png?workspace=original')
})
