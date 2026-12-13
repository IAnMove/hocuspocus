/** A label describes the picture, independently of the character's identity. */
export const referenceOptions = {
  view: ['front', 'left', 'right', 'three-quarter', 'back'],
  framing: ['close', 'medium', 'full'],
  expression: ['neutral', 'happy', 'sad', 'angry', 'surprised', 'afraid'],
  style: ['photo', 'cutout', 'children-illustration', 'anime-2d', 'cartoon', '3d'],
} as const

export type ReferenceTags = { [K in keyof typeof referenceOptions]?: typeof referenceOptions[K][number] }
export const tagFields = Object.keys(referenceOptions) as (keyof ReferenceTags)[]
export function isReferenceTags(item: unknown): item is ReferenceTags {
  return !!item && typeof item === 'object' && !Array.isArray(item) && Object.entries(item).every(([key, value]) =>
    tagFields.some(field => field === key && referenceOptions[field].some(option => option === value)))
}
