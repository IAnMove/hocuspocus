import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' })
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, HTMLButtonElement: dom.window.HTMLButtonElement,
  Event: dom.window.Event, MutationObserver: dom.window.MutationObserver, ResizeObserver: class { observe() {} disconnect() {} } })
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator })

test('Cancel stops the local 3D job at once and frees the portrait panel', async () => {
  const { render, screen, cleanup, waitFor, fireEvent } = await import('@testing-library/react')
  const { default: i18n } = await import('i18next')
  const { CharacterPortraitPanel } = await import('../src/features/characters/CharacterPortraitPanel.tsx')
  const label = (key: string) => i18n.t(`characters:portrait.${key}`)
  const original = globalThis.fetch
  const calls: string[] = []
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push(`${init?.method ?? 'GET'} ${url}`)
    if (url === '/api/v1/model3d/generate') return Response.json({ job_id: 'mesh-1', status: 'running', progress: 0.37 })
    if (url === '/api/v1/model3d/jobs/mesh-1/cancel') return Response.json({ job_id: 'mesh-1', status: 'cancelled' })
    return Response.json({})
  }) as typeof fetch
  const busy: boolean[] = []
  // Stable callbacks, as the editor passes state setters.
  const onBusyChange = (value: boolean) => { busy.push(value) }
  const onChange = () => {}
  const onModel = () => assert.fail('a cancelled mesh must not link a GLB')
  const drawing = { id: 'preview', name: 'turn.png', source: '/api/v1/file/turn.png?workspace=book', kind: 'image' as const,
    reviewState: 'pending' as const, alphaStatus: 'unknown' as const, workspace: 'book' }
  const value = { photos: [], description: '', drawing }
  try {
    render(<CharacterPortraitPanel workspace="book" value={value} onChange={onChange}
      onBusyChange={onBusyChange} onModel={onModel} />)
    const cancelShown = () => screen.queryByRole('button', { name: label('cancel') }) !== null
    assert.equal(cancelShown(), false)
    fireEvent.click(screen.getByRole('button', { name: label('mesh') }))
    await waitFor(() => assert.match(screen.getByRole('status').textContent ?? '', /37%/))
    const started = Date.now()
    fireEvent.click(screen.getByRole('button', { name: label('cancel') }))
    await waitFor(() => assert.equal(cancelShown(), false))
    assert.ok(Date.now() - started < 1000, 'Cancel must not wait for the next poll')
    await waitFor(() => assert.ok(calls.includes('POST /api/v1/model3d/jobs/mesh-1/cancel'), calls.join(', ')))
    assert.equal(screen.getByRole('status').textContent, label('cancelled'))
    assert.equal(busy.at(-1), false)
  } finally {
    cleanup()
    globalThis.fetch = original
  }
})
