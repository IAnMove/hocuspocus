import { expect, test, type Page } from '@playwright/test'
import { gotoApp, closeApp } from '../helpers/gotoApp'
import { applyScene3DTemplate } from '../../src/features/scene3d/templates'

const settings = ['meadow', 'orchard']
const lights = ['day', 'golden']
const skell = { available: true, presets: [{ id: 'anime_luz' }], actions: ['wave', 'walk'], moods: ['contento'] }
const lowpoly64 = { available: false, reason: 'configure' }

async function openWorkshop(page: Page) {
  await page.getByTestId('scene3d-desk-add').click()
  await page.getByTestId('scene3d-desk-workshop').click()
  await expect(page.getByTestId('world-workshop')).toBeVisible()
}

async function currentDuration(page: Page) {
  return page.evaluate(() => (window as Window & { __world3dDocument?: { duration: number } }).__world3dDocument?.duration)
}

test('the 3D workshop opens on demand, supports one provider, and stages one undoable edit', async ({ page }) => {
  test.setTimeout(90_000)
  const session = await gotoApp(page)
  const requests: string[] = []
  await page.route('**/api/v1/world3d/templates/commands', async route => {
    const body = route.request().postDataJSON()
    if (!body.operation.startsWith('world3d.workshop.')) return route.fallback()
    requests.push(body.operation)
    if (body.operation.endsWith('.catalog')) {
      expect(body.intent_id).toBeUndefined()
      return route.fulfill({ json: { result: { providers: { skell, lowpoly64 }, settings, lights } } })
    }
    expect(body.intent_id).toMatch(/^workshop-/)
    expect(body.input.setting).toBe('orchard')
    expect(body.input.items).toHaveLength(1)
    expect(body.input.items[0].to).toEqual([2.5, 0, 1.65])
    const document = { ...applyScene3DTemplate('two-shot'), duration: 37 }
    return route.fulfill({ json: { result: { scene: { sceneId: 'w3d-luz', document } } } })
  })
  await page.getByRole('tab', { name: 'Video 3D', exact: true }).click()
  await page.getByRole('button', { name: 'Close Ask to the Wizard' }).click()
  await page.getByRole('button', { name: 'Expand editor', exact: true }).click()
  await expect.poll(() => currentDuration(page)).toBeGreaterThan(0)
  const previous = await currentDuration(page)
  expect(requests).toEqual([])
  await openWorkshop(page)
  await expect(page.getByTestId('workshop-prop')).toHaveCount(0)
  await page.getByTestId('workshop-field-setting').selectOption('orchard')
  await page.getByTestId('workshop-field-action').selectOption('walk')
  await page.getByTestId('workshop-build').click()
  await expect.poll(() => currentDuration(page)).toBe(37)
  await expect(page.getByTestId('world-workshop')).toHaveCount(0)
  await page.getByTestId('scene3d-history-undo').click()
  await expect.poll(() => currentDuration(page)).toBe(previous)
  expect(requests).toEqual(['world3d.workshop.catalog', 'world3d.workshop.compose'])
  await closeApp(page, session)
})

test('an object is described, drawn and added to the shot, and a refusal can be corrected', async ({ page }) => {
  test.setTimeout(90_000)
  const session = await gotoApp(page)
  const made: Record<string, unknown>[] = []
  const drawer = { available: true, presets: [{ id: 'windmill' }], actions: ['motion', 'still'], finishes: ['ps2', 'ps2plus', 'ps3'], subjects: ['object', 'actor', 'set'] }
  await page.route('**/api/v1/world3d/templates/commands', async route => {
    const { operation, input } = route.request().postDataJSON()
    if (!operation.startsWith('world3d.workshop.')) return route.fallback()
    if (input.guide) return route.fulfill({ json: { result: { guide: `Draw an ${input.guide}` } } })
    if (operation.endsWith('.catalog')) return route.fulfill({ json: { result: { providers: { skell, lowpoly64: drawer }, settings, lights } } })
    made.push(input)
    if (made.length === 1) return route.fulfill({ status: 422, json: { detail: { code: 'workshop_design', message: 'wing · too thin' } } })
    const slot = { ...applyScene3DTemplate('two-shot').slots[0], media: 'model3d', sourceUrl: '/api/v1/file/owl.glb?workspace=default', clip: null, scale: 1.4 }
    return route.fulfill({ json: { result: { slot } } })
  })
  const prompts: string[] = []
  await page.route('**/api/v1/llm/generate', async route => {
    prompts.push(route.request().postDataJSON().prompt)
    return route.fulfill({ json: { text: `{"name":"Owl ${prompts.length}","draw":["a #112233 box 0,5,0 10,10,10"]}` } })
  })
  await page.getByRole('tab', { name: 'Video 3D', exact: true }).click()
  await page.getByRole('button', { name: 'Close Ask to the Wizard' }).click()
  await page.getByRole('button', { name: 'Expand editor', exact: true }).click()
  await expect.poll(() => currentDuration(page)).toBeGreaterThan(0)
  await openWorkshop(page)
  await page.getByTestId('workshop-draw').click()
  await expect(page.getByTestId('workshop-build')).toBeDisabled()
  await page.getByTestId('workshop-field-subject').selectOption('actor')
  await page.getByTestId('workshop-idea').fill('A plump owl')
  await page.getByTestId('workshop-write').click()
  await expect(page.getByTestId('workshop-drawing')).toHaveValue(/Owl 1/)
  await page.getByTestId('workshop-build').click()
  await expect(page.getByText('wing · too thin')).toBeVisible()
  await page.getByTestId('workshop-fix').click()
  await expect(page.getByTestId('workshop-drawing')).toHaveValue(/Owl 2/)
  expect(prompts[1]).toContain('wing · too thin')
  await page.getByTestId('workshop-build').click()
  await expect(page.getByTestId('world-workshop')).toHaveCount(0)
  expect(made[1]).toMatchObject({ subject: 'actor', finish: 'ps2plus', design: { name: 'Owl 2' } })
  await closeApp(page, session)
})

/** One triangle of foam with the card of a ready puppet: what the workshop saves, as small as it gets. */
function puppetModel() {
  const corners = Buffer.from(new Float32Array([-.3, 0, 0, .3, 0, 0, 0, 1.2, 0]).buffer)
  return JSON.stringify({
    asset: { version: '2.0' }, scene: 0,
    scenes: [{ nodes: [0], extras: { hocusPuppet: { version: 1, cast: 'aurelia', floor: 0 } } }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [-.3, 0, 0], max: [.3, 1.2, 0] }],
    bufferViews: [{ buffer: 0, byteLength: 36 }], buffers: [{ byteLength: 36, uri: `data:application/octet-stream;base64,${corners.toString('base64')}` }],
  })
}

test('a ready puppet joins the shot, needs no lips and looks where it is told', async ({ page }) => {
  test.setTimeout(90_000)
  const session = await gotoApp(page)
  const made: Record<string, unknown>[] = []
  const theatre = { available: true, presets: [{ id: 'windmill' }], actions: ['motion', 'still'], puppets: [{ id: 'aurelia', name: 'Aurelia', what: 'a lady' }] }
  await page.route('**/api/v1/file/aurelia.glb*', route => route.fulfill({ contentType: 'model/gltf+json', body: puppetModel() }))
  await page.route('**/api/v1/world3d/templates/commands', async route => {
    const { operation, input } = route.request().postDataJSON()
    if (!operation.startsWith('world3d.workshop.')) return route.fallback()
    if (operation.endsWith('.catalog')) return route.fulfill({ json: { result: { providers: { skell, lowpoly64: theatre }, settings, lights } } })
    made.push(input)
    const slot = { ...applyScene3DTemplate('two-shot').slots[0], media: 'model3d', sourceUrl: '/api/v1/file/aurelia.glb?workspace=default', clip: null, scale: .8 }
    return route.fulfill({ json: { result: { slot } } })
  })
  await page.getByRole('tab', { name: 'Video 3D', exact: true }).click()
  await page.getByRole('button', { name: 'Close Ask to the Wizard' }).click()
  await page.getByRole('button', { name: 'Expand editor', exact: true }).click()
  await expect.poll(() => currentDuration(page)).toBeGreaterThan(0)
  await openWorkshop(page)
  await page.getByTestId('workshop-puppet').click()
  await expect(page.getByTestId('workshop-idea')).toHaveCount(0)
  await page.getByTestId('workshop-field-puppet').selectOption('')
  await expect(page.getByTestId('workshop-idea')).toBeVisible()
  await expect(page.getByTestId('workshop-build')).toBeDisabled()
  await page.getByTestId('workshop-field-puppet').selectOption('aurelia')
  await page.getByTestId('workshop-build').click()
  await expect(page.getByTestId('world-workshop')).toHaveCount(0)
  expect(made).toMatchObject([{ source: 'lowpoly64', preset: 'aurelia' }])
  await page.getByTestId('puppet-gaze').selectOption('camera')
  await expect(page.getByTestId('puppet-gaze')).toHaveValue('camera')
  await page.getByRole('button', { name: 'Voice and lip-sync' }).first().click()
  await expect(page.getByTestId('scene3d-speech')).toContainText('opens its mouth with the voice')
  await expect(page.getByTestId('face-pack-tv')).toHaveCount(0)
  await closeApp(page, session)
})

test('transfer adds packaged shots to the workspace and keeps the open cut', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  const session = await gotoApp(page)
  const requests: string[] = []
  await page.route('**/api/v1/scene-packages/**', async route => {
    const url = new URL(route.request().url())
    requests.push(url.pathname.split('/').pop()!)
    if (url.pathname.endsWith('/preflight')) {
      return route.fulfill({ json: {
        ok: true, can_import: true, title: 'The orchard', unknown_fields: [], issues: [], warnings: [],
        assets: [], documents: [{ id: 'one', name: 'Spring' }, { id: 'two', name: 'Snow' }],
      } })
    }
    expect(url.searchParams.get('workspace')).toBeTruthy()
    return route.fulfill({ json: { ok: true, scenes: [{ name: 'Spring' }, { name: 'Snow' }] } })
  })
  await page.getByRole('tab', { name: 'Video 3D', exact: true }).click()
  await page.getByRole('button', { name: 'Close Ask to the Wizard' }).click()
  await page.getByRole('button', { name: 'Expand editor', exact: true }).click()
  await expect.poll(() => currentDuration(page)).toBeGreaterThan(0)
  const before = await currentDuration(page)
  await page.getByTestId('world3d-transfer').click()
  const dialog = page.getByRole('dialog', { name: 'Transfer project' })
  await dialog.getByRole('button', { name: 'Import package' }).click()
  await dialog.getByLabel('Choose scene package zip').setInputFiles({
    name: 'orchard.scene-package.zip', mimeType: 'application/zip', buffer: Buffer.from('mock package'),
  })
  await expect(dialog.getByText('The orchard · 2 shots')).toBeVisible()
  await dialog.getByRole('button', { name: 'Import into this workspace' }).click()
  await expect(dialog.getByText(/Imported 2 shots/)).toBeVisible()
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect.poll(() => currentDuration(page)).toBe(before)
  expect(requests).toEqual(['preflight', 'import'])
  await closeApp(page, session)
})
