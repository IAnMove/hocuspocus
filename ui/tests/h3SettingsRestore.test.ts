import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' })
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  localStorage: dom.window.localStorage,
})

const { useStore, alignFrameCount } = await import('../src/stores/useStore.ts')
const { H3_EXPERIMENTAL_MAX_FRAMES, requestedVideoFrames } = await import('../src/lib/h3ExtendedDuration.ts')

const initial = useStore.getState()
const originalFetch = globalThis.fetch
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
const h3Options = {
  architecture: 'minimax_h3',
  model_type: 'minimax_h3',
  fps: 24,
  frames_minimum: 124,
  frames_maximum: 345,
  sliding_window: true,
  sliding_window_defaults: { window_min: 124, window_max: 345, window_step: 17, overlap_default: 5 },
  frame_alignment_modulus: 17,
  frame_alignment_remainder: 5,
  frame_alignment_mode: 'ceil',
}

function setup(params: Record<string, unknown>) {
  useStore.setState({
    ...initial,
    generationMode: 'video',
    activeWorkspace: 'h3-restore',
    models: [{ model_type: 'minimax_h3', family: 'minimax_h3', name: 'H3', fps: 24 }] as never,
    modelOptions: h3Options as never,
    selectedOutputMeta: { params } as never,
    loadLoras: async () => {},
    params: { ...initial.params, model_type: 'minimax_h3', minimax_h3_extended_duration: false },
  }, true)
  globalThis.fetch = async input => String(input).includes('/model-options/') ? json(h3Options) : json({})
}

test.afterEach(() => {
  useStore.setState(initial, true)
  globalThis.fetch = originalFetch
})

function submitFrames() {
  const state = useStore.getState()
  return requestedVideoFrames(
    state.durationSeconds,
    state.modelOptions,
    state.params.minimax_h3_extended_duration,
    alignFrameCount,
  )
}

test('Load Settings of a 30s H3 clip keeps the extended pass on reroll', async () => {
  setup({
    model_type: 'minimax_h3',
    prompt: 'Keep the spoken line',
    resolution: '1280x720',
    video_length: H3_EXPERIMENTAL_MAX_FRAMES,
    num_inference_steps: 20,
    guidance_scale: 5,
    image_mode: 0,
    minimax_h3_extended_duration: true,
  })
  assert.equal(await useStore.getState().loadSettingsFromOutput(), true)
  assert.equal(useStore.getState().params.minimax_h3_extended_duration, true)
  assert.equal(useStore.getState().durationSeconds, 30)
  assert.equal(submitFrames(), H3_EXPERIMENTAL_MAX_FRAMES)
})

test('a 719-frame H3 sidecar without the flag still rerolls at 30s', async () => {
  setup({
    model_type: 'minimax_h3',
    prompt: 'Older sidecar',
    resolution: '1280x720',
    video_length: H3_EXPERIMENTAL_MAX_FRAMES,
    num_inference_steps: 20,
    guidance_scale: 5,
    image_mode: 0,
  })
  assert.equal(await useStore.getState().loadSettingsFromOutput(), true)
  assert.equal(useStore.getState().params.minimax_h3_extended_duration, true)
  assert.equal(submitFrames(), H3_EXPERIMENTAL_MAX_FRAMES)
})

test('a catalog 15s H3 clip does not turn the 30s experiment on', async () => {
  setup({
    model_type: 'minimax_h3',
    prompt: 'Fifteen seconds',
    resolution: '1280x720',
    video_length: 345,
    num_inference_steps: 20,
    guidance_scale: 5,
    image_mode: 0,
  })
  assert.equal(await useStore.getState().loadSettingsFromOutput(), true)
  assert.equal(useStore.getState().params.minimax_h3_extended_duration, false)
  assert.equal(submitFrames(), 345)
})

function delayedAssets() {
  setup({})
  const pending = new Map<string, { signal?: AbortSignal | null; resolve: () => void }>()
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input), 'http://localhost')
    if (url.pathname.includes('/model-options/')) return json(h3Options)
    if (!url.pathname.endsWith('.png')) return json({})
    assert.equal(url.searchParams.get('workspace'), 'h3-restore')
    const name = url.pathname.split('/').pop()!
    // Deliberately ignore abort. A blob may already be decoding when the user clicks again.
    return new Promise(resolve => pending.set(name, {
      signal: init?.signal, resolve: () => resolve(new Response(name)),
    }))
  }
  async function load(label: string, extra = {}) {
    const params = {
      model_type: 'minimax_h3', prompt: label, image_start: label + '.png', image_end: label + '-end.png',
      image_prompt_type: 'SE', image_refs: [label + '-ref.png'], resolution: '1280x720', video_length: 124,
      guidance_scale: 5, image_mode: 0, ...extra,
    }
    useStore.setState({ selectedOutputMeta: { params } as never })
    assert.equal(await useStore.getState().loadSettingsFromOutput(), true)
  }
  async function finish(label: string) {
    for (const suffix of ['', '-end', '-ref']) pending.get(label + suffix + '.png')!.resolve()
    await new Promise(resolve => setTimeout(resolve, 0))
  }
  return { pending, load, finish }
}

test('a late first H3 restore cannot replace the second start, end or references', async () => {
  const { pending, load, finish } = delayedAssets()
  await load('first')
  await load('second')
  assert.equal(pending.get('first.png')?.signal?.aborted, true)
  await finish('second')
  await finish('first')
  const state = useStore.getState()
  assert.equal(state.params.prompt, 'second')
  assert.equal(state.startImage?.name, 'second.png')
  assert.equal(state.endImage?.name, 'second-end.png')
  assert.deepEqual(state.imageRefs.map(file => file.name), ['second-ref.png'])
})

test('manual selection, clearing an end frame and switching workspaces win over downloads', async () => {
  const { load, finish } = delayedAssets()
  await load('first')
  const manual = new File(['real'], 'manual.png')
  useStore.getState().setStartImage(manual)
  useStore.getState().setEndImage(null)
  useStore.setState({ imageRefs: [manual] })
  await finish('first')
  assert.equal(useStore.getState().startImage, manual)
  assert.equal(useStore.getState().endImage, null)
  assert.deepEqual(useStore.getState().imageRefs, [manual])
  await load('second')
  useStore.setState({ activeWorkspace: 'another-project' })
  await finish('second')
  assert.equal(useStore.getState().startImage, null)
  assert.equal(useStore.getState().endImage, null)
  assert.deepEqual(useStore.getState().imageRefs, [])
})

test('late restyle frame cannot replace a manually selected repaint frame', async () => {
  const { pending, load, finish } = delayedAssets()
  await load('first', { edit_sub_mode: 'restyle', edit_repaint_target_frame: 'mask.png' })
  const manual = new File(['real'], 'selected.png')
  useStore.getState().setEditRepaintFrame(manual, 'selected.png', 'blob:selected')
  pending.get('mask.png')!.resolve()
  await finish('first')
  assert.equal(useStore.getState().startImage?.name, 'first.png')
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(useStore.getState().editRepaintFrameFile, manual)
})

test('Recast restores the project views and late media cannot override a manual reference', async () => {
  const { pending, load } = delayedAssets()
  await load('first', {
    edit_sub_mode: 'recast',
    edit_recast_ref_path: 'actor.png',
    edit_recast_character_mappings: [{
      target: 'person', ref_image_path: 'actor.png', additional_ref_image_paths: ['profile.png'],
    }],
  })
  const mapping = useStore.getState().editRecastMappings[0]
  assert.equal(mapping.refUrl, '/api/v1/file/actor.png?workspace=h3-restore')
  assert.equal(mapping.additionalRefs[0].url, '/api/v1/file/profile.png?workspace=h3-restore')
  pending.get('actor.png')!.resolve()
  await new Promise(resolve => setTimeout(resolve, 0))
  const restored = useStore.getState()
  assert.equal(restored.editRecastRefFile?.name, 'actor.png')
  URL.revokeObjectURL(restored.editRecastRefUrl)
  await load('second', { edit_sub_mode: 'recast', edit_recast_ref_path: 'pending.png' })
  const manual = new File(['real'], 'manual.png')
  useStore.getState().setEditRecastRef(manual, 'manual.png', 'blob:manual')
  pending.get('pending.png')!.resolve()
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(useStore.getState().editRecastRefFile, manual)
  assert.equal(useStore.getState().editRecastMappings[0].refFile, manual)
})
