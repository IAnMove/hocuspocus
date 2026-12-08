import JSZip from 'jszip'
import i18n from '../../i18n'
import type workspaces from '../../i18n/locales/en/workspaces.json'
import { isHttpStatus } from '../../api/http'
import { cancelJob, createWorkspace, fetchDefaults, fetchJobStatus, getFileUrl, uploadImage } from '../../api/client'
import {
  createStudioImageGenerationCommand, fetchImageGenerationCommandReceipt, ImageGenerationCommandError,
  newImageGenerationIntentId, submitImageGenerationCommand,
  type StudioImageGenerationCommand,
} from '../../api/imageGenerationCommands'

type BatchDetails = Record<string, string | number>
type BatchKey = keyof typeof workspaces.imageBatch
export type BatchStatus = { key: BatchKey; details?: BatchDetails }

class BatchError extends Error implements BatchStatus {
  readonly key: BatchKey
  readonly details?: BatchDetails

  constructor(key: BatchKey, details?: BatchDetails) {
    super(key)
    this.key = key
    this.details = details
  }
}

export function batchErrorStatus(error: unknown): BatchStatus {
  return error instanceof BatchError ? error : { key: 'error', details: { reason: String(error instanceof Error ? error.message : error) } }
}

const labels = ['Picture 1', 'Picture 2']
const csvField = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r\n|[\r\n]|$)/gy

export function parseBatchCsv(csv: string): string[][] {
  const records: string[][] = []
  let row: string[] = []
  let offset = csv.startsWith('\uFEFF') ? 1 : 0
  while (offset < csv.length || row.length) {
    csvField.lastIndex = offset
    const match = csvField.exec(csv)
    if (!match) throw new BatchError('invalidCsv')
    row.push(match[1]?.replaceAll('""', '"') ?? match[2])
    offset = csvField.lastIndex
    if (match[3] === ',') continue
    if (row.some(Boolean)) records.push(row)
    row = []
  }
  return records
}

type Row = { id: string; prompt: string; references: string[]; seed: number; output?: string; error?: string; cancelled?: boolean; skipped?: boolean; jobId?: string }

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]!)

async function readBatch(file: File, signal?: AbortSignal) {
  const zip = await JSZip.loadAsync(await file.arrayBuffer()).catch(() => {
    throw new BatchError('invalidZip')
  })
  signal?.throwIfAborted()
  const manifest = zip.file('lote.json')
  const csv = zip.file('prompts.csv')
  if (!manifest || !csv) throw new BatchError('missingFiles')
  const manifestText = await manifest.async('string')
  let config
  try {
    config = JSON.parse(manifestText.replace(/^\uFEFF/, ''))
  } catch {
    throw new BatchError('invalidConfig')
  }
  if (!config || typeof config.workspace !== 'string' || !/^[a-z0-9][a-z0-9_-]*$/i.test(config.workspace)
    || typeof config.model !== 'string' || !config.model.trim() || typeof config.resolution !== 'string'
    || !/^[1-9]\d*x[1-9]\d*$/.test(config.resolution)) throw new BatchError('invalidConfig')

  const [header, ...records] = parseBatchCsv(await csv.async('string'))
  if (header?.length !== 4 || header.join(',') !== 'id,prompt,references,seed' || !records.length) throw new BatchError('invalidHeader')
  const seen = new Set<string>()
  const rows: Row[] = records.map(([id, prompt, refs, rawSeed, ...extra], index) => {
    const references = refs?.split('|') ?? []
    const seed = Number(rawSeed)
    if (!id || !/^[a-z0-9_-]+$/i.test(id) || seen.has(id.toLowerCase()) || !prompt?.trim()
      || !/^-?\d+$/.test(rawSeed) || !Number.isSafeInteger(seed) || extra.length
      || !references.length || new Set(references).size !== references.length
      || references.some(key => !labels.includes(key))) throw new BatchError('invalidRow', { row: index + 2 })
    seen.add(id.toLowerCase())
    return { id, prompt, references, seed }
  })
  return { zip, config, rows }
}

async function readReferences(zip: JSZip, references: Record<string, unknown> | undefined, rows: Row[], signal?: AbortSignal) {
  const refs = new Map<string, { path: string; file: File; url?: string }>()
  for (const key of new Set(rows.flatMap(row => row.references))) {
    signal?.throwIfAborted()
    const path = references?.[key]
    const match = typeof path === 'string' && /^referencias\/[^/\\]+\.(png|jpe?g|webp)$/i.exec(path)
    const entry = match && typeof path === 'string' && zip.file(path)
    if (!match || typeof path !== 'string' || !entry || entry.unsafeOriginalName !== path) throw new BatchError('missingReference', { reference: key })
    const extension = match[1].toLowerCase()
    const bytes = await entry.async('arraybuffer')
    if (!bytes.byteLength) throw new BatchError('missingReference', { reference: key })
    refs.set(key, { path, file: new File([bytes], path.split('/').pop()!, {
      type: `image/${extension === 'jpg' ? 'jpeg' : extension}`,
    }) })
  }

  return refs
}

const pollDelay = () => new Promise(resolve => setTimeout(resolve, 2000))

async function waitForJob(jobId: string, signal?: AbortSignal) {
  let cancelSent = false
  let pollingErrors = 0
  let cancellationErrors = 0
  for (;;) {
    if (signal?.aborted && !cancelSent) {
      try {
        await cancelJob(jobId)
        cancelSent = true
      } catch {
        cancellationErrors += 1
      }
    }

    let job
    try {
      job = await fetchJobStatus(jobId)
      pollingErrors = 0
    } catch (error) {
      if (isHttpStatus(error, 404) || ++pollingErrors >= 3) {
        throw new BatchError('statusUnavailable', { jobId })
      }
      await pollDelay()
      continue
    }

    if (job.status === 'completed' || job.status === 'cancelled') return job
    if (['failed', 'leftover', 'interrupted'].includes(job.status)) {
      if (job.error) throw new Error(job.error)
      throw new BatchError('jobFailed')
    }
    if (job.status === 'cancelling') cancelSent = true
    if (!cancelSent && cancellationErrors >= 3) throw new BatchError('cancelFailed', { jobId })
    await pollDelay()
  }
}

async function saveImage(result: JSZip, files: string[], workspace: string, id: string) {
  const name = files.find(name => /\.(png|jpe?g|webp)$/i.test(name))
  if (!name) throw new BatchError('missingImage')
  const response = await fetch(getFileUrl(name, workspace))
  if (!response.ok) throw new BatchError('downloadFailed', { status: response.status })
  const image = await response.blob()
  if (!image.size || !image.type.startsWith('image/')) throw new BatchError('invalidImage')
  const output = `imagenes/${id}${name.slice(name.lastIndexOf('.'))}`
  result.file(output, await image.arrayBuffer())
  return output
}

async function submitBatchRow(command: StudioImageGenerationCommand) {
  try {
    return await submitImageGenerationCommand(command)
  } catch (error) {
    if (!(error instanceof ImageGenerationCommandError) || !error.uncertain) throw error
    return fetchImageGenerationCommandReceipt(command.input.workspace, command.intent_id).catch(() => {
      throw new BatchError('admissionUnavailable', { intentId: command.intent_id })
    })
  }
}

export async function runBatch(
  file: File,
  progress: (status: BatchStatus) => void,
  signal?: AbortSignal,
  language = i18n.language,
) {
  const t = i18n.getFixedT(language, 'workspaces', 'imageBatch')
  const { zip, config, rows } = await readBatch(file, signal)
  const refs = await readReferences(zip, config.references, rows, signal)
  signal?.throwIfAborted()
  const defaults = await fetchDefaults(config.model)
  const tuning = config.model === 'qwen_image_21_viggle_turbo'
    ? { num_inference_steps: 6, guidance_scale: 1 }
    : { num_inference_steps: defaults.num_inference_steps, guidance_scale: defaults.guidance_scale }
  signal?.throwIfAborted()
  await createWorkspace(config.workspace)
  const result = new JSZip()
  for (const ref of refs.values()) {
    result.file(ref.path, await ref.file.arrayBuffer())
    if (!signal?.aborted) ref.url = (await uploadImage(ref.file)).url
  }
  const batchId = newImageGenerationIntentId()
  let monitoringFailed = false
  for (const [index, row] of rows.entries()) {
    if (signal?.aborted) {
      row.cancelled = true
      continue
    }
    if (monitoringFailed) {
      row.skipped = true
      continue
    }
    progress({ key: 'progress', details: { current: index + 1, total: rows.length, id: row.id } })
    try {
      const command = createStudioImageGenerationCommand({
        workspace: config.workspace, model_type: config.model, resolution: config.resolution,
        prompt: row.prompt, seed: row.seed, batch_size: 1, prompt_enhancer: '',
        video_prompt_type: 'I', image_refs: row.references.map(key => refs.get(key)!.url),
        ...tuning,
      }, `batch-${batchId}-${index}`)
      row.jobId = (await submitBatchRow(command)).result.job_id
      const job = await waitForJob(row.jobId, signal)
      if (job.status === 'cancelled') row.cancelled = true
      else row.output = await saveImage(result, job.output_files, config.workspace, row.id)
    } catch (error) {
      if (error instanceof BatchError && ['statusUnavailable', 'admissionUnavailable'].includes(error.key)) monitoringFailed = true
      const { key, details } = batchErrorStatus(error)
      row.error = t(key, details)
    }
  }
  writeReport(result, rows, config, refs, language)
  return {
    archive: await result.generateAsync({ type: 'blob' }),
    done: rows.filter(row => row.output).length,
    total: rows.length,
    failed: rows.filter(row => row.error).length,
    cancelled: rows.filter(row => row.cancelled).length,
    skipped: rows.filter(row => row.skipped).length,
  }
}

function writeReport(
  result: JSZip, rows: Row[], config: { workspace: string; model: string },
  refs: ReadonlyMap<string, { path: string }>, language: string,
) {
  const t = i18n.getFixedT(language, 'workspaces', 'imageBatch')
  const csvValue = (value: string | number | undefined) => '"' + String(value ?? '').replaceAll('"', '""') + '"'
  const rowMessage = (row: Row) => row.cancelled ? t('cancelledRow') : row.skipped ? t('skippedRow') : row.error ?? ''
  const report = rows.map(row => [row.id, row.prompt, row.references.join('|'), row.seed, row.output, rowMessage(row)]
    .map(csvValue).join(','))
  result.file('resultados.csv', ['id,prompt,references,seed,output,error', ...report].join('\r\n'))
  result.file('manifest.json', JSON.stringify({ workspace: config.workspace, model: config.model, rows }, null, 2))
  const table = rows.map(row => `<tr><td>${row.id}</td><td>${escapeHtml(row.prompt)}</td><td>${row.references.map(key => {
    const path = escapeHtml(refs.get(key)!.path.split('/').map(encodeURIComponent).join('/'))
    return `<img src="${path}" alt="${key}">`
  }).join(' ')}</td><td>${row.output
    ? `<a href="${row.output}"><img src="${row.output}" alt="${row.id}"></a>`
    : escapeHtml(rowMessage(row))}</td></tr>`).join('')
  result.file('index.html', `<!doctype html><html lang="${escapeHtml(language)}"><meta charset="utf-8"><title>${escapeHtml(t('reportTitle'))}</title>
<style>table{border-collapse:collapse}td,th{padding:.5rem;border:1px solid #999;white-space:pre-wrap}img{max-width:180px;max-height:180px}</style>
<table><thead><tr><th>ID</th><th>${escapeHtml(t('reportPrompt'))}</th><th>${escapeHtml(t('reportReferences'))}</th><th>${escapeHtml(t('reportResult'))}</th></tr></thead><tbody>${table}</tbody></table></html>`)
}
