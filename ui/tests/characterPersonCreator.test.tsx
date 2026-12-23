import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { JSDOM } from 'jsdom'

Object.assign(globalThis, { React })

const dom = new JSDOM('<!doctype html><html><body /></html>', { url: 'http://localhost/' })
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  HTMLButtonElement: dom.window.HTMLButtonElement,
  HTMLInputElement: dom.window.HTMLInputElement,
  HTMLSelectElement: dom.window.HTMLSelectElement,
  HTMLTextAreaElement: dom.window.HTMLTextAreaElement,
  File: dom.window.File,
  Event: dom.window.Event,
  MouseEvent: dom.window.MouseEvent,
  KeyboardEvent: dom.window.KeyboardEvent,
  MutationObserver: dom.window.MutationObserver,
  localStorage: dom.window.localStorage,
  ResizeObserver: class { observe() {} disconnect() {} },
})
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator })

const made = (created: boolean) => ({
  created, workspace: 'here', revision: 3, character: { id: 'juanita', name: 'Juanita' },
  voice: { audio: '/api/v1/uploads/v.wav', seconds: 5, transcribed: true, transcript: 'hola a todos', language: 'spanish' },
  warnings: created ? [] : [{ code: 'exists', message: 'exists' }],
})

test('the form uploads photos and a voice, then posts one create with the same body as MCP characters.create', async () => {
  const { render, screen, fireEvent, waitFor, cleanup } = await import('@testing-library/react')
  const { CharacterPersonCreator } = await import('../src/features/characters/CharacterPersonCreator')
  const original = globalThis.fetch
  const posts: { url: string; body: unknown }[] = []
  let uploads = 0
  globalThis.fetch = async (url, init) => {
    const target = String(url)
    if (target.includes('/api/v1/upload')) {
      uploads += 1
      const name = uploads >= 2 ? 'v'+uploads+'.wav' : `p${uploads}.png`
      return Response.json({ filename: name, path: `/srv/uploads/${name}`, url: `/api/v1/uploads/${name}` })
    }
    posts.push({ url: target, body: JSON.parse(String(init?.body)) })
    return Response.json(made(true))
  }
  try {
    render(<CharacterPersonCreator workspace="here" />)
    const create = screen.getByRole('button', { name: 'Create' })
    assert.equal((create as HTMLButtonElement).disabled, true)
    assert.equal(create.getAttribute('title'), 'Give it a name first')
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' Juanita ' } })
    fireEvent.change(screen.getByLabelText('Who is it'), { target: { value: 'inspired' } })
    const photo = new File(['p'], 'cara.png', { type: 'image/png' })
    fireEvent.change(screen.getByLabelText('Add photos', { selector: 'input' }), { target: { files: [photo] } })
    await waitFor(() => assert.equal(screen.getAllByRole('img').length, 1))
    fireEvent.change(screen.getByLabelText('View'), { target: { value: 'left' } })
    const recording = new File(['v'], 'voz.mp3', { type: 'audio/mpeg' })
    fireEvent.change(screen.getByLabelText('Import a recording', { selector: 'input' }), { target: { files: [recording] } })
    await waitFor(() => screen.getByLabelText('What the recording says'))
    const transcript = screen.getByLabelText('What the recording says') as HTMLTextAreaElement
    const language = screen.getByLabelText('Language of the recording') as HTMLSelectElement
    fireEvent.change(transcript, { target: { value: 'previous recording' } })
    fireEvent.change(language, { target: { value: 'spanish' } })
    fireEvent.change(screen.getByLabelText('Import a recording', { selector: 'input' }), { target: { files: [recording] } })
    await waitFor(() => assert.equal(transcript.value, ''))
    assert.equal(language.value, 'auto')
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(() => screen.getByText('Juanita is ready.'))
    assert.deepEqual(posts, [{ url: '/api/v1/character-kits/create', body: {
      workspace: 'here', name: 'Juanita', personKind: 'inspired', photos: ['/api/v1/uploads/p1.png'], photoTags: [{ view: 'left' }], voice: { audio: '/api/v1/uploads/v3.wav' },
    } }])
    assert.ok(screen.getByText(/Transcript written by Whisper: «hola a todos»/))
  } finally { globalThis.fetch = original; cleanup() }
})

test('the Wizard capability resolves only local URLs and adds to the character without losing anything', async () => {
  const { registerCharacterCreateCapabilities, executeCreateCharacter } = await import('../src/features/agent/characterCreateCapabilities')
  const registered: { name: string; resolve: (raw: Record<string, unknown>) => unknown }[] = []
  registerCharacterCreateCapabilities(((spec: { name: string; resolve: (raw: Record<string, unknown>) => unknown }) => { registered.push(spec) }) as never)
  const capability = registered[0]
  assert.equal(capability.name, 'create_character')
  assert.equal(capability.resolve({ type: 'create_character', name: '  ' }), null)
  const action = capability.resolve({
    type: 'create_character', name: 'Juanita', person_kind: 'real',
    photos: ['/api/v1/uploads/a.png', 'https://example.com/b.png', '/api/v1/file/c.png?workspace=w'],
    voice_audio: 'file:///tmp/v.wav', transcript: 'hola',
  }) as Parameters<typeof executeCreateCharacter>[0]
  const original = globalThis.fetch
  const bodies: unknown[] = []
  const nothing = { photos: 0, files: 0, models3d: [], texts: [], voice: false, favorite: false, kind: false }
  let answer: object = { ...made(false), warnings: [], updated: false, added: nothing }
  globalThis.fetch = async (_url, init) => { bodies.push(JSON.parse(String(init?.body))); return Response.json(answer) }
  try {
    for (const invalid of [action, ...[
      { photos: ['https://example.com/photo.png'] }, { voice_audio: 'file:///v.wav' }, { photos: 'bad' },
      { photos: Array(501).fill('/api/v1/uploads/a.png') }, { photo_tags: [{ view: 'left' }] }, { transcript: 'no audio' },
    ].map(fields => capability.resolve({ name: 'Juanita', ...fields }) as typeof action)]) {
      await assert.rejects(executeCreateCharacter(invalid, 'here'), /Nothing was saved/)
    }
    const valid = capability.resolve({ name: 'Juanita', photos: ['/api/v1/uploads/a.png'], photo_tags: [{ view: 'front' }], voice_audio: '/api/v1/uploads/v.wav' }) as typeof action
    const outcome = await executeCreateCharacter(valid, 'here')
    assert.deepEqual(bodies, [{ workspace: 'here', name: 'Juanita', photos: ['/api/v1/uploads/a.png'], photoTags: [{ view: 'front' }], voice: { audio: '/api/v1/uploads/v.wav' } }])
    assert.equal(outcome.message, 'Juanita already has all of this; nothing was changed. Whisper heard: «hola a todos».')
    answer = { ...made(false), voice: null, warnings: [], updated: true, added: { ...nothing, photos: 2, texts: ['personality'] } }
    assert.equal((await executeCreateCharacter(valid, 'here')).message, 'Juanita already existed; added 2 photo(s), personality.')
    bodies.pop()
    assert.deepEqual(outcome.target, { kind: 'character_kit', id: 'juanita', title: 'Juanita' })
  } finally { globalThis.fetch = original }
})

test('load a kit from another workspace, review two batches of images and update only that profile', async () => {
  const { render, screen, fireEvent, waitFor, cleanup } = await import('@testing-library/react')
  const { CharacterPersonEntry } = await import('../src/features/characters/CharacterPersonEntry')
  const original = globalThis.fetch
  const kit = { id: 'hero', identityId: 'aa', name: 'Cora', personKind: 'fictional', lookNotes: 'Original',
    personality: 'Patient', portraitPhotos: Array.from({ length: 8 }, (_, i) => '/api/v1/uploads/' + i + '.png') }
  const requests: Record<string, unknown>[] = []
  const patches: Record<string, unknown>[] = []
  globalThis.fetch = async (url, init) => {
    const target = new URL(String(url), 'http://localhost')
    if (target.pathname.endsWith('/references')) {
      assert.equal(target.searchParams.get('workspace'), '*')
      assert.equal(target.searchParams.has('pictures_only'), false)
      return Response.json({ total: 1, characters: [{ ...kit, workspace: 'series' }] })
    }
    if (target.pathname.endsWith('/library')) {
      assert.equal(target.searchParams.get('workspace'), 'series')
      return Response.json({ kits: { hero: kit }, revision: 6 })
    }
    const body = JSON.parse(String(init?.body))
    if (target.pathname.endsWith('/llm/generate')) {
      requests.push(body)
      return Response.json({ text: requests.length === 1 ? 'Round glasses' : 'Round amber glasses' })
    }
    assert.equal(target.pathname, '/api/v1/character-kits/library/kits/hero/profile')
    assert.equal(init?.method, 'PATCH')
    patches.push(body)
    return Response.json({ updated: true, workspace: 'series', revision: 7, character: { ...kit, ...body }, warnings: [] })
  }
  try {
    render(<CharacterPersonEntry workspace="other" />)
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
    click('Load character')
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Cora' } })
    fireEvent.click(await screen.findByRole('button', { name: /Cora.*series/ }))
    await screen.findByDisplayValue('Patient')
    assert.equal(patches.length, 0)
    click('Describe from photos')
    const suggestion = await screen.findByDisplayValue('Round amber glasses')
    assert.equal(requests.length, 2)
    assert.deepEqual(requests.map(body => (body.media as unknown[]).length), [4, 4])
    assert.match(String(requests[1].prompt), /Round glasses/)
    assert.ok(screen.getByDisplayValue('Original'))
    fireEvent.change(suggestion, { target: { value: 'Gold frames' } })
    click('Use as physical description')
    click('Save changes')
    await waitFor(() => screen.getByText('Saved the profile for Cora.'))
    assert.deepEqual(patches, [{ workspace: 'series', name: 'Cora', personKind: 'fictional', baseRevision: 6,
      lookNotes: 'Gold frames', personality: 'Patient' }])
  } finally { globalThis.fetch = original; cleanup() }
})

test('crop size is proportional, bounded on enlargement and leaves the original dimensions by default', async () => {
  const { cropSize } = await import('../src/lib/imageCrop')
  const crop = { x: 10, y: 30, width: 3000, height: 1500 }
  assert.deepEqual(cropSize(crop), { width: 3000, height: 1500 })
  assert.deepEqual(cropSize(crop, 50), { width: 1500, height: 750 })
  assert.deepEqual(cropSize(crop, 200), { width: 4096, height: 2048 })
})
