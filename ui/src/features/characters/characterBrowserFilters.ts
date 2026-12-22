import type { CharacterReference } from '../../api/characterReferences'

/**
 * Filters of «View characters». Each facet puts a character in one or more options (a character with photos and
 * poses is in both), and a filter keeps the characters in the chosen option. Counts beside each option are taken
 * with every other filter applied, so they say how many characters that choice would leave.
 */
export const FACETS = ['workspace', 'kind', 'style', 'pictures', 'voice', 'language', 'voiceModel', 'ready', 'usage', 'created', 'notes'] as const
export type Facet = typeof FACETS[number]
/** `''` means every character. */
export type CharacterFilters = Record<Facet, string>
export type FacetOptions = { facet: Facet; options: { value: string; count: number }[] }

export const NO_FILTERS: CharacterFilters = {
  workspace: '', kind: '', style: '', pictures: '', voice: '', language: '', voiceModel: '', ready: '', usage: '', created: '', notes: '',
}

/** Options shown in this order; facets missing here list their values by name. */
export const FIXED_ORDER: Partial<Record<Facet, readonly string[]>> = {
  kind: ['real', 'inspired', 'fictional'],
  pictures: ['photos', 'drawing', 'poses', 'none'],
  voice: ['with', 'without'],
  ready: ['mouths', 'blink', 'model3d', 'bust3d', 'body3d', 'none'],
  usage: ['used', 'never'],
  created: ['7', '30', '90', '365', 'older'],
  notes: ['with', 'without'],
}

const DAY = 24 * 60 * 60 * 1000

function pictureValues(row: CharacterReference): string[] {
  const roles = new Set(row.pictures.map(picture => picture.role))
  const values = [
    roles.has('photo') && 'photos',
    (roles.has('base') || roles.has('identity')) && 'drawing',
    roles.has('pose') && 'poses',
  ].filter((value): value is string => Boolean(value))
  return values.length ? values : ['none']
}

function readyValues(row: CharacterReference): string[] {
  if (!row.traits) return []
  const values = [
    row.traits.mouthShapes > 0 && 'mouths',
    row.traits.blink && 'blink',
    row.traits.model3d && 'model3d',
    row.models3d?.bust && 'bust3d',
    row.models3d?.body && 'body3d',
  ].filter((value): value is string => Boolean(value))
  return values.length ? values : ['none']
}

function createdValues(row: CharacterReference, now: number): string[] {
  const time = Date.parse(row.createdAt)
  if (Number.isNaN(time)) return []
  const age = (now - time) / DAY
  const recent = ['7', '30', '90', '365'].filter(days => age <= Number(days))
  return recent.length ? recent : ['older']
}

const VALUES: Record<Facet, (row: CharacterReference, now: number) => string[]> = {
  workspace: row => [row.workspace],
  // A kit saved before people had a kind is a fictional character, as the profile editor reads it.
  kind: row => [row.personKind ?? 'fictional'],
  style: row => row.style ? [row.style] : [],
  pictures: pictureValues,
  voice: row => [row.voices.length ? 'with' : 'without'],
  language: row => [...new Set(row.voices.map(voice => voice.language))],
  voiceModel: row => [...new Set(row.voices.map(voice => voice.model).filter(Boolean))],
  ready: readyValues,
  usage: row => [row.useCount > 0 ? 'used' : 'never'],
  created: createdValues,
  notes: row => [row.lookNotes?.trim() || row.personality?.trim() ? 'with' : 'without'],
}

export function facetValues(facet: Facet, row: CharacterReference, now: number): string[] {
  return VALUES[facet](row, now)
}

/** The characters every filter keeps, except `skip` (used to count a facet's own options). */
export function filterCharacters(rows: CharacterReference[], filters: CharacterFilters, now: number, skip?: Facet): CharacterReference[] {
  const active = FACETS.filter(facet => facet !== skip && filters[facet])
  return rows.filter(row => active.every(facet => facetValues(facet, row, now).includes(filters[facet])))
}

function orderedValues(facet: Facet, seen: Set<string>): string[] {
  const fixed = FIXED_ORDER[facet]
  if (fixed) return fixed.filter(value => seen.has(value))
  // The main voice first, then the dubbing languages by name.
  return [...seen].sort((a, b) => Number(b === 'default') - Number(a === 'default') || a.localeCompare(b))
}

/**
 * The facets worth showing: those whose characters fall in two or more options (one style for all says nothing),
 * plus any facet with a filter on, so it can be cleared.
 */
export function facetOptions(rows: CharacterReference[], filters: CharacterFilters, now: number): FacetOptions[] {
  return FACETS.flatMap(facet => {
    const seen = new Set(rows.flatMap(row => facetValues(facet, row, now)))
    if (filters[facet]) seen.add(filters[facet])
    const values = orderedValues(facet, seen)
    if (values.length < 2 && !filters[facet]) return []
    const counts = new Map<string, number>()
    for (const row of filterCharacters(rows, filters, now, facet)) {
      for (const value of facetValues(facet, row, now)) counts.set(value, (counts.get(value) ?? 0) + 1)
    }
    return [{ facet, options: values.map(value => ({ value, count: counts.get(value) ?? 0 })) }]
  })
}

export function activeFilterCount(filters: CharacterFilters): number {
  return FACETS.filter(facet => filters[facet]).length
}

/** Model ids as people know them. Unknown models keep their id. */
export function voiceModelName(model: string): string {
  if (model.startsWith('voxcpm2')) return 'VoxCPM2' // i18n-ok: brand
  if (model.startsWith('qwen3')) return 'Qwen3 TTS' // i18n-ok: brand
  if (model.startsWith('minimax')) return 'MiniMax' // i18n-ok: brand
  return model
}
