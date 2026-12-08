import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import JSZip from 'jszip'
import { JSDOM } from 'jsdom'
import type { StudioImageGenerationCommand } from '../src/api/imageGenerationCommands'
import { batchErrorStatus, runBatch } from '../src/features/workspaces/imageBatch'

const dom = new JSDOM('', { url: 'http://localhost/' })
Object.assign(globalThis, { window: dom.window, Event: dom.window.Event, localStorage: dom.window.localStorage })
const reference = 'referencias/source #1.png'
const rows = 'id,prompt,references,seed\rfirst,"One, two",Picture 1,42\rsecond,Three,Picture 1,43'

async function batchFile(csv = rows, manifest?: string) {
  const zip = new JSZip()
  zip.file('lote.json', manifest ?? JSON.stringify({
    workspace: 'workspace_A', model: 'pi_flux2', resolution: '512x512',
    references: { 'Picture 1': reference },
  }))
  zip.file('prompts.csv', csv)
  zip.file(reference, 'image bytes')
  return new File([await zip.generateAsync({ type: 'arraybuffer' })], 'batch.zip')
}

function mockApi(ctx: TestContext, getStatus: () => Response) {
  const commands: StudioImageGenerationCommand[] = []
  let cancellations = 0
  ctx.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    if (url.startsWith('/api/v1/defaults/')) return Response.json({ num_inference_steps: 4, guidance_scale: 1 })
    if (url === '/api/v1/workspaces') return Response.json({})
    if (url === '/api/v1/upload') return Response.json({ url: '/api/v1/uploads/source.png' })
    if (url === '/api/v1/generation/commands') {
      const command = JSON.parse(String(init?.body)) as StudioImageGenerationCommand
      commands.push(command)
      return Response.json({ receipt: {
        version: 1, operation: command.operation, commandId: command.intent_id, status: 'queued',
        entities: [], artifacts: [], pipelineIds: [], taskIds: ['task-1'],
        result: { job_id: 'job-1', task_id: 'task-1', status: 'queued', workspace: command.input.workspace },
        commandVersion: 2, fingerprintVersion: 2, contentFingerprint: 'a'.repeat(64),
      } })
    }
    if (url === '/api/v1/status/job-1') return getStatus()
    if (url === '/api/v1/cancel/job-1') {
      cancellations += 1
      return Response.json({ status: 'cancelled' })
    }
    if (url === '/api/v1/file/result.png?workspace=workspace_A') {
      return new Response('generated image', { headers: { 'content-type': 'image/png' } })
    }
    throw new Error(`Unexpected request ${url}`)
  })
  return { commands, cancellationCount: () => cancellations }
}

test('exports localized results with working reference paths and finds images after sidecar files', async ctx => {
  const { commands } = mockApi(ctx, () => Response.json({
    status: 'completed', output_files: ['metadata.json', 'result.png'],
  }))
  const { archive, ...summary } = await runBatch(await batchFile(), () => {}, undefined, 'en')
  assert.deepEqual(summary, { done: 2, total: 2, failed: 0, cancelled: 0, skipped: 0 })
  assert.equal(commands[0].input.params.prompt, 'One, two')
  assert.deepEqual(commands[0].input.params.image_refs, ['/api/v1/uploads/source.png'])
  const result = await JSZip.loadAsync(await archive.arrayBuffer())
  assert.equal(await result.file('imagenes/first.png')?.async('string'), 'generated image')
  const html = await result.file('index.html')?.async('string')
  assert.match(html!, /<title>Batch results<\/title>/)
  assert.match(html!, /src="referencias\/source%20%231\.png"/)
})

test('stops submitting rows if the current job status cannot be confirmed', async ctx => {
  const { commands } = mockApi(ctx, () => Response.json({}, { status: 404 }))
  const { archive, ...summary } = await runBatch(await batchFile(), () => {}, undefined, 'en')
  assert.equal(commands.length, 1)
  assert.deepEqual(summary, { done: 0, total: 2, failed: 1, cancelled: 0, skipped: 1 })
  const result = await JSZip.loadAsync(await archive.arrayBuffer())
  assert.match((await result.file('resultados.csv')?.async('string'))!, /Could not confirm the status of job job-1/)
})

test('cancels the current job and exports results completed before cancellation', async ctx => {
  const controller = new AbortController()
  let statuses = 0
  const { commands, cancellationCount } = mockApi(ctx, () => ++statuses === 1
    ? Response.json({ status: 'completed', output_files: ['result.png'] })
    : Response.json({ status: 'cancelled' }))
  const { archive, ...summary } = await runBatch(await batchFile(), status => {
    if (status.details?.current === 2) controller.abort()
  }, controller.signal, 'es')
  assert.equal(commands.length, 2)
  assert.equal(cancellationCount(), 1)
  assert.deepEqual(summary, { done: 1, total: 2, failed: 0, cancelled: 1, skipped: 0 })
  const result = await JSZip.loadAsync(await archive.arrayBuffer())
  assert.ok(result.file('imagenes/first.png'))
  assert.match((await result.file('index.html')?.async('string'))!, /Cancelada/)
})

test('rejects a null manifest and a header packed into one field before calling the API', async ctx => {
  const fetch = ctx.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected request') })
  for (const [file, key] of [
    [await batchFile(rows, 'null'), 'invalidConfig'],
    [await batchFile(rows.replace('id,prompt,references,seed', '"id,prompt,references,seed"')), 'invalidHeader'],
  ] as const) {
    await assert.rejects(runBatch(file, () => {}), error => batchErrorStatus(error).key === key)
  }
  assert.equal(fetch.mock.callCount(), 0)
})
