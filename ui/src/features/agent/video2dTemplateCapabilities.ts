import type { defineCapability } from './capabilityRegistry'
import i18n from '../../i18n'
import { MOTIONS } from '../../lib/scene2d/cel/storyboard'

/**
 * Video 2D music cards for a production shot. scenes.templates.suggest ranks the music-* cards (the cutout
 * choreographies and the music originals) for a line, its speakers, mood, beat and format; scenes.catalog searches
 * the 2D catalogs or opens one card by id. Both are read-only: they post to /api/v1/scenes/templates/commands, the
 * same handlers the MCP tools of the same names run. An anime review returns a compact, read-only shot list.
 */
export const VIDEO2D_TEMPLATE_OPERATIONS = [
  'scenes.templates.suggest',
  'scenes.catalog',
  'scenes.anime.direct',
] as const

export type Video2DTemplateOperation = typeof VIDEO2D_TEMPLATE_OPERATIONS[number]

export interface AgentVideo2DTemplatesAction {
  type: 'video2d_templates'
  operation: Video2DTemplateOperation
  input: Record<string, unknown>
}

type Card = Record<string, unknown>
type Video2DReply = { status?: string, result?: Record<string, unknown>, detail?: { message?: string } | string }

const operations = new Set<string>(VIDEO2D_TEMPLATE_OPERATIONS)

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/** The rows of a reply: suggest's cards or a catalog page, whatever key the operation answers with. */
function cardsOf(result: Record<string, unknown>): Card[] {
  for (const key of ['templates', 'cards', 'suggestions', 'entries']) {
    const value = result[key]
    if (Array.isArray(value)) return value.filter((item): item is Card => !!item && typeof item === 'object')
  }
  const entry = result.entry
  return entry && typeof entry === 'object' && !Array.isArray(entry) ? [entry as Card] : []
}

function gestureMessage(value: unknown) {
  const cue = value as { source?: string; frame?: number } | undefined
  if (cue?.source === 'noPause') return ' · ' + i18n.t('scene3d:cel.board.noPause')
  if ((cue?.source === 'voice' || cue?.source === 'estimate') && Number.isInteger(cue.frame)) {
    return ' · ' + i18n.t(`scene3d:cel.board.gesture.${cue.source}` as const) + ' ' + cue.frame
  }
  return ''
}

function boardMessage(value: unknown) {
  const board = value as { shots?: Card[]; revision?: string; fps?: number } | undefined
  if (!board || !Array.isArray(board.shots) || !board.shots.length) return
  const lines = board.shots.slice(0, 32).map(s => {
    const number = typeof s.line === 'number' ? ' · ' + i18n.t('scene3d:cel.board.line') + ' ' + s.line : ''
    const known = MOTIONS.find(key => key === s.motion)
    const motion = known ? i18n.t(`scene3d:cel.board.move.${known}` as const) : '—'
    const warning = Array.isArray(s.issues) && s.issues.length ? ' ⚠' : ''
    return '#' + s.shot + number + ' · ' + s.startFrame + '–' + (Number(s.endFrame) - 1) + ' · ' + motion + warning + gestureMessage(s.gestureCue)
  })
  if (board.revision && /^[a-f0-9]{64}$/.test(board.revision)) lines.push('revision ' + board.revision)
  return i18n.t('scene3d:cel.board.shotList') + ' · ' + board.fps + ' fps\n' + lines.join('\n')
}

export function video2dTemplateMessage(reply: Video2DReply): string {
  const result = reply.result || {}
  const board = boardMessage(result.director)
  if (board) return board
  const lines = cardsOf(result).slice(0, 8).map(card => {
    const title = text(card.titleEs) || text(card.title) || text(card.name)
    const why = text(card.reason) || text(card.lineEs) || text(card.description)
    return [text(card.id), title, text(card.titleEn), why].filter(Boolean).join(' | ')
  })
  const unknown = Array.isArray(result.unknown_words) ? result.unknown_words.map(text).filter(Boolean) : []
  const missing = unknown.length ? i18n.t('wizard:replies.video2dUnknown', { words: unknown.join(', ') }) : ''
  const summary = lines.length ? lines.join('\n') + missing : i18n.t('wizard:replies.video2dNone', { missing })
  return [summary, ...(Array.isArray(result.notes) ? result.notes.map(text).filter(Boolean) : [])].join('\n')
}

export async function executeVideo2DTemplates(action: AgentVideo2DTemplatesAction, workspace?: string) {
  const input = action.operation === 'scenes.anime.direct'
    ? { ...action.input, workspace, director: action.input.director ?? {}, full: false }
    : action.input
  const response = await fetch('/api/v1/scenes/templates/commands', {
    method: 'POST', headers: { 'content-type': 'application/json', 'X-Hocus-UI-Surface': 'wizard' },
    body: JSON.stringify({ operation: action.operation, version: 1, input }),
  })
  const reply = await response.json() as Video2DReply
  if (!response.ok) {
    throw new Error(typeof reply.detail === 'string' ? reply.detail : reply.detail?.message || `${action.operation} failed`)
  }
  const first = cardsOf(reply.result || {})[0]
  return {
    message: video2dTemplateMessage(reply),
    metadata: reply as Record<string, unknown>,
    target: { kind: 'video_2d_template', id: text(first?.id) || action.operation, title: action.operation },
  }
}

export function registerVideo2DTemplateCapabilities(register: typeof defineCapability) {
  register<AgentVideo2DTemplatesAction>({
    name: 'video2d_templates',
    title: 'Review anime shots or find a Video 2D card',
    description: 'Read-only. scenes.templates.suggest {line, speakers, mood, beat, format, limit} returns up to three music-* cards (cutout choreographies on the beat and the music originals) with a reason and unknown_words; scenes.catalog {kind: "templates", q, id, use, move, subjects, format} searches or opens one card with its slots and controls. For procedural animation, scenes.catalog {kind: "cels"} lists drawings. Open cel-platform to inspect a complete example. For a shot list call scenes.anime.direct with {story, director:{}}. Read shot, line, motion and revision. To open it use prepare_programmatic_video with the same scene_command. For exact choreography use a preset id with scenes.cels.compose. Never invent a card id.',
    useWhen: 'The user wants a read-only anime shot review, a procedural anime preset, a cutout choreography, a figure that dances or bounces on the beat, or a Video 2D card for a music-video shot.',
    parameters: ['operation', 'input'],
    inputSchema: {
      type: 'object', additionalProperties: false,
      properties: {
        type: { const: 'video2d_templates' },
        operation: { enum: [...VIDEO2D_TEMPLATE_OPERATIONS] },
        input: { type: 'object' },
      },
      required: ['type', 'operation', 'input'],
    },
    risk: 'read', confirmation: 'none', progress: 'wizard:progress.searchingVideo2dCards',
    resolve(raw) {
      if (typeof raw.operation !== 'string' || !operations.has(raw.operation) || !raw.input || typeof raw.input !== 'object' || Array.isArray(raw.input)) return null
      return { type: 'video2d_templates', operation: raw.operation as Video2DTemplateOperation, input: raw.input as Record<string, unknown> }
    },
    validate(action) { return operations.has(action.operation) ? [] : ['Choose a Video 2D template operation.'] },
    async prepare(action) { return action },
    async execute(action, context) { return context.adapters.video2dTemplates.command(action, context.workspace) },
    correlate(_action, outcome) { return outcome.target },
    async track(_action, outcome) { return outcome },
    report: { targetKind: 'video_2d_template', successState: 'completed' },
    summarize(_action, outcome) { return outcome.message },
    presentation: { destination: 'action', anchors: [] },
  })
}
