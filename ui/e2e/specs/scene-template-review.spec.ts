import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import JSZip from 'jszip'
import { speechTestWav } from '../helpers/speechAssets'
import { cels, celStarter } from '../../src/lib/scene2d/cel/studio'
import type { Scene } from '../../src/types'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { closeApp } from '../helpers/gotoApp'
import { installApiRoutes, type ApiRouteSession } from '../helpers/apiRoutes'
import { lockUiLanguage } from '../helpers/lockUiLanguage'
import { CATALOG_VERSION, EXPANDED_CATALOG_VERSION } from '../../src/features/sceneTemplates/catalog'
import { CATALOG_REVIEW_STORAGE_KEY } from '../../src/features/sceneTemplates/catalogReview'
import { candidateDemoScene } from '../../src/features/sceneTemplates/demoScenes'

const PENDING_SCENE_KEY = 'maestro_scene_animator_pending_scene'
const REVIEW_STORAGE_KEY = CATALOG_REVIEW_STORAGE_KEY
const SAVED_OUTPUT = {
  name: 'review.scene.json',
  type: 'scene',
  mode: 'scene',
  favorite: false,
  size: 2_048,
  created_at: 1_700_000_000,
  completed_at: 1_700_000_001,
  completion_time_source: 'metadata',
  url: '/api/v1/file/review.scene.json?workspace=default',
  thumbnail_url: null,
} as const

type SceneLike = Record<string, unknown>

type ReviewRouteState = {
  postedPayloads: Array<Record<string, unknown>>
  savedScene: SceneLike | null
  outputRequests: string[]
  fileRequests: string[]
  recordingRequests: string[]
  referenceRequests: string[]
  referenceMode: 'valid' | 'missing' | 'mismatch'
}

const referenceScene = (): SceneLike => {
  const scene = JSON.parse(JSON.stringify(candidateDemoScene('cinema-establishing', 'coral'))) as SceneLike
  scene.name = 'Referencia coral guardada'
  scene.duration = 5
  return scene
}

const referencePayload = (mode: ReviewRouteState['referenceMode']): Record<string, unknown> | null => {
  if (mode === 'missing') return null
  const scene = referenceScene()
  if (mode === 'mismatch') {
    const narrative = scene.narrative as SceneLike
    scene.narrative = { ...narrative, templateId: 'music-pulse' }
  }
  return {
    catalogVersion: CATALOG_VERSION,
    templateId: 'cinema-establishing',
    templateVersion: 1,
    variant: 'coral',
    status: 'rendered-not-approved',
    scene,
  }
}

function reviewRouteState(): ReviewRouteState {
  return {
    postedPayloads: [],
    savedScene: null,
    outputRequests: [],
    fileRequests: [],
    recordingRequests: [],
    referenceRequests: [],
    referenceMode: 'valid',
  }
}

async function prepareReviewPage(page: Page): Promise<ApiRouteSession> {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const session = await installApiRoutes(page)
  await lockUiLanguage(page, 'en')
  await page.addInitScript(() => {
    const originalSetItem = Storage.prototype.setItem
    Storage.prototype.setItem = function setItem(key: string, value: string) {
      if (this === window.sessionStorage && key === 'maestro_scene_animator_pending_scene') {
        originalSetItem.call(this, '__scene_template_test_handoff', value)
      }
      return originalSetItem.call(this, key, value)
    }
  })
  return session
}

async function installReviewRoutes(page: Page, state: ReviewRouteState): Promise<void> {
  await page.route('**/api/v1/character-kits/library**', async route => {
    if (route.request().method() !== 'GET') {
      await route.fallback()
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ version: 1, revision: 0, activeId: '', kits: {} }),
    })
  })

  await page.route('**/scene-template-previews/cinema-establishing.json', async route => {
    state.referenceRequests.push(route.request().url())
    const payload = referencePayload(state.referenceMode)
    if (!payload) {
      await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ detail: 'reference not found' }) })
      return
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) })
  })

  await page.route('**/api/v1/scenes', async route => {
    if (route.request().method() !== 'POST') {
      await route.fallback()
      return
    }
    const payload = route.request().postDataJSON() as Record<string, unknown>
    state.postedPayloads.push(payload)
    state.savedScene = payload.scene as SceneLike
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(SAVED_OUTPUT),
    })
  })

  await page.route('**/api/v1/outputs**', async route => {
    if (route.request().method() !== 'GET') {
      await route.fallback()
      return
    }
    const url = new URL(route.request().url())
    state.outputRequests.push(url.href)
    if (url.searchParams.get('media_type') !== 'scene') {
      await route.fallback()
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ outputs: state.savedScene ? [SAVED_OUTPUT] : [], total: state.savedScene ? 1 : 0 }),
    })
  })

  await page.route('**/api/v1/file/review.scene.json**', async route => {
    state.fileRequests.push(route.request().url())
    if (!state.savedScene) {
      await route.fulfill({ status: 404, contentType: 'text/plain', body: 'scene not saved' })
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(state.savedScene),
    })
  })

  await page.route('**/api/v1/scenes/recordings**', async route => {
    state.recordingRequests.push(route.request().url())
    await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ detail: 'MP4 export is not part of this E2E test.' }) })
  })
}

async function openGallery(page: Page): Promise<void> {
  await page.goto('/scene-template-review')
  await expect(page.locator('section[aria-label="Video3D candidate template gallery"]')).toBeVisible()
  await expect(page.locator('[data-template-id]')).toHaveCount(48)
}

async function readAutosave(page: Page): Promise<SceneLike | null> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('maestro-scene-animator-autosave-v1')
    return raw ? JSON.parse(raw) as SceneLike : null
  })
}

async function confirmLibraryScene(dialog: Locator, title: string): Promise<void> {
  await dialog.getByText(title, { exact: true }).first().click()
  await dialog.getByRole('button', { name: 'Open scene', exact: true }).click()
}

async function chooseComposerLibraryFile(page: Page, composer: Locator, filename: string): Promise<void> {
  await composer.getByRole('button', { name: 'From HocusPocus' }).click()
  const explorer = page.getByRole('dialog').filter({ has: page.getByTestId('asset-explorer') }).last()
  await expect(explorer).toBeVisible()
  const card = explorer.locator(`button[title="${filename}"]`)
  await expect(card).toBeVisible()
  await card.click()
  await explorer.getByRole('button', { name: 'Choose', exact: true }).click()
  await expect(composer.getByText(filename).first()).toBeVisible()
}

test('opens cinema-establishing in the real editor, saves exact scene JSON, and reopens the saved scene', async ({ page }) => {
  const session = await prepareReviewPage(page)
  const state = reviewRouteState()
  await installReviewRoutes(page, state)

  try {
    await openGallery(page)
    const handoffCard = page.locator('[data-template-id="cinema-establishing"]')
    await handoffCard.getByTestId('open-scene-cinema-establishing').click()
    await expect(page).toHaveURL(/\/scene-template-review\?editor=1$/)

    const sceneName = page.getByLabel('Scene name', { exact: true })
    await expect(sceneName).toBeVisible()
    await expect(sceneName).toHaveValue('Referencia coral guardada')
    await expect(page.locator('model-viewer')).toHaveCount(0)
    expect(state.referenceRequests).toHaveLength(1)

    const handoff = await page.evaluate(() => sessionStorage.getItem('__scene_template_test_handoff'))
    expect(handoff).toBeTruthy()
    const handedScene = JSON.parse(handoff!) as SceneLike
    expect(handedScene.narrative).toMatchObject({ templateId: 'cinema-establishing' })
    expect(handedScene.name).toBe('Referencia coral guardada')
    expect(handedScene.duration).toBe(5)
    expect(handedScene.generationPolicy).toBe('provided_only')
    expect(handedScene).toEqual(referenceScene())
    await expect.poll(() => page.evaluate(key => sessionStorage.getItem(key), PENDING_SCENE_KEY)).toBeNull()

    await sceneName.fill('Ajuste prueba')
    await page.getByRole('button', { name: 'Save scene', exact: true }).first().click()
    await expect.poll(() => state.postedPayloads.length).toBe(1)
    const postedPayload = state.postedPayloads[0]
    const postedScene = postedPayload.scene as SceneLike
    expect(postedPayload.workspace).toBe('default')
    expect(postedScene.name).toBe('Ajuste prueba')
    expect(postedScene.generationPolicy).toBe('provided_only')
    expect(postedScene.narrative).toMatchObject({
      templateId: 'cinema-establishing',
      controls: expect.objectContaining({
        catalogVersion: CATALOG_VERSION,
        templateVersion: 1,
        reviewStatus: 'approved',
      }),
    })
    expect(SAVED_OUTPUT).toMatchObject({ name: 'review.scene.json', type: 'scene', url: expect.stringContaining('/api/v1/file/review.scene.json') })
    expect(state.recordingRequests).toHaveLength(0)

    // A later unsaved edit must not replace the persisted scene when reopening.
    await sceneName.fill('Nombre temporal no guardado')
    await page.getByRole('button', { name: 'Open scene', exact: true }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Open 3D Video scene' })
    await expect(dialog).toBeVisible()
    await confirmLibraryScene(dialog, 'review')

    await expect(sceneName).toHaveValue('Ajuste prueba')
    await expect.poll(() => state.fileRequests.length).toBeGreaterThan(0)
    expect(state.outputRequests.some(url => new URL(url).searchParams.get('media_type') === 'scene')).toBe(true)
    const recovered = await expect.poll(() => readAutosave(page)).toEqual(expect.objectContaining({
      name: 'Ajuste prueba',
      generationPolicy: 'provided_only',
    }))
    void recovered
    const recoveredScene = await readAutosave(page)
    expect(recoveredScene?.narrative).toMatchObject({
      templateId: 'cinema-establishing',
      controls: expect.objectContaining({ catalogVersion: CATALOG_VERSION, templateVersion: 1, reviewStatus: 'approved' }),
    })
    expect(recoveredScene).toEqual(postedScene)
  } finally {
    await closeApp(page, session)
  }
})

test('Library template bindings survive the real editor save and reopen without generation', async ({ page }) => {
  const session = await prepareReviewPage(page)
  const state = reviewRouteState()
  await installReviewRoutes(page, state)
  const catalogRequests: string[] = []
  const assets = ['hero', 'plate'].map(name => ({
    id: `canonical-${name}`, filename: `${name}(1).svg`, kind: 'image', metadata_status: 'canonical',
    size_bytes: 100, created_at: 1, completed_at: 2, workspace_ids: ['default'],
    locations: [{ workspace_id: 'default', filename: `${name}(1).svg`, url: `/api/v1/file/${name}%281%29.svg?workspace=default` }],
    url: `/api/v1/file/${name}%281%29.svg?workspace=default`, origin: { tool: 'fixture' },
    execution: { run_id: `run-${name}` }, model: { provider: 'fixture', id: 'no-model' }, prompt_preview: '',
  }))
  await page.route('**/api/v1/assets**', async route => {
    const url = new URL(route.request().url())
    catalogRequests.push(url.pathname)
    const id = url.pathname.split('/assets/')[1]
    await route.fulfill({ json: id ? assets.find(item => item.id === id) : { assets, total: assets.length } })
  })
  await page.route('**/api/v1/file/*.svg*', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#5577aa"/></svg>' }))
  await page.route('**/api/v1/outputs/thumbnail/*.svg*', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#5577aa"/></svg>' }))
  try {
    await page.goto('/scene-template-review?editor=1')
    await page.getByRole('button', { name: 'Templates · create with my Library assets' }).click()
    const composer = page.getByRole('dialog', { name: 'Create scene from Library' })
    // The shelf opens on music-pulse, a rhythmic card: its exposed BPM is editable.
    await expect(composer.getByLabel('Visual BPM')).toBeEnabled()
    await chooseComposerLibraryFile(page, composer, 'hero(1).svg')
    await composer.getByRole('button', { name: 'Background (required)', exact: true }).click()
    await chooseComposerLibraryFile(page, composer, 'plate(1).svg')
    await composer.getByRole('checkbox').check()
    await composer.getByRole('button', { name: 'Create and open in editor', exact: true }).click()
    await expect(composer).toHaveCount(0)
    expect(catalogRequests).toContain('/api/v1/assets/canonical-hero')
    expect(catalogRequests).toContain('/api/v1/assets/canonical-plate')
    const name = page.getByLabel('Scene name', { exact: true })
    await name.fill('Library binding roundtrip')
    await page.getByRole('button', { name: 'Save scene', exact: true }).first().click()
    await expect.poll(() => state.postedPayloads.length).toBe(1)
    const saved = state.postedPayloads[0].scene as SceneLike
    expect(saved.generationPolicy).toBe('provided_only')
    expect(saved.narrative).toMatchObject({ assets: [
      { slot: 'subject_1', catalogAtAssignment: { assetId: 'canonical-hero', workspaceId: 'default', runId: 'run-hero' } },
      { slot: 'background', catalogAtAssignment: { assetId: 'canonical-plate', workspaceId: 'default', runId: 'run-plate' } },
    ] })
    await name.fill('Not saved')
    await page.getByRole('button', { name: 'Open scene', exact: true }).first().click()
    const library = page.getByRole('dialog', { name: 'Open 3D Video scene' })
    await confirmLibraryScene(library, 'review')
    await expect(name).toHaveValue('Library binding roundtrip')
    await expect.poll(() => readAutosave(page)).toEqual(saved)
    expect(state.recordingRequests).toHaveLength(0)
  } finally { await closeApp(page, session) }
})

test('shows a visible error and keeps the gallery when the saved reference is missing', async ({ page }) => {
  const session = await prepareReviewPage(page)
  const state = reviewRouteState()
  state.referenceMode = 'missing'
  await installReviewRoutes(page, state)

  try {
    await openGallery(page)
    const card = page.locator('[data-template-id="cinema-establishing"]')
    await card.getByTestId('open-scene-cinema-establishing').click()
    await expect(page).toHaveURL(/\/scene-template-review$/)
    await expect(card.getByRole('alert').filter({ hasText: 'snapshot is not available' })).toBeVisible()
    await expect.poll(() => page.evaluate(key => sessionStorage.getItem(key), PENDING_SCENE_KEY)).toBeNull()
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('__scene_template_test_handoff'))).toBeNull()
    expect(state.referenceRequests).toHaveLength(1)
  } finally {
    await closeApp(page, session)
  }
})

test('rejects a mismatched saved reference without navigating or handing it to the editor', async ({ page }) => {
  const session = await prepareReviewPage(page)
  const state = reviewRouteState()
  state.referenceMode = 'mismatch'
  await installReviewRoutes(page, state)

  try {
    await openGallery(page)
    const card = page.locator('[data-template-id="cinema-establishing"]')
    await card.getByTestId('open-scene-cinema-establishing').click()
    await expect(page).toHaveURL(/\/scene-template-review$/)
    await expect(card.getByRole('alert').filter({ hasText: 'The saved scene does not match' })).toBeVisible()
    await expect.poll(() => page.evaluate(key => sessionStorage.getItem(key), PENDING_SCENE_KEY)).toBeNull()
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('__scene_template_test_handoff'))).toBeNull()
    expect(state.referenceRequests).toHaveLength(1)
  } finally {
    await closeApp(page, session)
  }
})

test('keeps review decisions across reload and exports catalog/template versions', async ({ page }) => {
  const session = await prepareReviewPage(page)
  try {
    await openGallery(page)
    const card = page.locator('[data-template-id="cinema-establishing"]')
    const keep = card.getByRole('button', { name: 'Keep', exact: true })
    await keep.click()
    await expect(keep).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => page.evaluate(key => {
      const value = localStorage.getItem(key)
      return value ? JSON.parse(value) : null
    }, REVIEW_STORAGE_KEY)).toMatchObject({
      catalogVersion: EXPANDED_CATALOG_VERSION,
      choices: { 'cinema-establishing': { decision: 'keep', templateVersion: 1 } },
    })

    await page.reload()
    const reloadedKeep = page.locator('[data-template-id="cinema-establishing"]').getByRole('button', { name: 'Keep', exact: true })
    await expect(reloadedKeep).toHaveAttribute('aria-pressed', 'true')

    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export review JSON', exact: true }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toBe(`scene-template-review-${EXPANDED_CATALOG_VERSION}.json`)
    const downloadPath = await download.path()
    expect(downloadPath).toBeTruthy()
    const exported = JSON.parse(await readFile(downloadPath!, 'utf8')) as {
      catalogVersion: string
      templates: Array<{ id: string; templateVersion: number; decision: string }>
    }
    expect(exported.catalogVersion).toBe(EXPANDED_CATALOG_VERSION)
    expect(exported.templates).toHaveLength(48)
    expect(exported.templates.find(template => template.id === 'cinema-establishing')).toMatchObject({
      templateVersion: 1,
      decision: 'keep',
    })
    expect(exported.templates.find(template => template.id === 'music-spiral-exit')).toMatchObject({
      templateVersion: 1,
      decision: 'pending',
    })
  } finally {
    await closeApp(page, session)
  }
})

test('keeps one active preview player when switching candidate previews', async ({ page }) => {
  const session = await prepareReviewPage(page)
  await page.route('**/scene-template-previews/*.mp4', route => route.fulfill({ status: 404, contentType: 'text/plain', body: 'preview stub' }))
  await page.route('**/scene-template-previews/*.png', route => route.fulfill({ status: 404, contentType: 'text/plain', body: 'poster stub' }))

  try {
    await openGallery(page)
    const first = page.locator('[data-template-id="cinema-establishing"]')
    const second = page.locator('[data-template-id="music-pulse"]')
    await first.getByRole('button', { name: /Watch scene/ }).click()
    await expect(page.locator('video')).toHaveCount(1)
    await expect(first.locator('video')).toHaveCount(1)
    await second.getByRole('button', { name: /Watch scene/ }).click()
    await expect(page.locator('video')).toHaveCount(1)
    await expect(first.locator('video')).toHaveCount(0)
    await expect(second.locator('video')).toHaveCount(1)
  } finally {
    await closeApp(page, session)
  }
})

test('opens an expanded music template with explicit component roles without inventing a published reference', async ({ page }) => {
  const session = await prepareReviewPage(page)
  await installReviewRoutes(page, reviewRouteState())
  try {
    await openGallery(page)
    const card = page.locator('[data-template-id="music-orbit-duel"]')
    await expect(card.getByText('subject_1', { exact: true })).toBeVisible()
    await expect(card.getByText('subject_2', { exact: true })).toBeVisible()
    await expect(card.getByText('background', { exact: true })).toBeVisible()
    await expect(card.getByTestId('open-scene-music-orbit-duel')).toBeDisabled()
    await card.getByTestId('open-scene-variant-music-orbit-duel').click()
    await expect(page).toHaveURL(/\/scene-template-review\?editor=1$/)
    await expect(page.getByLabel('Scene name', { exact: true })).toBeVisible()
    const handoff = await page.evaluate(() => JSON.parse(sessionStorage.getItem('__scene_template_test_handoff')!))
    expect(handoff.generationPolicy).toBe('provided_only')
    expect(handoff.narrative.controls.catalogVersion).toBe(EXPANDED_CATALOG_VERSION)
    expect(handoff.narrative.assets.map((asset: { slot: string }) => asset.slot)).toEqual(['subject_1', 'subject_2', 'background'])
  } finally {
    await closeApp(page, session)
  }
})

test('migrates legacy decisions without overwriting them or approving the new music pack', async ({ page }) => {
  const session = await prepareReviewPage(page)
  const legacyKey = 'hocuspocus.scene-template-review.v1'
  const legacy = JSON.stringify({ schemaVersion: 1, catalogVersion: CATALOG_VERSION, choices: {
    'cinema-establishing': { id: 'cinema-establishing', templateVersion: 1, decision: 'keep', notes: 'original' },
    'music-spiral-exit': { id: 'music-spiral-exit', templateVersion: 1, decision: 'keep', notes: 'invalid legacy approval' },
  } })
  try {
    await openGallery(page)
    await page.evaluate(({ key, raw, expanded }) => {
      localStorage.removeItem(expanded)
      localStorage.setItem(key, raw)
    }, { key: legacyKey, raw: legacy, expanded: CATALOG_REVIEW_STORAGE_KEY })
    await page.reload()
    await expect(page.locator('[data-template-id="cinema-establishing"]').getByRole('button', { name: 'Keep', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('[data-template-id="music-spiral-exit"]').getByRole('button', { name: 'Pending', exact: true })).toHaveAttribute('aria-pressed', 'true')
    expect(await page.evaluate(key => localStorage.getItem(key), legacyKey)).toBe(legacy)
  } finally {
    await closeApp(page, session)
  }
})

test('a small whale can swim past the edge of its layer in the editor', async ({ page }) => {
  const session = await prepareReviewPage(page)
  const state = reviewRouteState()
  await installReviewRoutes(page, state)
  const scene = celStarter(1280, 720)
  const calf = structuredClone(cels.find(layer => layer.cel?.kind === 'whale')!)
  for (const pose of [calf.transform, calf.animation.start, calf.animation.end]) pose.scale = .45
  calf.cel = { kind: 'whale', shift: 4, period: 16 }
  scene.layers = [calf]
  await page.addInitScript(({ key, doc }) => sessionStorage.setItem(key, doc),
    { key: PENDING_SCENE_KEY, doc: JSON.stringify(scene) })
  try {
    await page.goto('/scene-template-review?editor=1')
    const canvas = page.locator('canvas[data-layer-id="cel-whale"]').first()
    await expect(canvas).toBeVisible()
    const result = await canvas.evaluate(element => {
      const el = element as HTMLCanvasElement
      const box = el.getBoundingClientRect()
      const mask = el.parentElement!.parentElement!
      const edge = mask.getBoundingClientRect().right
      const x = Math.ceil((edge - box.left) / box.width * el.width) + 1
      const pixels = el.getContext('2d')!.getImageData(x, 0, Math.max(1, el.width - x), el.height).data
      return { overflow: getComputedStyle(mask).overflow, paint: pixels.filter((v, i) => i % 4 === 3 && v > 150).length }
    })
    expect(result.overflow).toBe('visible')
    expect(result.paint).toBeGreaterThan(50)
  } finally {
    await closeApp(page, session)
  }
})

test('directs a cel, binds local voice, saves editable camera cuts and reopens without image assets', async ({ page }) => {
  const session = await prepareReviewPage(page)
  const state = reviewRouteState()
  await installReviewRoutes(page, state)
  const scene = celStarter(1280, 720)
  scene.audioTracks = [{ id: 'line', name: 'Voice', kind: 'speech', filename: 'line.wav', startTime: 0, volume: 1 }]
  await page.addInitScript(({ key, doc }) => sessionStorage.setItem(key, doc),
    { key: PENDING_SCENE_KEY, doc: JSON.stringify(scene) })
  await page.route('**/api/v1/file/line.wav*', route => route.fulfill({ contentType: 'audio/wav', body: speechTestWav(1) }))
  await page.route('**/api/v1/character-kits/speech/analyze*', route => route.fulfill({ json: {
    recognizer: 'phonetic', duration: 1, mouthCues: [{ start: 0, end: .31, value: 'D' }, { start: .31, end: 1, value: 'X' }],
  } }))
  try {
    await page.goto('/scene-template-review?editor=1')
    const panel = page.getByTestId('cel-studio')
    await panel.getByRole('button', { name: /Drawn anime/ }).click()
    await panel.getByRole('button', { name: scene.layers.find(layer => layer.id === 'cel-pilot')!.name, exact: true }).click()
    const canvas = page.locator('canvas[data-layer-id="cel-pilot"]').first()
    await expect(canvas).toBeVisible()
    const monitor = panel.getByRole('slider', { name: 'Frame', exact: true })
    await panel.getByRole('button', { name: 'Next frame' }).click()
    await expect(monitor).toHaveValue('1')
    await panel.getByRole('button', { name: 'Face detail' }).click()
    await expect(panel.getByRole('button', { name: 'Face detail' })).toHaveAttribute('aria-pressed', 'true')
    await panel.getByRole('button', { name: 'Play from here' }).click()
    await expect.poll(async () => Number(await monitor.inputValue())).toBeGreaterThan(2)
    await panel.getByRole('button', { name: 'Pause here' }).click()
    await monitor.press('Home')
    await expect(monitor).toHaveValue('0')
    await panel.getByRole('button', { name: 'Show shot' }).click()
    const before = await canvas.evaluate(el => (el as HTMLCanvasElement).toDataURL())
    const lids = panel.getByRole('slider', { name: 'Eyelid closure', exact: true })
    await expect(lids).toHaveValue('0')
    await lids.press('End')
    await expect(lids).toHaveValue('1')
    await expect.poll(() => canvas.evaluate(el => (el as HTMLCanvasElement).toDataURL())).not.toBe(before)
    await panel.getByLabel('Action', { exact: true }).selectOption('heart')
    await panel.getByRole('button', { name: 'Analyse phonemes' }).click()
    await expect(panel.getByLabel('Mouth', { exact: true })).toHaveValue('A')
    await panel.getByLabel('Mouth', { exact: true }).selectOption('O')
    expect(await canvas.evaluate(el => (el as HTMLCanvasElement).toDataURL())).not.toBe(before)
    await panel.getByText('Hair, outfit and colours', { exact: true }).click()
    const [download] = await Promise.all([page.waitForEvent('download'), panel.getByRole('button', { name: 'Save design' }).click()])
    const design = await readFile(await download.path())
    expect(download.suggestedFilename()).toMatch(/\.cel\.json$/)
    expect(design.toString()).not.toContain('line.wav')
    await panel.getByLabel('Haircut', { exact: true }).selectOption('pony')
    await panel.locator('input[type=file]').setInputFiles({ name: 'hero.cel.json', mimeType: 'application/json', buffer: design })
    await expect(panel.getByLabel('Haircut', { exact: true })).toHaveValue('bob')
    await expect(panel.getByLabel('Mouth', { exact: true })).toHaveValue('O')
    await panel.getByText('Plan camera and cuts', { exact: true }).click()
    await panel.getByRole('button', { name: /Suggest cuts from dialogue/ }).click()
    await panel.getByLabel('Camera subject').selectOption('cel-pilot')
    await panel.getByRole('button', { name: /Set shot/ }).click()
    await panel.getByRole('button', { name: 'Create editable camera' }).click()
    await page.getByRole('button', { name: 'Save scene', exact: true }).first().click()
    await expect.poll(() => state.postedPayloads.length).toBe(1)
    const saved = state.postedPayloads[0].scene as Scene
    expect(saved.layers.filter(l => l.type === 'camera').map(l => l.visible)).toEqual([false, true])
    expect(saved.layers.find(l => l.visible && l.type === 'camera')?.animation.keyframes?.length).toBeGreaterThan(2)
    const speaker = saved.layers.find(layer => layer.id === 'cel-pilot')!
    expect(speaker.source).toBe('')
    expect(speaker.cel).toMatchObject({ kind: 'actor', speech: [{ trackId: 'line', filename: 'line.wav' }] })
    if (speaker.cel?.kind !== 'actor') throw new Error('Missing actor')
    expect(speaker.cel.beats?.[0]).toMatchObject({ action: 'heart', eyelids: 1 })
    expect(speaker.cel.speech?.[0].cues[0]).toMatchObject({ viseme: 'O', manual: true })
    await page.getByLabel('Scene name', { exact: true }).fill('Not saved')
    await page.getByRole('button', { name: 'Open scene', exact: true }).first().click()
    await confirmLibraryScene(page.getByRole('dialog', { name: 'Open 3D Video scene' }), 'review')
    await expect(page.getByLabel('Scene name', { exact: true })).toHaveValue(scene.name)
    await expect.poll(async () => (await readAutosave(page))?.layers).toEqual(saved.layers)
    expect(state.recordingRequests).toEqual([])
  } finally { await closeApp(page, session) }
})

test('owned renderer seeks to the same cel frame out of order without requesting image or video assets', async ({ page }) => {
  const scene = celStarter(512, 288)
  await page.goto('/scene2d-render.html')
  await page.waitForFunction(() => !!window.__scene2dExport)
  const requests: string[] = []
  page.on('request', request => {
    if (['image', 'media'].includes(request.resourceType()) || request.url().includes('/api/v1/file/')) requests.push(request.url())
  })
  const result = await page.evaluate(async doc => {
    const renderer = window.__scene2dExport
    try {
      await renderer.load(doc, { width: doc.width, height: doc.height, fps: doc.fps })
      const start = await renderer.frame(.25), close = await renderer.frame(3.125)
      const reverse = await renderer.frame(5.5), replay = await renderer.frame(3.125)
      return { equal: close === replay, changed: start !== close && reverse !== close, length: close.length }
    } finally { renderer.dispose() }
  }, scene)
  expect(result.equal).toBe(true)
  expect(result.changed).toBe(true)
  expect(result.length).toBeGreaterThan(10000)
  expect(requests).toEqual([])
})

test('portable cel player draws the native frame offline and can remove and restore the camera', async ({ page }, info) => {
  const scene = celStarter(512, 288)
  await page.goto('/scene2d-render.html')
  await page.waitForFunction(() => !!window.__scene2dExport)
  const reference = await page.evaluate(async doc => {
    const renderer = window.__scene2dExport
    try {
      await renderer.load(doc, { width: doc.width, height: doc.height, fps: doc.fps })
      return await renderer.frame(75 / doc.fps!)
    } finally { renderer.dispose() }
  }, scene)

  const script = execFileSync(process.execPath, ['scripts/buildCelPlayer.mjs'], { encoding: 'utf8' })
  const shell = await readFile('scripts/celPlayer.html', 'utf8')
  const digest = createHash('sha256').update(script).digest('base64')
  const aurora = { ...scene, layers: cels.filter(layer => ['sky', 'aurora'].includes(layer.cel?.kind ?? '')) }
  const calf = structuredClone(cels.find(layer => layer.cel?.kind === 'whale')!)
  for (const pose of [calf.transform, calf.animation.start, calf.animation.end]) pose.scale = .45
  const masked = { ...calf, effects: { mask: 'ellipse' as const } }
  const clips = [scene, celStarter(420, 700), aurora, { ...scene, layers: [calf] }, { ...scene, layers: [masked] }]
    .map(scene => ({ scene, audio: '' }))
  const player = shell.replace('##HASH##', digest).replace('##CLIPS##', () => JSON.stringify(clips)).replace('##PLAYER##', () => script)
  const file = info.outputPath('player.html')
  await writeFile(file, player)
  const requests: string[] = []
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(file).href)
  page.on('request', request => requests.push(request.url()))
  const canvas = page.locator('#canvas')
  const snapshot = () => canvas.evaluate(el => (el as HTMLCanvasElement).toDataURL('image/png'))
  await page.locator('#seek').fill('75')
  expect(await snapshot() === reference).toBe(true)
  await page.locator('#study summary').click()
  await page.getByLabel('Camera', { exact: true }).uncheck()
  expect(await snapshot() === reference).toBe(false)
  await page.getByLabel('Camera', { exact: true }).check()
  expect(await snapshot() === reference).toBe(true)
  await page.locator('#pick').selectOption('1')
  await expect(canvas).toHaveAttribute('height', '700')
  await page.locator('#seek').fill('32')
  await page.getByLabel('Longest side limit').selectOption('640')
  await expect(canvas).toHaveAttribute('width', '384')
  await expect(canvas).toHaveAttribute('height', '640')
  await expect(page.locator('#facts')).toContainText('384 × 640')
  await page.locator('#quality').selectOption('1920')
  await expect(canvas).toHaveAttribute('height', '700')
  await expect(page.locator('#seek')).toHaveValue('32')
  await page.locator('#play').click()
  await expect.poll(async () => Number(await page.locator('#seek').inputValue())).toBeGreaterThan(32)
  await page.locator('#pick').selectOption('2')
  await page.locator('#seek').fill('96')
  const night = await snapshot()
  await page.getByLabel('Effects', { exact: true }).uncheck()
  const sky = await snapshot()
  expect(sky === night).toBe(false)
  await page.getByLabel('Set', { exact: true }).uncheck()
  expect(await snapshot() === sky).toBe(false)
  await page.getByLabel('Set', { exact: true }).check()
  await page.getByLabel('Effects', { exact: true }).check()
  expect(await snapshot() === night).toBe(true)
  // At t = 4 the calf straddles the right edge of its own 45% box (x = 371).
  // Only an explicit mask should cut the tail off in the middle of the sky.
  const tailPixels = async (option: string) => {
    await page.locator('#pick').selectOption(option)
    await page.locator('#seek').fill(String(scene.fps! * 4))
    return canvas.evaluate(el => {
      const c = (el as HTMLCanvasElement).getContext('2d')!
      const pixels = c.getImageData(377, 79, 58, 68).data
      return pixels.filter((v, i) => i % 4 === 2 && v > 100).length
    })
  }
  expect(await tailPixels('3')).toBeGreaterThan(100)
  expect(await tailPixels('4')).toBe(0)
  await expect(page.locator('video, img')).toHaveCount(0)
  expect(requests).toEqual([])
})

test('rehearses an anime script, invalidates a stale preview and requires a separate production choice', async ({ page }) => {
  const session = await prepareReviewPage(page)
  const state = reviewRouteState()
  await installReviewRoutes(page, state)
  const document = celStarter(1280, 720)
  document.name = 'Last train'
  const requests: { operation: string; input: { story: { lines: unknown[] }; workspace: string } }[] = []
  let generation = 0
  await page.route('**/api/v1/scenes/templates/commands', route => {
    const body = route.request().postDataJSON()
    requests.push(body)
    const media = [{
      key: 'background2', command: { version: 2, operation: 'generation.image', intent_id: 'anime-' + 'e'.repeat(32),
        input: { workspace: body.input.workspace, params: { model_type: 'qwen_image_21_turbo', prompt: 'A pier at dusk',
          seed: 33, resolution: '1536x864', num_inference_steps: 8, guidance_scale: 1 } } },
    }]
    return route.fulfill({ json: { status: 'completed', result: {
      state: 'prepared', mode: 'rehearsal', cuts: [{ start: 0 }, { start: 3 }], media, document,
    } } })
  })
  await page.route('**/api/v1/generation/commands*', route => { generation++; return route.abort() })
  try {
    await page.goto('/scene-template-review?editor=1')
    const panel = page.getByTestId('cel-studio')
    await panel.getByRole('button', { name: /Drawn anime/ }).click()
    await panel.getByText('From script to anime', { exact: true }).click()
    const script = panel.getByLabel('Dialogue or JSON script')
    const rehearse = panel.getByRole('button', { name: 'Rehearse without generating media' })
    await panel.getByText('Example scripts', { exact: true }).click()
    await panel.getByRole('button', { name: 'La primera de agosto' }).click()
    expect(JSON.parse(await script.inputValue()).story.lines).toHaveLength(15)
    await panel.getByRole('button', { name: 'El mar de arriba' }).click()
    expect(JSON.parse(await script.inputValue()).story.effects[0].kind).toBe('whale')
    expect(requests).toEqual([])
    await script.fill('A: Wait.\nB: I am here.')
    await panel.locator('summary').filter({ hasText: /Cast, .*paintings/i }).click()
    await panel.getByLabel('Visual reveal').selectOption('aurora')
    await panel.getByLabel('Line that reveals it').selectOption('2')
    await rehearse.click()
    await expect(panel.getByText(/Silent rehearsal/)).toBeVisible()
    expect(requests[0]).toMatchObject({ operation: 'scenes.anime.direct', input: { full: true, story: {
      lines: [{ who: 'A', text: 'Wait.' }, { who: 'B', text: 'I am here.' }],
      moment: { kind: 'aurora', line: 2 },
    } } })
    await script.fill('A: Wait.\nB: Here.')
    await expect(panel.getByText(/Silent rehearsal/)).toBeHidden()
    await rehearse.click()
    await panel.locator('summary').filter({ hasText: /1 \+ 0/ }).click()
    const produce = panel.getByRole('button', { name: 'Generate selected media in Studio' })
    await expect(produce).toBeDisabled()
    await panel.getByRole('checkbox', { name: /Paintings/ }).check()
    await expect(produce).toBeEnabled()
    expect(generation).toBe(0)
    expect(state.postedPayloads).toEqual([])
    await panel.getByRole('button', { name: 'Apply dialogue to scene' }).click()
    await expect(panel.getByText(/Silent rehearsal/)).toBeHidden()
    await page.getByRole('button', { name: 'Save scene', exact: true }).first().click()
    await expect.poll(() => state.postedPayloads.length).toBe(1)
    expect((state.postedPayloads[0].scene as Scene).layers.some(l => l.cel?.kind === 'actor')).toBe(true)
    expect(generation).toBe(0)
    expect(requests).toHaveLength(2)
  } finally { await closeApp(page, session) }
})

test('auditions a recorded anime script, checks the words, replaces a single line and can restore it', async ({ page }) => {
  const session = await prepareReviewPage(page)
  const state = reviewRouteState()
  await installReviewRoutes(page, state)
  const document = celStarter(1280, 720)
  const id = 'anime-' + 'e'.repeat(32)
  const text = 'Where are you?'
  const story = { title: 'Moon', lines: [{ who: 'A', text: 'Ready.' }, { who: 'B', text }] }
  const requests: string[][] = []
  let generation = 0, workspace = ''
  await page.route('**/api/v1/scenes/templates/commands', route => {
    const body = route.request().postDataJSON().input
    workspace = body.workspace
    const takes = body.assets.takes
    if (takes) requests.push(takes)
    const media = takes ? [] : [{
      key: 'voice-02', command: { version: 2, operation: 'generation.speech', intent_id: id,
        input: { workspace, params: { model_type: 'qwen3_tts_customvoice', model_mode: 'ryan', prompt: text,
          alt_prompt: 'Quiet', duration_seconds: 25, seed: 34, temperature: .72, audio_prompt_type: '', resolution: '1280x720',
          num_inference_steps: 0, guidance_scale: 1, generation_mode: 'audio', video_length: 0, image_mode: 0, _audio_sub_mode: 'speech' } } },
    }]
    return route.fulfill({ json: { status: 'completed', result: {
      state: 'prepared', mode: takes ? 'recorded' : 'rehearsal', cuts: [{ start: 0 }], media, document,
    } } })
  })
  await page.route('**/api/v1/qa/speech', route => {
    expect(route.request().postDataJSON()).toEqual({ file: 'b.wav', text, workspace, language: 'en', names: ['Lou'] })
    return route.fulfill({ json: { result: { transcript: 'When are you?', wer: .333, wordsPerSecond: 2.8, warnings: ['words'] } } })
  })
  await page.route('**/api/v1/generation/commands**', route => {
    const receipt = { version: 1, commandVersion: 2, fingerprintVersion: 2, contentFingerprint: 'd'.repeat(64),
      commandId: id, operation: 'generation.speech', status: 'queued', taskIds: ['task-1'], entities: [],
      artifacts: [], pipelineIds: [], result: { task_id: 'task-1', job_id: 'job-1', workspace, status: 'queued' } }
    if (route.request().method() === 'POST') {
      generation++
      expect(route.request().postDataJSON().input.params.prompt).toBe(text)
      return route.fulfill({ json: { receipt, replayed: false } })
    }
    return route.fulfill({ json: { receipt, path: 'b2.wav', task: { id: 'task-1', status: 'completed' } } })
  })
  try {
    await page.goto('/scene-template-review?editor=1')
    const panel = page.getByTestId('cel-studio')
    await panel.getByRole('button', { name: /Drawn anime/ }).click()
    await panel.getByText('From script to anime', { exact: true }).click()
    const input = { story, language: 'en', cast: { B: { name: 'Lou' } }, assets: { takes: ['a.wav', 'b.wav'] } }
    await panel.getByLabel('Dialogue or JSON script').fill(JSON.stringify(input))
    await panel.getByRole('button', { name: 'Rehearse without generating media' }).click()
    await panel.getByText(/Listen to the takes/).click()
    await panel.getByLabel('Choose a line').selectOption('1')
    const selected = panel.getByLabel('Selected take', { exact: true })
    await expect(selected).toHaveAttribute('src', /\/b\.wav\?workspace=/)
    await panel.getByRole('button', { name: /Check the words/ }).click()
    await expect(panel.getByText(/Whisper · When are you/)).toBeVisible()
    expect(generation).toBe(0)
    await panel.getByRole('button', { name: /Record another take/ }).click()
    await expect(selected).toHaveAttribute('src', /\/b2\.wav\?workspace=/)
    await panel.getByRole('button', { name: 'Restore previous take' }).click()
    await expect(selected).toHaveAttribute('src', /\/b\.wav\?workspace=/)
    expect(generation).toBe(1)
    expect(requests).toEqual([['a.wav', 'b.wav'], ['a.wav', 'b2.wav']])
    expect(state.postedPayloads).toEqual([])
  } finally { await closeApp(page, session) }
})

test('stages attached voice takes in the chosen order only after reviewing the cuts', async ({ page }) => {
  const session = await prepareReviewPage(page)
  const state = reviewRouteState()
  await installReviewRoutes(page, state)
  const scene = celStarter(1280, 720)
  scene.audioTracks = [
    { id: 'one', name: 'Wait', kind: 'speech', filename: 'one.wav', startTime: 0, volume: .7 },
    { id: 'two', name: 'Look', kind: 'speech', filename: 'two.wav', startTime: 0, volume: 1 },
  ]
  const actor = scene.layers.find(layer => layer.id === 'cel-pilot')!.cel
  if (actor?.kind !== 'actor') throw new Error('Missing lead.')
  actor.hair = 'pony'
  actor.speech = [{ trackId: 'one', filename: 'one.wav', driver: 'manual', cues: [{ start: .1, end: .2, viseme: 'F', manual: true }] }]
  await page.addInitScript(({ key, doc }) => sessionStorage.setItem(key, doc),
    { key: PENDING_SCENE_KEY, doc: JSON.stringify(scene) })
  let analyses = 0
  await page.route(/\/api\/v1\/file\/(one|two)\.wav/, route => route.fulfill({ contentType: 'audio/wav', body: speechTestWav(2) }))
  await page.route('**/api/v1/character-kits/speech/analyze*', route => {
    analyses++
    return route.fulfill({ json: { recognizer: 'phonetic', duration: 2, mouthCues: [{ start: 0, end: 1.7, value: 'D' }] } })
  })
  try {
    await page.goto('/scene-template-review?editor=1')
    const panel = page.getByTestId('cel-studio')
    await panel.getByRole('button', { name: /Drawn anime/ }).click()
    await panel.getByText('Stage a dialogue', { exact: true }).click()
    await panel.getByRole('combobox', { name: 'Setting', exact: true }).selectOption('carriage')
    await expect(panel.getByLabel('Speaker for line 1')).toHaveValue('a')
    await panel.getByRole('button', { name: 'Move line down 1' }).click()
    await expect(panel.getByLabel('Speaker for line 1')).toHaveValue('b')
    await panel.getByRole('button', { name: 'Rehearse with phonemes' }).click()
    const preview = panel.getByRole('group', { name: 'Dialogue preview' })
    await expect(preview).toBeVisible()
    expect(analyses).toBe(1)
    await expect(page.locator('canvas[data-layer-id="cast-a"]')).toHaveCount(0)
    await panel.getByLabel('Speaker for line 1').selectOption('keep')
    await expect(preview).toBeHidden()
    await panel.getByLabel('Speaker for line 1').selectOption('b')
    await panel.getByRole('button', { name: 'Rehearse by loudness' }).click()
    await preview.getByRole('button', { name: 'Apply dialogue to scene' }).click()
    await expect(page.locator('canvas[data-layer-id="cast-a"]').first()).toBeVisible()
    await page.getByRole('button', { name: 'Save scene', exact: true }).first().click()
    await expect.poll(() => state.postedPayloads.length).toBe(1)
    const saved = state.postedPayloads[0].scene as Scene
    expect(saved.audioTracks![0].startTime).toBeGreaterThan(saved.audioTracks![1].startTime + 2)
    expect(saved.layers.find(l => l.id === 'cast-a')?.cel).toMatchObject({
      hair: 'pony', seated: true, speech: [{ trackId: 'one', cues: [{ viseme: 'F', manual: true }] }],
    })
    expect(saved.layers.some(l => l.cel?.kind === 'carriage')).toBe(true)
    expect(saved.layers.some(l => l.cel?.kind === 'actor' && l.cel.beats?.some(b => b.view === 'profile'))).toBe(true)
    expect(saved.layers.find(l => l.id === 'cast-b')?.cel).toMatchObject({ speech: [{ trackId: 'two', driver: 'energy' }] })
    expect(saved.layers.some(l => l.id.startsWith('cel-shoulder'))).toBe(true)
    expect(analyses).toBe(1)
    expect(state.recordingRequests).toEqual([])
  } finally { await closeApp(page, session) }
})

test('voice inspector follows only the selected actor and can pin a take while scrubbing', async ({ page }) => {
  const session = await prepareReviewPage(page)
  const state = reviewRouteState()
  await installReviewRoutes(page, state)
  const scene = celStarter(1280, 720)
  const [other, last, first] = ['other', 'last', 'first'].map((id, i) => ({
    id, name: id, filename: id + '.wav', startTime: i === 1 ? 5 : 0, volume: 1, kind: 'speech' as const,
  }))
  scene.audioTracks = [other, last, first]
  const lead = scene.layers.find(layer => layer.id === 'cel-pilot')!
  if (lead.cel?.kind !== 'actor') throw Error('Missing lead.')
  lead.cel.speech = [last, first].map(take => ({
    trackId: take.id, filename: take.filename, driver: 'manual',
    cues: [{ start: 0, end: 3, viseme: take === first ? 'A' : 'O', manual: true }],
  }))
  await page.addInitScript(({ key, doc }) => sessionStorage.setItem(key, doc),
    { key: PENDING_SCENE_KEY, doc: JSON.stringify(scene) })
  try {
    await page.goto('/scene-template-review?editor=1')
    const panel = page.getByTestId('cel-studio')
    await panel.getByRole('button', { name: /Drawn anime/ }).click()
    await panel.getByRole('button', { name: lead.name, exact: true }).click()
    const frame = panel.getByRole('slider', { name: 'Frame', exact: true })
    const voice = panel.getByRole('combobox', { name: 'Voice track' })
    const mouth = panel.getByRole('combobox', { name: 'Mouth', exact: true })
    await expect(voice).toHaveValue('first')
    await expect(mouth).toHaveValue('A')
    await frame.press('End')
    await expect(voice).toHaveValue('last')
    await expect(mouth).toHaveValue('O')
    await voice.selectOption('first')
    await frame.press('ArrowLeft')
    await expect(voice).toHaveValue('first')
    await panel.getByRole('button', { name: 'Follow voice at playhead' }).click()
    await expect(voice).toHaveValue('last')
    await expect(mouth).toHaveValue('O')
    expect(state.recordingRequests).toEqual([])
  } finally { await closeApp(page, session) }
})

test('scrubs sprite sheets and frame lists without losing the sheet on blur or reopen', async ({ page }) => {
  const session = await prepareReviewPage(page)
  const state = reviewRouteState()
  await installReviewRoutes(page, state)
  const position = { x: 50, y: 50, scale: 1 }
  const image = { ...position, opacity: 1 }
  const still = { type: 'image' as const, visible: true, source: '', transform: image,
    animation: { start: position, end: position, duration: 2, curve: 'linear' as const } }
  const sheet = { kind: 'sheet', columns: 2, rows: 1, count: 2, fps: 2, loop: 'once', mirror: true,
    source: '/api/v1/file/poses.svg?workspace=demo', start: .25 } as const
  const sources = ['blue', 'green'].map(name => '/api/v1/file/' + name + '.svg?workspace=demo')
  const scene = { version: 1, width: 640, height: 360, fps: 24, duration: 2, name: 'Poses', layers: [
    { ...still, id: 'hero', name: 'Sheet', z: 0, sequence: sheet },
    { ...still, id: 'waves', name: 'Frames', z: 10, sequence: { kind: 'frames', sources, fps: 2, loop: 'pingpong' } },
  ] }
  await page.addInitScript(({ key, doc }) => sessionStorage.setItem(key, doc),
    { key: PENDING_SCENE_KEY, doc: JSON.stringify(scene) })
  await page.route('**/api/v1/file/*.svg*', route => route.fulfill({ contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="32"><path fill="red" d="M0 0h16v32H0Z"/><path fill="blue" d="M32 0h32v32H32Z"/></svg>' }))
  try {
    await page.goto('/scene-template-review?editor=1')
    const tile = page.locator('canvas[data-sheet-id="hero"]').first()
    await expect(tile).toBeVisible()
    const sample = () => tile.evaluate(node => {
      const canvas = node as HTMLCanvasElement
      const ctx = canvas.getContext('2d')!
      return [4, 28].map(x => Array.from(ctx.getImageData(x, 12, 1, 1).data))
    })
    const start = [[0, 0, 0, 0], [255, 0, 0, 255]]
    const blue = [0, 0, 255, 255]
    await expect.poll(sample).toEqual(start)
    const field = page.getByLabel('Frame sources, one URL per line')
    await field.focus()
    await field.blur()
    const playhead = page.getByRole('slider', { name: 'Scene playhead' })
    const frame = page.locator('img[data-layer-id="waves"]').first()
    await playhead.fill('0.625')
    await expect(frame).toHaveAttribute('src', sources[1])
    await expect.poll(sample).toEqual(start)
    await playhead.fill('1.125')
    await expect(frame).toHaveAttribute('src', sources[0])
    await expect.poll(sample).toEqual([blue, blue])
    await playhead.press('Home')
    await expect.poll(sample).toEqual(start)
    await page.getByRole('button', { name: 'Save scene', exact: true }).first().click()
    await expect.poll(() => state.postedPayloads.length).toBe(1)
    const saved = state.postedPayloads[0].scene as Scene
    expect(saved.layers.map(l => l.sequence)).toEqual(scene.layers.map(l => l.sequence))
    await page.getByRole('button', { name: 'Open scene', exact: true }).first().click()
    await confirmLibraryScene(page.getByRole('dialog', { name: 'Open 3D Video scene' }), 'review')
    await expect.poll(sample).toEqual(start)
    await expect.poll(async () => (await readAutosave(page))?.layers).toEqual(saved.layers)
  } finally { await closeApp(page, session) }
})

test('saves an acting sheet and a transparent pose without packaging the attached speech', async ({ page }) => {
  const session = await prepareReviewPage(page)
  const state = reviewRouteState()
  await installReviewRoutes(page, state)
  const scene = celStarter(1280, 720)
  const lead = scene.layers.find(layer => layer.id === 'cel-pilot')!
  if (lead.cel?.kind !== 'actor') throw Error('Missing actor')
  scene.audioTracks = [{ id: 'line', name: 'Private dialogue', kind: 'speech', filename: 'private.wav', startTime: .5, volume: 1 }]
  lead.cel.speech = [{ trackId: 'line', filename: 'private.wav', driver: 'manual', cues: [
    { start: 0, end: .1, viseme: 'O' }, { start: .1, end: .3, viseme: 'M' },
  ] }]
  await page.addInitScript(({ key, doc }) => sessionStorage.setItem(key, doc),
    { key: PENDING_SCENE_KEY, doc: JSON.stringify(scene) })
  try {
    await page.goto('/scene-template-review?editor=1')
    const panel = page.getByTestId('cel-studio')
    await panel.getByRole('button', { name: /Drawn anime/ }).click()
    await panel.getByRole('button', { name: lead.name, exact: true }).click()
    await panel.getByRole('slider', { name: 'Frame', exact: true }).fill('12')
    await panel.getByText('Reuse this movement', { exact: true }).click()
    await panel.getByRole('slider', { name: 'Drawings from playhead' }).fill('8')
    const [download] = await Promise.all([page.waitForEvent('download'), panel.getByRole('button', { name: 'Save pose PNG' }).click()])
    const still = await readFile(await download.path())
    expect([still.readUInt32BE(16), still.readUInt32BE(20), still[25]]).toEqual([1344, 1920, 6])
    const [pack] = await Promise.all([page.waitForEvent('download'), panel.getByRole('button', { name: /Video 2D sequence/ }).click()])
    const zip = await JSZip.loadAsync(await readFile(await pack.path()))
    expect(Object.keys(zip.files)).toHaveLength(6)
    const sheet = await zip.file(/-sheet\.png$/)[0].async('nodebuffer')
    expect([sheet.readUInt32BE(16), sheet.readUInt32BE(20), sheet[25]]).toEqual([4032, 1920, 6])
    const index = JSON.parse(await zip.file('atlas.json')!.async('string'))
    expect(index.frames.map((f: { mouth: string }) => f.mouth)).toEqual(['O', 'O', 'O', 'M', 'M', 'M', 'M', 'M'])
    expect(index.frames[6]).toMatchObject({ x: 0, y: 960 })
    const doc = JSON.parse(await zip.file(/\.maestro-scene\.json$/)[0].async('string'))
    expect(doc.layers[0].sequence).toMatchObject({ kind: 'sheet', count: 8, columns: 6, rows: 2, fps: 24 })
    for (const url of [doc.layers[0].sequence.source, doc.layers[0].source]) {
      expect(zip.file(new URL(url, page.url()).pathname.split('/').pop()!)).toBeTruthy()
    }
    const metadata = await Promise.all(zip.file(/\.(json|txt)$/).map(entry => entry.async('string')))
    expect(metadata.join('\n')).not.toMatch(/private\.wav|Private dialogue|audioTracks|speech/)
    expect(state.postedPayloads).toEqual([])
    expect(state.recordingRequests).toEqual([])
  } finally { await closeApp(page, session) }
})
