import { batchErrorStatus, runBatch, type BatchStatus } from './imageBatch'

type Snapshot = { busy: boolean; stopping: boolean; status?: BatchStatus; archive?: Blob }

let snapshot: Snapshot = { busy: false, stopping: false }
let controller: AbortController | undefined
const listeners = new Set<() => void>()

function update(changes: Partial<Snapshot>) {
  snapshot = { ...snapshot, ...changes }
  listeners.forEach(listener => listener())
}

export function getImageBatchSession() {
  return snapshot
}

export function subscribeImageBatchSession(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export async function startImageBatch(file: File, language: string) {
  if (controller) return
  const run = new AbortController()
  controller = run
  update({ busy: true, archive: undefined, status: { key: 'importing' } })
  try {
    const { archive, ...summary } = await runBatch(file, status => update({ status }), run.signal, language)
    update({ archive, status: { key: 'summary', details: summary } })
  } catch (error) {
    update({ status: run.signal.aborted && error === run.signal.reason ? { key: 'cancelled' } : batchErrorStatus(error) })
  } finally {
    controller = undefined
    update({ busy: false, stopping: false })
  }
}

export function stopImageBatch() {
  if (!controller || snapshot.stopping) return
  controller.abort()
  update({ stopping: true, status: { key: 'cancelling' } })
}
