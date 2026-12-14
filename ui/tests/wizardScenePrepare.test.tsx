import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { JSDOM } from 'jsdom'
import { createDefaultScene3DDocument } from '../src/features/scene3d/document'
const dom = new JSDOM('<!doctype html><html><body /></html>', { url: 'http://localhost/' })
Object.assign(globalThis, { React, window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement,
  Event: dom.window.Event, MutationObserver: dom.window.MutationObserver, localStorage: dom.window.localStorage, sessionStorage: dom.window.sessionStorage })
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator })
const { useStore } = await import('../src/stores/useStore')
const { prepareWizardScene } = await import('../src/features/sceneFx/wizard')
const { useSceneDocumentHandoff } = await import('../src/features/sceneFx/handoff')
const { render, waitFor, cleanup, act } = await import('@testing-library/react')
const command = { version: 1 as const, operation: 'scenes.effects.showcase', input: { dimension: '3d', sound: true } }
const document = createDefaultScene3DDocument()
const originalFetch = globalThis.fetch
test.afterEach(() => { cleanup(); globalThis.fetch = originalFetch; sessionStorage.clear() })

function prepared(sha256 = 'digest-one') {
  return Response.json({ status: 'completed', result: { state: 'prepared', document, sha256 } })
}

test('a late Wizard scene must not open after the footer workspace changes', async () => {
  useStore.setState({ activeWorkspace: 'one', browsingUploads: false, mediaFilter: 'video' })
  let release!: (value: Response) => void, commits = 0
  globalThis.fetch = async () => new Promise<Response>(resolve => { release = resolve })
  const opening = prepareWizardScene(command)
  const rejected = assert.rejects(opening, /Workspace changed/)
  await waitFor(() => assert.ok(release))
  await act(async () => { useStore.setState({ activeWorkspace: 'two', mediaFilter: 'video' }) })
  await act(async () => { release(prepared()) })
  await rejected
  function Editor() { useSceneDocumentHandoff('3d', () => { commits++ }); return null }
  render(<Editor />)
  assert.equal(commits, 0)
  assert.equal(useStore.getState().mediaFilter, 'video')
  assert.equal(useStore.getState().activeWorkspace, 'two')
  assert.ok(sessionStorage.getItem('hocuspocus:prepared-scene:digest-one'))
})

test('a current Wizard scene still reaches its editor exactly once', async () => {
  useStore.setState({ activeWorkspace: 'one', browsingUploads: false, mediaFilter: 'video' })
  globalThis.fetch = async () => prepared('digest-ok')
  let commits = 0
  function Editor() { useSceneDocumentHandoff('3d', () => { commits++ }); return null }
  render(<Editor />)
  await act(async () => { await prepareWizardScene(command) })
  assert.equal(commits, 1)
  assert.equal(useStore.getState().mediaFilter, 'world3d')
  assert.ok(sessionStorage.getItem('hocuspocus:prepared-scene:digest-ok'))
})

test('a directed script stays with its Wizard workspace and never triggers a generation', async () => {
  const { actorScript } = await import('../src/features/scene2d/cel/lastScript')
  const { celStarter } = await import('../src/lib/scene2d/cel/studio')
  const input = { story: { title: 'Moon', lines: [{ who: 'A', text: 'Look!' }] } }
  const command = { version: 1 as const, operation: 'scenes.anime.direct', input }
  useStore.setState({ activeWorkspace: 'trail', browsingUploads: false, mediaFilter: 'video' })
  const requests: string[] = []
  globalThis.fetch = async (url, init) => {
    requests.push(String(url))
    assert.deepEqual(JSON.parse(String(init?.body)), { ...command, input: { ...input, workspace: 'trail', full: true } })
    return Response.json({ status: 'completed', result: { state: 'prepared', document: celStarter(640, 360), sha256: 'story-digest' } })
  }
  function Editor() { useSceneDocumentHandoff('2d', () => undefined); return null }
  render(<Editor />)
  await act(async () => { await prepareWizardScene(command) })
  assert.deepEqual(actorScript('trail'), input)
  assert.equal(actorScript('elsewhere'), undefined)
  assert.deepEqual(requests, ['/api/v1/scenes/templates/commands'])
})

test('the Wizard opens a composed anime scene in Video 2D and keeps a recoverable editable document', async () => {
  const { isScenePreparationCommand } = await import('../src/features/sceneFx/wizard')
  const { composeCels } = await import('../src/lib/scene2d/cel/compose')
  const input = { layers: [{ preset: 'cel-runner' }] }
  const action = { version: 1 as const, operation: 'scenes.cels.compose', input }
  assert.ok(isScenePreparationCommand(action))
  const scene = composeCels({ ...input, lines: [{ actor: 'cel-runner', filename: 'voice.wav', startTime: 0, driver: 'phonetic',
    cues: [{ start: 0, end: .1, value: 'D' }] }] })
  useStore.setState({ activeWorkspace: 'show', browsingUploads: false, mediaFilter: 'video' })
  globalThis.fetch = async (url, init) => {
    assert.equal(url, '/api/v1/scenes/templates/commands')
    assert.deepEqual(JSON.parse(String(init?.body)), { ...action, input: { ...input, workspace: 'show', full: true } })
    return Response.json({ status: 'completed', result: { state: 'prepared', document: scene, sha256: 'cel-digest', warnings: [{ code: 'phoneme_not_installed' }] } })
  }
  const opened: unknown[] = []
  function Editor() { useSceneDocumentHandoff('2d', doc => { opened.push(doc) }); return null }
  render(<Editor />)
  await act(async () => {
    const reply = await prepareWizardScene(action)
    assert.equal(reply.metadata.exported, false)
    assert.equal(reply.metadata.documentDigest, 'cel-digest')
    assert.deepEqual(reply.metadata.speechDrivers, ['phonetic'])
    assert.equal(reply.metadata.speechFallback, true)
    assert.match(reply.message, /Rhubarb/)
  })
  assert.equal(opened.length, 1)
  assert.equal(useStore.getState().mediaFilter, 'scene3d')
  assert.deepEqual(JSON.parse(sessionStorage.getItem('hocuspocus:prepared-scene:cel-digest')!).layers, scene.layers)
  globalThis.fetch = async () => Response.json({ detail: { message: 'Unknown cel preset.' } }, { status: 422 })
  await assert.rejects(prepareWizardScene(action), /Unknown cel preset/)
  assert.equal(opened.length, 1)
})
