import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { JSDOM } from 'jsdom'

Object.assign(globalThis, { React })
const dom = new JSDOM('<!doctype html><html><body /></html>', { url: 'http://localhost/' })
Object.assign(globalThis, {
  window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement,
  HTMLButtonElement: dom.window.HTMLButtonElement, HTMLSelectElement: dom.window.HTMLSelectElement, HTMLTextAreaElement: dom.window.HTMLTextAreaElement,
  File: dom.window.File, Event: dom.window.Event, MouseEvent: dom.window.MouseEvent, KeyboardEvent: dom.window.KeyboardEvent,
  MutationObserver: dom.window.MutationObserver, localStorage: dom.window.localStorage, ResizeObserver: class { observe() {} disconnect() {} },
})
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator })

const { cleanup, fireEvent, render, waitFor } = await import('@testing-library/react')
const { profileFrom } = await import('../src/features/characters/characterProfile.ts')
const drafts = await import('../src/features/characters/characterProfileDraft.ts')
const { pathInFolder } = await import('../src/features/characters/folderPath.ts')
const { CharacterPersonCreator } = await import('../src/features/characters/CharacterPersonCreator.tsx')
const { CharacterPersonEntry } = await import('../src/features/characters/CharacterPersonEntry.tsx')
const { CharacterFolderImport } = await import('../src/features/characters/CharacterFolderImport.tsx')
const { CharacterFiles } = await import('../src/features/characters/CharacterFiles.tsx')

type Call = { path: string; body?: Record<string, unknown> }
function serve(answer: (call: Call) => unknown): Call[] {
  const calls: Call[] = []
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const call: Call = { path: String(url), ...(typeof init?.body === 'string' ? { body: JSON.parse(init.body) } : {}) }
    calls.push(call)
    return new Response(JSON.stringify(answer(call) ?? {}), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch
  return calls
}
test.afterEach(() => { cleanup(); localStorage.clear() })

const rosa = { workspace: 'family', revision: 4, kit: { id: 'rosa', name: 'Rosa', revision: 2, personality: 'Shy', poses: {} } } as never

test('what was typed in the profile survives leaving Characters, and discarding it goes back to the saved one', async () => {
  serve(() => ({}))
  const first = render(<CharacterPersonCreator workspace="family" initial={rosa} />)
  fireEvent.change(first.getByLabelText('Name'), { target: { value: 'Rosa María' } })
  first.unmount()
  assert.deepEqual(drafts.keptDrafts('family'), [{ kitId: 'rosa', name: 'Rosa' }])
  assert.deepEqual(drafts.keptDrafts('other'), [])
  const again = render(<CharacterPersonCreator workspace="family" initial={rosa} />)
  assert.equal((again.getByLabelText('Name') as HTMLInputElement).value, 'Rosa María')
  fireEvent.click(again.getByText('Discard them'))
  assert.equal((again.getByLabelText('Name') as HTMLInputElement).value, 'Rosa')
  await waitFor(() => assert.deepEqual(drafts.keptDrafts('family'), []))
})

test('a recovered draft keeps what was saved elsewhere in the meantime', () => {
  const before = profileFrom({ id: 'rosa', name: 'Rosa', portraitPhotos: ['/a.png'] } as never)
  drafts.keepProfileDraft('family', 'rosa', { name: 'Rosa', value: { ...before, personality: 'Funny' }, original: before })
  const now = profileFrom({ id: 'rosa', name: 'Rosa', portraitPhotos: ['/a.png', '/b.png'] } as never)
  const value = drafts.recoverProfile('family', 'rosa', now)
  assert.equal(value.personality, 'Funny')
  assert.equal(value.photos.length, 2)
  drafts.clearProfileDraft('family', 'rosa')
  assert.equal(drafts.recoverProfile('family', 'rosa', now), now)
})

test('a recovered draft adds its photos to the ones saved meanwhile, and is not given to another character of the same name', () => {
  const kit = (...portraitPhotos: string[]) => profileFrom({ id: 'rosa', name: 'Rosa', portraitPhotos } as never)
  const before = kit('/a.png', '/b.png')
  drafts.keepProfileDraft('family', 'rosa', { name: 'Rosa', identityId: 'one', value: { ...before, photos: [before.photos[1], { url: '/mine.png', name: 'mine' }] }, original: before })
  const value = drafts.recoverProfile('family', 'rosa', kit('/a.png', '/b.png', '/agent.png'), 'one')
  assert.deepEqual(value.photos.map(photo => photo.url), ['/b.png', '/mine.png', '/agent.png'])
  const other = kit('/z.png')
  assert.equal(drafts.recoverProfile('family', 'rosa', other, 'two'), other)
})

test('words written for the old recording are not put on a new one', () => {
  const kit = (referenceAudio: string, transcript: string) => profileFrom({ id: 'rosa', name: 'Rosa',
    voice: { provider: 'local', model: 'voxcpm2_base', voiceId: 'reference', name: 'Rosa', referenceAudio, transcript, language: 'spanish' } } as never)
  const before = kit('/old.wav', 'hola')
  drafts.keepProfileDraft('family', 'rosa', { name: 'Rosa', value: { ...before, transcript: 'hola a todos' }, original: before })
  assert.equal(drafts.recoverProfile('family', 'rosa', before).transcript, 'hola a todos')
  const now = kit('/new.wav', 'buenas')
  assert.deepEqual([drafts.recoverProfile('family', 'rosa', now).transcript, drafts.recoverProfile('family', 'rosa', now).voice?.url], ['buenas', '/new.wav'])
})

test('a kept draft can be discarded without opening its character', async () => {
  serve(() => ({}))
  const empty = profileFrom()
  drafts.keepProfileDraft('family', 'gone', { name: 'Gone', value: { ...empty, name: 'x' }, original: empty })
  const view = render(<CharacterPersonEntry workspace="family" />)
  fireEvent.click(view.getByText('Discard them'))
  assert.equal(view.queryByText(/has unsaved changes/), null)
  assert.deepEqual(drafts.keptDrafts('family'), [])
})

test('the chosen folder is not taken for a person', () => {
  assert.equal(pathInFolder({ name: 'Rosa.jpg', webkitRelativePath: 'family/Rosa.jpg' }), 'Rosa.jpg')
  assert.equal(pathInFolder({ name: '1.jpg', webkitRelativePath: 'family/Leo/1.jpg' }), 'Leo/1.jpg')
  assert.equal(pathInFolder({ name: 'Rosa.jpg', webkitRelativePath: '' }), 'Rosa.jpg')
})

test('a folder shows who each file goes to, saves the people one by one and lets one out', async () => {
  let uploads = 0
  const calls = serve(({ path, body }) => {
    if (path.endsWith('/api/v1/upload')) { uploads += 1; return { url: `/api/v1/uploads/${uploads}.jpg`, filename: 'x', path: 'x' } }
    if (body?.dryRun) return { unassigned: [{ name: 'IMG_1.jpg', reason: 'no_person_name' }], people: [
      { name: 'Ana', exists: false, photos: ['Ana.jpg'] }, { name: 'Leo', exists: true, photos: ['Leo.jpg'] }, { name: 'Rosa', exists: false, photos: ['Rosa.jpg'] }] }
    const [{ name }] = body?.people as { name: string }[]
    return { unassigned: [], people: [name === 'Ana' ? { name, exists: false, status: 'failed', error: 'broken picture' } : { name, exists: false, status: 'created' }] }
  })
  const view = render(<CharacterFolderImport workspace="family" />)
  const input = view.container.querySelector('input[type=file]') as HTMLInputElement
  assert.equal(input.hasAttribute('webkitdirectory'), true)
  fireEvent.change(input, { target: { files: ['Ana.jpg', 'Leo.jpg', 'Rosa.jpg', 'IMG_1.jpg'].map(name => new File(['x'], name)) } })
  await view.findByText('Rosa')
  assert.equal(uploads, 0, 'the plan needs no upload')
  assert.ok(view.getByText(/IMG_1\.jpg: its name does not say whose it is/))
  fireEvent.click(view.getByLabelText(/Leo/))
  fireEvent.click(view.getByText('Add 2 people'))
  await view.findByText('Created')
  await view.findByText('broken picture')
  const saved = calls.filter(call => call.path.endsWith('/import') && !call.body?.dryRun)
  assert.deepEqual(saved.map(call => (call.body?.people as { name: string }[])[0].name), ['Ana', 'Rosa'])
  assert.deepEqual(saved[1].body?.files, [{ name: 'Rosa.jpg', url: '/api/v1/uploads/2.jpg' }])
  assert.ok(view.getByText('Add 1 person'), 'the one that failed can be tried again')
})

test('other files are added to the same character, photos join its photos and one can be taken out', async () => {
  const calls = serve(({ path }) => path.endsWith('/api/v1/upload') ? { url: '/api/v1/uploads/n.bin', filename: 'x', path: 'x' } : { character: {}, revision: 5, warnings: [] })
  let saved = 0
  const files = [{ url: '/api/v1/uploads/a.glb', kind: 'model3d', name: 'sitting.glb' }, { url: '/api/v1/uploads/b.pdf', kind: 'document', name: 'story.pdf' }]
  const row = { workspace: 'family', id: 'rosa', name: 'Rosa', pictures: [], voices: [], files } as never
  const view = render(<CharacterFiles row={row} control={{ revision: 4, kitRevision: 2, locked: false, onSaved: () => { saved += 1 } }} />)
  fireEvent.change(view.container.querySelector('input[type=file]') as HTMLInputElement, { target: { files: [new File(['x'], 'beach.JPG'), new File(['x'], 'jump.glb')] } })
  await waitFor(() => assert.equal(saved, 1))
  const add = calls.find(call => call.path.endsWith('/add'))
  assert.deepEqual([add?.body?.kitId, (add?.body?.photos as string[]).length, (add?.body?.files as { name: string }[])[0].name], ['rosa', 1, 'jump.glb'])
  fireEvent.click(view.getByLabelText('Remove sitting.glb'))
  await waitFor(() => assert.equal(saved, 2))
  assert.deepEqual((calls.at(-1)?.body?.files as { name: string }[]).map(file => file.name), ['story.pdf'])
  assert.equal(calls.at(-1)?.body?.kitRevision, 2)
})
