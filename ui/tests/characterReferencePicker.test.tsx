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
  Event: dom.window.Event,
  MouseEvent: dom.window.MouseEvent,
  KeyboardEvent: dom.window.KeyboardEvent,
  MutationObserver: dom.window.MutationObserver,
  localStorage: dom.window.localStorage,
  ResizeObserver: class { observe() {} disconnect() {} },
})
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator })

function character(workspace: string, id: string, name: string, extra: Record<string, unknown> = {}) {
  const url = `/api/v1/file/kit-${id}.png?workspace=${workspace}`
  return {
    workspace, id, name, style: 'cutout', createdAt: '2026-01-01T00:00:00Z', createdAtExact: true, useCount: 0, lastUsedAt: '',
    cover: url, pictures: [{ role: 'base', id: `${id}-base`, label: `${name} base`, url }], voices: [], ...extra,
  }
}

const LIST = {
  characters: [character('other', 'bo', 'Bo'), character('here', 'ana', 'Ana')],
  total: 2,
  workspaces: [{ name: 'here', characters: 1 }, { name: 'other', characters: 1 }],
}

test('every pick has the shape of a library pick or of «From my computer», for both Studio path helpers', async () => {
  const { chooseCharacterPicture } = await import('../src/api/characterReferences')
  const studioInputs = await import('../src/lib/studioInputsPick')
  const studioAssets = await import('../src/lib/studioAssetPick')
  const original = globalThis.fetch
  const requests: string[] = []
  const staged = (name: string) => ({ filename: name, path: `/srv/uploads/${name}`, url: `/api/v1/uploads/${name}` })
  globalThis.fetch = async (url, init) => {
    const body = String(init?.body)
    requests.push(`${init?.method} ${url} ${body}`)
    return Response.json(body.includes('/uploads/') ? staged(`${'a'.repeat(32)}.jpg`) : staged(`${'c'.repeat(32)}.png`))
  }
  try {
    const same = await chooseCharacterPicture('/api/v1/file/kit-ana.png?workspace=here', 'here', 'here', 'here')
    assert.deepEqual([same.name, same.path, same.workspace_id], ['kit-ana.png', 'kit-ana.png', 'here'])
    assert.deepEqual([studioInputs.studioMediaPath(same), studioAssets.studioMediaPath(same)], ['kit-ana.png', 'kit-ana.png'])
    assert.deepEqual(requests, [])

    const foreign = await chooseCharacterPicture('/api/v1/file/kit-bo.png?workspace=other', 'other', 'here', '__studio')
    const photo = await chooseCharacterPicture(`/api/v1/uploads/${'a'.repeat(32)}.jpg`, 'other', 'here', '__studio')
    assert.deepEqual(requests.map(line => line.split(' ').slice(0, 2).join(' ')), [
      'POST /api/v1/character-kits/references/stage', 'POST /api/v1/character-kits/references/stage'])
    for (const [item, name] of [[foreign, `${'c'.repeat(32)}.png`], [photo, `${'a'.repeat(32)}.jpg`]] as const) {
      // Exactly what AssetInput hands the field after «From my computer».
      assert.deepEqual([item.name, item.url, item.path, item.workspace_id], [name, `/api/v1/uploads/${name}`, `/srv/uploads/${name}`, '__studio'])
      assert.deepEqual([studioInputs.studioMediaPath(item), studioAssets.studioMediaPath(item)], [`uploads/${name}`, `/srv/uploads/${name}`])
    }
  } finally { globalThis.fetch = original }
})

test('the list starts on the field workspace and widens to all when that one has no characters', async () => {
  const { shownWorkspace, takesCharacterPictures, ALL_WORKSPACES } = await import('../src/features/characters/useCharacterReferences')
  assert.equal(shownWorkspace(null, 'here', null), 'here')
  assert.equal(shownWorkspace(null, 'here', LIST), 'here')
  assert.equal(shownWorkspace(null, 'empty', LIST), ALL_WORKSPACES)
  assert.equal(shownWorkspace('other', 'here', LIST), 'other')
  assert.equal(takesCharacterPictures({ kinds: ['image', 'video'], maxCount: 1, optional: false }, undefined), true)
  assert.equal(takesCharacterPictures({ kinds: ['audio'], maxCount: 1, optional: false }, '.png'), false)
  assert.equal(takesCharacterPictures(undefined, '.png,.jpg'), true)
  assert.equal(takesCharacterPictures(undefined, '.wav,.mp3'), false)
})

test('choosing a picture returns it, counts the use and keeps the chosen order', async () => {
  const { render, screen, fireEvent, waitFor, cleanup, within } = await import('@testing-library/react')
  const { CharacterReferenceDialog } = await import('../src/features/characters/CharacterReferenceDialog')
  const original = globalThis.fetch
  const requests: string[] = []
  globalThis.fetch = async (url, init) => {
    requests.push(`${init?.method ?? 'GET'} ${url}${init?.body ? ` ${init.body}` : ''}`)
    if (String(url).includes('/used')) return Response.json({ count: 1 })
    if (String(url).includes('/stage')) return Response.json({ filename: 'staged.png', path: '/srv/uploads/staged.png', url: '/api/v1/uploads/staged.png' })
    return Response.json(LIST)
  }
  localStorage.clear()
  const chosen: { url: string; path?: string; workspace_id?: string }[] = []
  try {
    render(<CharacterReferenceDialog open title="Reference" workspace="here" onClose={() => {}} onChoose={item => chosen.push(item)} />)
    const names = () => within(screen.getByRole('list', { name: 'Characters' })).getAllByRole('button').map(button => button.textContent)
    await screen.findByRole('list', { name: 'Characters' })
    assert.deepEqual(names(), ['Ana' + 'Never used'])

    fireEvent.change(screen.getByRole('combobox', { name: 'Workspace' }), { target: { value: '*' } })
    await waitFor(() => assert.equal(names().length, 2))
    assert.deepEqual(names(), ['Boother · Never used', 'Anahere · Never used'])
    fireEvent.click(within(screen.getByRole('list', { name: 'Characters' })).getAllByRole('button')[0])
    fireEvent.click(screen.getByTitle('Use Bo base'))
    await waitFor(() => assert.equal(chosen.length, 1))
    assert.equal(chosen[0].url, '/api/v1/uploads/staged.png')
    assert.equal(chosen[0].workspace_id, 'here')
    await waitFor(() => assert.equal(requests.some(line => line.startsWith('POST /api/v1/character-kits/references/used') && line.includes('"kitId":"bo"')), true))

    fireEvent.change(screen.getByRole('combobox', { name: 'Order by' }), { target: { value: 'uses' } })
    fireEvent.click(screen.getByRole('button', { name: 'Reverse the order' }))
    await waitFor(() => assert.equal(requests.some(line => line.includes('sort=uses') && line.includes('order=asc')), true))
    assert.deepEqual(JSON.parse(localStorage.getItem('hocuspocus.characterReferences.order.v1') || '{}'), { sort: 'uses', order: 'asc' })
    const reads = requests.filter(line => line.startsWith('GET'))
    assert.ok(reads[0].includes('workspace=here'))
    assert.ok(reads.some(line => line.includes('workspace=*')))
    assert.ok(reads.every(line => line.includes('pictures_only=true')))
  } finally {
    cleanup()
    globalThis.fetch = original
  }
})

test('every image field offers «From character», an audio-only field does not', async () => {
  const { render, screen, cleanup } = await import('@testing-library/react')
  const { AssetInput } = await import('../src/features/asset-picker/AssetInput')
  try {
    render(<AssetInput label="Reference" placeholder="Reference" items={[]} workspaceId="here"
      constraints={{ kinds: ['image'], maxCount: 1, optional: false }} onChoose={() => {}} />)
    assert.ok(screen.getByRole('button', { name: 'From character' }))
    cleanup()
    render(<AssetInput label="Voice" placeholder="Voice" items={[]} workspaceId="here"
      constraints={{ kinds: ['audio'], maxCount: 1, optional: false }} onChoose={() => {}} />)
    assert.equal(screen.queryByRole('button', { name: 'From character' }), null)
  } finally {
    cleanup()
  }
})

test('the URL owner and nested path take precedence over the kit workspace', async () => {
  const { chooseCharacterPicture } = await import('../src/api/characterReferences')
  const original = globalThis.fetch
  const requested: string[] = []
  globalThis.fetch = async (_, init) => {
    requested.push(JSON.parse(String(init?.body)).url)
    return Response.json({ filename: 'copy.png', path: '/srv/uploads/copy.png', url: '/api/v1/uploads/copy.png' })
  }
  try {
    const urls = ['/api/v1/file/face.png?workspace=original', '/api/v1/file/path%2Fface.png?workspace=here']
    for (const url of urls) assert.equal((await chooseCharacterPicture(url, 'here', 'here')).name, 'copy.png')
    assert.deepEqual(requested, urls)
  } finally { globalThis.fetch = original }
})

test('closing a pending pick discards even a late successful response and its usage', async () => {
  const { render, screen, fireEvent, cleanup, act } = await import('@testing-library/react')
  const { CharacterReferenceDialog } = await import('../src/features/characters/CharacterReferenceDialog')
  const original = globalThis.fetch
  let staged = false
  let finish!: (value: Response) => void
  const pending = new Promise<Response>(resolve => { finish = resolve })
  const writes: string[] = []
  globalThis.fetch = async url => {
    if (String(url).includes('/stage')) { staged = true; return pending }
    if (String(url).includes('/used')) writes.push('count')
    return Response.json(LIST)
  }
  try {
    const view = render(<CharacterReferenceDialog open title="Reference" workspace="here"
      onClose={() => {}} onChoose={() => writes.push('picked')} />)
    await screen.findByTitle('Use Ana base')
    fireEvent.change(screen.getByRole('combobox', { name: 'Workspace' }), { target: { value: '*' } })
    fireEvent.click(await screen.findByTitle('Use Bo base'))
    assert.ok(staged)
    view.unmount()
    await act(async () => finish(Response.json({ filename: 'copy.png', path: '/srv/uploads/copy.png', url: '/api/v1/uploads/copy.png' })))
    assert.deepEqual(writes, [])
  } finally { globalThis.fetch = original; cleanup() }
})
