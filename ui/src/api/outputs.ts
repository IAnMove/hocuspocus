import { BASE } from './http'
import type { OutputOrigin } from '../types'

function storedAssetFilename(pathOrFilename: string): string {
  const normalized = String(pathOrFilename || '').replace(/\\/g, '/')
  const withoutQuery = normalized.split(/[?#]/, 1)[0]
  const encodedName = withoutQuery.split('/').pop() || ''
  try {
    return decodeURIComponent(encodedName)
  } catch {
    return encodedName
  }
}

export interface ApiOutput {
  name: string
  type: 'video' | 'image' | 'audio' | 'model3d' | 'scene' | 'comic'
  mode: string | null
  favorite?: boolean
  size: number
  created_at: number
  /** Time the generated asset was fully published. Older/imported assets
   *  fall back to the media file's modification time. */
  completed_at?: number
  completion_time_source?: 'metadata' | 'file'
  url: string
  /** Small static preview for image/video cards and saved 3D/scene assets. */
  thumbnail_url?: string | null
  /** Pixel size, when known: image headers, or the video's recorded resolution. */
  width?: number
  height?: number
  /** Average colour of the preview (`#rrggbb`), painted while it loads. */
  color?: string
  /** Edit-mode sub-classification (retake / inpaint / outpaint / restyle /
   *  edit_anything). Field added as a recovery stub after a git
   *  filter-repo reset wiped the original Stream C/D work that
   *  introduced it. Optional so the type compiles even when the
   *  backend hasn't been updated to emit this yet. */
  edit_sub_mode?: string | null
  sliding_window_final?: boolean
  result_kind?: 'music_video' | 'trailer' | 'series_episode' | 'chapter' | null
  /** A title to show instead of the one derived from the file name (a working scene in an Open dialog). */
  display_title?: string
  /** Catalog identity when the item came from /api/v1/assets. Never invent this. */
  asset_id?: string
  workspace_id?: string
  /** Server-resolvable path (uploads/... or workspace filename). */
  path?: string
  /** Set when an MCP agent or the Wizard asked for the file (read from its sidecar by the listing). */
  origin?: OutputOrigin | null
}

// --- Move to Workspace ---

export async function moveOutput(name: string, workspace: string, sourceWorkspace?: string): Promise<void> {
  const res = await fetch(`${BASE}/api/v1/outputs/${encodeURIComponent(name)}/move`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspace, ...(sourceWorkspace ? { source_workspace: sourceWorkspace } : {}) }),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Move failed' }))
    throw new Error(err.detail || 'Move failed')
  }
}

// --- Media facts ---

/** Sizes and average colours the server has worked out since the list was
 *  loaded, for outputs that were still missing them. */
export type OutputFacts = Record<string, { width?: number; height?: number; color?: string }>

export async function fetchOutputFacts(names: string[], workspace?: string, signal?: AbortSignal): Promise<OutputFacts> {
  const res = await fetch(`${BASE}/api/v1/outputs/facts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ names, ...(workspace ? { workspace } : {}) }),
    signal,
  })
  if (!res.ok) throw new Error(`Output facts: HTTP ${res.status}`)
  return ((await res.json()) as { facts?: OutputFacts }).facts ?? {}
}

// --- Favorites ---

export async function toggleFavorite(name: string, workspace?: string): Promise<{ name: string; favorite: boolean }> {
  const query = workspace ? `?workspace=${encodeURIComponent(workspace)}` : ''
  const res = await fetch(`${BASE}/api/v1/favorites/${encodeURIComponent(name)}${query}`, { method: 'POST' })
  if (!res.ok) throw new Error('Failed to toggle favorite')
  return res.json()
}

// --- Outputs ---

/** Server-side order of the gallery listing, applied before paging. */
export type GalleryOrder = 'newest' | 'oldest' | 'favorites'

export async function fetchOutputs(limit = 0, offset = 0, opts?: { order?: GalleryOrder; favoritesOnly?: boolean; multiclipOnly?: boolean; editsOnly?: boolean; search?: string; workspace?: string; mediaType?: ApiOutput['type']; resultKind?: ApiOutput['result_kind']; origin?: 'agent'; signal?: AbortSignal }): Promise<{ outputs: ApiOutput[]; total: number }> {
  const params = new URLSearchParams()
  if (limit > 0) params.set('limit', String(limit))
  if (offset > 0) params.set('offset', String(offset))
  if (opts?.favoritesOnly) params.set('favorites_only', 'true')
  if (opts?.multiclipOnly) params.set('multiclip_only', 'true')
  if (opts?.editsOnly) params.set('edits_only', 'true')
  if (opts?.resultKind) params.set('result_kind', opts.resultKind)
  // Made by agents: work an MCP agent or the Wizard asked for, paged like the full list.
  if (opts?.origin) params.set('origin', opts.origin)
  if (opts?.search) params.set('search', opts.search)
  // "__uploads__" browses the uploads folder (virtual Uploads view)
  if (opts?.workspace) params.set('workspace', opts.workspace)
  if (opts?.mediaType) params.set('media_type', opts.mediaType)
  if (opts?.order && opts.order !== 'newest') params.set('order', opts.order)
  const qs = params.toString()
  const res = await fetch(`${BASE}/api/v1/outputs${qs ? '?' + qs : ''}`, { cache: 'no-store', signal: opts?.signal })
  if (!res.ok) throw new Error('Failed to fetch outputs')
  const data = await res.json()
  return { outputs: data.outputs, total: data.total ?? data.outputs.length }
}

export function getFileUrl(filename: string, workspace?: string): string {
  const query = workspace ? `?workspace=${encodeURIComponent(workspace)}` : ''
  return `${BASE}/api/v1/file/${encodeURIComponent(filename)}${query}`
}

/** Convert persisted media references into a URL the browser can actually play.
 * Older/local generation responses contain an absolute filesystem path. That
 * path is useful to the backend but is not an HTTP route, so use the canonical
 * workspace file endpoint and the separately persisted filename instead.
 */

export function getPlayableFileUrl(source: string, filename: string, workspace?: string): string {
  const value = String(source || '').trim()
  if (/^(?:https?:|blob:|data:)/i.test(value) || value.startsWith('/api/')) return value
  if (!value || value.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(value)) {
    return getFileUrl(filename, workspace)
  }
  return value
}

/** The name the backend can resolve on its own for media it already holds,
 *  or null when the media exists only in the browser (blob:/data:) or on
 *  another host. The mirror of getPlayableFileUrl: that one answers "how does
 *  this play in the page", this one answers "can the server open it itself",
 *  so a caller can hand over a name instead of shipping the bytes to the
 *  browser and straight back. The workspace goes with it, because the server
 *  confines every media path to uploads plus one workspace root.
 */
export function getServerMediaReference(
  source: string,
  filename: string,
  workspace?: string,
): { audio_path: string; workspace?: string } | null {
  const value = String(source || '').trim()
  if (/^(?:https?:|blob:|data:)/i.test(value)) return null
  if (value.startsWith('/api/')) {
    // The two roots the backend resolves a relative name against. An upload
    // keeps its subfolder ("audio/x.wav") because the root is uploads/, not
    // uploads/audio/; a workspace file is a flat name in its folder.
    const upload = /^\/api\/v1\/uploads\/([^?#]+)/.exec(value)
    if (upload) return { audio_path: upload[1].split('/').map(decodeURIComponent).join('/') }
    const stored = /^\/api\/v1\/file\/([^/?#]+)/.exec(value)
    if (!stored) return null
    const query = new URLSearchParams(value.slice(value.indexOf('?') + 1))
    const named = (value.includes('?') && query.get('workspace')) || workspace
    return { audio_path: decodeURIComponent(stored[1]), ...(named ? { workspace: named } : {}) }
  }
  // Empty, absolute POSIX or Windows paths: persisted filesystem locations
  // whose canonical HTTP form is the workspace file endpoint for `filename`.
  if (!value || value.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(value)) {
    if (!filename) return null
    return { audio_path: filename, ...(workspace ? { workspace } : {}) }
  }
  return null
}

export function getOutputThumbnailUrl(filename: string, workspace?: string): string {
  const query = workspace ? `?workspace=${encodeURIComponent(workspace)}` : ''
  return `${BASE}/api/v1/outputs/thumbnail/${encodeURIComponent(filename)}${query}`
}

export function getUploadUrl(filename: string): string {
  return `${BASE}/api/v1/uploads/${encodeURIComponent(filename)}`
}

export function getStoredAssetUrl(pathOrFilename: string, workspace?: string): string {
  const normalized = String(pathOrFilename || '').replace(/\\/g, '/')
  if (normalized.startsWith('/api/v1/file/')) {
    const url = new URL(normalized, 'http://localhost')
    if (workspace && !url.searchParams.has('workspace')) url.searchParams.set('workspace', workspace)
    return url.pathname + url.search
  }
  const filename = storedAssetFilename(normalized)
  const isUpload = normalized.startsWith('/api/v1/uploads/')
    || /(^|\/)uploads\//i.test(normalized)
  return isUpload ? getUploadUrl(filename) : getFileUrl(filename, workspace)
}

/**
 * Fetch a stored asset with a compatibility fallback for old sidecars that
 * persisted only a basename and therefore lost whether it came from uploads
 * or outputs.
 */

export async function fetchStoredAsset(pathOrFilename: string, workspace?: string, signal?: AbortSignal): Promise<Response> {
  const filename = storedAssetFilename(pathOrFilename)
  const primary = getStoredAssetUrl(pathOrFilename, workspace)
  const fallback = primary === getUploadUrl(filename) ? getFileUrl(filename, workspace) : getUploadUrl(filename)
  const first = await fetch(primary, { signal })
  if (first.ok || signal?.aborted) return first
  return fetch(fallback, { signal })
}

export async function fetchOutputMetadata(
  name: string,
  workspace?: string,
  signal?: AbortSignal,
): Promise<import('../types').OutputMetadata> {
  // Retry with a per-attempt timeout. On a slow/high-latency link (e.g. the user
  // is remote over VPN) the request can stall long enough that a single attempt
  // hangs or is dropped by an intermediary; the old single-shot fetch then left
  // the caller with no metadata and the "Load Settings" button a silent no-op.
  const workspaceQuery = workspace
    ? `?workspace=${encodeURIComponent(workspace)}`
    : ''
  const url = `${BASE}/api/v1/outputs/${encodeURIComponent(name)}/metadata${workspaceQuery}`
  const ATTEMPTS = 3
  const PER_ATTEMPT_MS = 30000  // generous: the server may read embedded video metadata to recover a seed
  let lastErr: unknown = null
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    if (signal?.aborted) throw new DOMException('Metadata request aborted', 'AbortError')
    const controller = new AbortController()
    const abortFromCaller = () => controller.abort()
    signal?.addEventListener('abort', abortFromCaller, { once: true })
    const timer = setTimeout(() => controller.abort(), PER_ATTEMPT_MS)
    try {
      const res = await fetch(url, { signal: controller.signal })
      if (!res.ok) throw new Error(`Failed to load output metadata (HTTP ${res.status})`)
      return await res.json()
    } catch (e) {
      lastErr = e
      if (signal?.aborted) throw e
      // Diagnostic: AbortError = our per-attempt timeout fired (link too slow);
      // TypeError = network failure / dropped connection. Helps pinpoint a
      // "Load Settings does nothing over VPN" report.
      console.warn(`[LoadSettings] fetchOutputMetadata attempt ${attempt + 1}/${ATTEMPTS} failed:`,
                   (e as { name?: string })?.name || e)
      if (attempt < ATTEMPTS - 1) {
        await new Promise(r => setTimeout(r, 400 * (attempt + 1)))  // brief backoff before retry
      }
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abortFromCaller)
    }
  }
  throw lastErr  // all attempts failed — loadOutputMetadata's catch sets meta null
}

export async function fetchVideoExtraInfo(
  name: string,
  language: string,
): Promise<import('../types').VideoExtraInfoStatus> {
  const res = await fetch(
    `${BASE}/api/v1/outputs/${encodeURIComponent(name)}/extra-info?language=${encodeURIComponent(language)}`,
    { cache: 'no-store' },
  )
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: 'Failed to load extra info' }))
    throw new Error(error.detail || 'Failed to load extra info')
  }
  return res.json()
}

export async function generateVideoExtraInfo(
  name: string,
  language: string,
  regenerate = false,
): Promise<{ cached: boolean; data: import('../types').VideoExtraInfo }> {
  const res = await fetch(`${BASE}/api/v1/outputs/${encodeURIComponent(name)}/extra-info`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ language, regenerate }),
  })
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: 'Failed to generate extra info' }))
    throw new Error(error.detail || 'Failed to generate extra info')
  }
  return res.json()
}

export interface AlternativeSong {
  id: string
  audio_name: string
  duration_seconds: number
  created_at: number
  status: 'attached' | 'mounting' | 'mounted' | 'failed' | string
  mounted_output: string | null
  job_id: string | null
  extra_clip_count: number
  planned_clip_count: number
}

export interface AlternativeSongList {
  parent: string
  duration_seconds: number
  source_clip_count: number
  adaptation: 'random_extras' | 'loop_assembled' | string
  songs: AlternativeSong[]
  song?: AlternativeSong
}

export async function fetchAlternativeSongs(name: string, workspace?: string): Promise<AlternativeSongList> {
  const query = workspace ? `?workspace=${encodeURIComponent(workspace)}` : ''
  const res = await fetch(`${BASE}/api/v1/outputs/${encodeURIComponent(name)}/alternative-songs${query}`)
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: 'Could not read alternative songs' }))
    throw new Error(error.detail || 'Could not read alternative songs')
  }
  return res.json()
}

export async function attachAlternativeSong(
  name: string,
  audioName: string,
  workspace?: string,
): Promise<AlternativeSongList> {
  const res = await fetch(`${BASE}/api/v1/outputs/${encodeURIComponent(name)}/alternative-songs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ audio_name: audioName, workspace }),
  })
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: 'Could not attach the song' }))
    throw new Error(error.detail || 'Could not attach the song')
  }
  return res.json()
}

export async function deleteAlternativeSong(name: string, songId: string, workspace?: string): Promise<void> {
  const query = workspace ? `?workspace=${encodeURIComponent(workspace)}` : ''
  const res = await fetch(
    `${BASE}/api/v1/outputs/${encodeURIComponent(name)}/alternative-songs/${encodeURIComponent(songId)}${query}`,
    { method: 'DELETE' },
  )
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: 'Could not remove the song' }))
    throw new Error(error.detail || 'Could not remove the song')
  }
}

export async function mountAlternativeSong(
  name: string,
  songId: string,
  details?: { audioName?: string; workspace?: string; seed?: number },
): Promise<{ job_id: string; task_id?: string; status: string; song: AlternativeSong; output_name: string }> {
  const res = await fetch(
    `${BASE}/api/v1/outputs/${encodeURIComponent(name)}/alternative-songs/${encodeURIComponent(songId)}/mount`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audio_name: details?.audioName,
        workspace: details?.workspace,
        seed: details?.seed,
      }),
    },
  )
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: 'Could not remount the videoclip' }))
    throw new Error(error.detail || 'Could not remount the videoclip')
  }
  return res.json()
}

export async function deleteOutput(name: string, workspace?: string): Promise<void> {
  const query = workspace ? `?workspace=${encodeURIComponent(workspace)}` : ''
  const res = await fetch(`${BASE}/api/v1/outputs/${encodeURIComponent(name)}${query}`, { method: 'DELETE' })
  if (!res.ok) throw new Error('Failed to delete output')
}

interface PartialJoin { total: number; missing_indices: number[] }

export class MissingClipsError extends Error {
  readonly group: PartialJoin

  constructor(group: PartialJoin) {
    super('Incomplete clip group')
    this.group = group
  }
}

export async function rejoinClips(groupId: string, audioFile?: string, workspace?: string, confirmPartial?: PartialJoin): Promise<{ filename: string; clip_count: number }> {
  const res = await fetch(`${BASE}/api/v1/outputs/rejoin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ group_id: groupId, audio_file: audioFile, workspace, confirm_partial: confirmPartial }),
  })
  if (res.status === 409) {
    const { detail } = await res.json()
    if (detail?.code === 'incomplete_clip_group' && Array.isArray(detail.missing_indices)) {
      throw new MissingClipsError({ total: detail.total, missing_indices: detail.missing_indices })
    }
  }
  if (!res.ok) throw new Error('Failed to rejoin clips')
  return res.json()
}

export async function fetchGroupClips(groupId: string, workspace?: string): Promise<{ group_id: string; clips: Array<{ filename: string; index: number; total: number; prompt: string }> }> {
  const query = workspace ? `?workspace=${encodeURIComponent(workspace)}` : ''
  const res = await fetch(`${BASE}/api/v1/outputs/group/${encodeURIComponent(groupId)}${query}`)
  if (!res.ok) throw new Error('Failed to fetch group clips')
  return res.json()
}
