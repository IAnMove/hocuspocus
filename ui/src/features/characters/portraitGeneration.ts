import { generateImageAsset } from '../../lib/imageGeneration'
import { getFileUrl, type ApiOutput } from '../../api/client'
import { startHunyuan3DJob, fetchHunyuan3DJob, cancelHunyuan3DJob } from '../../api/model3d'
import type { CharacterKitAsset } from '../../lib/characterKit'
import { portraitPrompt, type PortraitDraft } from './portraitProfile'

export async function drawPortrait(value: PortraitDraft, style: '2d' | '3d', workspace: string, model: string,
  signal: AbortSignal): Promise<CharacterKitAsset> {
  const prompt = portraitPrompt(value, style)
  if (!model || !value.photos[0]) throw new Error('Choose a reference photo and a local image model.')
  const image = await generateImageAsset('maestro', prompt, model, value.photos[0], '', {
    workspace, strictReference: true, referenceMode: 'identity', canonicalReferences: true,
    cleanModelDefaults: true, resolution: '1024x1024', aspectRatio: '1:1', signal,
  })
  return { id: image.id, source: image.source, name: image.name, kind: 'image', reviewState: 'pending',
    alphaStatus: 'unknown', model, workspace, prompt,
    referenceTags: { view: 'front', framing: 'full', style: style === '3d' ? '3d' : 'children-illustration' } }
}

/** Wait between polls; Cancel ends the wait at once. */
function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise(resolve => {
    const done = () => { clearTimeout(timer); signal.removeEventListener('abort', done); resolve() }
    const timer = setTimeout(done, ms)
    signal.addEventListener('abort', done)
  })
}

/** Mesh the reviewed picture only. Never pass the source photo or voice to a 3D provider. */
export async function meshPortrait(asset: CharacterKitAsset, workspace: string, signal: AbortSignal,
  onProgress: (progress: number) => void): Promise<ApiOutput> {
  if (asset.workspace !== workspace || asset.source !== getFileUrl(asset.name, workspace)) {
    throw new Error('Choose a drawing from the current workspace.')
  }
  signal.throwIfAborted()
  let job = await startHunyuan3DJob({
    operation: 'generate', provider: 'local', preset: 'balanced', model_id: 'hunyuan3d-2-turbo',
    images: { front: asset.name }, workspace, remove_background: true, output_format: 'glb',
  })
  const finished = () => ['completed', 'failed', 'cancelled'].includes(job.status)
  try {
    while (!finished()) {
      signal.throwIfAborted()
      onProgress(job.progress)
      signal.throwIfAborted()
      await pause(2000, signal)
      signal.throwIfAborted()
      job = await fetchHunyuan3DJob(job.job_id, signal)
    }
    signal.throwIfAborted()
  } catch (error) {
    // Cancel or closing the editor must free the GPU, not only stop watching the job.
    if (signal.aborted && !finished()) void cancelHunyuan3DJob(job.job_id).catch(() => undefined)
    throw error
  }
  if (job.status !== 'completed' || !job.filename) throw new Error(job.error || job.message || job.status)
  return { name: job.filename, type: 'model3d', mode: 'model3d', size: job.size ?? 0,
    created_at: Date.now() / 1000, url: getFileUrl(job.filename, workspace), workspace_id: workspace }
}
