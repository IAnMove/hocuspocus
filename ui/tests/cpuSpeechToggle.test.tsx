import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' })
Object.assign(globalThis, {
  window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage, HTMLElement: dom.window.HTMLElement,
  HTMLInputElement: dom.window.HTMLInputElement, Event: dom.window.Event, MutationObserver: dom.window.MutationObserver,
})
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator })

test('Only a voice that can be made on the processor offers it, and the choice reaches the speech command', async () => {
  const { render, screen, fireEvent, cleanup, act } = await import('@testing-library/react')
  const { CpuSpeechToggle } = await import('../src/components/Sidebar/CpuSpeechToggle.tsx')
  const { useStore } = await import('../src/stores/useStore.ts')
  const { projectStudioSpeechFormParams } = await import('../src/features/studio/speechGenerationSpec.ts')
  type Options = NonNullable<ReturnType<typeof useStore.getState>['modelOptions']>
  const offer = (supports: boolean) => act(() => useStore.setState({ modelOptions: { supports_cpu_speech: supports } as Options }))
  render(<CpuSpeechToggle />)
  offer(false)
  assert.equal(screen.queryByRole('checkbox'), null)
  offer(true)
  fireEvent.click(screen.getByRole('checkbox', { name: 'Make this voice on the processor' }))
  assert.equal(useStore.getState().params.speech_device, 'cpu')
  assert.deepEqual(projectStudioSpeechFormParams({ prompt: 'Hello.', speech_device: 'cpu' }), { params: { prompt: 'Hello.', speech_device: 'cpu' }, droppedFields: [] })
  fireEvent.click(screen.getByRole('checkbox'))
  assert.equal(useStore.getState().params.speech_device, undefined)
  cleanup()
})

test('a choice left in the form does not travel with other work', async () => {
  const { speechDeviceFor } = await import('../src/features/studio/speechDevice.ts')
  const form = (generationMode: string, audioSubMode: string) => speechDeviceFor({ generationMode, audioSubMode, params: { speech_device: 'cpu' } })
  assert.equal(form('audio', 'speech'), 'cpu')
  for (const [mode, sub] of [['image', 'speech'], ['video', 'speech'], ['audio', 'music'], ['audio', 'sfx']]) assert.equal(form(mode, sub), undefined)
})
