import type { defineCapability } from './capabilityRegistry'
import i18n from '../../i18n'
import { workshopMessage } from './worldWorkshopMessage'
import { type WORLD3D_PLAN_OPERATION, world3dPlanMessage } from './world3dTemplatePlanCapability'

export const WORLD3D_TEMPLATE_OPERATIONS = [
  'world3d.workshop.catalog',
  'world3d.workshop.make',
  'world3d.workshop.compose',
  'world3d.templates.list',
  'world3d.templates.catalog',
  'world3d.templates.suggest',
  'world3d.templates.get',
  'world3d.templates.user.put',
  'world3d.scene.instantiate',
  'world3d.scene.inspect',
  'world3d.scene.patch',
  'world3d.scene.fix_placement',
  'world3d.scene.beats',
  'world3d.scene.talk',
  'world3d.scene.face',
  'world3d.scene.preview',
  'world3d.scene.publish',
  'world3d.scene.apply_query',
  'scene3d.comic.transition',
] as const

export const WORLD3D_TEMPLATE_MUTATIONS = [
  'world3d.workshop.make',
  'world3d.workshop.compose',
  'world3d.templates.user.put',
  'world3d.scene.instantiate',
  'world3d.scene.patch',
  'world3d.scene.fix_placement',
  'world3d.scene.beats',
  'world3d.scene.talk',
  'world3d.scene.face',
  'world3d.scene.publish',
  'world3d.scene.apply_query',
  'scene3d.comic.transition',
] as const

export type World3DTemplateOperation = typeof WORLD3D_TEMPLATE_OPERATIONS[number]

/** Only these replies should replace the open Video 3D editor. Inspect/publish
 *  also return `scene.document`, but remounting them drops unsaved local edits. */
const MOUNT_SCENE_OPERATIONS = new Set<string>([
  'world3d.workshop.compose',
  'world3d.scene.instantiate',
  'world3d.scene.apply_query',
  'world3d.scene.patch',
  'world3d.scene.fix_placement',
  'world3d.scene.beats',
  'world3d.scene.talk',
  'world3d.scene.face',
])

export function shouldMountWorld3DScene(operation: string): boolean {
  return MOUNT_SCENE_OPERATIONS.has(operation)
}

const INTENT_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/
const mutations = new Set<string>(WORLD3D_TEMPLATE_MUTATIONS)

export function world3dTemplateCommandIntent(
  operation: string,
  input: Record<string, unknown>,
  fallback?: string,
): string | undefined {
  const provided = input.intent_id
  if (typeof provided === 'string' && INTENT_RE.test(provided)) return provided
  if (!mutations.has(operation)) return undefined
  if (typeof fallback === 'string' && INTENT_RE.test(fallback)) return fallback
  const nonce = globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
  return `wizard-world3d-${nonce}`
}

export interface AgentWorld3DTemplatesAction {
  type: 'world3d_templates'
  /** The plan operation is not in the list the `world3d_templates` capability accepts: the Wizard asks it as `plan_3d_templates`. */
  operation: World3DTemplateOperation | typeof WORLD3D_PLAN_OPERATION
  input: Record<string, unknown>
}

const operations = new Set<string>(WORLD3D_TEMPLATE_OPERATIONS)
const registrars = new WeakSet<object>()

function templateSummary(result: Record<string, unknown>, status?: string) {
  const cards = (Array.isArray(result.candidates) ? result.candidates : Array.isArray(result.templates) ? result.templates
    : result.card ? [result.card] : []) as Array<Record<string, unknown>>
  const summary = cards.slice(0, 8).map(card => {
    const slots = Array.isArray(card.castSlots) ? i18n.t('wizard:replies.world3dCast', { slots: card.castSlots.join(', ') }) : ''
    return [card.id, card.title, card.titleEs, card.titleEn, card.format, card.duration && `${card.duration}s`,
      card.authoredFor, slots, card.reason || card.why || card.lineEs].filter(Boolean).join(' | ')
  })
  if (!cards.length && (Array.isArray(result.templates) || status === 'not_found' || result.status === 'not_found')) {
    summary.push(i18n.t('wizard:replies.world3dNone'))
  }
  if (Array.isArray(result.unknown_words) && result.unknown_words.length) {
    summary.push(i18n.t('wizard:replies.world3dUnknown', { words: result.unknown_words.join(', ') }))
  }
  if (Array.isArray(result.notes)) summary.push(...result.notes.filter((note): note is string => typeof note === 'string'))
  return summary.join('\n')
}

export function world3dTemplateMessage(body: { status?: string; result?: Record<string, unknown> }): string {
  const result = body.result || {}
  if (Array.isArray(result.plan)) return world3dPlanMessage(result)
  const workshop = workshopMessage(result)
  if (workshop) return workshop
  const lines = templateSummary(result, body.status)
  const scene = result.scene as { sceneId?: string; revision?: number } | undefined
  const chosen = typeof result.chosenId === 'string' ? result.chosenId : ''
  if (body.status === 'needs_choice' || result.status === 'needs_choice') return i18n.t('wizard:replies.world3dChooseId', { lines })
  if (chosen) return i18n.t('wizard:replies.world3dChosen', { id: chosen, scene: scene?.sceneId || '', revision: scene?.revision ?? '', lines })
  if (lines) return lines
  const scenes = (Array.isArray(result.scenes) ? result.scenes : []) as Array<Record<string, unknown>>
  if (scenes.length) return scenes.map(item => `${item.role ?? ''} ${item.sceneId ?? ''} ${item.file ?? ''}`.trim()).join('\n')
  return i18n.t('wizard:replies.world3dReady', { label: scene?.sceneId || body.status || i18n.t('wizard:replies.world3dReadyWord') })
}

export function registerWorld3DTemplateCapabilities(register: typeof defineCapability) {
  if (registrars.has(register)) return
  registrars.add(register)
  register<AgentWorld3DTemplatesAction>({
    name: 'world3d_templates',
    title: 'Search and edit Video 3D shots',
    description: 'For local LowPoly64 or Skell, call world3d.workshop.catalog first, then world3d.workshop.make for one model or world3d.workshop.compose with items [{id,source,preset}] for an editable shot. Use world3d.templates.suggest with speakers, cast_size (visible people) and optionally authored_for (model or cutout). Read castSlots and notes. Open an exact id, bind workspace resources by object id, preview the modified revision, and save it. apply_query instantiates only a uniquely top-ranked real id. Never invent a template id.',
    useWhen: 'The user asks to find, apply, or adapt a Video 3D shot, camera move, local model, or scenario.',
    parameters: ['operation', 'input'],
    inputSchema: {
      type: 'object', additionalProperties: false,
      properties: {
        type: { const: 'world3d_templates' },
        operation: { enum: [...WORLD3D_TEMPLATE_OPERATIONS] },
        input: { type: 'object' },
      },
      required: ['type', 'operation', 'input'],
    },
    risk: 'edit', confirmation: 'none', progress: 'wizard:progress.searchingVideo3dShots',
    resolve(raw) {
      if (typeof raw.operation !== 'string' || !operations.has(raw.operation) || !raw.input || typeof raw.input !== 'object' || Array.isArray(raw.input)) return null
      return { type: 'world3d_templates', operation: raw.operation as World3DTemplateOperation, input: raw.input as Record<string, unknown> }
    },
    validate(action) { return operations.has(action.operation) ? [] : ['Choose a Video 3D template operation.'] },
    async prepare(action) { return action },
    async execute(action, context) {
      const intent = world3dTemplateCommandIntent(action.operation, action.input, context.generationContext?.commandId)
      const input = intent ? { ...action.input, intent_id: intent } : { ...action.input }
      return context.adapters.world3dTemplates.command({ ...action, input }, context.workspace)
    },
    correlate(_action, outcome) { return outcome.target },
    async track(_action, outcome) { return outcome },
    report: { targetKind: 'video_3d_scene', successState: 'completed' },
    summarize(_action, outcome) { return outcome.message },
    presentation: { destination: 'video_3d', anchors: ['scene'], replay: 'atomic' },
  })
}
