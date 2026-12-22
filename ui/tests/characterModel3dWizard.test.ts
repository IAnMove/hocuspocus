import assert from 'node:assert/strict'
import test from 'node:test'

test('set_character_model3d saves or removes a bust or body through the profile edit and keeps a non-GLB URL visible as an error', async () => {
  const { getCapability } = await import('../src/features/agent/capabilityRegistry.ts')
  const { executeSetCharacterModel3d } = await import('../src/features/agent/characterModel3dCapabilities.ts')
  const capability = getCapability('set_character_model3d')!
  const original = globalThis.fetch
  const calls: { method: string; path: string; body?: unknown }[] = []
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const target = new URL(String(url), 'http://localhost')
    calls.push({ method: init?.method ?? 'GET', path: `${target.pathname}${target.search}`, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    if (target.pathname.endsWith('/library')) return Response.json({ revision: 7, activeId: 'vera', kits: { vera: { id: 'vera', name: 'Vera' } } })
    return Response.json({ updated: true, workspace: 'serie', revision: 8, character: { id: 'vera', name: 'Vera' }, warnings: [] })
  }) as typeof fetch
  try {
    const action = capability.resolve({ type: 'set_character_model3d', kit_name: 'vera', slot: 'body', model: '/api/v1/file/cuerpo.glb?workspace=serie' })
    assert.deepEqual(action, { type: 'set_character_model3d', kitName: 'vera', slot: 'body', model: '/api/v1/file/cuerpo.glb?workspace=serie' })
    const done = await executeSetCharacterModel3d(action as never, 'serie')
    assert.equal(done.message, 'The 3D body of Vera was saved.')
    assert.deepEqual(calls[1], { method: 'PATCH', path: '/api/v1/character-kits/library/kits/vera/profile',
      body: { workspace: 'serie', baseRevision: 7, models3d: { body: '/api/v1/file/cuerpo.glb?workspace=serie' } } })

    const removed = await executeSetCharacterModel3d(capability.resolve({ type: 'set_character_model3d', kit_name: 'Vera', slot: 'bust', model: '' }) as never, 'serie')
    assert.equal(removed.message, 'The 3D bust of Vera was removed.')
    assert.deepEqual((calls[3].body as { models3d: unknown }).models3d, { bust: '' })

    const wrong = capability.resolve({ type: 'set_character_model3d', kit_name: 'Vera', slot: 'bust', model: '/api/v1/uploads/cara.png' })
    assert.equal((wrong as { invalidModel?: boolean }).invalidModel, true)
    await assert.rejects(() => capability.prepare(wrong as never, {} as never), /\.glb URL/)
    assert.equal(capability.resolve({ type: 'set_character_model3d', kit_name: 'Vera', slot: 'head', model: '' }), null)
    assert.equal(calls.length, 4)
  } finally { globalThis.fetch = original }
})

test('a GLB picked from a workspace keeps the workspace it was listed in', async () => {
  const { pickedModelUrl } = await import('../src/features/characters/characterModels3dSource.ts')
  assert.equal(pickedModelUrl({ url: '/api/v1/uploads/u.glb' }, 'serie'), '/api/v1/uploads/u.glb')
  assert.equal(pickedModelUrl({ url: '/api/v1/file/m.glb?workspace=otro' }, 'serie'), '/api/v1/file/m.glb?workspace=otro')
  assert.equal(pickedModelUrl({ url: '/api/v1/file/m.glb', workspace_id: 'otro' }, 'serie'), '/api/v1/file/m.glb?workspace=otro')
  assert.equal(pickedModelUrl({ url: '/api/v1/file/m.glb' }, 'serie'), '/api/v1/file/m.glb?workspace=serie')
})
