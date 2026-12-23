import { safeStorageGet, safeStorageRemove, safeStorageSet } from '../../lib/safeStorage'
import type { Profile } from './characterProfile'

/** What the profile form holds and the server does not have yet: `original` is the saved profile it started from. */
export type ProfileDraft = { name: string; identityId?: string; value: Profile; original: Profile }
export type KeptDraft = { kitId?: string; identityId?: string; name: string }

const keyOf = (workspace: string) => `hocuspocus.character-profile-drafts.v1:${workspace}`
const NEW = ''

function readDrafts(workspace: string): Record<string, ProfileDraft> {
  try {
    const parsed: unknown = JSON.parse(safeStorageGet('local', keyOf(workspace)) || '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, ProfileDraft> : {}
  } catch { return {} }
}

function writeDrafts(workspace: string, drafts: Record<string, ProfileDraft>) {
  if (Object.keys(drafts).length) safeStorageSet('local', keyOf(workspace), JSON.stringify(drafts))
  else safeStorageRemove('local', keyOf(workspace))
}

export function keepProfileDraft(workspace: string, kitId: string | undefined, draft: ProfileDraft) {
  writeDrafts(workspace, { ...readDrafts(workspace), [kitId ?? NEW]: draft })
}

export function clearProfileDraft(workspace: string, kitId: string | undefined) {
  const drafts = readDrafts(workspace)
  if (!(((kitId ?? NEW)) in drafts)) return
  delete drafts[kitId ?? NEW]
  writeDrafts(workspace, drafts)
}

/** The characters of this workspace with edits nobody saved. */
export function keptDrafts(workspace: string): KeptDraft[] {
  return Object.entries(readDrafts(workspace)).map(([kitId, draft]) => ({
    ...(kitId ? { kitId } : {}), ...(draft.identityId ? { identityId: draft.identityId } : {}), name: draft.name,
  }))
}

/** The person's photo changes on the photos saved now: one added or removed elsewhere in the meantime stays that way. */
function mergedPhotos({ value, original }: ProfileDraft, now: Profile): Profile['photos'] {
  const urls = (photos: Profile['photos']) => new Set(photos.map(photo => photo.url))
  const before = urls(original.photos), mine = urls(value.photos), saved = new Map(now.photos.map(photo => [photo.url, photo]))
  const asBefore = new Map(original.photos.map(photo => [photo.url, JSON.stringify(photo.tags ?? {})]))
  const kept = value.photos.filter(photo => !before.has(photo.url) || saved.has(photo.url))
    .map(photo => asBefore.get(photo.url) === JSON.stringify(photo.tags ?? {}) ? saved.get(photo.url) ?? photo : photo)
  return [...kept, ...now.photos.filter(photo => !before.has(photo.url) && !mine.has(photo.url))]
}

const AUDIO = ['voice', 'transcript', 'language'] as const satisfies readonly (keyof Profile)[]

/**
 * The edits of the draft on the profile as it is saved now. Only the fields the person changed come from the draft, so
 * something saved elsewhere in the meantime (an agent adding a photo, for example) is not undone. Returns `original`
 * itself when there is nothing to recover.
 */
export function recoverProfile(workspace: string, kitId: string | undefined, original: Profile, identityId?: string): Profile {
  const draft = readDrafts(workspace)[kitId ?? NEW]
  if (!draft?.value || !draft.original) return original
  // The id is a slug of the name: a character made again under the same name is another one.
  if (draft.identityId && identityId && draft.identityId !== identityId) return original
  const changed = (Object.keys(original) as (keyof Profile)[])
    .filter(key => key in draft.value && JSON.stringify(draft.value[key]) !== JSON.stringify(draft.original[key]))
  if (!changed.length) return original
  const edits: Partial<Profile> = Object.fromEntries(changed.map(key => [key, draft.value[key]]))
  if (edits.photos) edits.photos = mergedPhotos(draft, original)
  // A recording, its words and its language go together: words written for the old recording do not fit a new one.
  const sameRecording = draft.original.voice?.url === original.voice?.url
  const pickAudio = AUDIO.some(key => key in edits) && (sameRecording || draft.value.voice?.url !== draft.original.voice?.url)
  for (const key of AUDIO) {
    if (pickAudio) Object.assign(edits, { [key]: draft.value[key] })
    else delete edits[key]
  }
  return { ...original, ...edits }
}
