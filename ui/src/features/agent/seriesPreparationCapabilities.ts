import i18n from '../../i18n'
import type { EpisodePreparation, PreparedShot } from '../../api/seriesPreparation'
import type { defineCapability } from './capabilityRegistry'
import { activeSeriesState } from './seriesShotEditCapabilities'

const PREPARE = 'prepare_series_episode'
const STAGE = 'stage_series_episode'

export type AgentPrepareSeriesEpisode = { type: typeof PREPARE }
export type AgentStageSeriesEpisode = {
  type: typeof STAGE; seriesId: string; episodeId: string
  baseRevision: number; choices: Record<string, string>; confirm: true
}
type Selection = AgentStageSeriesEpisode['choices']

function validChoices(value: unknown): value is Selection {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const entries = Object.entries(value)
  return entries.length > 0 && entries.length <= 500 && entries.every(([key, choice]) =>
    key.length > 0 && key.length <= 160 && typeof choice === 'string' && choice.trim().length > 0 && choice.length <= 250)
}

function resolveSelection(raw: Record<string, unknown>): AgentStageSeriesEpisode | null {
  if (raw.confirm !== true || !validChoices(raw.choices)) return null
  const { series_id: seriesId, episode_id: episodeId, base_revision: baseRevision } = raw
  if (typeof seriesId !== 'string' || typeof episodeId !== 'string' || !seriesId.trim() || !episodeId.trim()) return null
  if (typeof baseRevision !== 'number' || !Number.isSafeInteger(baseRevision) || baseRevision < 1) return null
  return { type: STAGE, seriesId, episodeId, baseRevision, choices: raw.choices, confirm: true }
}

function describe(row: PreparedShot) {
  const fix = (id: string) => i18n.t(`seriesLab:preparation.issue.${id}`, { defaultValue: id })
  const title = i18n.t('seriesLab:preparation.shot', { order: row.order })
  const status = i18n.t(`seriesLab:preparation.status.${row.status}`)
  const issues = [...row.issues.map(fix), ...row.cast.flatMap(person => person.issues.map(code => `${person.name} · ${fix(code)}`))]
  const choice = row.choices?.[0]
  if (choice) issues.push(choice.title || i18n.t('seriesLab:preparation.restoreCard'))
  return [title, status, ...issues].join(' · ')
}

function preparationResult(report: EpisodePreparation) {
  const attention = report.shots.filter(row => row.status !== 'ready' || row.choices?.length)
  const summary = i18n.t('wizard:replies.episodeCoverage', {
    ready: report.readyShotIds.length, total: report.total, suggested: report.suggested,
  })
  // Keep the IDs for a follow-up edit. Source documents, voice settings and proposed patches stay out of chat.
  const shots = report.shots.map(row => ({
    id: row.id, order: row.order, status: row.status, issues: row.issues,
    cast: row.cast.map(actor => ({ id: actor.id, role: actor.role, issues: actor.issues })),
    choices: row.choices?.map(choice => ({ id: choice.id, title: choice.title })),
  }))
  return {
    message: [summary, ...attention.slice(0, 8).map(describe)].join('\n'),
    metadata: { series_id: report.seriesId, episode_id: report.episodeId, base_revision: report.revision,
      readyShotIds: report.readyShotIds, shots },
    target: { kind: 'series_episode', id: report.episodeId, title: report.episodeId },
  }
}

export async function executeSeriesPreparation(action: AgentPrepareSeriesEpisode | AgentStageSeriesEpisode, workspace?: string) {
  const state = await activeSeriesState(false)
  const target = { workspace: workspace || state.workspace, seriesId: state.activeSeriesId, episodeId: state.activeEpisodeId }
  const episode = state.library.seriesById[target.seriesId]?.episodesById[target.episodeId]
  if (!episode || state.dirty || state.saving || state.workspace !== target.workspace) {
    throw new Error(i18n.t('wizard:replies.openSavedEpisode'))
  }
  const locale = i18n.language.startsWith('es') ? 'es' : 'en'
  const { inspectEpisode, stageEpisode } = state.preparation
  const checked = await inspectEpisode(target, locale)
  if (action.type === 'prepare_series_episode') return preparationResult(checked.report)
  if (action.confirm !== true || action.seriesId !== target.seriesId || action.episodeId !== target.episodeId
    || action.baseRevision !== checked.report.revision) throw new Error(i18n.t('seriesLab:preparation.stale'))
  const edit = await stageEpisode(target, locale, checked, action.choices)
  return {
    message: i18n.t('wizard:replies.stagedEpisode', { count: edit.shotIds.length }),
    metadata: { series_id: target.seriesId, episode_id: target.episodeId, revision: edit.applied.revision, shotIds: edit.shotIds },
    target: { kind: 'series_episode', id: target.episodeId, title: episode.title },
  }
}

export function registerSeriesPreparationCapabilities(register: typeof defineCapability) {
  register<AgentPrepareSeriesEpisode>({
    name: PREPARE,
    get title() { return i18n.t('wizard:episodePreparation.prepareTitle') },
    get description() { return i18n.t('wizard:episodePreparation.prepareDescription') },
    useWhen: 'The user wants to prepare an episode, see what is missing before a render, or compare possible shot setups.',
    parameters: [],
    inputSchema: { type: 'object', additionalProperties: false, properties: { type: { const: PREPARE } }, required: ['type'] },
    risk: 'read', confirmation: 'none', progress: 'wizard:progress.preparingEpisode',
    resolve() { return { type: PREPARE } },
    validate() { return [] },
    async prepare(action) { return action },
    async execute(action, context) { return context.adapters.seriesShots.prepareEpisode(action, context.workspace) },
    correlate(_action, outcome) { return outcome.target },
    async track(_action, outcome) { return outcome },
    report: { targetKind: 'series_episode', successState: 'completed' },
    summarize(_action, outcome) { return outcome.message },
    presentation: { destination: 'series_lab', anchors: ['episode', 'shots'] },
  })
  register<AgentStageSeriesEpisode>({
    name: STAGE,
    get title() { return i18n.t('wizard:episodePreparation.stageTitle') },
    get description() { return i18n.t('wizard:episodePreparation.stageDescription') },
    useWhen: 'The user explicitly accepts one or more proposed shot setups.',
    parameters: ['series_id', 'episode_id', 'base_revision', 'choices', 'confirm'],
    inputSchema: {
      type: 'object', additionalProperties: false,
      properties: { type: { const: STAGE }, series_id: { type: 'string', maxLength: 160 },
        episode_id: { type: 'string', maxLength: 160 }, base_revision: { type: 'integer', minimum: 1 },
        choices: { type: 'object', minProperties: 1, maxProperties: 500, additionalProperties: { type: 'string' } },
        confirm: { const: true } },
      required: ['type', 'series_id', 'episode_id', 'base_revision', 'choices', 'confirm'],
    },
    risk: 'edit', confirmation: 'required', progress: 'wizard:progress.stagingEpisode',
    resolve: resolveSelection,
    validate(action) { return action.confirm && validChoices(action.choices) ? [] : ['Confirm the selected shots.'] },
    async prepare(action) { return action },
    async execute(action, context) { return context.adapters.seriesShots.prepareEpisode(action, context.workspace) },
    correlate(_action, outcome) { return outcome.target },
    async track(_action, outcome) { return outcome },
    report: { targetKind: 'series_episode', successState: 'completed' },
    summarize(_action, outcome) { return outcome.message },
    presentation: { destination: 'series_lab', anchors: ['episode', 'shots'], replay: 'atomic' },
  })
}
