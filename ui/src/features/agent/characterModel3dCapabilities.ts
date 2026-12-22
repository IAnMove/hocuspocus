import type { defineCapability } from './capabilityRegistry'
import { fetchCharacterKitLibrary } from '../../api/characters'
import { saveCharacterModel3d, type CharacterModel3dSlot } from '../../api/characterReferences'
import { notifyCharacterKitsChanged } from '../characters/characterKitEvents'
import { findAnimationKit } from './characterAnimationCapabilities'

/**
 * "Este es el busto de Juanita": give a saved character its own 3D bust or full body (a GLB), or remove it.
 * One operation behind the Wizard, MCP `characters.model3d`, the character details in Character Creator and
 * PATCH /api/v1/character-kits/library/kits/{id}/profile.
 */
export interface AgentSetCharacterModel3dAction {
  type: 'set_character_model3d'
  kitName: string
  slot: CharacterModel3dSlot
  /** A .glb URL (an upload or `/api/v1/file/...?workspace=W`), or `''` to remove the model. */
  model: string
  invalidModel?: boolean
}

const SLOTS = ['bust', 'body'] as const
const text = (value: unknown, limit: number): string => typeof value === 'string' ? value.trim().slice(0, limit) : ''
const glbUrl = (value: string): boolean => (value.startsWith('/api/v1/uploads/') || value.startsWith('/api/v1/file/'))
  && /\.glb(?:$|\?)/i.test(value)

export async function executeSetCharacterModel3d(action: AgentSetCharacterModel3dAction, workspace?: string) {
  if (action.invalidModel) {
    throw new Error('model must be a .glb URL of HocusPocus (/api/v1/uploads/... or /api/v1/file/...?workspace=W), or "" to remove it.')
  }
  const space = workspace || 'default'
  const library = await fetchCharacterKitLibrary(space)
  const kit = findAnimationKit(library.kits, library.activeId, action.kitName)
  const saved = await saveCharacterModel3d(space, kit.id, library.revision, action.slot, action.model)
  notifyCharacterKitsChanged(space)
  const what = action.slot === 'bust' ? '3D bust' : '3D body'
  return {
    message: action.model ? `The ${what} of ${kit.name} was saved.` : `The ${what} of ${kit.name} was removed.`,
    metadata: saved as unknown as Record<string, unknown>,
    target: { kind: 'character_kit' as const, id: kit.id, title: kit.name },
  }
}

export function registerCharacterModel3dCapabilities(register: typeof defineCapability) {
  register<AgentSetCharacterModel3dAction>({
    name: 'set_character_model3d',
    title: 'Give a character its 3D bust or body',
    description: 'Give one saved character of the active workspace its own 3D model, or remove it with model "". slot bust is the head and shoulders (its likeness in 3D); slot body is the whole body standing in a T or A pose, the pose a rig needs. model is a .glb URL (/api/v1/uploads/... or /api/v1/file/...?workspace=W); the file stays where it is. Character Creator shows it in 3D in the character details. It is not the Video 3D model of the character.',
    useWhen: 'The user gives a 3D model of a saved character or asks to remove it ("este es el busto de Juanita", "pon este GLB como cuerpo de Pedro").',
    parameters: ['kit_name', 'slot', 'model'],
    inputSchema: {
      type: 'object', additionalProperties: false,
      properties: {
        type: { const: 'set_character_model3d' }, kit_name: { type: 'string', maxLength: 160 },
        slot: { enum: [...SLOTS] }, model: { type: 'string', maxLength: 1200 },
      },
      required: ['type', 'slot', 'model'],
    },
    risk: 'edit', confirmation: 'none', progress: 'Saving the 3D model',
    resolve(raw) {
      const slot = text(raw.slot, 10)
      if (!SLOTS.includes(slot as CharacterModel3dSlot) || typeof raw.model !== 'string') return null
      const model = text(raw.model, 1200)
      // Keep a bad URL visible through preparation. Returning null would silently drop the action.
      return { type: 'set_character_model3d', kitName: text(raw.kit_name, 160), slot: slot as CharacterModel3dSlot, model,
        ...(model && !glbUrl(model) ? { invalidModel: true } : {}) }
    },
    validate() { return [] },
    async prepare(action) {
      if (action.invalidModel) throw new Error('model must be a .glb URL of HocusPocus, or "" to remove it.')
      return action
    },
    async execute(action, context) { return context.adapters.characterKit.setModel3d(action, context.workspace) },
    correlate(_action, outcome) { return outcome.target },
    async track(_action, outcome) { return outcome },
    report: { targetKind: 'character_kit', successState: 'completed' },
    summarize(_action, outcome) { return outcome.message },
    presentation: { destination: 'character_kit', anchors: ['portrait'], replay: 'atomic' },
  })
}
