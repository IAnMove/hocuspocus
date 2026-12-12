import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' })
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  localStorage: dom.window.localStorage,
})

const { createComicProject } = await import('../src/features/comics/model.ts')
const { useComicStore } = await import('../src/features/comics/store.ts')
const { generateDirectorArtwork } = await import('../src/features/comics/generateArtwork.ts')
const {
  automaticReference, referenceChoices, regenerationDefaults, resolveRegenerationTarget,
} = await import('../src/features/comics/regenerateImage.ts')
import type { ComicProject } from '../src/features/comics/types.ts'

const RAW_PLAN_PROMPT = 'RAW PLAN PROMPT of panel two'

/** Two panels whose ids differ from the plan's ids, like comics assembled by a script. */
function fixture(): ComicProject {
  const project = createComicProject() as unknown as Record<string, unknown> & { pages: Array<{ elements: unknown[] }>; assets: unknown; director: unknown }
  const panel = (id: string, y: number, zIndex: number) => ({
    id, type: 'panel', parentId: null, x: 40, y, width: 700, height: 300, rotation: 0, zIndex,
    borderWidth: 4, borderColor: '#000000', borderRadius: 0, background: '#ffffff', visible: true,
  })
  const image = (id: string, parentId: string, assetId: string) => ({
    id, type: 'image', parentId, assetId, x: -20, y: -4, width: 740, height: 312, rotation: 0,
    zIndex: 2, objectFit: 'cover', filter: 'sepia', opacity: 0.9, visible: true,
  })
  project.pages[0].elements = [
    panel('panel-first', 40, 1), image('image-first', 'panel-first', 'asset-1'),
    panel('panel-second', 400, 3), image('image-second', 'panel-second', 'asset-2'),
  ]
  const asset = (id: string, prompt: string, metadata: object) => ({
    id, name: `${id}.jpg`, kind: 'minimax', source: `/api/v1/file/${id}.jpg?workspace=ws`,
    prompt, provider: 'minimax', model: 'image-01', createdAt: '2026-12-09T00:00:00Z', metadata,
  })
  project.assets = {
    'asset-1': asset('asset-1', 'prompt one', { aspectRatio: '3:4', subjectReference: true }),
    'asset-2': asset('asset-2', RAW_PLAN_PROMPT, { aspectRatio: '21:9', subjectReference: false }),
    'asset-ref-noa': { ...asset('asset-ref-noa', 'portrait', {}), source: '/api/v1/uploads/noa.png' },
  }
  const planPanel = (id: string, imagePrompt: string) => ({
    id, order: 1, narrativeRole: 'beat', sceneDescription: '', imagePrompt, characters: ['noa'],
    framing: '', dialogue: [], captions: [], soundEffects: [], continuityNotes: '',
  })
  project.director = {
    planId: 'plan', provider: 'minimax', imageModel: 'image-01', input: { characters: [] },
    plan: {
      styleBible: '',
      characters: [{ id: 'noa', name: 'Noa', description: '', referenceAssetId: 'asset-ref-noa', referenceAssetIds: ['asset-ref-noa'] }],
      pages: [{ panels: [planPanel('p-one', 'prompt one'), planPanel('p-two', RAW_PLAN_PROMPT)] }],
    },
    completedPanelIds: ['p-one', 'p-two'], scriptVersion: 1,
  }
  return project as unknown as ComicProject
}

test('a clicked picture maps to its plan panel by position, not by id', () => {
  const project = fixture()
  const pageId = project.pages[0].id
  const viaImage = resolveRegenerationTarget(project, pageId, 'image-second')
  assert.equal(viaImage?.plan.id, 'p-two')
  assert.equal(viaImage?.panelIndex, 1)
  assert.equal(viaImage?.asset?.id, 'asset-2')
  const viaPanel = resolveRegenerationTarget(project, pageId, 'panel-first')
  assert.equal(viaPanel?.plan.id, 'p-one')
  assert.equal(viaPanel?.image?.id, 'image-first')
  assert.equal(resolveRegenerationTarget({ ...project, director: undefined }, pageId, 'panel-first'), null)
})

test('the dialog starts from what the current picture was made with', () => {
  const project = fixture()
  const pageId = project.pages[0].id
  const first = regenerationDefaults(project, resolveRegenerationTarget(project, pageId, 'image-first')!)
  assert.equal(first.prompt, 'prompt one')
  assert.equal(first.provider, 'minimax')
  assert.equal(first.aspectRatio, '3:4')
  assert.equal(first.reference, 'auto')
  const second = regenerationDefaults(project, resolveRegenerationTarget(project, pageId, 'image-second')!)
  assert.equal(second.aspectRatio, '21:9')
  assert.equal(second.reference, '', 'the original went out without a face reference')
  assert.equal(second.promptIsPlanPrompt, true)
  assert.deepEqual(referenceChoices(project).map(choice => choice.characterId), ['noa'])
  assert.equal(automaticReference(project, resolveRegenerationTarget(project, pageId, 'image-first')!.plan)?.name, 'Noa')
})

function mockMiniMax() {
  const requests: Array<Record<string, unknown>> = []
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const href = String(url)
    const json = (body: unknown) => new Response(JSON.stringify(body), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    })
    if (init?.method === 'POST' && href.endsWith('/comics/generate/minimax/jobs')) {
      requests.push(JSON.parse(String(init.body)))
      return json({
        jobId: 'job-1', taskId: 't1', rootTaskId: 't1', status: 'completed', workspace: 'ws',
        result: { asset: {
          id: 'asset-new', name: 'new.jpg', kind: 'minimax', source: '/api/v1/file/new.jpg?workspace=ws',
          prompt: String(requests.at(-1)!.prompt), provider: 'minimax', model: 'image-01',
          createdAt: '2026-12-12T00:00:00Z', metadata: { aspectRatio: requests.at(-1)!.aspect_ratio },
        } },
      })
    }
    return json([])
  }) as typeof fetch
  return requests
}

test('regenerating with the owner\'s settings sends the prompt verbatim and swaps the picture in one undo step', async () => {
  const requests = mockMiniMax()
  const project = fixture()
  useComicStore.getState().setProject(project)
  const pastBefore = useComicStore.getState().history.past.length
  const result = await generateDirectorArtwork({
    target: { pageNumber: 1, panelNumber: 2 },
    override: {
      prompt: 'MY EDITED PROMPT', provider: 'minimax', model: 'image-01', referenceCharacterId: '',
      aspectRatio: '16:9', keepFrame: true, writeBackPrompt: true,
    },
  })
  assert.equal(result.generated, 1)
  assert.equal(requests.length, 1)
  assert.equal(requests[0].prompt, 'MY EDITED PROMPT', 'no Director locks are added around the owner\'s text')
  assert.equal(requests[0].aspect_ratio, '16:9')
  assert.equal(requests[0].subject_reference, undefined, '«sin referencia» sends no face reference')

  const after = useComicStore.getState().project
  const images = after.pages[0].elements.filter(element => element.type === 'image' && element.parentId === 'panel-second')
  assert.equal(images.length, 1)
  const swapped = images[0] as unknown as Record<string, unknown>
  assert.equal(swapped.assetId, 'asset-new')
  assert.deepEqual([swapped.x, swapped.y, swapped.width, swapped.height], [-20, -4, 740, 312], 'crop is kept')
  assert.equal(swapped.filter, 'sepia')
  assert.equal(after.director!.plan.pages[0].panels[1].imagePrompt, 'MY EDITED PROMPT')
  assert.equal(after.director!.plan.pages[0].panels[0].imagePrompt, 'prompt one', 'other panels are untouched')
  assert.equal(useComicStore.getState().history.past.length, pastBefore + 1, 'one undo step for the whole swap')

  useComicStore.getState().undo()
  const undone = useComicStore.getState().project
  const restored = undone.pages[0].elements.find(element => element.id === 'image-second') as unknown as Record<string, unknown>
  assert.equal(restored.assetId, 'asset-2')
  assert.equal(undone.director!.plan.pages[0].panels[1].imagePrompt, RAW_PLAN_PROMPT)
})

test('a chosen character sends its reference, and the plan prompt stays put without write-back', async () => {
  const requests = mockMiniMax()
  useComicStore.getState().setProject(fixture())
  await generateDirectorArtwork({
    target: { pageNumber: 1, panelNumber: 1 },
    override: { prompt: 'ANOTHER', referenceCharacterId: 'noa' },
  })
  assert.equal(requests[0].subject_reference, '/api/v1/uploads/noa.png')
  assert.equal(useComicStore.getState().project.director!.plan.pages[0].panels[0].imagePrompt, 'prompt one')
})

test('a failed re-roll keeps the old picture and does not mark the panel as failed', async () => {
  globalThis.fetch = (async () => new Response(JSON.stringify({
    jobId: 'job-x', workspace: 'ws', status: 'failed', phase: 'failed', message: '', current: 0, total: 1, progress: 0,
    error: 'Token Plan usage limit reached',
  }), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof fetch
  useComicStore.getState().setProject(fixture())
  const messages: string[] = []
  const result = await generateDirectorArtwork({
    target: { pageNumber: 1, panelNumber: 1 },
    override: { prompt: 'WILL FAIL', referenceCharacterId: '' },
    onProgress: message => messages.push(message),
  })
  assert.equal(result.generated, 0)
  assert.equal(result.failed, 1)
  assert.match(messages.at(-1) || '', /Token Plan usage limit reached/)
  const project = useComicStore.getState().project
  assert.equal((project.pages[0].elements.find(element => element.id === 'image-first') as unknown as Record<string, unknown>).assetId, 'asset-1')
  assert.deepEqual(project.director!.failedPanelIds ?? [], [])
})
