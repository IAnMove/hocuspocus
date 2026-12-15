import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { HOCUSPOCUS_AGENT_RESPONSE_SCHEMA, parseAgentTurn } from '../src/features/agent/agentActions.ts'
import { getCapability } from '../src/features/agent/capabilityRegistry.ts'
import { HOCUSPOCUS_AGENT_SYSTEM_PROMPT } from '../src/features/agent/agentKnowledge.ts'
import { executeSeriesPreparation } from '../src/features/agent/seriesPreparationCapabilities.ts'
import { PreparationChanged, initialChoices, renderSelection } from '../src/features/series/episodePreparation.ts'
import { useSeriesStore } from '../src/features/series/store.ts'
import { startSeriesServerRender } from '../src/api/series.ts'
import type { EpisodePreparation } from '../src/api/seriesPreparation.ts'
import type { SeriesLibrary } from '../src/features/series/types.ts'

const target = { workspace: 'show', seriesId: 'series_signal', episodeId: 'episode_1' }
const setup = { type: 'stage_series_episode', series_id: target.seriesId, episode_id: target.episodeId,
  choices: { shot_2: 'two-shot' }, base_revision: 1, confirm: true }
const read = { type: 'prepare_series_episode' } as const

function fixture() {
  const library: SeriesLibrary = JSON.parse(readFileSync(new URL('../../docs/series-lab/example-series-library-v1.json', import.meta.url), 'utf8'))
  library.workspace = target.workspace
  const series = library.seriesById[target.seriesId]
  series.allowedProductionMethods = ['animation_2d', 'animation_3d']
  const episode = series.episodesById[target.episodeId]
  episode.shots = episode.shots.slice(0, 2).map(shot => ({ ...shot, productionMethod: 'animation_2d' }))
  useSeriesStore.setState({
    workspace: target.workspace, activeSeriesId: series.id, activeEpisodeId: episode.id, library, serverRevision: 1,
    dirty: false, saving: false, hydrated: true, saveNow: async () => { throw new Error('Read should not save') },
  })
  const common = { method: 'animation_2d', pass: 'render', changed: true, take: 'missing', issues: [], cast: [] } as const
  const patch = { id: 'shot_2', productionMethod: 'animation_3d', scene3d: { template: 'two-shot', cast: [] } }
  const report = { seriesId: series.id, episodeId: episode.id, revision: 1, readyShotIds: ['shot_1'], changedShotIds: ['shot_1'],
    renderableShotIds: ['shot_1'], total: 2, counts: { ready: 1, blocked: 1 }, partial: true, suggested: 1, reviewMode: 'direct', language: 'english',
    shots: [{ ...common, id: 'shot_1', order: 1, status: 'ready' }, { ...common, id: 'shot_2', order: 2, status: 'blocked',
      cast: [{ id: 'mara', name: 'Mara', role: 'speaker', issues: ['no_voice'], notes: [], kitId: 'private-kit' }],
      choices: [{ id: 'two-shot', title: 'Two actors', patch }] }] } as EpisodePreparation
  const updated = structuredClone(series)
  updated.revision = 2
  Object.assign(updated.episodesById[episode.id].shots[1], patch)
  return { report, series, updated, actions: useSeriesStore.getState().preparation }
}

test('Wizard can read readiness but only an explicit, versioned choice can stage an episode', async () => {
  for (const action of [setup, read]) {
    assert.match(HOCUSPOCUS_AGENT_SYSTEM_PROMPT, new RegExp(action.type))
    assert.equal(parseAgentTurn(JSON.stringify({ reply: 'OK', actions: [action] })).actions[0]?.type, action.type)
  }
  const properties = HOCUSPOCUS_AGENT_RESPONSE_SCHEMA.properties.actions.items.properties
  for (const key of ['series_id', 'episode_id', 'base_revision', 'choices']) assert.ok(key in properties, key)
  const change = getCapability('stage_series_episode')!
  assert.equal(change.confirmation, 'required')
  for (const invalid of [{ choices: {} }, { choices: ['two-shot'] }, { choices: { shot_1: {} } }, { base_revision: 0 },
    { confirm: false }, { series_id: '' }, { episode_id: '' }]) assert.equal(change.resolve({ ...setup, ...invalid }), null)
  const { report, updated } = fixture()
  const posted: unknown[] = []
  const old = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    assert.match(String(url), /series_signal\/episodes\/episode_1\/preparation/)
    if (!init?.method) return Response.json(report)
    posted.push(JSON.parse(String(init.body)))
    return Response.json({ series: updated, revision: 2, shotIds: ['shot_2'] })
  }
  try {
    const { createDefaultApplicationAdapters } = await import('../src/features/agent/applicationAdapters.ts')
    const context = { workspace: 'show', adapters: createDefaultApplicationAdapters() }
    const result = await getCapability('prepare_series_episode')!.execute(read, context)
    assert.match(result.message!, /Mara/)
    assert.equal(result.metadata?.base_revision, 1)
    assert.doesNotMatch(JSON.stringify(result.metadata), /private-kit|scene3d|patch/)
    for (const wrong of [{ base_revision: 3 }, { episode_id: 'episode_2' }]) {
      await assert.rejects(() => change.execute(change.resolve({ ...setup, ...wrong })!, context), /changed/)
    }
    assert.equal(posted.length, 0)
    await change.execute(change.resolve(setup)!, context)
    assert.deepEqual(posted, [{ workspace: 'show', mixed: true, locale: 'en', baseRevision: 1, stored: true, choices: setup.choices }])
    assert.equal(useSeriesStore.getState().serverRevision, 2)
  } finally { globalThis.fetch = old }
})

test('receiving a report after an edit or a workspace switch cannot stage anything', async () => {
  const { report, actions } = fixture()
  const old = globalThis.fetch
  const calls: string[] = []
  globalThis.fetch = async (_url, init) => {
    calls.push(init?.method || 'GET')
    useSeriesStore.setState({ activeEpisodeId: 'moved' })
    return Response.json(report)
  }
  try {
    await assert.rejects(() => actions.inspectEpisode(target, 'es'), PreparationChanged)
    useSeriesStore.setState({ activeEpisodeId: target.episodeId, dirty: true })
    await assert.rejects(() => executeSeriesPreparation(read, 'show'), /save/)
    await assert.rejects(() => startSeriesServerRender('show', target.seriesId, target.episodeId, false, undefined, [], true, 1),
      /Empty render selection/)
    assert.deepEqual(calls, ['GET'])
  } finally { globalThis.fetch = old }
})

test('suggested 2D conversions are opt-in and an individual shot cannot widen the report selection', () => {
  const { report } = fixture()
  assert.deepEqual(initialChoices(report.shots), {})
  assert.deepEqual(initialChoices(report.shots, true), setup.choices)
  report.shots[1].method = 'animation_3d'
  assert.deepEqual(initialChoices(report.shots), setup.choices)
  assert.deepEqual(renderSelection(report, 'shot/shot_2'), [])
  assert.deepEqual(renderSelection(report, 'ready'), ['shot_1'])
  assert.deepEqual(renderSelection(report, 'shot/shot_1'), ['shot_1'])
})
