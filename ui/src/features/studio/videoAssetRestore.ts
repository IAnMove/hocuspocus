import { fetchStoredAsset } from '../../api/outputs'
import { restoredEditingTrim } from '../../lib/wangpUi'
import type { AppState } from '../../stores/useStore'

type Get = () => AppState
type Restore = { workspace: string; signal: AbortSignal; isCurrent: () => boolean }

export function watchInputs(get: Get, ...fields: (keyof AppState)[]) {
  const values = fields.map(field => get()[field])
  return () => fields.every((field, index) => get()[field] === values[index])
}

/** Capture each destination before starting IO. Independent downloads may
 * finish in any order, but a manual edit or a newer restore owns its field. */
export function videoAssetRestore(
  get: Get, set: (patch: Partial<AppState>) => void, restore: Restore, modelType: string,
) {
  const current = () => restore.isCurrent() && get().params.model_type === modelType

  async function file(path: string, name: string, type = 'image/png') {
    try {
      const response = await fetchStoredAsset(path, restore.workspace, restore.signal)
      if (!response.ok) return null
      const blob = await response.blob()
      return new File([blob], name, { type: blob.type || type })
    } catch {
      return null
    }
  }

  async function frame(key: 'startImage' | 'endImage', path: unknown, name: string) {
    const unchanged = watchInputs(get, key, 'generationMode')
    const field = key === 'startImage' ? 'image_start' : 'image_end'
    const original = get().params[field]
    const image = await file(typeof path === 'string' && path ? path : name, name)
    if (image && current() && unchanged() && original === get().params[field]) set({ [key]: image })
  }

  async function clip(index: number, path: string, name: string) {
    const original = get().clips[index]
    const image = await file(path, name)
    if (image && current() && get().clips[index] === original) get().setClipStartImage(index, image)
  }

  async function references(paths: string[]) {
    const unchanged = watchInputs(get, 'imageRefs', 'imageRefRows', 'imageRefType', 'generationMode')
    const files = await Promise.all(paths.map(path => {
      const name = path.replace(/\\/g, '/').split('/').pop()
      return name ? file(path, name) : null
    }))
    if (current() && unchanged()) set({ imageRefs: files.filter(item => item !== null), imageRefRows: [] })
  }

  async function repaint(path: string, name: string) {
    const unchanged = watchInputs(get, 'editRepaintFrameFile', 'editRepaintFramePath', 'editRepaintFrameUrl', 'editSubMode')
    const image = await file(path, name)
    if (image && current() && unchanged()) get().setEditRepaintFrame(image, path, URL.createObjectURL(image))
  }

  async function recast(path: string, name: string, aligned: boolean) {
    const unchanged = watchInputs(get, 'editRecastRefFile', 'editRecastRefPath', 'editRecastRefUrl', 'editSubMode')
    const image = await file(path, name)
    if (image && current() && unchanged()) get().setEditRecastRef(image, path, URL.createObjectURL(image), aligned)
  }

  async function video(path: string, name: string, params: Record<string, unknown>) {
    const unchanged = watchInputs(get, 'editVideoFile', 'editVideoPath', 'editVideoUrl', 'editSubMode')
    const source = await file(path, name, 'video/mp4')
    if (!source || !current() || !unchanged()) return
    const url = URL.createObjectURL(source)
    const probe = document.createElement('video')
    const stillOwned = watchInputs(get, 'editVideoFile', 'editVideoPath', 'editVideoUrl', 'editSubMode', 'editStartTime', 'editEndTime')
    const release = () => URL.revokeObjectURL(url)
    probe.onerror = release
    probe.onloadedmetadata = () => {
      if (!current() || !stillOwned()) return release()
      const duration = Number.isFinite(probe.duration) ? probe.duration : 0
      get().setEditVideo(source, path, url, duration, String(probe.videoWidth) + 'x' + probe.videoHeight)
      set(restoredEditingTrim(params, duration))
    }
    probe.muted = true
    probe.src = url
  }

  return { frame, clip, references, repaint, recast, video }
}
