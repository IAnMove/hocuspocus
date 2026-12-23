import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' })
let show: (element: Element) => void = () => {}
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Event: dom.window.Event,
  MutationObserver: dom.window.MutationObserver,
  IntersectionObserver: class {
    constructor(callback: (entries: unknown[]) => void) {
      show = element => callback([{ target: element, isIntersecting: true }])
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  },
})
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator })

test('a panel whose load failed says so and can be asked for again', async () => {
  const { renderHook, act, waitFor, cleanup } = await import('@testing-library/react')
  const { useComicPanels } = await import('../src/features/video-editor/useComicPanels.ts')
  const previous = globalThis.fetch
  let calls = 0
  globalThis.fetch = async () => {
    calls += 1
    const body = calls === 1 ? { detail: 'boom' } : { panels: [{ clip_id: 'a', print: '/p.png', frame: '/f.png' }] }
    return new Response(JSON.stringify(body), { status: calls === 1 ? 500 : 200, headers: { 'content-type': 'application/json' } })
  }
  const errors: (string | null)[] = []
  const clips = [{ id: 'a', source: 'clip.mp4', trimStart: 0, trimEnd: 2 }]
  try {
    const { result } = renderHook(() => useComicPanels({
      workspace: 'one', file: 'song.montage.json', clips, extras: {}, onError: message => errors.push(message),
    }))
    const element = document.createElement('div')
    await act(async () => { result.current.observe('a', element); show(element) })
    await waitFor(() => assert.ok('error' in (result.current.imageFor('a') ?? {})))
    assert.equal(errors.length, 1)
    await act(async () => { result.current.retry('a') })
    await waitFor(() => assert.equal((result.current.imageFor('a') as { print?: string }).print, '/p.png'))
  } finally {
    globalThis.fetch = previous
    cleanup()
  }
})
