import assert from 'node:assert/strict'
import test from 'node:test'
import React, { useEffect, useState } from 'react'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' })
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  HTMLButtonElement: dom.window.HTMLButtonElement,
  HTMLSelectElement: dom.window.HTMLSelectElement,
  Event: dom.window.Event,
  MutationObserver: dom.window.MutationObserver,
  localStorage: dom.window.localStorage,
})
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator })

const REF = { file: 'song.montage.json', revision: 3, origins: {} }
const LAYERS = { overlays: [], audioCues: [], duck: 0 }

async function scenario(change: 'none' | 'edit' | 'workspace', conflict = false) {
  const { render, screen, act, fireEvent, cleanup } = await import('@testing-library/react')
  const { ComicTransitionButton } = await import('../src/features/video-editor/ComicTransitionButton.tsx')
  const { useComicApplyGuard } = await import('../src/features/video-editor/comicApplyGuard.ts')
  const { loadMontageState, persistMontageState } = await import('../src/features/video-editor/montage.ts')
  window.localStorage.clear()
  persistMontageState('one', LAYERS, REF)
  const opened: string[] = []
  const messages: string[] = []
  let finish!: (value: { montage: { file: string; conflict?: boolean } }) => void
  const answer = new Promise<{ montage: { file: string; conflict?: boolean } }>(resolve => { finish = resolve })
  const probe: {
    edit?: (name: string) => void
    move?: (name: string) => void
    shown?: typeof REF & { detached?: boolean }
  } = {}

  function Harness() {
    const [workspace, setWorkspace] = useState('one')
    const [clips, setClips] = useState('first cut')
    const [montage, setMontage] = useState<{ layers: typeof LAYERS; ref: typeof probe.shown | null }>({ layers: LAYERS, ref: REF })
    useEffect(() => { Object.assign(probe, { edit: setClips, move: setWorkspace, shown: montage.ref }) }, [montage.ref])
    const begin = useComicApplyGuard({
      workspace, content: clips, setMontage: setMontage as never, onMessage: message => messages.push(message),
    })
    return (
      <ComicTransitionButton
        workspace={workspace} file={REF.file} between={0} begin={begin}
        onOpened={loaded => opened.push(loaded.ref.file)}
        onError={message => messages.push(message)}
        run={async () => answer}
        load={async (_workspace, file) => ({ ref: { file, revision: 4, origins: {} } }) as never}
      />
    )
  }

  try {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button'))
    if (change === 'edit') await act(async () => probe.edit!('second cut'))
    if (change === 'workspace') await act(async () => probe.move!('two'))
    await act(async () => {
      finish({ montage: conflict ? { file: 'song-comic.montage.json', conflict: true } : { file: REF.file } })
      await new Promise(resolve => setTimeout(resolve, 10))
    })
    return { opened, messages, shown: probe.shown!, stored: loadMontageState('one').ref, other: loadMontageState('two').ref }
  } finally {
    cleanup()
  }
}

test('an untouched editor loads the finished transition', { concurrency: false }, async () => {
  const result = await scenario('none')
  assert.deepEqual(result.opened, [REF.file])
  assert.deepEqual(result.messages, [])
})

test('edits made while rendering are not replaced, and the next save makes a new file', { concurrency: false }, async () => {
  const result = await scenario('edit')
  assert.deepEqual(result.opened, [])
  assert.match(result.messages[0], /song\.montage\.json/)
  assert.equal(result.shown.detached, true)
  assert.equal(result.stored?.detached, true)
})

test('a workspace switch never receives the old montage', { concurrency: false }, async () => {
  const result = await scenario('workspace')
  assert.deepEqual(result.opened, [])
  assert.match(result.messages[0], /one/)
  assert.equal(result.stored?.detached, true)
  assert.equal(result.other, null)
})

test('a montage changed on the server says where the transition went', { concurrency: false }, async () => {
  const result = await scenario('none', true)
  assert.deepEqual(result.opened, ['song-comic.montage.json'])
  assert.match(result.messages.at(-1)!, /song-comic/)
})

test('a detached timeline saves as a new montage', async () => {
  const { persistOpenMontage } = await import('../src/features/video-editor/montage.ts')
  let sent: Record<string, unknown> = {}
  const ref = await persistOpenMontage({
    workspace: 'one', layers: LAYERS, ref: { ...REF, detached: true },
    state: { projectName: 'Song', resolution: { width: 640, height: 360, label: '' } as never, fps: 30, clips: [], soundtrack: null },
  }, (async (input: Record<string, unknown>) => { sent = input; return { file: 'song-2.montage.json', revision: 1 } }) as never)
  assert.equal('file' in sent, false)
  assert.equal('expected_revision' in sent, false)
  assert.notEqual((sent.montage as { name: string }).name, 'Song')
  assert.equal(ref.file, 'song-2.montage.json')
  assert.equal(ref.detached, undefined)
})
