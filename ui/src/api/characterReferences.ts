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
 * The picked picture, shaped like the field's own picks.
 * From the field's workspace, or a source photo (an upload), it is read where it lives, like a library pick.
 * From another workspace most Studio doors could not read it, so the server puts it in the uploads folder
 * under a name taken from its content (the same picture is never copied twice): it then works like
 * «From my computer» in every field.
 */
export async function chooseCharacterPicture(url: string, sourceWorkspace: string, fieldWorkspace: string): Promise<ApiOutput> {
  const now = Date.now() / 1000
  const base = { type: 'image' as const, mode: null, size: 0, created_at: now }
  if (url.startsWith('/api/v1/uploads/')) return { ...base, name: fileName(url), url, thumbnail_url: url }
  if (sourceWorkspace === fieldWorkspace) {
    const name = fileName(url)
    return { ...base, name, url, thumbnail_url: url, workspace_id: sourceWorkspace, path: name }
  }
  const response = await fetch(`${BASE}/api/v1/character-kits/references/stage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(typeof error.detail === 'string' ? error.detail : 'Could not use this picture')
  }
  const staged = await response.json() as { filename: string; path: string; url: string }
  return { ...base, name: staged.filename, url: staged.url, thumbnail_url: staged.url, workspace_id: fieldWorkspace, path: staged.path }
}
