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

test('the Wizard capability resolves only local URLs and calls the same route', async () => {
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
  globalThis.fetch = async (_url, init) => { bodies.push(JSON.parse(String(init?.body))); return Response.json(made(false)) }
  try {
    for (const invalid of [action, ...[
      { photos: ['https://example.com/photo.png'] }, { voice_audio: 'file:///v.wav' }, { photos: 'bad' },
      { photos: Array(9).fill('/api/v1/uploads/a.png') }, { photo_tags: [{ view: 'left' }] }, { transcript: 'no audio' },
    ].map(fields => capability.resolve({ name: 'Juanita', ...fields }) as typeof action)]) {
      await assert.rejects(executeCreateCharacter(invalid, 'here'), /Nothing was saved/)
    }
    const valid = capability.resolve({ name: 'Juanita', photos: ['/api/v1/uploads/a.png'], photo_tags: [{ view: 'front' }], voice_audio: '/api/v1/uploads/v.wav' }) as typeof action
    const outcome = await executeCreateCharacter(valid, 'here')
    assert.deepEqual(bodies, [{ workspace: 'here', name: 'Juanita', photos: ['/api/v1/uploads/a.png'], photoTags: [{ view: 'front' }], voice: { audio: '/api/v1/uploads/v.wav' } }])
    assert.equal(outcome.message, 'Juanita already exists; nothing was changed.')
    assert.deepEqual(outcome.target, { kind: 'character_kit', id: 'juanita', title: 'Juanita' })
  } finally { globalThis.fetch = original }
})
