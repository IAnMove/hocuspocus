import assert from 'node:assert/strict'
import test from 'node:test'
import type { CharacterReference } from '../src/api/characterReferences.ts'
import { activeFilterCount, facetOptions, filterCharacters, NO_FILTERS, voiceModelName } from '../src/features/characters/characterBrowserFilters.ts'

const NOW = Date.parse('2026-12-21T12:00:00Z')

function row(id: string, extra: Partial<CharacterReference> = {}): CharacterReference {
  return {
    workspace: 'w1', id, name: id, style: 'cutout', createdAt: '2026-12-20T00:00:00Z', createdAtExact: true, useCount: 0,
    lastUsedAt: '', cover: '', pictures: [], voices: [], ...extra,
  }
}

const picture = (role: CharacterReference['pictures'][number]['role']) => ({ role, id: role, label: role, url: `/api/v1/file/${role}.png?workspace=w1` })
const voice = (language: string, model: string) => ({ language, model, name: 'V' })

const ana = row('ana', { personKind: 'real', pictures: [picture('photo'), picture('photo')], voices: [voice('default', 'voxcpm2_base')], useCount: 2,
  lookNotes: 'Red scarf' })
const bo = row('bo', { workspace: 'w2', pictures: [picture('base'), picture('pose')], voices: [voice('default', 'qwen3_tts_customvoice'), voice('spanish', 'voxcpm2_base')],
  traits: { mouthShapes: 9, blink: true, model3d: false }, createdAt: '2026-10-01T00:00:00Z' })
const cy = row('cy', { workspace: 'w2', createdAt: '2024-01-01T00:00:00Z', createdAtExact: false, traits: { mouthShapes: 0, blink: false, model3d: false } })
const rows = [ana, bo, cy]

test('each filter keeps the characters in its option, and a character can be in several options', () => {
  const ids = (filters: Partial<typeof NO_FILTERS>) => filterCharacters(rows, { ...NO_FILTERS, ...filters }, NOW).map(item => item.id)
  assert.deepEqual(ids({}), ['ana', 'bo', 'cy'])
  assert.deepEqual(ids({ workspace: 'w2' }), ['bo', 'cy'])
  // A kit saved before people had a kind reads as fictional, like the profile editor.
  assert.deepEqual(ids({ kind: 'fictional' }), ['bo', 'cy'])
  assert.deepEqual(ids({ pictures: 'photos' }), ['ana'])
  assert.deepEqual(ids({ pictures: 'poses' }), ['bo'])
  assert.deepEqual(ids({ pictures: 'drawing' }), ['bo'])
  assert.deepEqual(ids({ pictures: 'none' }), ['cy'])
  assert.deepEqual(ids({ voice: 'without' }), ['cy'])
  assert.deepEqual(ids({ language: 'spanish' }), ['bo'])
  assert.deepEqual(ids({ voiceModel: 'voxcpm2_base' }), ['ana', 'bo'])
  // Without traits (an older server) a character is in no «ready» option.
  assert.deepEqual(ids({ ready: 'mouths' }), ['bo'])
  assert.deepEqual(ids({ ready: 'none' }), ['cy'])
  assert.deepEqual(ids({ usage: 'used' }), ['ana'])
  assert.deepEqual(ids({ created: '7' }), ['ana'])
  assert.deepEqual(ids({ created: '90' }), ['ana', 'bo'])
  assert.deepEqual(ids({ created: 'older' }), ['cy'])
  assert.deepEqual(ids({ notes: 'with' }), ['ana'])
  assert.deepEqual(ids({ workspace: 'w2', voice: 'with' }), ['bo'])
})

test('facets with a single option are hidden, and counts apply every other filter', () => {
  const facets = facetOptions(rows, NO_FILTERS, NOW)
  const names = facets.map(item => item.facet)
  assert.equal(names.includes('style'), false, 'every character is a cutout: nothing to choose')
  assert.ok(names.includes('workspace') && names.includes('pictures') && names.includes('ready'))
  const filtered = facetOptions(rows, { ...NO_FILTERS, workspace: 'w2' }, NOW)
  const kinds = filtered.find(item => item.facet === 'kind')
  assert.deepEqual(kinds?.options, [{ value: 'real', count: 0 }, { value: 'fictional', count: 2 }])
  // The workspace facet ignores its own filter, so the other workspace can still be chosen.
  assert.deepEqual(filtered.find(item => item.facet === 'workspace')?.options, [{ value: 'w1', count: 1 }, { value: 'w2', count: 2 }])
  assert.deepEqual(filtered.find(item => item.facet === 'language')?.options.map(item => item.value), ['default', 'spanish'])
  // A chosen option stays listed even when no character has it any more, so it can be cleared.
  const style = facetOptions(rows, { ...NO_FILTERS, style: 'anime-2d' }, NOW).find(item => item.facet === 'style')
  assert.deepEqual(style?.options, [{ value: 'anime-2d', count: 0 }, { value: 'cutout', count: 3 }])
  assert.equal(activeFilterCount({ ...NO_FILTERS, style: 'anime-2d', usage: 'used' }), 2)
})

test('voice models read as people know them', () => {
  assert.equal(voiceModelName('voxcpm2_base'), 'VoxCPM2')
  assert.equal(voiceModelName('qwen3_tts_customvoice'), 'Qwen3 TTS')
  assert.equal(voiceModelName('something_new'), 'something_new')
})
