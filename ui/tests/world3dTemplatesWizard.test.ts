import assert from 'node:assert/strict'
import test from 'node:test'
import { AGENT_ACTION_TYPES } from '../src/features/agent/agentActionTypes'
import { registerWorld3DTemplateCapabilities, shouldMountWorld3DScene, world3dTemplateCommandIntent, world3dTemplateMessage } from '../src/features/agent/world3dTemplateCapabilities'

test('wizard capability sends the query and shows the real cards', async () => {
  let registered = 0
  let capability: { resolve: (raw: Record<string, unknown>) => { operation: string, input: Record<string, unknown> } | null, execute: (action: { operation: string, input: Record<string, unknown> }, context: { workspace: string, generationContext?: { actor: 'wizard', commandId: string }, adapters: { world3dTemplates: { command: (action: { input: Record<string, unknown> }, workspace: string) => Promise<{ message: string }> } } }) => Promise<{ message: string }> } | undefined
  const register = (item: NonNullable<typeof capability>) => { registered += 1; capability = item }
  registerWorld3DTemplateCapabilities(register as never)
  registerWorld3DTemplateCapabilities(register as never)
  assert.equal(registered, 1)
  assert.equal(AGENT_ACTION_TYPES.includes('world3d_templates'), true)
  const stored = capability
  if (!stored) throw new Error('capability was not registered')
  assert.equal(stored.resolve({ type: 'world3d_templates', operation: 'nope', input: { query: 'dolly zoom' } }), null)
  assert.equal(stored.resolve({ type: 'world3d_templates', operation: 'world3d.scene.apply_query', input: [] }), null)
  const action = stored.resolve({ type: 'world3d_templates', operation: 'world3d.scene.apply_query', input: { query: 'dolly zoom' } })
  if (!action) throw new Error('apply_query did not resolve')
  assert.equal(action.operation, 'world3d.scene.apply_query')
  assert.equal('template_id' in action.input, false)
  assert.equal(JSON.stringify(action).includes('cine-dolly-zoom'), false)
  let seen = { query: '', workspace: '', intent: '' }
  const outcome = await stored.execute(action, {
    workspace: 'studio',
    generationContext: { actor: 'wizard', commandId: 'wizard-cmd-dolly-1' },
    adapters: { world3dTemplates: { command: async (got, workspace) => {
      seen = { query: String(got.input.query), workspace, intent: String(got.input.intent_id || '') }
      return { message: world3dTemplateMessage({ status: 'completed', result: { chosenId: 'cine-dolly-zoom', scene: { sceneId: 'w3d-abc', revision: 1 }, candidates: [{ id: 'cine-dolly-zoom', titleEs: 'Dolly Zoom', titleEn: 'Dolly zoom', format: 'landscape', duration: 5 }] } }) }
    } } },
  })
  assert.equal(seen.query, 'dolly zoom')
  assert.equal(seen.workspace, 'studio')
  assert.equal(seen.intent, 'wizard-cmd-dolly-1')
  assert.match(outcome.message, /cine-dolly-zoom/)
  const choice = world3dTemplateMessage({ status: 'needs_choice', result: { candidates: [{ id: 'cine-orbit-360', titleEs: 'Órbita de 360 grados', titleEn: '360-Degree Orbit', format: 'landscape', duration: 8 }, { id: 'product-orbit', titleEs: 'Órbita de producto', titleEn: 'Product orbit', format: 'landscape', duration: 6 }] } })
  assert.match(choice, /cine-orbit-360/)
  assert.match(choice, /Choose an exact id/)
  assert.equal(world3dTemplateMessage({ status: 'not_found', result: { candidates: [] } }), 'No shot matches the search.')
})

test('inspect and publish do not remount the open editor', () => {
  assert.equal(shouldMountWorld3DScene('world3d.scene.instantiate'), true)
  assert.equal(shouldMountWorld3DScene('world3d.scene.apply_query'), true)
  assert.equal(shouldMountWorld3DScene('world3d.scene.patch'), true)
  assert.equal(shouldMountWorld3DScene('world3d.scene.beats'), true)
  assert.equal(shouldMountWorld3DScene('world3d.scene.inspect'), false)
  assert.equal(shouldMountWorld3DScene('world3d.scene.publish'), false)
  assert.equal(shouldMountWorld3DScene('world3d.scene.preview'), false)
  assert.equal(shouldMountWorld3DScene('world3d.templates.get'), false)
  assert.equal(shouldMountWorld3DScene('scene3d.comic.transition'), false)
  const comic = world3dTemplateMessage({ status: 'completed', result: { scenes: [
    { role: 'exit', sceneId: 'w3d-aaaaaaaaaaaa', file: 'a.world3d.scene.json' },
    { role: 'enter', sceneId: 'w3d-bbbbbbbbbbbb', file: 'b.world3d.scene.json' },
  ] } })
  assert.match(comic, /exit w3d-aaaaaaaaaaaa/)
  assert.match(comic, /enter w3d-bbbbbbbbbbbb/)
})

test('wizard mutations mint an intent_id and searches stay read-only', () => {
  assert.equal(world3dTemplateCommandIntent('world3d.templates.list', { query: 'dolly zoom' }), undefined)
  assert.equal(world3dTemplateCommandIntent('world3d.scene.inspect', { scene_id: 'w3d-abc' }), undefined)
  assert.equal(world3dTemplateCommandIntent('world3d.scene.preview', { scene_id: 'w3d-abc' }), undefined)
  assert.equal(
    world3dTemplateCommandIntent('world3d.scene.apply_query', { query: 'dolly zoom' }, 'wizard-cmd-1'),
    'wizard-cmd-1',
  )
  assert.equal(
    world3dTemplateCommandIntent('world3d.scene.patch', { intent_id: 'kept-intent', scene_id: 'w3d-abc' }, 'ignored'),
    'kept-intent',
  )
  assert.match(String(world3dTemplateCommandIntent('world3d.scene.beats', { scene_id: 'w3d-abc' })), /^wizard-world3d-/, 'a beat sheet is a mutation')
  const minted = world3dTemplateCommandIntent('world3d.scene.instantiate', { template_id: 'cine-dolly-zoom' })
  assert.match(String(minted), /^wizard-world3d-[A-Za-z0-9._:-]+$/)
  assert.equal(world3dTemplateCommandIntent('world3d.scene.publish', { intent_id: 'bad id' }, 'fallback-id'), 'fallback-id')
})

test('the Wizard shows casting constraints and distinguishes an empty suggestion from a successful edit', () => {
  const message = world3dTemplateMessage({ result: { templates: [{
    id: 'group-line-four', titleEs: 'Fila', authoredFor: 'model', reason: 'four open cast slots',
    castSlots: ['subject_1', 'subject_2', 'person_3', 'person_4'],
  }], unknown_words: ['nube'], notes: ['Review the cast'] } })
  for (const word of ['person_4', 'four open cast slots', 'nube', 'model', 'Review the cast']) assert.ok(message.includes(word))
  assert.match(world3dTemplateMessage({ result: { templates: [], notes: ['Split the shot'] } }), /No shot matches the search\.\nSplit the shot/)
})
