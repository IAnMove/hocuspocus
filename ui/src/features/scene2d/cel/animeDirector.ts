import i18n from '../../../i18n'
import { cameraSettings, forRetake, readBoard } from './cameraNotes'
import type { ReviewedBoard } from '../../../lib/scene2d/cel/storyboard'
import { parseSceneFile } from '../../../lib/sceneFile'
import examples from '../../../../../app/shared/anime_examples.json' with { type: 'json' }
import { assertStudioImageGenerationCommand, type StudioImageGenerationCommand } from '../../studio/generationSpec'
import { assertStudioSpeechGenerationCommand, type StudioSpeechGenerationCommand } from '../../studio/speechGenerationSpec'
import { submitImageGenerationCommand } from '../../../api/imageGenerationCommands'
import { submitSpeechGenerationCommand } from '../../../api/speechGenerationCommands'
import { cancelCanonicalTask, type CanonicalTask } from '../../../api/tasks'
import type { GenerationReceiptLike } from '../../../api/generationCommandClient'

type Job = { key: string; command: StudioImageGenerationCommand | StudioSpeechGenerationCommand }
type Spec = Record<string, unknown>
export const animeExamples = examples.entries
export type AnimeDraft = {
  source: Spec; document: ReturnType<typeof parseSceneFile>; media: Job[]; cuts: { start: number }[]
  mode: 'recorded' | 'rehearsal'; energy: boolean; director?: ReviewedBoard
}

export function scriptFields(box: HTMLElement) {
  const values = new FormData()
  for (const element of box.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('[name]')) {
    if (element.matches('input[type="checkbox"]:not(:checked)')) continue
    values.set(element.name, element.value)
  }
  return values
}

export function readScript(script: string, fields: Spec, invalid: string): Spec {
  if (script.trimStart().startsWith('{')) {
    const obj = JSON.parse(script)
    const source = obj.operation === 'scenes.anime.direct' ? obj.input : obj
    if (source?.title && source?.lines) return { story: source }
    if (!source?.story) throw new Error(invalid)
    const result = { ...source }
    delete result.full
    delete result.workspace
    if (typeof result.story === 'string') {
      const sample = animeExamples.find(item => item.id === result.story)
      if (!sample) throw new Error(invalid)
      delete result.story
      return { ...structuredClone(sample.script), ...result }
    }
    return result
  }
  const lines = script.split(/\r?\n/).flatMap(row => {
    if (!row.trim()) return []
    const match = /^\s*([AB]):\s*(.+?)\s*$/i.exec(row)
    if (!match?.[2].trim()) throw new Error(invalid)
    return [{ who: match[1].toUpperCase(), text: match[2] }]
  })
  if (!lines.length || lines.length > 20) throw new Error(invalid)
  return { ...fields, story: { ...(fields.story as Spec), lines } }
}

function validateJob(job: Job, workspace: string) {
  const cmd = job.command
  if (cmd.operation === 'generation.image') {
    assertStudioImageGenerationCommand(cmd)
    if (cmd.input.params.model_type !== 'qwen_image_21_turbo' || !/^(?:background|detail)[234]?$/.test(job.key)) throw new Error('Invalid anime image')
  } else {
    assertStudioSpeechGenerationCommand(cmd)
    if (cmd.input.params.model_type !== 'qwen3_tts_customvoice' || !/^voice-\d\d$/.test(job.key)) throw new Error('Invalid anime voice')
  }
  if (cmd.input.workspace !== workspace || !/^anime-[a-f0-9]{32}$/.test(cmd.intent_id)) throw new Error('Unexpected anime command')
}

export async function rehearse(source: Spec, workspace: string, signal: AbortSignal): Promise<AnimeDraft> {
  const payload = { version: 1, operation: 'scenes.anime.direct', input: { ...source, full: true, workspace } }
  const response = await fetch('/api/v1/scenes/templates/commands', {
    signal, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  })
  const { status, result, detail } = await response.json()
  if (!response.ok || status !== 'completed' || result?.state !== 'prepared') {
    throw new Error(detail?.message || (typeof detail === 'string' ? detail : 'Anime preparation failed'))
  }
  if (!Array.isArray(result.media) || result.media.length > 28) throw new Error('Invalid anime plan')
  for (const job of result.media) validateJob(job, workspace)
  const document = parseSceneFile(JSON.stringify(result.document))
  const energy = result.warnings?.some((w: { code: string }) => w.code === 'using_audio_energy')
  const director = readBoard(result.director, result.cuts, document.duration)
  return { source, document, media: result.media, mode: result.mode, energy, cuts: result.cuts, director }
}

function sameCut(before: ReviewedBoard, after: ReviewedBoard) {
  return before.shots.length === after.shots.length && before.shots.every((s, i) => {
    const next = after.shots[i]
    return s.line === next.line && s.stage === next.stage && s.angle === next.angle && s.view === next.view &&
      s.startFrame === next.startFrame && s.endFrame === next.endFrame
  })
}

/** Change only a performance cue. Explicit shot notes have to be anchored to the new drawing again. */
export async function timeGesture(draft: AnimeDraft, line: number, workspace: string, signal: AbortSignal) {
  const source = structuredClone(draft.source)
  const { lines } = source.story as { lines: { afterPause?: boolean }[] }
  const row = lines[line - 1]
  if (row.afterPause) delete row.afterPause
  else row.afterPause = true
  const notes = cameraSettings(draft)
  const overrides = notes.overrides?.filter(n => 'line' in n)
  source.director = { ...notes, revision: undefined, overrides }
  const next = await rehearse(source, workspace, signal)
  if (overrides?.length === notes.overrides?.length) return next
  if (!draft.director || !next.director || !sameCut(draft.director, next.director)) {
    throw new Error(i18n.t('scene3d:cel.board.timingChanged'))
  }
  source.director = { ...notes, revision: next.director.revision }
  return rehearse(source, workspace, signal)
}

function pause(signal: AbortSignal) {
  return new Promise<void>((ok, fail) => {
    signal.throwIfAborted()
    const timer = setTimeout(() => { signal.removeEventListener('abort', stop); ok() }, 1400)
    function stop() { clearTimeout(timer); fail(signal.reason) }
    signal.addEventListener('abort', stop, { once: true })
  })
}

async function output(job: Job, receipt: GenerationReceiptLike, signal: AbortSignal) {
  const { workspace, task_id } = receipt.result
  const query = new URLSearchParams({ workspace, intent_id: job.command.intent_id })
  const deadline = Date.now() + 30 * 60_000
  while (Date.now() < deadline) {
    signal.throwIfAborted()
    const response = await fetch('/api/v1/generation/commands/receipt?' + query, { signal })
    const view = await response.json()
    const task = view.task as CanonicalTask | undefined
    if (!response.ok || view.receipt?.commandId !== job.command.intent_id ||
        view.receipt?.result?.workspace !== workspace || !task || task.id !== task_id) throw new Error('Invalid generation receipt')
    if (task.status === 'completed') {
      const file = view.path
      if (typeof file !== 'string' || !file || /[/\\:%?#]/.test(file) || [...file].some(c => c.charCodeAt(0) < 32)) throw new Error('Missing local file')
      return file
    }
    if (['failed', 'cancelled', 'interrupted'].includes(task.status)) {
      throw new Error(task.error?.message || task.message || task.status)
    }
    await pause(signal)
  }
  throw new Error('Check the task in Studio before retrying')
}

async function render(job: Job, signal: AbortSignal) {
  signal.throwIfAborted()
  const cmd = job.command
  const receipt = cmd.operation === 'generation.image'
    ? await submitImageGenerationCommand(cmd) : await submitSpeechGenerationCommand(cmd)
  try {
    return await output(job, receipt, signal)
  } finally {
    if (signal.aborted && !receipt.replayed) {
      await cancelCanonicalTask(receipt.result.task_id, receipt.result.workspace).catch(() => undefined)
    }
  }
}

export async function recordDraft(draft: AnimeDraft, workspace: string, art: boolean, speech: boolean,
  signal: AbortSignal, progress: (value: string) => void) {
  const assets: Record<string, unknown> = { ...(draft.source.assets as Spec) }
  const takes: string[] = []
  const jobs = draft.media.filter(job => job.command.operation === 'generation.image' ? art : speech)
  const completed = new Map<string, string>()
  for (const job of jobs) validateJob(job, workspace)
  for (const [i, job] of jobs.entries()) {
    signal.throwIfAborted()
    progress(`${i + 1} / ${jobs.length} · ${job.key}`)
    const name = completed.get(job.command.intent_id) ?? await render(job, signal)
    completed.set(job.command.intent_id, name)
    if (job.command.operation === 'generation.image') assets[job.key] = name
    else takes.push(name)
  }
  signal.throwIfAborted()
  if (takes.length) assets.takes = takes
  return rehearse({ ...forRetake(draft), assets }, workspace, signal)
}

type Spoken = { text: string; who: string; take?: number }
type Recorded = {
  story: { lines: Spoken[] }
  assets: { takes: string[] }
  cast?: Record<string, { name?: string }>
  language?: string
}

// Only project a take list from an input that has already passed server validation.
export function takesFor(draft: AnimeDraft) {
  if (draft.mode !== 'recorded') return []
  const { story, assets, cast, language = 'es' } = draft.source as Recorded
  if (!Array.isArray(assets?.takes) || assets.takes.length !== story?.lines?.length) return []
  const names = Object.values(cast ?? {}).flatMap(role => role.name ? [role.name] : [])
  return story.lines.map(({ who, text, take = 1 }, index) => ({
    file: assets.takes[index], speaker: cast?.[who]?.name || who, names, text, take, language,
  }))
}

export async function retakeDraft(draft: AnimeDraft, workspace: string, index: number, signal: AbortSignal) {
  const line = takesFor(draft)[index]
  if (!line || line.take >= 1000) throw new Error('Invalid voice pickup')
  const request = structuredClone(forRetake(draft)) as Recorded
  const { takes, ...art } = request.assets
  request.story.lines[index].take = line.take + 1
  const proposal = await rehearse({ ...request, assets: art }, workspace, signal)
  const key = 'voice-' + String(index + 1).padStart(2, '0')
  const job = proposal.media.find(item => item.key === key)
  if (job?.command.operation !== 'generation.speech' || job.command.input.params.prompt !== line.text) {
    throw new Error('Missing matching voice pickup')
  }
  takes[index] = await render(job, signal)
  signal.throwIfAborted()
  return rehearse(request, workspace, signal)
}
