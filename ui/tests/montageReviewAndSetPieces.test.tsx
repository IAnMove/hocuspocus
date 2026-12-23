import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { JSDOM } from 'jsdom'
import type { Scene3DDocument, Scene3DSlot } from '../src/features/scene3d/types.ts'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' })
Object.assign(globalThis, {
  window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, HTMLButtonElement: dom.window.HTMLButtonElement,
  HTMLInputElement: dom.window.HTMLInputElement, HTMLSelectElement: dom.window.HTMLSelectElement, Event: dom.window.Event,
  MutationObserver: dom.window.MutationObserver,
})
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator })

test('Review lists each problem with its time and shot, and a new revision clears the old answer', async () => {
  const { render, screen, fireEvent, cleanup } = await import('@testing-library/react')
  const { MontageReviewButton } = await import('../src/features/video-editor/MontageReviewButton.tsx')
  const props = { workspace: 'demo', file: 'film.montage.json', onError: () => { throw new Error('review failed') } }
  const review = async () => ({ shots: 2, duration: 70, verdict: 'look' as const, findings: [
    { code: 'same_picture', clip: 'b', name: 'Second shot', t: 65.5, advice: 'server words' },
    { code: 'a_new_code', clip: 'c', name: 'Third shot', t: 66, advice: 'server words' }] })
  const view = render(<MontageReviewButton {...props} revision={1} review={review} />)
  fireEvent.click(screen.getByRole('button', { name: 'Review' }))
  const status = await screen.findByRole('status')
  assert.match(status.textContent ?? '', /To look at: 2/)
  assert.match(status.textContent ?? '', /1:05\.5 · Second shot: The cut shows the same picture/)
  assert.match(status.textContent ?? '', /Third shot: server words/)
  view.rerender(<MontageReviewButton {...props} revision={2} review={review} />)
  assert.equal(screen.queryByRole('status'), null)
  view.rerender(<MontageReviewButton {...props} file={null} review={review} />)
  assert.equal(screen.queryByRole('button'), null)
  cleanup()
})

const slot = (id: string, furniture?: Scene3DSlot['furniture']): Scene3DSlot => ({
  id, slot: 'prop', position: [0, 0, 0], rotationY: 0, scale: 1, sourceUrl: `/api/v1/file/${id}.glb?workspace=demo`, media: 'model3d', clip: null, ...(furniture ? { furniture } : {}),
})
const scene = (slots: Scene3DSlot[]) => ({
  version: 1, units: 'meters', up: 'y', templateId: 'two-shot', width: 1280, height: 720, fps: 30, duration: 5,
  camera: { family: 'fixed', eye: [0, 1.6, 6], look: [0, 1, 0], fov: 45 },
  light: { kind: 'directional', direction: [-0.4, -1, -0.3], intensity: 1.2, color: '#ffffff' }, slots,
}) as Scene3DDocument

test('a set piece is added and edited with the furniture binding an agent sends, and its numbers survive the editor', async () => {
  const { render, screen, fireEvent, cleanup, waitFor } = await import('@testing-library/react')
  const { Scene3DAddSetPiece, Scene3DSetPieceControls } = await import('../src/features/scene3d/Scene3DSetPieces.tsx')
  const tower = slot('building_2', { kind: 'building', floors: 4, height: 11.9, width: 6, depth: 4, color: '#5e79b8', lit: [[2, 2]] })
  const start = scene([slot('building_1')])
  const sent: Array<{ bindings: Array<Record<string, unknown>> }> = []
  const original = globalThis.fetch
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)))
    return new Response(JSON.stringify({ version: 1, document: scene([slot('building_1'), tower]), warnings: [] }), { status: 200 })
  }) as typeof fetch
  const got: Array<[Scene3DDocument, string]> = []
  const keep = (next: Scene3DDocument, id: string) => { got.push([next, id]) }
  try {
    render(<Scene3DAddSetPiece document={start} workspace="demo" locked={false} onArranged={keep} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add to the scene' }))
    await waitFor(() => assert.equal(got.length, 1))
    assert.deepEqual(sent[0].bindings, [{ object_id: 'building_2', furniture: { kind: 'building' }, add: true }])
    const placed = got[0][0].slots.find(item => item.id === 'building_2')
    assert.deepEqual(placed?.furniture, tower.furniture)
    cleanup()
    render(<Scene3DSetPieceControls slot={placed as Scene3DSlot} document={got[0][0]} workspace="demo" locked={false} onArranged={keep} />)
    fireEvent.change(screen.getByRole('combobox', { name: 'Floors building_2' }), { target: { value: '6' } })
    await waitFor(() => assert.equal(got.length, 2))
    assert.deepEqual(sent[1].bindings, [{ object_id: 'building_2', furniture: { kind: 'building', floors: 6, width: 6, depth: 4, color: '#5e79b8' } }])
    cleanup()
    const { container } = render(<Scene3DSetPieceControls slot={slot('car')} document={start} workspace="demo" locked={false} onArranged={keep} />)
    assert.equal(container.innerHTML, '')
  } finally {
    globalThis.fetch = original
    cleanup()
  }
})
