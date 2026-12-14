import { expect, test } from '@playwright/test'
import { closeApp, gotoApp } from '../helpers/gotoApp'
import { createCharacterKit } from '../../src/lib/characterKit'

test('Load character scrolls the results without moving the search or covering the count', async ({ page }) => {
  const session = await gotoApp(page)
  const characters = Array.from({ length: 55 }, (_, i) => ({
    name: 'Actor ' + (i + 1), id: 'actor-' + (i + 1), workspace: i === 1 ? 'x'.repeat(100) : 'studio',
  }))
  const last = createCharacterKit('Actor 55')
  await page.route('**/api/v1/character-kits/references?*', route => {
    const query = new URL(route.request().url()).searchParams.get('q') ?? ''
    const matches = characters.filter(row => row.name.includes(query))
    return route.fulfill({ json: { characters: matches, total: matches.length, workspaces: [] } })
  })
  await page.route('**/api/v1/character-kits/library?workspace=studio', route =>
    route.fulfill({ json: { version: 1, activeId: last.id, revision: 1, kits: { [last.id]: last } } }))
  await page.getByRole('tab', { name: 'Character Creator', exact: true }).click()
  await page.getByRole('button', { name: 'Load character', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Load character' })
  const search = dialog.getByRole('searchbox')
  const rows = dialog.getByRole('button', { name: /^Actor / })
  await expect(rows).toHaveCount(55)
  const viewports = [[730, 698], [360, 640], [640, 320]]
  for (const [index, [width, height]] of viewports.entries()) {
    await page.setViewportSize({ width, height })
    await expect(rows.first()).toBeInViewport({ ratio: 1 })
    const start = await search.boundingBox()
    await rows.first().hover()
    await page.mouse.wheel(0, 10000)
    await expect(rows.last()).toBeInViewport({ ratio: 1, timeout: 3000 })
    await expect(rows.first()).not.toBeInViewport()
    expect(await search.boundingBox()).toEqual(start)
    const count = dialog.getByRole('status')
    await expect(count).toContainText('55')
    await expect(count).toBeInViewport({ ratio: 1 })
    const bottom = await rows.last().evaluate(row => row.getBoundingClientRect().bottom)
    expect(bottom).toBeLessThanOrEqual(await count.evaluate(el => el.getBoundingClientRect().top + 1))
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true)
    if (index < viewports.length - 1) {
      await search.fill('Actor 55')
      await expect(rows).toHaveCount(1)
      await expect(count).toHaveText('1 character')
      await expect(rows.first()).toBeInViewport({ ratio: 1 })
      await search.clear()
      await expect(rows).toHaveCount(55)
    }
  }
  await rows.last().click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue(last.name)
  await closeApp(page, session)
})

test('Load character keeps paging, missing covers and empty results inside a narrow dialog', async ({ page }) => {
  const session = await gotoApp(page)
  const rows = Array.from({ length: 205 }, (_, i) => ({
    name: 'Actor ' + (i + 1), id: 'actor-' + (i + 1), workspace: 'studio', cover: i === 0 ? '/missing-cover.png' : '',
  }))
  await page.route('**/missing-cover.png', route => route.fulfill({ status: 404 }))
  await page.route('**/api/v1/character-kits/references?*', route => {
    const params = new URL(route.request().url()).searchParams
    const offset = Number(params.get('offset'))
    const matches = params.get('q') ? [] : rows
    return route.fulfill({ json: { characters: matches.slice(offset, offset + 200), total: matches.length, workspaces: [] } })
  })
  await page.getByRole('tab', { name: 'Character Creator', exact: true }).click()
  await page.getByRole('button', { name: 'Load character', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Load character' })
  await page.setViewportSize({ width: 320, height: 480 })
  const status = dialog.getByRole('status')
  await expect(status).toHaveText('1–200 of 205')
  await expect(dialog.getByRole('list').locator('img')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(status).toHaveText('201–205 of 205')
  await expect(dialog.getByRole('button', { name: /^Actor 201/ })).toBeInViewport({ ratio: 1 })
  await dialog.getByRole('button', { name: 'First page' }).click()
  await expect(status).toHaveText('1–200 of 205')
  await dialog.getByRole('searchbox').fill('Missing')
  await expect(dialog.getByText('No characters found.')).toBeInViewport()
  await expect(status).toHaveText('0 characters')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await closeApp(page, session)
})
