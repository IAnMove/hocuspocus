import { fetchCharacterKitLibrary } from './characters'
import type { CharacterKit } from '../lib/characterKit'
import type { ReferenceTags } from '../lib/characterReferenceTags'
import type { ApiOutput } from './outputs'
import { BASE } from './http'

/** One picture of a character, as a canonical URL that names its source workspace. */
export interface CharacterReferencePicture {
  role: 'base' | 'identity' | 'pose' | 'photo'
  id: string
  label: string
  url: string
  tags?: ReferenceTags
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
  identityId?: string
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
  personality?: string
  personKind?: 'fictional' | 'real' | 'inspired'
  /** What the kit is ready for: mouth drawings for 2D lip sync, a blink, a 3D model. */
  traits?: { mouthShapes: number; blink: boolean; model3d: boolean }
  /** The picture the owner chose for automatic tasks; `cover` is this picture when it is set. */
  favorite?: string
  /** The character's own 3D models (GLB URLs), when it has them: a bust and a full body in a T or A pose. */
  models3d?: CharacterModels3d
  files?: CharacterFile[]
}

export type CharacterFileKind = 'image' | 'model3d' | 'audio' | 'video' | 'document'
/** Anything else of a character: more 3D models, recordings, videos, documents. It stays where it is. */
export interface CharacterFile { url: string; kind: CharacterFileKind; name: string; note?: string; addedAt?: string }

export type CharacterReferenceSort = 'created' | 'used' | 'uses' | 'name'
export type CharacterReferenceOrder = 'desc' | 'asc'

export interface CharacterReferenceList {
  characters: CharacterReference[]
  total: number
  workspaces: { name: string; characters: number }[]
}

/** `workspace` is a workspace name, or `*` for every workspace. */
export async function fetchCharacterReferences(
  query: { workspace: string; q?: string; offset?: number; limit?: number; picturesOnly?: boolean; sort?: CharacterReferenceSort; order?: CharacterReferenceOrder },
  signal?: AbortSignal,
): Promise<CharacterReferenceList> {
  const params = new URLSearchParams({ workspace: query.workspace, sort: query.sort ?? 'created', order: query.order ?? 'desc' })
  if (query.offset) params.set('offset', String(query.offset))
  if (query.limit) params.set('limit', String(query.limit))
  if (query.picturesOnly) params.set('pictures_only', 'true')
  if (query.q?.trim()) params.set('q', query.q.trim())
  const response = await fetch(`${BASE}/api/v1/character-kits/references?${params}`, { signal })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(typeof error.detail === 'string' ? error.detail : 'Could not load characters')
  }
  return response.json()
}

/**
 * Every character of the query, read in pages of the route's largest size, so filters see the whole set.
 * A row without pictures or voices (an older or partial reply) gets empty lists, so a list never breaks on it.
 */
export async function fetchAllCharacterReferences(
  query: { workspace: string; q?: string; sort?: CharacterReferenceSort; order?: CharacterReferenceOrder },
  signal?: AbortSignal,
): Promise<CharacterReferenceList> {
  const first = await fetchCharacterReferences({ ...query, limit: 500 }, signal)
  const characters = [...first.characters]
  while (characters.length < first.total) {
    const page = await fetchCharacterReferences({ ...query, limit: 500, offset: characters.length }, signal)
    if (!page.characters.length) break
    characters.push(...page.characters)
  }
  return { ...first, characters: characters.map(row => ({ ...row, pictures: row.pictures ?? [], voices: row.voices ?? [] })) }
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
 * The picked picture, shaped exactly like the field's own picks.
 * A picture of the field's workspace is a library pick («From HocusPocus»): it is read where it lives.
 * Any other picture (another workspace, or a source photo in the uploads folder) becomes what «From my
 * computer» hands the field: `{name: filename, url, path}` of an upload. The server copies a picture of
 * another workspace once, under a name taken from its content, and returns a source photo where it is.
 * `scope` is the field's own `workspaceId`, kept as `workspace_id` like AssetInput does for an upload.
 */
export async function chooseCharacterPicture(url: string, sourceWorkspace: string, fieldWorkspace: string, scope?: string, signal?: AbortSignal): Promise<ApiOutput> {
  const base = { type: 'image' as const, mode: null, size: 0, created_at: Date.now() / 1000 }
  // A kit can point at a different workspace. Both Studio consumers reduce a
  // library pick to a basename, so stage nested paths even in this workspace.
  const parsed = new URL(url, 'http://localhost')
  const owner = parsed.searchParams.get('workspace') || sourceWorkspace
  const relative = decodeURIComponent(parsed.pathname.slice('/api/v1/file/'.length))
  if (url.startsWith('/api/v1/file/') && owner === fieldWorkspace && !/[\\/]/.test(relative)) {
    const name = fileName(url)
    return { ...base, name, url, thumbnail_url: url, workspace_id: owner, path: name }
  }
  const response = await fetch(`${BASE}/api/v1/character-kits/references/stage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
    signal,
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(typeof error.detail === 'string' ? error.detail : 'Could not use this picture')
  }
  const staged = await response.json() as { filename: string; path: string; url: string }
  return { ...base, name: staged.filename, url: staged.url, thumbnail_url: staged.url, workspace_id: scope ?? fieldWorkspace, path: staged.path }
}

export type CharacterModel3dSlot = 'bust' | 'body'
export type CharacterModels3d = Partial<Record<CharacterModel3dSlot, string>>

export interface CreateCharacterRequest {
  workspace: string
  name: string
  personKind?: 'fictional' | 'real' | 'inspired'
  style?: 'cutout' | 'children-illustration' | 'anime-2d'
  lookNotes?: string
  personality?: string
  /** Picture URLs: uploads or `/api/v1/file/...?workspace=W`. */
  photos?: string[]
  photoTags?: ReferenceTags[]
  /** One of the character's pictures (or of `photos`, as sent): the one automatic tasks take. */
  favoritePicture?: string
  /** Each slot a .glb URL (upload or `/api/v1/file/...?workspace=W`), or `''` to remove it. */
  models3d?: CharacterModels3d
  voice?: { audio: string; transcript?: string; language?: string }
  makeActive?: boolean
}

export interface CreateCharacterResult {
  updated?: boolean
  created: boolean
  workspace: string
  revision: number
  character: CharacterKit
  voice?: { audio: string; seconds: number; transcribed: boolean; transcript: string; language?: string } | null
  warnings: { code: string; message: string }[]
}

/** One person in one go: the same route the MCP tool `characters.create` and the Wizard use. */
export async function createCharacter(body: CreateCharacterRequest, signal?: AbortSignal): Promise<CreateCharacterResult> {
  return saveProfile('/create', 'POST', body, signal)
}

export function updateCharacterProfile(id: string, body: Omit<CreateCharacterRequest, 'voice'> & {
  baseRevision: number; kitRevision?: number; voice?: CreateCharacterRequest['voice'] | null
}) {
  return saveProfile(`/library/kits/${encodeURIComponent(id)}/profile`, 'PATCH', body)
}

/**
 * Make one of the character's pictures its favorite, or clear it with `''`: the same profile edit as the form and the
 * MCP tool `characters.favorite`, on the library revision the editor holds.
 */
export function saveFavoritePicture(workspace: string, id: string, baseRevision: number, picture: string, kitRevision?: number) {
  return saveProfile(`/library/kits/${encodeURIComponent(id)}/profile`, 'PATCH', { workspace, baseRevision, kitRevision, favoritePicture: picture })
}

/**
 * Give the character its own 3D bust or body (a .glb URL), or remove it with `''`: the same profile edit as the form and
 * the MCP tool `characters.model3d`, on the library revision the editor holds. The file is referenced where it is.
 */
export function saveCharacterModel3d(workspace: string, id: string, baseRevision: number, slot: CharacterModel3dSlot, model: string, kitRevision?: number) {
  return saveProfile(`/library/kits/${encodeURIComponent(id)}/profile`, 'PATCH', { workspace, baseRevision, kitRevision, models3d: { [slot]: model } })
}

/** Keep only these files in the character. A file left out stays on disk. */
export function saveCharacterFiles(workspace: string, id: string, baseRevision: number, files: CharacterFile[], kitRevision?: number) {
  return saveProfile(`/library/kits/${encodeURIComponent(id)}/profile`, 'PATCH', { workspace, baseRevision, kitRevision, files })
}

export interface AddToCharacterRequest extends CreateCharacterRequest {
  kitId?: string
  files?: { url: string; name?: string; note?: string }[]
  /** The voice, models and texts of this request take the place of the saved ones. */
  replace?: boolean
}
export interface AddToCharacterResult extends CreateCharacterResult {
  added: { photos: number; files: number; models3d: string[]; texts: string[]; voice: boolean; favorite: boolean; kind: boolean }
}

/** Make the person, or add to the one with this name without losing anything: the MCP tool `characters.add` and the Wizard too. */
export function addToCharacter(body: AddToCharacterRequest, signal?: AbortSignal): Promise<AddToCharacterResult> {
  return saveProfile('/add', 'POST', body, signal)
}

export type ImportPlaces = Partial<Record<'photos' | 'voice' | 'bust' | 'body' | 'notes' | 'personality' | 'files', string[]>>
export interface ImportedPerson extends ImportPlaces {
  name: string; exists: boolean; kitId?: string
  status?: 'created' | 'updated' | 'unchanged' | 'failed'; error?: string; warnings?: { code: string; message: string }[]
}
export interface CharacterImport { people: ImportedPerson[]; unassigned: { name: string; reason: 'no_person_name' | 'unsupported_type' }[] }
export interface CharacterImportRequest {
  workspace: string; dryRun?: boolean; personKind?: CreateCharacterRequest['personKind']
  files: { name: string; url?: string }[]
  people?: { name: string; fileNames?: string[] }[]
}

/** The people of a folder, from the names of its files. `dryRun` only says who each file belongs to. */
export function importCharacters(body: CharacterImportRequest, signal?: AbortSignal): Promise<CharacterImport> {
  return saveProfile('/import', 'POST', body, signal)
}

async function saveProfile<Result = CreateCharacterResult>(path: string, method: 'POST' | 'PATCH', body: unknown, signal?: AbortSignal): Promise<Result> {
  const response = await fetch(`${BASE}/api/v1/character-kits${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(typeof error.detail === 'string' ? error.detail : `Could not create the character (${response.status})`)
  }
  return response.json() as Promise<Result>
}

export type LoadedProfile = { workspace: string; kit: CharacterKit; revision: number }

export async function readProfile(row: Pick<CharacterReference, 'workspace' | 'id' | 'identityId'>, signal?: AbortSignal) {
  const library = await fetchCharacterKitLibrary(row.workspace, signal)
  const kit = library.kits[row.id]
  // The index names a kit saved before identities as `workspace:id`, the same way the server does.
  const identity = kit?.identityId ?? `${row.workspace}:${row.id}`
  if (!kit || (row.identityId && row.identityId !== identity)) return
  return { workspace: row.workspace, kit, revision: library.revision }
}
