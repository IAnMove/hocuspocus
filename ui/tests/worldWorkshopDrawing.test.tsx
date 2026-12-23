import assert from 'node:assert/strict'
import test from 'node:test'
import React, { useState } from 'react'
import { JSDOM } from 'jsdom'
import type { WorkshopForm } from '../src/features/scene3d/worldWorkshop.ts'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' })
Object.assign(globalThis, {
  React, window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, HTMLButtonElement: dom.window.HTMLButtonElement,
  HTMLTextAreaElement: dom.window.HTMLTextAreaElement, Event: dom.window.Event, MutationObserver: dom.window.MutationObserver,
})
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator })

test('describing an object fills in the drawing, and a refused one can be corrected', async () => {
  const { render, screen, fireEvent, cleanup, waitFor } = await import('@testing-library/react')
  const { WorldWorkshopDrawing } = await import('../src/features/scene3d/WorldWorkshopDrawing.tsx')
  const asked: Array<Record<string, unknown>> = []
  const original = globalThis.fetch
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body))
    asked.push(body)
    const reply = String(url).endsWith('/llm/generate')
      ? { text: `\`\`\`json\n{"name":"v${asked.length}","draw":[]}\n\`\`\`` } : { result: { guide: 'Use strokes.' } }
    return new Response(JSON.stringify(reply), { status: 200 })
  }) as typeof fetch
  function Host({ problem }: { problem: string }) {
    const [form, set] = useState({ mode: 'draw', idea: '', drawing: '', subject: 'actor', finish: '' } as WorkshopForm)
    return <WorldWorkshopDrawing form={form} onChange={set} workspace="demo" problem={problem} />
  }
  const strokes = () => (screen.getByTestId('workshop-drawing') as HTMLTextAreaElement).value
  try {
    const view = render(<Host problem="" />)
    assert.equal((screen.getByTestId('workshop-write') as HTMLButtonElement).disabled, true)
    fireEvent.change(screen.getByTestId('workshop-idea'), { target: { value: 'An owl' } })
    fireEvent.click(screen.getByTestId('workshop-write'))
    await waitFor(() => assert.equal(strokes(), '{"name":"v2","draw":[]}'))
    assert.deepEqual((asked[0].input as Record<string, unknown>).guide, 'actor')
    assert.equal(asked[1].system_prompt, 'Use strokes.')
    assert.equal(asked[1].prompt, 'An owl')
    assert.equal(screen.queryByTestId('workshop-fix'), null)
    view.rerender(<Host problem="wing · too thin" />)
    fireEvent.click(screen.getByTestId('workshop-fix'))
    await waitFor(() => assert.equal(strokes(), '{"name":"v4","draw":[]}'))
    assert.match(String(asked[3].prompt), /"v2"[\s\S]*wing · too thin/)
  } finally {
    globalThis.fetch = original
    cleanup()
  }
})

test('describing a puppet asks for the puppet guide and fills in its card', async () => {
  const { render, screen, fireEvent, cleanup, waitFor } = await import('@testing-library/react')
  const { WorldWorkshopDrawing } = await import('../src/features/scene3d/WorldWorkshopDrawing.tsx')
  const original = globalThis.fetch
  const asked: Array<Record<string, unknown>> = []
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    asked.push(JSON.parse(String(init?.body)))
    return new Response(JSON.stringify(String(url).endsWith('/llm/generate') ? { text: '{"name":"Ramiro"}' } : { result: { guide: 'Card.' } }), { status: 200 })
  }) as typeof fetch
  function Host() {
    const [form, set] = useState({ mode: 'puppet', puppet: '', idea: '', drawing: '{"draw":[]}', card: '', subject: 'object', finish: '' } as WorkshopForm)
    return <WorldWorkshopDrawing form={form} onChange={set} workspace="demo" problem="" />
  }
  try {
    render(<Host />)
    fireEvent.change(screen.getByTestId('workshop-idea'), { target: { value: 'A fox' } })
    fireEvent.click(screen.getByTestId('workshop-write'))
    await waitFor(() => assert.equal((screen.getByTestId('workshop-drawing') as HTMLTextAreaElement).value, '{"name":"Ramiro"}'))
    assert.deepEqual(asked[0].input, { workspace: 'demo', guide: 'puppet' })
    assert.equal(asked[1].system_prompt, 'Card.')
  } finally {
    globalThis.fetch = original
    cleanup()
  }
})
