import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { closeApp, gotoApp } from '../helpers/gotoApp'
import type { SeriesLibrary, SeriesProject } from '../../src/features/series/types'

function project() {
  const library: SeriesLibrary = JSON.parse(readFileSync(new URL('../../../docs/series-lab/example-series-library-v1.json', import.meta.url), 'utf8'))
  const series = library.seriesById.series_signal
  series.allowedProductionMethods = ['animation_3d']
  const episode = series.episodesById.episode_1
  episode.shots = episode.shots.slice(0, 2).map(shot => ({
    ...shot, productionMethod: 'animation_3d', attempts: [], approvedAttemptId: undefined, scene3d: undefined,
  }))
  return series
}

function preparation(series: SeriesProject) {
  const [first, second] = series.episodesById.episode_1.shots
  const ready = Boolean(first.scene3d)
  const ids = ready ? [first.id] : []
  const common = { method: 'animation_3d', take: 'missing', status: 'blocked', pass: 'setup', changed: false,
    issues: ['missing_scene'], cast: [] }
  const choices = ['two-shot', 'single-close'].map((template, index) => ({
    id: template, title: index ? 'Close shot' : 'Two actors',
    patch: { id: first.id, productionMethod: 'animation_3d', scene3d: { template, cast: [] } },
  }))
  return {
    revision: series.revision, seriesId: series.id, episodeId: 'episode_1', language: 'english', reviewMode: 'direct',
    total: 2, partial: true, counts: { ready: ids.length, blocked: 2 - ids.length }, suggested: ready ? 0 : 1,
    readyShotIds: ids, renderableShotIds: ids, changedShotIds: ids,
    shots: [
      { ...common, id: first.id, order: 1, ...(ready ? { status: 'ready', pass: 'render', issues: [], changed: true } : { choices }) },
      { ...common, id: second.id, order: 2, cast: [{ id: 'mara', name: 'Mara', role: 'speaker', issues: ['no_voice'], notes: [] }] },
    ],
  }
}

async function routes(page: Page) {
  let series = project()
  const writes: Array<{ path: string; body: Record<string, unknown> }> = []
  await page.route('**/api/v1/series/**', async route => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    const body = req.postData() ? req.postDataJSON() : {}
    if (req.method() !== 'GET') writes.push({ path, body })
    if (path.endsWith('/preparation')) {
      if (req.method() === 'GET') return route.fulfill({ json: preparation(series) })
      const shot = series.episodesById.episode_1.shots[0]
      shot.scene3d = { template: body.choices[shot.id], cast: [] }
      series.revision++
      return route.fulfill({ json: { series, revision: series.revision, shotIds: [shot.id] } })
    }
    if (req.method() === 'PUT') {
      series = body.series
      series.revision++
      return route.fulfill({ json: series })
    }
    if (path.endsWith('/native-render')) {
      return route.fulfill({ json: { jobId: 'job', status: 'queued', items: [{ shotId: 'shot_1', status: 'queued', stage: 'voices' }] } })
    }
    if (path.endsWith('/library')) return route.fulfill({ json: {
      schemaVersion: 1, workspace: 'default', seriesOrder: [series.id], seriesById: { [series.id]: series },
    } })
    return route.fulfill({ json: path.endsWith('/recovery') ? { jobs: [] } : series })
  })
  await page.route('**/api/v1/character-kits/library**', route =>
    route.fulfill({ json: { version: 1, revision: 1, activeId: '', kits: {} } }))
  return writes
}

test('a 3D-only episode can compare, save, undo and render an explicitly partial selection', async ({ page }) => {
  const session = await gotoApp(page)
  const writes = await routes(page)
  await page.getByRole('tab', { name: 'Series Lab', exact: true }).click()
  await page.getByRole('button', { name: '4 · Shots', exact: true }).click()
  const panel = page.getByTestId('series-server-render')
  await panel.getByRole('button', { name: 'Prepare episode' }).click()
  await expect(panel.getByText('Ready to render · 0 of 2')).toBeVisible()
  await expect(panel.getByTestId('prepared-shot-shot_2')).toContainText('voice')
  await panel.getByRole('button', { name: 'Two actors' }).click()
  await panel.getByRole('button', { name: 'Close shot' }).click()
  expect(writes).toEqual([])
  await panel.getByRole('button', { name: 'Save selection (1)' }).click()
  await expect(panel.getByText(/Partial render · 1 of 2/)).toBeVisible()
  expect(writes[0].body).toMatchObject({ baseRevision: 1, choices: { shot_1: 'single-close' }, mixed: true })
  await panel.getByRole('button', { name: 'Undo changes (1)' }).click()
  await expect(panel.getByText('Ready to render · 0 of 2')).toBeVisible()
  expect(writes[1].body.baseRevision).toBe(2)
  expect((writes[1].body.series as SeriesProject).episodesById.episode_1.shots[0].scene3d).toBeUndefined()
  await panel.getByRole('button', { name: 'Save selection (1)' }).click()
  await panel.getByRole('button', { name: 'Render only 1 of 2' }).click()
  await expect(panel.getByTestId('server-render-shot_1')).toBeVisible()
  expect(writes).toHaveLength(4)
  expect(writes[3].body).toEqual({ workspace: 'default', baseRevision: 4, shotIds: ['shot_1'], approve: false, changed: true })
  await closeApp(page, session)
})
