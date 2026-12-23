import { createCharacter, updateCharacterProfile, type LoadedProfile, type CreateCharacterRequest } from '../../api/characterReferences'
import type { ReferenceTags } from '../../lib/characterReferenceTags'
import { isReferenceVoice, type CustomCharacterVoice } from '../../lib/characterVoice'

export type Upload = { url: string; name: string; tags?: ReferenceTags }
type Kit = LoadedProfile['kit']
export type Profile = {
  name: string; kind: NonNullable<Kit['personKind']>; description: string; personality: string
  photos: Upload[]; voice: Upload | null; transcript: string; language: CustomCharacterVoice['language']
}

function audioFrom(kit?: Kit) {
  const voice = kit?.voice
  if (!isReferenceVoice(voice)) return { voice: null, transcript: '', language: 'auto' as const }
  return { voice: { url: voice.referenceAudio, name: voice.name }, transcript: voice.transcript, language: voice.language }
}

export function profileFrom(kit?: Kit): Profile {
  return {
    name: kit?.name ?? '', kind: kit?.personKind ?? (kit ? 'fictional' : 'real'),
    description: kit?.lookNotes ?? '', personality: kit?.personality ?? '',
    photos: (kit?.portraitPhotos ?? []).map(url => ({ url, name: url.split('/').pop() || url, tags: kit?.portraitTags?.[url] })),
    ...audioFrom(kit),
  }
}

function artworkUrl(source: string, owner: string) {
  if (source.startsWith('/api/v1/uploads/')) return source
  if (source.startsWith('/api/v1/file/')) {
    const url = new URL(source, 'http://localhost')
    if (!url.searchParams.has('workspace')) url.searchParams.set('workspace', owner)
    return url.pathname + url.search
  }
  if (/^[^/\\:?#]+\.(png|jpe?g|webp)$/i.test(source)) {
    return '/api/v1/file/' + encodeURIComponent(source) + '?workspace=' + encodeURIComponent(owner)
  }
}

export function profileArtwork(workspace: string, kit?: Kit) {
  if (!kit) return
  for (const asset of [kit.base, kit.identityReference, ...Object.values(kit.poses ?? {})]) {
    if (!asset || asset.reviewState === 'rejected') continue
    const source = artworkUrl(asset.source, asset.workspace || workspace)
    if (source) return { ...asset, source }
  }
}

function photoFields(photos: Upload[]) {
  const fields: Pick<CreateCharacterRequest, 'photos' | 'photoTags'> = { photos: photos.map(photo => photo.url) }
  if (photos.some(photo => photo.tags && Object.keys(photo.tags).length)) fields.photoTags = photos.map(photo => photo.tags ?? {})
  return fields
}

function recording({ voice, transcript, language }: Profile, editing: boolean) {
  if (!voice) return null
  return { audio: voice.url, ...(transcript.trim() ? { transcript: transcript.trim() } : {}),
    ...(editing || language !== 'auto' ? { language } : {}) }
}

export function saveProfile(workspace: string, value: Profile, original: Profile, initial?: LoadedProfile) {
  const fields: CreateCharacterRequest = { workspace, name: value.name.trim() }
  if (initial || value.description.trim()) fields.lookNotes = value.description.trim()
  if (initial || value.personality.trim()) fields.personality = value.personality.trim()
  if (!initial || initial.kit.personKind || value.kind !== original.kind) fields.personKind = value.kind
  const voice = recording(value, Boolean(initial))
  if (!initial) return createCharacter({ ...fields, ...photoFields(value.photos), ...(voice ? { voice } : {}) })
  const changedAudio = JSON.stringify(voice) !== JSON.stringify(recording(original, true))
  const changedImages = JSON.stringify(value.photos) !== JSON.stringify(original.photos)
  return updateCharacterProfile(initial.kit.id, { ...fields, baseRevision: initial.revision, kitRevision: initial.kit.revision,
    ...(changedImages ? photoFields(value.photos) : {}), ...(changedAudio ? { voice } : {}) })
}
