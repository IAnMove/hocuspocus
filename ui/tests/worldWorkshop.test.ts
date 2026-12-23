import assert from 'node:assert/strict'
import test from 'node:test'
import { applyScene3DTemplate } from '../src/features/scene3d/templates'
import { canBuild, drawingPrompt, drawingText, starter, workshopEdit, workshopRequest, type WorkshopCatalog } from '../src/features/scene3d/worldWorkshop'
import { WORLD3D_TEMPLATE_OPERATIONS, shouldMountWorld3DScene, world3dTemplateCommandIntent, world3dTemplateMessage } from '../src/features/agent/world3dTemplateCapabilities'

const catalog: WorkshopCatalog = {
  providers: {
    skell: { available: true, presets: [{ id: 'anime_luz' }, { id: 'fieltro_pipo' }], moods: ['contento'], actions: ['wave', 'walk', 'dance'] },
    lowpoly64: { available: true, presets: [{ id: 'windmill' }], actions: ['motion', 'still'] },
  },
  settings: ['meadow', 'alpine'], lights: ['day'],
}
const doc = { ...applyScene3DTemplate('two-shot'), width: 720, height: 1280, duration: 6 }

test('a first shot uses only installed models and retains the project dimensions', () => {
  const values = starter(catalog)
  const shot = workshopRequest(values, doc)
  assert.equal(shot.operation, 'world3d.workshop.compose')
  assert.deepEqual(shot.input, {
    items: [
      { source: 'skell', id: 'lead', preset: 'anime_luz', action: 'wave', mood: 'contento' },
      { source: 'skell', id: 'guest', preset: 'fieltro_pipo', action: 'dance' },
      { source: 'lowpoly64', id: 'object', preset: 'windmill', action: 'motion', position: [2.1, 0, -3.85], yaw: -18 },
    ], setting: 'meadow', light: 'day', framing: 'push', width: 720, height: 1280, duration: 6,
  })
  assert.equal(canBuild({ ...values, actor: '', guest: '', prop: '' }), false)
  const props = starter({ ...catalog, providers: { ...catalog.providers, skell: { available: false } } })
  assert.equal(props.actor, '')
  assert.equal(props.guest, '')
  assert.equal(canBuild(props), true)
  assert.equal(canBuild({ ...props, mode: 'actor' }), false)
  assert.deepEqual(workshopRequest({ ...props, mode: 'prop' }, doc), {
    operation: 'world3d.workshop.make', input: { source: 'lowpoly64', preset: 'windmill', action: 'motion' },
  })
})

test('crossing characters do not walk through one another', () => {
  const req = workshopRequest({ ...starter(catalog), prop: '', action: 'walk', gesture: 'run' }, doc)
  const items = (req.input as { items: { position: number[]; to: number[] }[] }).items
  assert.equal(items.length, 2)
  assert.notEqual(items[0].position[2], items[1].position[2])
  assert.equal(items[0].position[0], items[1].to[0])
  assert.equal(items[1].position[0], items[0].to[0])
})

test('an individual model appends an editable slot and a malformed scene cannot replace the shot', () => {
  const slot = { ...doc.slots[0], media: 'model3d' as const, sourceUrl: '/api/v1/file/actor.glb?workspace=demo', clip: { index: 0, name: 'Walk' } }
  const edited = workshopEdit(doc, { slot }, 'actor-7')!
  assert.equal(edited.document.slots.length, doc.slots.length + 1)
  assert.deepEqual(edited.document.slots.slice(0, -1), doc.slots)
  assert.deepEqual(edited.document.slots.at(-1), { ...slot, slot: 'prop', id: 'actor-7' })
  assert.equal(edited.selected, 'actor-7')
  assert.equal(workshopEdit(doc, { scene: { document: {}, sceneId: 'old' } }, 'actor'), null)
  assert.equal(workshopEdit({ ...doc, slots: Array(24).fill(slot) }, { slot }, 'other'), null)
})

test('Wizard can enumerate real ids, produce a model and stage a scene, with receipts only for writes', () => {
  for (const operation of ['world3d.workshop.catalog', 'world3d.workshop.make', 'world3d.workshop.compose'] as const) {
    assert.ok(WORLD3D_TEMPLATE_OPERATIONS.includes(operation))
    assert.equal(shouldMountWorld3DScene(operation), operation.endsWith('compose'))
    assert.equal(world3dTemplateCommandIntent(operation, {}, 'repeat'), operation.endsWith('catalog') ? undefined : 'repeat')
  }
  const list = world3dTemplateMessage({ result: catalog })
  assert.match(list, /anime_luz/)
  assert.match(list, /windmill/)
  assert.match(list, /wave/)
  assert.match(world3dTemplateMessage({ result: { providers: { skell: { available: false, reason: 'godot' } } } }), /godot/)
  assert.match(world3dTemplateMessage({ result: { model: { file: 'luz.glb' }, binding: {} } }), /luz.glb/)
  const ready = world3dTemplateMessage({ result: { scene: { sceneId: 'w3d-local', revision: 1, warnings: ['cropped'] }, models: [] } })
  assert.match(ready, /w3d-local/)
  assert.match(ready, /cropped/)
})

test('a drawing is sent as strokes, whatever the text model wrote around it', () => {
  const empty = { ...starter(catalog), mode: 'draw' as const, idea: 'A lamp' }
  assert.equal(canBuild(empty), false)
  const form = { ...empty, drawing: 'Here it is:\n```json\n{"name":"Lamp","draw":["a"]}\n```' }
  assert.equal(canBuild(form), true)
  assert.equal(drawingText(form.drawing), '{"name":"Lamp","draw":["a"]}')
  assert.deepEqual(workshopRequest(form, doc), {
    operation: 'world3d.workshop.make',
    input: { source: 'lowpoly64', design: { name: 'Lamp', draw: ['a'] }, subject: 'object', finish: 'ps2plus' },
  })
  assert.equal(drawingPrompt(form, ''), 'A lamp')
  assert.match(drawingPrompt(form, 'leg · too thin'), /A lamp[\s\S]*"Lamp"[\s\S]*leg · too thin/)
  const prop = workshopRequest({ ...form, mode: 'prop', finish: 'ps3' }, doc).input
  assert.deepEqual(prop, { source: 'lowpoly64', preset: 'windmill', action: 'motion', finish: 'ps3' })
})

test('the Wizard reads the drawing instructions whole', () => {
  assert.equal(world3dTemplateMessage({ result: { guide: 'Line one\nLine two', subject: 'object' } }), 'Line one\nLine two')
})

test('a puppet is a ready one by its id, or the card a text model wrote', () => {
  const withPuppets = structuredClone(catalog)
  withPuppets.providers.lowpoly64.puppets = [{ id: 'fermin', name: 'Fermín', what: 'a grumpy neighbour' }]
  const ready = { ...starter(withPuppets), mode: 'puppet' as const }
  assert.deepEqual(workshopRequest(ready, doc), { operation: 'world3d.workshop.make', input: { source: 'lowpoly64', preset: 'fermin' } })
  const described = { ...ready, puppet: '', idea: 'A fox', card: 'Sure: {"name":"Ramiro","head":{}}' }
  assert.equal(canBuild({ ...described, card: '' }), false)
  assert.deepEqual(workshopRequest(described, doc).input, { source: 'lowpoly64', design: { puppet: { name: 'Ramiro', head: {} } } })
  assert.match(drawingPrompt(described, 'head · no eyes'), /previous card:[\s\S]*Ramiro[\s\S]*no eyes/)
  assert.match(world3dTemplateMessage({ result: withPuppets }), /fermin/)
})
