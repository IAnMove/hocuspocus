import assert from 'node:assert/strict'
import test from 'node:test'
import { useStore } from '../src/stores/useStore.ts'
import { galleryRefreshRetryDelays } from '../src/stores/gallerySlice.ts'
import { galleryThumbnailUrl } from '../src/components/MainContent/galleryThumbnail.ts'

const originalFetch = globalThis.fetch
test.afterEach(() => { globalThis.fetch = originalFetch })
const file = (name: string) => ({ name, url: `/api/v1/file/${name}`, type: 'image' as const,
  mode: 'image' as const, favorite: false, size: 10, created_at: 1 })
const flush = () => new Promise(resolve => setTimeout(resolve, 0))

test('refresh reconciles deletions, order and selected identity', async () => {
  const files = ['a.png', 'b.png', 'c.png'].map(file)
  useStore.setState({ activeWorkspace: 'default', browsingUploads: false, mediaFilter: 'images',
    outputSearchQuery: '', galleryOrder: 'oldest', galleryFeedAtTop: true,
    outputs: files, outputsTotal: 3, selectedOutput: 2 })
  globalThis.fetch = async () => Response.json({ outputs: [file('c.png'), file('a.png')], total: 2 })
  await useStore.getState().refreshOutputs()
  assert.deepEqual(useStore.getState().outputs.map(f => f.name), ['c.png', 'a.png'])
  assert.equal(useStore.getState().selectedOutput, 0)
  assert.equal(useStore.getState().outputsTotal, 2)
})

test('generation refreshes wait for initial loading and coalesce into one follow-up', async () => {
  useStore.setState({ activeWorkspace: 'default', browsingUploads: false, mediaFilter: 'images',
    outputSearchQuery: '', galleryFeedAtTop: true, outputs: [], outputsTotal: 0 })
  let release!: (response: Response) => void
  let requests = 0
  let signal: AbortSignal | null | undefined
  globalThis.fetch = async (input, options) => {
    if (String(input).includes('/metadata')) return Response.json({ params: null })
    requests++
    if (requests === 1) {
      signal = options?.signal
      return new Promise(resolve => { release = resolve })
    }
    return Response.json({ outputs: [file('new.png'), file('old.png')], total: 2 })
  }
  const loading = useStore.getState().loadOutputs()
  await useStore.getState().refreshOutputs()
  await useStore.getState().refreshOutputs()
  assert.equal(requests, 1)
  assert.equal(signal?.aborted, false)
  release(Response.json({ outputs: [file('old.png')], total: 1 }))
  await loading
  await flush()
  assert.equal(requests, 2)
  assert.deepEqual(useStore.getState().outputs.map(f => f.name), ['new.png', 'old.png'])
})

test('returning to the top after a deferred refresh keeps the loaded window', async () => {
  const loaded = Array.from({ length: 150 }, (_, i) => file(`old-${String(i).padStart(3, '0')}.png`))
  const server = [file('new.png'), ...loaded]
  useStore.setState({
    activeWorkspace: 'default', browsingUploads: false, mediaFilter: 'images',
    outputSearchQuery: '', galleryOrder: 'newest', galleryFeedAtTop: false,
    galleryRefreshPending: true, outputs: loaded, outputsTotal: 150, selectedOutput: 50,
  })
  let requestedLimit = 0
  globalThis.fetch = async (input) => {
    const url = String(input)
    if (url.includes('/metadata')) return Response.json({ params: null })
    requestedLimit = Number(new URL(url, 'http://localhost').searchParams.get('limit') || 0)
    return Response.json({ outputs: server.slice(0, requestedLimit || server.length), total: server.length })
  }
  useStore.getState().setGalleryFeedAtTop(true)
  await flush()
  await flush()
  assert.equal(requestedLimit, 150)
  assert.equal(useStore.getState().outputs.length, 150)
  assert.equal(useStore.getState().outputsTotal, 151)
  assert.equal(useStore.getState().outputs[0].name, 'new.png')
  assert.equal(useStore.getState().outputs[useStore.getState().selectedOutput].name, 'old-050.png')
  assert.equal(useStore.getState().galleryRefreshPending, false)
})

test('a new image is inserted while the reader is scrolled down', async () => {
  useStore.setState({
    activeWorkspace: 'default', browsingUploads: false, mediaFilter: 'images',
    outputSearchQuery: '', galleryOrder: 'newest', galleryFeedAtTop: false,
    galleryRefreshPending: false, galleryToast: null, galleryFocusName: null,
    outputs: [file('old.png')], outputsTotal: 1, selectedOutput: 0,
  })
  globalThis.fetch = async (input) => {
    if (String(input).includes('/metadata')) return Response.json({ params: null })
    return Response.json({ outputs: [file('new.png'), file('old.png')], total: 2 })
  }
  await useStore.getState().refreshOutputs()
  assert.deepEqual(useStore.getState().outputs.map(item => item.name), ['new.png', 'old.png'])
  assert.equal(useStore.getState().galleryToast?.message, '1 new item ready')
  assert.deepEqual(useStore.getState().galleryToast?.names, ['new.png'])
  useStore.getState().revealGalleryToast()
  assert.equal(useStore.getState().galleryToast, null)
  assert.equal(useStore.getState().galleryFocusName, 'new.png')
})

test('completion refresh tries again when the new file is not listed yet', async () => {
  const previous = [...galleryRefreshRetryDelays]
  galleryRefreshRetryDelays.splice(0, galleryRefreshRetryDelays.length, 20)
  useStore.setState({
    activeWorkspace: 'default', browsingUploads: false, mediaFilter: 'images',
    outputSearchQuery: '', galleryOrder: 'newest', galleryFeedAtTop: true,
    outputs: [file('old.png')], outputsTotal: 1, selectedOutput: 0, galleryToast: null,
  })
  let calls = 0
  globalThis.fetch = async (input) => {
    if (String(input).includes('/metadata')) return Response.json({ params: null })
    calls += 1
    const outputs = calls < 2 ? [file('old.png')] : [file('new.png'), file('old.png')]
    return Response.json({ outputs, total: outputs.length })
  }
  try {
    await useStore.getState().maybeRefreshGallery({ message: 'New output ready' })
    assert.equal(calls, 2)
    assert.equal(useStore.getState().outputs[0].name, 'new.png')
    assert.deepEqual(useStore.getState().galleryToast?.names, ['new.png'])
  } finally {
    galleryRefreshRetryDelays.splice(0, galleryRefreshRetryDelays.length, ...previous)
  }
})

test('legacy original-file thumbnail URLs cannot load full images in the gallery', () => {
  const src = galleryThumbnailUrl({ ...file('large.png'), thumbnail_url: '/api/v1/file/large.png' }, 'archive', 'sm')!
  assert.match(src, /\/outputs\/thumbnail\/large.png/)
  assert.match(src, /workspace=archive/)
  assert.match(src, /size=sm/)
})

test('partial rejoin requires consent for the exact missing shots in the listed workspace', async () => {
  const { fetchGroupClips } = await import('../src/api/outputs.ts')
  const posts: Record<string, unknown>[] = []
  const prompts: string[] = []
  const previous = globalThis.window
  let consent = false
  Object.assign(globalThis, { window: { confirm: (message: string) => { prompts.push(message); return consent } } })
  try {
    useStore.setState({ activeWorkspace: 'film', browsingUploads: false, outputs: [] })
    globalThis.fetch = async (input, init) => {
      const url = new URL(String(input), 'http://test')
      if (url.pathname.endsWith('/rejoin')) {
        const body = JSON.parse(String(init?.body))
        posts.push(body)
        if (!body.confirm_partial) return Response.json({
          detail: { code: 'incomplete_clip_group', total: 3, missing_indices: [1] },
        }, { status: 409 })
        return Response.json({ filename: 'joined.mp4', clip_count: 2 })
      }
      assert.equal(url.searchParams.get('workspace'), 'film')
      return Response.json({ outputs: [], total: 0 })
    }
    await fetchGroupClips('demo', 'film')
    await useStore.getState().rejoinClipGroup('demo')
    assert.deepEqual(posts, [{ group_id: 'demo', workspace: 'film' }])
    assert.match(prompts[0], /2.*3/)
    consent = true
    await useStore.getState().rejoinClipGroup('demo')
    assert.equal(posts.length, 3)
    assert.deepEqual(posts[2], {
      group_id: 'demo', workspace: 'film', confirm_partial: { total: 3, missing_indices: [1] },
    })
  } finally {
    Object.assign(globalThis, { window: previous })
  }
})

test('refresh after a deletion and an in-place replacement loads the visible file’s settings', async () => {
  const b = file('b.png')
  useStore.setState({ activeWorkspace: 'film', browsingUploads: false, mediaFilter: 'images',
    outputs: [file('a.png'), b], selectedOutput: 0, outputsTotal: 2,
    selectedOutputMeta: { params: { prompt: 'A' } } as never })
  let revision = 1
  const requests: string[] = []
  globalThis.fetch = async input => {
    const url = new URL(String(input), 'http://test')
    if (url.pathname.endsWith('/metadata')) {
      requests.push(url.pathname)
      return Response.json({ params: { prompt: 'B' + revision } })
    }
    return Response.json({ outputs: [{ ...b, created_at: revision }], total: 1 })
  }
  await useStore.getState().refreshOutputs()
  await flush()
  assert.equal(useStore.getState().selectedOutputMeta?.params?.prompt, 'B1')
  revision++
  await useStore.getState().refreshOutputs()
  await flush()
  assert.equal(useStore.getState().selectedOutputMeta?.params?.prompt, 'B2')
  await useStore.getState().refreshOutputs()
  assert.deepEqual(requests, ['/api/v1/outputs/b.png/metadata', '/api/v1/outputs/b.png/metadata'])
})

test('an empty search clears the selection and ignores the last late metadata response', async () => {
  useStore.setState({ activeWorkspace: 'film', browsingUploads: false, mediaFilter: 'images',
    outputs: [file('a.png')], selectedOutput: 0, outputsTotal: 1 })
  let release!: (response: Response) => void
  globalThis.fetch = async input => String(input).includes('/metadata')
    ? new Promise<Response>(resolve => { release = resolve })
    : Response.json({ outputs: [], total: 0 })
  const pending = useStore.getState().loadOutputMetadata('a.png')
  await useStore.getState().loadOutputs()
  assert.equal(useStore.getState().metadataLoading, false)
  release(Response.json({ params: { prompt: 'old' } }))
  await pending
  assert.equal(useStore.getState().selectedOutputMeta, null)
  assert.equal(useStore.getState().outputsTotal, 0)
})

test('removing a favorite adjusts the selection and total within Favorites', async () => {
  const outputs = ['a.png', 'b.png'].map(name => ({ ...file(name), favorite: true }))
  useStore.setState({ activeWorkspace: 'film', browsingUploads: false, mediaFilter: 'favorites',
    outputs, selectedOutput: 1, outputsTotal: 2, selectedOutputMeta: { params: { prompt: 'B' } } as never })
  globalThis.fetch = async input => String(input).includes('/metadata')
    ? Response.json({ params: { prompt: 'A' } })
    : Response.json({ name: 'b.png', favorite: false })
  await useStore.getState().toggleFavorite('b.png')
  await flush()
  const state = useStore.getState()
  assert.equal(state.outputsTotal, 1)
  assert.equal(state.selectedOutput, 0)
  assert.equal(state.selectedOutputMeta?.params?.prompt, 'A')
  await state.toggleFavorite('a.png')
  assert.equal(useStore.getState().outputsTotal, 0)
  assert.equal(useStore.getState().selectedOutputMeta, null)
})

test('the Multiclip tab keeps a server-selected sliding-window final with a regular seed filename', async () => {
  const name = '2026-12-10-12h00m02s_seed42_winter.mp4'
  useStore.setState({ mediaFilter: 'multiclip', activeWorkspace: 'film', browsingUploads: false,
    selectedOutput: 0, outputs: [], outputSearchQuery: 'winter' })
  globalThis.fetch = async input => String(input).includes('/metadata')
    ? Response.json({ params: { prompt: 'winter' } })
    : Response.json({ outputs: [{ ...file(name), type: 'video', sliding_window_final: true }], total: 1 })
  await useStore.getState().loadOutputs()
  assert.deepEqual(useStore.getState().filteredOutputs().map(row => row.name), [name])
})
