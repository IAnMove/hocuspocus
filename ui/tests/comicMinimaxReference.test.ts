import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html>', { url: 'http://localhost/' })
Object.assign(globalThis, { window: dom.window, localStorage: dom.window.localStorage })

test('a retry of one intent sends the reference it uploaded first', async () => {
  const { persistMiniMaxSubjectReference } = await import('../src/lib/imageGeneration')
  let uploads = 0
  const original = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    if (String(input).includes('/upload')) {
      uploads += 1
      return new Response(JSON.stringify({ filename: `ref-${uploads}.png`, url: `/api/v1/uploads/ref-${uploads}.png` }))
    }
    return new Response(new Blob(['x'], { type: 'image/png' }))
  }) as typeof fetch
  try {
    const first = await persistMiniMaxSubjectReference('/examples/hero.png', 'film', undefined, 'intent-1')
    assert.equal(await persistMiniMaxSubjectReference('/examples/hero.png', 'film', undefined, 'intent-1'), first)
    assert.equal(uploads, 1)
    assert.notEqual(await persistMiniMaxSubjectReference('/examples/other.png', 'film', undefined, 'intent-1'), first)
    assert.notEqual(await persistMiniMaxSubjectReference('/examples/hero.png', 'film', undefined, 'intent-2'), first)
    assert.equal(uploads, 3)
  } finally {
    globalThis.fetch = original
  }
})
