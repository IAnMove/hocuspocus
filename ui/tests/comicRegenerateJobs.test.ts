import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' })
Object.assign(globalThis, { window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage })

type Draw = typeof import('../src/features/comics/generateArtwork.ts').generateDirectorArtwork

const request = {
  target: { pageNumber: 1, panelNumber: 2 },
  before: '/old.png',
  override: { prompt: 'a red kite', provider: 'minimax' as const },
}

test('a running re-roll is not started twice and survives a closed dialog', async () => {
  const jobs = await import('../src/features/comics/regenerateJobs.ts')
  const key = jobs.regenerationKey('one', 'comic', 'panel')
  let calls = 0
  let finish!: () => void
  const draw = (() => {
    calls += 1
    return new Promise(resolve => { finish = () => resolve({ generated: 1, failed: 0, total: 1, cancelled: false }) })
  }) as unknown as Draw
  const running = jobs.startRegeneration(key, request, draw)
  await jobs.startRegeneration(key, request, draw)
  jobs.discardFinishedRegeneration(key)
  assert.equal(calls, 1)
  assert.equal(jobs.useRegenerationJobs.getState().jobs[key]?.busy, true)
  finish()
  await running
  assert.equal(jobs.useRegenerationJobs.getState().jobs[key]?.busy, false)
  assert.equal(jobs.useRegenerationJobs.getState().jobs[key]?.before, '/old.png')
})

test('after a reload the job the server has is watched, not submitted again', async () => {
  const jobs = await import('../src/features/comics/regenerateJobs.ts')
  const key = jobs.regenerationKey('one', 'comic', 'reloaded')
  let firstIntent: string | undefined
  // The first page dies while its job renders.
  void jobs.startRegeneration(key, request, (async (options: Parameters<Draw>[0]) => {
    firstIntent = options.override?.intentId
    options.override?.onJobSubmitted?.('job-7')
    return new Promise(() => {})
  }) as Draw)
  jobs.useRegenerationJobs.setState({ jobs: {} })
  const seen: (string | undefined)[] = []
  await jobs.resumeRegeneration(key, (async (options: Parameters<Draw>[0]) => {
    seen.push(options.override?.resumeJobId, options.override?.intentId)
    return { generated: 1, failed: 0, total: 1, cancelled: false }
  }) as Draw)
  assert.deepEqual(seen, ['job-7', firstIntent])
  await jobs.resumeRegeneration(key, (async () => assert.fail('finished jobs are forgotten')) as Draw)
})

test('a start whose answer was lost reuses its intent id', async () => {
  const jobs = await import('../src/features/comics/regenerateJobs.ts')
  const key = jobs.regenerationKey('one', 'comic', 'lost')
  const intents: (string | undefined)[] = []
  const lost = (async (options: Parameters<Draw>[0]) => {
    intents.push(options.override?.intentId)
    throw new TypeError('network')
  }) as Draw
  await jobs.startRegeneration(key, request, lost)
  await jobs.startRegeneration(key, request, lost)
  assert.equal(intents[0], intents[1])
  await jobs.startRegeneration(key, { ...request, override: { ...request.override, prompt: 'another' } }, lost)
  assert.notEqual(intents[2], intents[0])
})
