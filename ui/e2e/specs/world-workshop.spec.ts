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
