import type { ReferenceTags } from '../../lib/characterReferenceTags'
import type { CharacterKit, CharacterKitAsset } from '../../lib/characterKit'

/** The server's sanity cap (services/character_files.py). A person keeps as many photos as they have. */
export const MAX_PHOTOS = 500
export type PortraitDraft = { photos: string[]; tags?: Record<string, ReferenceTags>; description: string; personality?: string; drawing?: CharacterKitAsset }

export function portraitFrom(kit?: CharacterKit): PortraitDraft {
  return { ...(kit?.personality ? { personality: kit.personality } : {}), photos: kit?.portraitPhotos ?? [], description: kit?.lookNotes ?? '', ...(kit?.portraitTags ? { tags: kit.portraitTags } : {}) }
}

export function changePortrait(value: PortraitDraft, changes: Partial<PortraitDraft>): PortraitDraft {
  const next = { ...value, ...changes }
  if (next.description !== value.description || next.photos[0] !== value.photos[0]) delete next.drawing
  return next
}

/** A readable pose name. Saving the same drawing again keeps its name. */
function portraitPoseId(poses: CharacterKit['poses'], assetId: string): string {
  const same = Object.entries(poses).find(([, pose]) => pose.id === assetId)
  if (same) return same[0]
  let index = 1
  while (`portrait${index > 1 ? `-${index}` : ''}` in poses) index += 1
  return `portrait${index > 1 ? `-${index}` : ''}`
}

export function applyPortrait(kit: CharacterKit, value?: PortraitDraft): CharacterKit {
  if (!value) return kit
  const next = { ...kit }
  const description = value.description.replace(/\s+/g, ' ').trim()
  if (description) next.lookNotes = description
  else delete next.lookNotes
  if (value.personality !== undefined) {
    if (value.personality.trim()) next.personality = value.personality.trim()
    else delete next.personality
  }
  if (value.photos.length) next.portraitPhotos = [...value.photos]
  else delete next.portraitPhotos
  if (value.tags || kit.portraitTags) {
    const tags = value.tags ?? kit.portraitTags ?? {}
    next.portraitTags = Object.fromEntries(Object.entries(tags).filter(([url, label]) => value.photos.includes(url) && Object.keys(label).length))
  }
  if (value.drawing) {
    const asset = { ...value.drawing, reviewState: 'pending' as const }
    if (kit.base) next.poses = { ...kit.poses, [portraitPoseId(kit.poses, asset.id)]: asset }
    else next.base = asset
  }
  return next
}

export function portraitPrompt(value: PortraitDraft, style: '2d' | '3d') {
  const direction = style === '2d'
    ? 'A charming hand-drawn 2D storybook character, clean readable shapes and expressive features.'
    : 'A stylized 3D animated character, matte sculpted materials, even studio lighting, neutral A-pose for meshing.'
  return [direction, 'Keep the facial features, hair, age and proportions of the reference person.',
    'One fully clothed character facing forward, full body from hair to shoes, arms apart, plain white background, no text.',
    value.description.replace(/\s+/g, ' ').trim()].filter(Boolean).join(' ').slice(0, 4000)
}
