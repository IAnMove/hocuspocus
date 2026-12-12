import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { useStore } from '../src/stores/useStore.ts'
import { recipeAudioGenerationParams, RecipeRigHistory, resolveRecipeAssets } from '../src/lib/sceneRecipeAssets.ts'
import { compileRecipeShot, parseSceneRecipe, withResolvedSources } from '../src/lib/sceneRecipe.ts'

test('recipe speech uses the proven HocusPocus voice-generation contract', () => {
  const params = recipeAudioGenerationParams({
    id: 'luma-line', kind: 'speech', prompt: 'Hola desde la plaza.',
  }, 4.2, 'episode-room')
  assert.equal(params.model_type, 'voxcpm2_voicedesign')
  assert.equal(params.generation_mode, 'audio')
  assert.equal(params._audio_sub_mode, 'speech')
  assert.equal(params.duration_seconds, 4.2)
  assert.equal(params.workspace, 'episode-room')
  assert.equal(params.video_length, 0)
})

test('recipe SFX uses MMAudio with an isolated non-dialogue prompt', () => {
  const params = recipeAudioGenerationParams({
    id: 'antenna', kind: 'sfx', prompt: 'Three soft antenna chirps.',
  }, 8, 'default')
  assert.equal(params.model_type, 'mmaudio_v2')
  assert.equal(params.MMAudio_prompt, 'Three soft antenna chirps.')
  assert.match(params.MMAudio_neg_prompt, /speech/)
  assert.equal(params.sfx_mode, true)
})

test('generic generated audio follows the SFX engine while keeping its recipe kind', () => {
  const params = recipeAudioGenerationParams({
    id: 'room-tone', kind: 'audio', prompt: 'Soft winter square ambience.',
  }, 6, 'default')
  assert.equal(params.model_type, 'mmaudio_v2')
  assert.equal(params._audio_sub_mode, 'sfx')
  assert.equal(params.sfx_mode, true)
})

test('resolved audio filenames become durable recipe sources', () => {
  const recipe = {
    version: 1,
    name: 'audio-scene',
    assets: [],
    audio: [{ id: 'voice', kind: 'speech', prompt: 'A line' }],
    scene: { duration: 3, layers: [] },
  }
  const stored = withResolvedSources(recipe, { voice: 'voice-result.wav' })
  assert.equal(stored.audio[0].source, 'voice-result.wav')
  assert.equal(recipe.audio[0].source, undefined)
})

test('recipe audio generation refuses an unresolved silent prompt', () => {
  assert.throws(
    () => recipeAudioGenerationParams({ id: 'voice', kind: 'speech' }, 3, 'default'),
    /needs a prompt or an existing source/,
  )
})

function fixtureRecipe(assets, audio = []) {
  return {
    version: 1, name: 'fixture', assets, audio,
    scene: { width: 720, height: 1280, duration: 3, layers: [] },
  }
}

function fakeLab(t, intercept) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const state = useStore.getState()
  const requests = []
  const loads = []
  const model = 'qwen_image_21_turbo'
  const profile = { ...state.productionProfile, image: { provider: 'local', model } }
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {
    setTimeout: (callback, ms) => setTimeout(callback, ms < 8000 ? 0 : ms),
    clearTimeout, localStorage: { getItem: () => null, setItem() {} }, dispatchEvent() {},
  } })
  t.after(() => {
    useStore.setState(state, true)
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  useStore.setState({
    productionProfile: profile,
    activeWorkspace: 'studio',
    models: [],
    params: { model_type: 'unrelated', image_mask: 'studio-mask', seed: 123 },
    savedParamsPerMode: { image: { image_refs: ['studio-reference'], resolution: '512x512' } },
    loadOutputs: () => loads.push(useStore.getState().activeWorkspace),
  })
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const body = init?.body && JSON.parse(init.body)
    requests.push({ url, body })
    const custom = intercept?.(url, body)
    if (custom) return custom
    if (url === '/api/v1/jobs') return Response.json({ jobs: [] })
    if (url === '/api/v1/model3d/capabilities') return Response.json({ active_jobs: 0 })
    if (url === '/api/v1/defaults/' + model) return Response.json({ num_inference_steps: 6 })
    if (url === '/api/v1/generate') return Response.json({ job_id: body.generation_mode, status: 'queued' })
    if (url === '/api/v1/model3d/generate') return Response.json({ job_id: 'mesh' })
    if (url === '/api/v1/rig/generate') return Response.json({ job_id: 'rig' })
    if (url === '/api/v1/comics/generate/minimax/jobs') {
      return Response.json({ jobId: 'mini', status: 'completed', result: { asset: {
        name: 'mini.png', source: '/api/v1/file/mini.png',
      } } })
    }
    const filename = {
      '/api/v1/status/image': 'plate.png', '/api/v1/status/video': 'clip.mp4', '/api/v1/status/audio': 'line.wav',
      '/api/v1/model3d/status/mesh': 'shape.glb', '/api/v1/rig/status/rig': 'rigged.glb',
    }[url]
    if (filename) return Response.json({ status: 'completed', output_files: [filename], filename })
    throw new Error('Unexpected fake route ' + url)
  })
  return { requests, loads, model, profile, submissions: () => requests.flatMap(row => row.body ? [row.body] : []) }
}

test('scene images use clean model defaults, scene proportions and only the recipe workspace', async t => {
  const lab = fakeLab(t)
  const recipe = fixtureRecipe([{ id: 'bg', kind: 'image', prompt: 'fixture' }])
  const result = await resolveRecipeAssets(recipe, { workspace: 'target' })
  const [submitted] = lab.submissions()
  assert.equal(submitted.image_mask, undefined)
  assert.equal(submitted.image_refs, undefined)
  assert.equal(submitted.seed, undefined)
  assert.equal(submitted.num_inference_steps, 6)
  assert.equal(submitted.model_type, lab.model)
  assert.equal(submitted.comic_panel, false)
  assert.equal(submitted.resolution, '768x1376')
  assert.equal(submitted.workspace, 'target')
  assert.equal(result.bg, '/api/v1/file/plate.png?workspace=target')
  assert.deepEqual(lab.loads, [])
})

test('all jobs keep one workspace and image provider across status callbacks and tab changes', async t => {
  const lab = fakeLab(t)
  const recipe = fixtureRecipe([
    { id: 'first', kind: 'image', prompt: 'color' },
    { id: 'second', kind: 'image', prompt: 'shape' },
    { id: 'move', kind: 'video', prompt: 'test' },
    { id: 'actor', kind: 'model3d', prompt: 'cube', rig_profile: 'prop' },
  ], [{ id: 'voice', kind: 'speech', prompt: 'hello' }])
  const options = {
    workspace: 'episode',
    onStatus() {
      options.workspace = 'edited'
      useStore.setState({ activeWorkspace: 'changed', productionProfile: { ...lab.profile, image: { provider: 'minimax' } } })
    },
  }
  const resolved = await resolveRecipeAssets(recipe, options)
  assert.deepEqual(lab.submissions().map(item => item.workspace), Array(6).fill('episode'))
  assert.deepEqual(lab.submissions().slice(0, 2).map(item => item.model_type), [lab.model, lab.model])
  assert.equal(resolved.actor, 'rigged.glb')
  assert.equal(resolved.voice, 'line.wav')
  assert.deepEqual(lab.loads, [])
})

for (const kind of ['image', 'video', 'model3d', 'speech']) {
  test('cancellation in the last status callback prevents the ' + kind + ' submission', async t => {
    const lab = fakeLab(t)
    const abort = new AbortController()
    const item = { id: 'one', kind, prompt: 'fixture' }
    const input = kind === 'speech' ? fixtureRecipe([], [item]) : fixtureRecipe([item])
    await assert.rejects(resolveRecipeAssets(input, {
      workspace: 'episode', signal: abort.signal, onStatus: () => abort.abort(),
    }), /cancel|abort/i)
    assert.deepEqual(lab.submissions(), [])
  })
}

test('cancellation during the final queue check never starts a rig', async t => {
  const abort = new AbortController()
  const lab = fakeLab(t, url => {
    if (url === '/api/v1/jobs') abort.abort()
  })
  const input = fixtureRecipe([{ id: 'box', kind: 'model3d', source: 'box.glb', rig_profile: 'prop' }])
  await assert.rejects(resolveRecipeAssets(input, { workspace: 'episode', signal: abort.signal }), /cancel|abort/i)
  assert.deepEqual(lab.submissions(), [])
})

test('image timeout leaves no background loop that can enqueue work later', async t => {
  let resume
  const defaults = new Promise(resolve => { resume = resolve })
  const lab = fakeLab(t, url => url.startsWith('/api/v1/defaults/') && defaults)
  window.setTimeout = callback => setTimeout(callback, 0)
  const recipe = fixtureRecipe([{ id: 'bg', kind: 'image', prompt: 'fixture' }])
  await assert.rejects(resolveRecipeAssets(recipe, { workspace: 'target' }), /timed out/)
  resume(Response.json({}))
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(lab.submissions(), [])
})

test('an image in the current workspace still refreshes the gallery', async t => {
  const lab = fakeLab(t)
  const recipe = fixtureRecipe([{ id: 'bg', kind: 'image', prompt: 'fixture' }])
  await resolveRecipeAssets(recipe, { workspace: 'studio' })
  assert.deepEqual(lab.loads, ['studio'])
})

function meshRecipe(assets, audio) {
  const recipe = fixtureRecipe(assets, audio)
  recipe.scene.layers = [{ id: 'camera', type: 'camera' }, { id: 'subject', type: 'model3d', asset: 'first' }]
  return recipe
}

test('two native image-only engines share one later image with no Hunyuan options or duplicate work', async t => {
  const lab = fakeLab(t)
  const recipe = parseSceneRecipe(meshRecipe([
    { id: 'first', kind: 'model3d', model_id: 'trellis2', imageAssets: { front: 'reference' } },
    { id: 'second', kind: 'model3d', model_id: 'pixal3d', imageAssets: { front: 'reference' } },
    { id: 'reference', kind: 'image', prompt: 'One isolated toy' },
  ]))
  const resolved = await resolveRecipeAssets(recipe, { workspace: 'target' })
  const [image, ...meshes] = lab.submissions()
  assert.equal(image.generation_mode, 'image')
  assert.equal(image.resolution, '1024x1024')
  assert.deepEqual(meshes, ['trellis2', 'pixal3d'].map(model_id => ({
    operation: 'generate', provider: 'local', model_id, workspace: 'target',
    images: { front: '/api/v1/file/plate.png' }, output_format: 'glb',
  })))
  assert.deepEqual(resolved, {
    first: 'shape.glb', second: 'shape.glb', reference: '/api/v1/file/plate.png?workspace=target',
  })
  const stored = parseSceneRecipe(withResolvedSources(recipe, resolved))
  assert.deepEqual(stored.assets[0].imageAssets, { front: 'reference' })
  assert.deepEqual(await resolveRecipeAssets(stored, { workspace: 'target' }), resolved)
  assert.equal(lab.submissions().length, 3)
})

test('multi-view Hunyuan accepts supplied views and sends only the declared ones to the local workspace', async t => {
  const lab = fakeLab(t)
  const recipe = parseSceneRecipe(meshRecipe([
    { id: 'front', kind: 'image', source: '/api/v1/file/a%20b.png?workspace=target' },
    { id: 'first', kind: 'model3d', model_id: 'hunyuan3d-2mv-fast', imageAssets: { front: 'front', left: 'left', back: 'back' } },
    { id: 'left', kind: 'image', source: 'views/left.webp' },
    { id: 'back', kind: 'image', source: '/api/v1/uploads/back.jpg' },
  ]))
  await resolveRecipeAssets(recipe, { workspace: 'target' })
  assert.equal(lab.submissions().length, 1)
  const [mesh] = lab.submissions()
  assert.deepEqual(mesh.images, { front: '/api/v1/file/a%20b.png', left: '/api/v1/file/views%2Fleft.webp', back: '/api/v1/uploads/back.jpg' })
  assert.equal(mesh.workspace, 'target')
  assert.equal(mesh.provider, 'local')
  assert.equal(mesh.preset, 'multiview')
})

test('a stage picture also used as a background keeps the scene proportions', async t => {
  const lab = fakeLab(t)
  const input = meshRecipe([
    { id: 'first', kind: 'model3d', imageAssets: { front: 'reference' } },
    { id: 'reference', kind: 'image', prompt: 'test' },
  ])
  input.scene.layers.push({ id: 'background', type: 'image', asset: 'reference' })
  await resolveRecipeAssets(parseSceneRecipe(input), { workspace: 'target' })
  assert.equal(lab.submissions()[0].resolution, '768x1376')
  assert.equal(lab.submissions()[1].preset, 'balanced')
  assert.equal(lab.submissions()[1].provider, 'local')
})

test('a single image view does not relax provided_only for a missing GLB', async t => {
  const lab = fakeLab(t)
  const recipe = parseSceneRecipe(meshRecipe([
    { id: 'image', kind: 'image', source: 'saved.png' },
    { id: 'first', kind: 'model3d', imageAssets: { front: 'image' } },
  ]))
  await assert.rejects(resolveRecipeAssets(recipe, { workspace: 'target', policy: 'provided_only' }),
    error => error.code === 'generation_forbidden' && error.assetId === 'first')
  assert.deepEqual(lab.requests, [])
})

test('invalid view dependencies, rig settings and id collisions reject the entire recipe before any activity', async t => {
  const lab = fakeLab(t)
  const generated = { id: 'prior', kind: 'image', prompt: 'plate' }
  const supplied = { id: 'image', kind: 'image', source: 'picture.png' }
  const mesh = { id: 'first', kind: 'model3d', model_id: 'trellis2', imageAssets: { front: 'image' } }
  for (const change of [
    { imageAssets: { front: 'missing' } }, { imageAssets: { front: 'first' } }, { imageAssets: { side: 'image' } },
    { imageAssets: {} }, { imageAssets: { front: 'image', left: 'prior' } }, { imageAssets: null },
    { imageAssets: undefined, prompt: 'text only' }, { model_id: 'unknown' }, { prompt: 'ambiguous' },
    { preset: 'balanced' }, { model_id: 'hunyuan3d-2', preset: 'quality' }, { rig_profile: 'flying', animations: ['walk'] },
    { model_id: 'hunyuan3d-2', imageAssets: { front: 'image', back: 'prior' } }, { kind: 'image' },
  ]) {
    const input = meshRecipe([generated, supplied, { ...mesh, ...change }])
    assert.throws(() => parseSceneRecipe(input), /asset|profile|view|front|image/i)
    await assert.rejects(resolveRecipeAssets(input, { workspace: 'target', onStatus: () => assert.fail('status before validation') }),
      /asset|profile|view|front|image/i)
  }
  const duplicate = meshRecipe([generated, supplied, mesh], [{ id: 'image', kind: 'speech', source: 'provided.wav' }])
  assert.throws(() => parseSceneRecipe(duplicate), /unique|id/i)
  await assert.rejects(resolveRecipeAssets(duplicate, { workspace: 'target' }), /unique|id/i)
  const silent = meshRecipe([generated, supplied, mesh], [{ id: 'sound', kind: 'speech' }])
  await assert.rejects(resolveRecipeAssets(silent, { workspace: 'target' }), /prompt|source/i)
  assert.deepEqual(lab.requests, [])
})

test('workspace mismatches and invalid file inputs are caught before a sibling starts', async t => {
  const lab = fakeLab(t)
  const earlier = { id: 'start', kind: 'image', prompt: 'plate' }
  for (const source of [
    '/api/v1/file/a.png?workspace=another', '/api/v1/file/a.png?workspace=target&workspace=target',
    '/api/v1/file/..%2Foutside.png', 'https://example.invalid/a.png', 'file:///image.png', '../a.png',
    '/api/v1/file/a.png#part', '/api/v1/file/file.mp4', 'C:\\work\\file.png', '/api/v1/uploads/..%5cfile.png',
  ]) {
    const recipe = meshRecipe([earlier, { id: 'reference', kind: 'image', source },
      { id: 'first', kind: 'model3d', imageAssets: { front: 'reference' } }])
    await assert.rejects(resolveRecipeAssets(recipe, { workspace: 'target' }), /workspace|file|image/i)
  }
  const model = meshRecipe([earlier, {
    id: 'first', kind: 'model3d', source: '/api/v1/file/item.glb?workspace=other', rig_profile: 'prop',
  }])
  await assert.rejects(resolveRecipeAssets(model, { workspace: 'target' }), /workspace/i)
  assert.deepEqual(lab.requests, [])
})

test('a known Hunyuan preset keeps its own defaults and a file URL is resolved inside the requested workspace', async t => {
  const lab = fakeLab(t)
  const recipe = meshRecipe([
    { id: 'first', kind: 'model3d', model_id: 'hunyuan3d-2.1', prompt: 'test' },
    { id: 'second', kind: 'model3d', source: '/api/v1/file/object.glb?workspace=target', rig_profile: 'prop' },
  ])
  await resolveRecipeAssets(recipe, { workspace: 'target' })
  const [generated, rig] = lab.submissions()
  assert.equal(generated.preset, 'quality')
  assert.notEqual(generated.flashvdm, true)
  assert.equal(generated.provider, 'local')
  assert.equal(rig.source, 'object.glb')
  assert.equal(rig.workspace, 'target')
})

test('one image can drive a shared 3D hero across narrative templates without duplicated layers', async t => {
  const lab = fakeLab(t)
  const example = new URL('../../docs/development/examples/procedural-scene.json', import.meta.url)
  const recipe = parseSceneRecipe(JSON.parse(readFileSync(example, 'utf8')))
  assert.deepEqual(recipe.shots.map(shot => shot.template), ['hero-arrival', 'character-turntable'])
  const resolved = await resolveRecipeAssets(recipe, { workspace: 'target' })
  assert.equal(lab.submissions().length, 2)
  assert.equal(lab.submissions()[0].resolution, '1024x1024')
  const stored = parseSceneRecipe(withResolvedSources(recipe, resolved))
  for (const shot of stored.shots) {
    const scene = compileRecipeShot(stored, shot, {}, name => name)
    assert.equal(scene.layers.find(layer => layer.type === 'model3d').source, 'shape.glb')
    assert.ok(scene.layers.some(layer => layer.source === 'studio.png'))
  }
})

test('a failed rig keeps the design and mesh and a retry submits only the failed stage', async t => {
  let failing = true
  const lab = fakeLab(t, url => {
    if (failing && url === '/api/v1/rig/status/rig') return Response.json({ status: 'failed', error: 'rig fixture' })
  })
  const recipe = parseSceneRecipe(meshRecipe([
    { id: 'first', kind: 'model3d', model_id: 'pixal3d', imageAssets: { front: 'design' }, rig_profile: 'prop' },
    { id: 'design', kind: 'image', prompt: 'A green wooden toy' },
  ]))
  const checkpoints = []
  const options = { workspace: 'target', rigs: new RecipeRigHistory('target'), onCheckpoint: data => checkpoints.push(data) }
  await assert.rejects(resolveRecipeAssets(recipe, options), /rig fixture/)
  const design = '/api/v1/file/plate.png?workspace=target'
  assert.deepEqual(checkpoints, [{ design }, { design, first: 'shape.glb' }])
  assert.equal(recipe.assets[0].source, undefined)
  assert.equal(lab.submissions().length, 3)
  failing = false
  const partial = parseSceneRecipe(withResolvedSources(recipe, checkpoints.at(-1)))
  const resolved = await resolveRecipeAssets(partial, options)
  assert.equal(lab.submissions().length, 4)
  assert.equal(lab.submissions().at(-1).source, 'shape.glb')
  assert.deepEqual(resolved, { design, first: 'rigged.glb' })
  const completed = parseSceneRecipe(withResolvedSources(partial, resolved))
  assert.deepEqual(await resolveRecipeAssets(completed, options), resolved)
  assert.equal(lab.submissions().length, 4)
})

test('rig edits start from the original mesh and an editor cannot share a receipt across workspaces', async t => {
  const lab = fakeLab(t)
  const recipe = fixtureRecipe([{ id: 'actor', kind: 'model3d', source: 'original.glb', rig_profile: 'humanoid', animations: ['walk'] }])
  const options = { workspace: 'target', rigs: new RecipeRigHistory('target') }
  const resolved = await resolveRecipeAssets(recipe, options)
  const stored = withResolvedSources(recipe, resolved)
  stored.assets[0].animations = ['idle']
  await resolveRecipeAssets(stored, options)
  assert.equal(lab.submissions()[1].source, 'original.glb')
  assert.deepEqual(lab.submissions()[1].animations, ['idle'])
  await resolveRecipeAssets(stored, { ...options, workspace: 'other' })
  assert.equal(lab.submissions()[2].source, 'rigged.glb')
  assert.equal(lab.submissions()[2].workspace, 'other')
  stored.assets[0].source = 'edited.glb'
  await resolveRecipeAssets(stored, options)
  assert.equal(lab.submissions()[3].source, 'edited.glb')
  await resolveRecipeAssets(stored, { ...options, policy: 'provided_only' })
  assert.equal(lab.submissions().length, 4)
})

test('a checkpoint is detached and can stop the run before the next stage', async t => {
  const lab = fakeLab(t)
  const input = fixtureRecipe([
    { id: 'object', kind: 'model3d', prompt: 'toy', rig_profile: 'prop' },
    { id: 'constructor', kind: 'image', prompt: 'test' },
  ])
  const abort = new AbortController()
  let partial
  await assert.rejects(resolveRecipeAssets(input, {
    workspace: 'target', signal: abort.signal, onCheckpoint(files) {
      partial = withResolvedSources(input, files)
      files.object = 'changed.glb'
      abort.abort()
    },
  }), /cancel|abort/i)
  assert.equal(lab.submissions().length, 1)
  assert.equal(partial.assets[0].source, 'shape.glb')
  assert.equal(partial.assets[1].source, undefined)
})

test('a failed audio job leaves completed sources for the next run', async t => {
  const lab = fakeLab(t, url => {
    if (url === '/api/v1/status/audio') return Response.json({ status: 'failed', error: 'audio fixture' })
  })
  const recipe = fixtureRecipe([{ id: 'film', kind: 'video', prompt: 'background' }],
    [{ id: 'sound', kind: 'sfx', prompt: 'Wind' }])
  let partial
  await assert.rejects(resolveRecipeAssets(recipe, {
    workspace: 'target', onCheckpoint: files => { partial = withResolvedSources(recipe, files) },
  }), /audio fixture/)
  assert.equal(lab.submissions().length, 2)
  assert.equal(partial.assets[0].source, 'clip.mp4')
  assert.equal(partial.audio[0].source, undefined)
})

for (const [kind, status] of [['image', 'interrupted'], ['video', 'leftover'], ['audio', 'interrupted']]) {
  test(kind + ' stops at a recovery entry and surfaces the resume instruction once', async t => {
    let polls = 0
    const lab = fakeLab(t, url => {
      if (url !== '/api/v1/status/' + kind) return
      polls++
      return Response.json(polls === 1
        ? { status, message: 'Resume this job from Recovery.' }
        : { status: 'failed', error: 'polled a stopped job again' })
    })
    const asset = { id: 'media', kind, prompt: 'fixture' }
    const recipe = kind === 'audio' ? fixtureRecipe([], [asset]) : fixtureRecipe([asset])
    await assert.rejects(resolveRecipeAssets(recipe, { workspace: 'target' }), /Resume this job from Recovery/)
    assert.equal(polls, 1)
    assert.equal(lab.submissions().length, 1)
  })
}

test('Spanish progress identifies the reference and the mesh in the selected workspace', async t => {
  const { setUiLanguage } = await import('../src/i18n/index.ts')
  await setUiLanguage('es')
  try {
    fakeLab(t)
    const messages = []
    const recipe = fixtureRecipe([
      { id: 'toy', kind: 'model3d', imageAssets: { front: 'design' } },
      { id: 'design', kind: 'image', prompt: 'blue' },
    ])
    await resolveRecipeAssets(recipe, { workspace: 'target', onStatus: message => messages.push(message) })
    assert.ok(messages.some(text => /Generando.*imagen.*design/.test(text)))
    assert.ok(messages.some(text => /Generando.*malla.*toy/.test(text)))
  } finally { await setUiLanguage('en') }
})
