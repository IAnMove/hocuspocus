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
  Event: dom.window.Event,
  MouseEvent: dom.window.MouseEvent,
  KeyboardEvent: dom.window.KeyboardEvent,
  MutationObserver: dom.window.MutationObserver,
  localStorage: dom.window.localStorage,
  sessionStorage: dom.window.sessionStorage,
  ResizeObserver: class { observe() {} disconnect() {} },
})
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator })

const pose = { role: 'pose', id: 'wave', label: 'wave', url: '/api/v1/file/old-wave.png?workspace=series' }
const index = [
  { workspace: 'here', id: 'cora', identityId: 'a'.repeat(32), name: 'Cora', style: 'cutout', createdAt: '2026-12-20T00:00:00Z', createdAtExact: true,
    useCount: 0, lastUsedAt: '', cover: '', pictures: [], voices: [], personKind: 'real' },
  // A kit saved before identities: the index names it `workspace:id` and has no kind.
  { workspace: 'series', id: 'old', identityId: 'series:old', name: 'Old Timer', style: 'cutout', createdAt: '2026-09-01T00:00:00Z', createdAtExact: false,
    useCount: 3, lastUsedAt: '2026-12-01T00:00:00Z', cover: pose.url, pictures: [pose],
    voices: [{ language: 'default', model: 'voxcpm2_base', name: 'Old' }], traits: { mouthShapes: 9, blink: true, model3d: false } },
]
const libraries: Record<string, unknown> = {
  here: { kits: { cora: { id: 'cora', identityId: 'a'.repeat(32), name: 'Cora', personKind: 'real', poses: {} } }, revision: 2 },
  series: { kits: { old: { id: 'old', name: 'Old Timer', lookNotes: 'Grey beard', poses: { wave: { source: 'old-wave.png' } } } }, revision: 9 },
}

test('«View characters» lists every character, filters them and opens one for editing in «Create character»', async () => {
  const { render, screen, fireEvent, waitFor, within, cleanup } = await import('@testing-library/react')
  const { CharacterCreatorTabs } = await import('../src/features/characters/CharacterCreatorTabs')
  const { CharacterPersonEntry } = await import('../src/features/characters/CharacterPersonEntry')
  const { keptDrafts } = await import('../src/features/characters/characterProfileDraft')
  const original = globalThis.fetch
  const asked: URLSearchParams[] = []
  const patches: { path: string; body: Record<string, unknown> }[] = []
  globalThis.fetch = async (url, init) => {
    const target = new URL(String(url), 'http://localhost')
    if (init?.method === 'PATCH') {
      const body = JSON.parse(String(init.body))
      patches.push({ path: target.pathname, body })
      if ('favoritePicture' in body) Object.assign(index[1], { favorite: body.favoritePicture })
      return Response.json({ updated: true, workspace: 'series', revision: 9 + patches.length, character: { ...(libraries.series as { kits: { old: object } }).kits.old, ...body }, warnings: [] })
    }
    if (target.pathname.endsWith('/references')) {
      asked.push(target.searchParams)
      const workspace = target.searchParams.get('workspace')
      const rows = workspace === '*' ? index : index.filter(row => row.workspace === workspace)
      return Response.json({ total: rows.length, characters: rows, workspaces: [] })
    }
    if (target.pathname.endsWith('/library')) return Response.json(libraries[target.searchParams.get('workspace') ?? ''])
    throw new Error(`unexpected ${target}`)
  }
  try {
    render(<CharacterCreatorTabs workspace="here">
      {({ open, onDirtyChange }) => <CharacterPersonEntry key={open?.nonce ?? 0} workspace="here"
        initial={open?.workspace === 'here' ? open.profile : undefined} onDirtyChange={onDirtyChange} />}
    </CharacterCreatorTabs>)
    assert.equal(screen.getByRole('tab', { name: 'Create character' }).getAttribute('aria-selected'), 'true')
    assert.ok(screen.getByRole('button', { name: 'Load character' }))

    fireEvent.click(screen.getByRole('tab', { name: 'View characters' }))
    const list = await screen.findByRole('list', { name: 'View characters' })
    await waitFor(() => assert.equal(within(list).getAllByRole('button').length, 2))
    assert.equal(asked[0].get('workspace'), '*')
    assert.equal(asked[0].get('limit'), '500')
    assert.ok(screen.getByText('2 of 2 characters'))
    // Every character is a cutout, so there is no style filter to offer.
    assert.equal(screen.queryByRole('combobox', { name: 'Style' }), null)

    fireEvent.change(screen.getByRole('combobox', { name: 'Ready for' }), { target: { value: 'mouths' } })
    assert.ok(screen.getByText('1 of 2 characters'))
    assert.equal(screen.queryByRole('button', { name: 'Edit Cora (here)' }), null)
    fireEvent.click(screen.getByRole('button', { name: 'Clear 1 filter' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Type' }), { target: { value: 'fictional' } })
    fireEvent.click(screen.getByRole('button', { name: 'Edit Old Timer (series)' }))

    await waitFor(() => assert.equal(screen.getByRole('tab', { name: 'Create character' }).getAttribute('aria-selected'), 'true'))
    assert.ok(await screen.findByDisplayValue('Grey beard'))
    assert.ok(screen.getByDisplayValue('Old Timer'))
    assert.ok(screen.getByText('Old Timer · Changes will be saved in “series”.'))
    // The details read the index of the character's own workspace: drawings, poses and voices.
    assert.ok(await screen.findByRole('link', { name: 'Open Pose «wave» full size' }))
    assert.ok(screen.getByText('Voices (1)'))
    assert.ok(screen.getByText('9 mouths · Blink'))
    assert.equal(asked.at(-1)?.get('workspace'), 'series')

    // Any picture can be the favorite automatic tasks take; it saves through the same profile edit.
    const star = screen.getByRole('button', { name: 'Favorite picture: Pose «wave»' })
    assert.equal(star.getAttribute('aria-pressed'), 'false')
    fireEvent.click(star)
    await waitFor(() => assert.equal(screen.getByRole('button', { name: 'Favorite picture: Pose «wave»' }).getAttribute('aria-pressed'), 'true'))
    assert.deepEqual(patches[0], { path: '/api/v1/character-kits/library/kits/old/profile',
      body: { workspace: 'series', baseRevision: 9, favoritePicture: pose.url } })

    // A kit saved before identities and kinds also saves, to its own workspace and the library revision it now has.
    fireEvent.change(await screen.findByDisplayValue('Grey beard'), { target: { value: 'Grey beard, red cap' } })
    const locked = screen.getByRole('button', { name: 'Favorite picture: Pose «wave»' }) as HTMLButtonElement
    assert.equal(locked.disabled, true)
    assert.equal(locked.title, 'Save or discard the profile changes first')
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => screen.getByText('Saved the profile for Old Timer.'))
    assert.deepEqual(patches[1], { path: '/api/v1/character-kits/library/kits/old/profile',
      body: { workspace: 'series', name: 'Old Timer', lookNotes: 'Grey beard, red cap', personality: '', baseRevision: 10 } })

    // Agreeing to discard drops the kept draft too: reopening the character shows what is saved.
    fireEvent.change(screen.getByDisplayValue('Grey beard, red cap'), { target: { value: 'Discard me' } })
    await waitFor(() => assert.equal(keptDrafts('series').length, 1))
    dom.window.confirm = () => true
    fireEvent.click(screen.getByRole('tab', { name: 'View characters' }))
    fireEvent.click(screen.getByRole('button', { name: 'Edit Old Timer (series)' }))
    await waitFor(() => assert.deepEqual(keptDrafts('series'), []))
    await waitFor(() => assert.equal(screen.queryByDisplayValue('Discard me'), null))
  } finally { globalThis.fetch = original; cleanup() }
})

test('the whole index is read in pages and a row without pictures or voices gets empty lists', async () => {
  const { fetchAllCharacterReferences } = await import('../src/api/characterReferences')
  const original = globalThis.fetch
  const offsets: string[] = []
  globalThis.fetch = async url => {
    const target = new URL(String(url), 'http://localhost')
    const offset = Number(target.searchParams.get('offset') ?? 0)
    offsets.push(String(offset))
    const rows = Array.from({ length: offset ? 1 : 500 }, (_, i) => ({ workspace: 'w', id: `a${offset + i}`, name: `A${offset + i}` }))
    return Response.json({ total: 501, characters: rows, workspaces: [] })
  }
  try {
    const list = await fetchAllCharacterReferences({ workspace: '*' })
    assert.deepEqual(offsets, ['0', '500'])
    assert.equal(list.characters.length, 501)
    assert.deepEqual([list.characters[500].pictures, list.characters[500].voices], [[], []])
  } finally { globalThis.fetch = original }
})

test('the details show the character’s own 3D bust and body and add or remove each one with the profile edit', async () => {
  const { render, screen, fireEvent, waitFor, cleanup } = await import('@testing-library/react')
  const { CharacterProfileOverview } = await import('../src/features/characters/CharacterProfileOverview')
  const row = { workspace: 'series', id: 'old', identityId: 'series:old', name: 'Old Timer', style: 'cutout', createdAt: '2026-09-01T00:00:00Z',
    createdAtExact: true, useCount: 0, lastUsedAt: '', cover: '', pictures: [], voices: [],
    traits: { mouthShapes: 0, blink: false, model3d: false }, models3d: { bust: '/api/v1/uploads/bust.glb' } }
  const original = globalThis.fetch
  const patches: Record<string, unknown>[] = [], saved: number[] = []
  globalThis.fetch = async (url, init) => {
    const target = new URL(String(url), 'http://localhost')
    if (target.pathname === '/api/v1/upload') return Response.json({ filename: 'u.glb', path: '/uploads/u.glb', url: '/api/v1/uploads/u.glb' })
    if (init?.method === 'PATCH') {
      patches.push(JSON.parse(String(init.body)))
      return Response.json({ updated: true, workspace: 'series', revision: 5 + patches.length, character: { id: 'old', name: 'Old Timer' }, warnings: [] })
    }
    if (target.pathname.endsWith('/references')) return Response.json({ total: 1, characters: [row], workspaces: [] })
    throw new Error(`unexpected ${target}`)
  }
  try {
    const control = { revision: 5, locked: false, onSaved: (result: { revision: number }) => { saved.push(result.revision) } }
    const view = render(<CharacterProfileOverview workspace="series" kitId="old" favorite={control} />)
    assert.ok(await screen.findByText('3D models'))
    assert.ok(screen.getByText('Bust · portrait') && screen.getByText('Body · T or A pose'))
    assert.ok(screen.getByText('3D bust'))
    assert.ok(screen.getByText('No model yet'))

    fireEvent.click(screen.getByRole('button', { name: 'Remove the 3D model: Bust · portrait' }))
    await waitFor(() => assert.equal(patches.length, 1))
    assert.deepEqual(patches[0], { workspace: 'series', baseRevision: 5, models3d: { bust: '' } })

    // A GLB from the computer is uploaded first, then the body points at it.
    const input = screen.getByLabelText('Add a GLB: Body · T or A pose', { selector: 'input' })
    fireEvent.change(input, { target: { files: [new File([new Uint8Array([103, 108, 84, 70])], 'cuerpo.glb')] } })
    await waitFor(() => assert.equal(patches.length, 2))
    assert.deepEqual(patches[1], { workspace: 'series', baseRevision: 5, models3d: { body: '/api/v1/uploads/u.glb' } })
    assert.deepEqual(saved, [6, 7])

    // Unsaved profile edits lock them, and say why.
    view.rerender(<CharacterProfileOverview workspace="series" kitId="old" favorite={{ ...control, locked: true }} />)
    const remove = screen.getByRole('button', { name: 'Remove the 3D model: Bust · portrait' }) as HTMLButtonElement
    assert.equal(remove.disabled, true)
    assert.equal(remove.title, 'Save or discard the profile changes first')
  } finally { globalThis.fetch = original; cleanup() }
})
