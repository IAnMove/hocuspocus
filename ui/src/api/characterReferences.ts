import type { ApiOutput } from './outputs'
import { BASE } from './http'

/** One picture of a character, as a canonical URL that names its source workspace. */
export interface CharacterReferencePicture {
  role: 'base' | 'identity' | 'pose' | 'photo'
  id: string
  label: string
  url: string
  reviewState?: 'pending' | 'approved' | 'rejected'
  width?: number
  height?: number
}

export interface CharacterReferenceVoice {
  /** `default` or a dub language (english, spanish...). */
  language: string
  model: string
  name: string
  speaks?: string
  audioUrl?: string
  transcript?: string
}

export interface CharacterReference {
  workspace: string
  id: string
  name: string
  style: string
  createdAt: string
  createdAtExact: boolean
  useCount: number
  lastUsedAt: string
  cover: string
  pictures: CharacterReferencePicture[]
  voices: CharacterReferenceVoice[]
  lookNotes?: string
}

export type CharacterReferenceSort = 'created' | 'used' | 'uses' | 'name'
export type CharacterReferenceOrder = 'desc' | 'asc'

export interface CharacterReferenceList {
  characters: CharacterReference[]
  total: number
  workspaces: { name: string; characters: number }[]
}

/** `workspace` is a workspace name, or `*` for every workspace. */
export async function fetchCharacterReferences(
  query: { workspace: string; q?: string; sort?: CharacterReferenceSort; order?: CharacterReferenceOrder },
  signal?: AbortSignal,
): Promise<CharacterReferenceList> {
  const params = new URLSearchParams({ workspace: query.workspace, sort: query.sort ?? 'created', order: query.order ?? 'desc' })
  if (query.q?.trim()) params.set('q', query.q.trim())
  const response = await fetch(`${BASE}/api/v1/character-kits/references?${params}`, { signal })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(typeof error.detail === 'string' ? error.detail : 'Could not load characters')
  }
  return response.json()
}

/** Count one use for the "last used" and "most used" orders. Losing it never blocks the pick. */
export function markCharacterUsed(workspace: string, kitId: string): Promise<void> {
  return fetch(`${BASE}/api/v1/character-kits/references/used`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspace, kitId }),
  }).then(() => undefined, () => undefined)
}

function fileName(url: string): string {
  const path = url.split('?')[0]
  return decodeURIComponent(path.slice(path.lastIndexOf('/') + 1))
}

/**
 * The picked picture, shaped like a library pick and read where it lives: nothing is copied.
 * From the field's own workspace it is the plain file name, like any library pick. From another
 * workspace `path` is the explicit URL that names the source, so a door either reads it there or
 * refuses it, and never takes a same-named file of the active workspace instead.
 */
export function characterReferenceOutput(url: string, sourceWorkspace: string, targetWorkspace: string): ApiOutput {
  const name = fileName(url)
  const output: ApiOutput = { name, type: 'image', mode: null, size: 0, created_at: Date.now() / 1000, url, thumbnail_url: url }
  if (url.startsWith('/api/v1/uploads/')) return output
  return { ...output, workspace_id: sourceWorkspace, path: sourceWorkspace === targetWorkspace ? name : url }
}
