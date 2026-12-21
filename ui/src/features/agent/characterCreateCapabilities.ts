import i18n from '../../i18n'
import { isReferenceTags, referenceOptions, type ReferenceTags } from '../../lib/characterReferenceTags'
import { notifyCharacterKitsChanged } from '../characters/characterKitEvents'
import type { defineCapability } from './capabilityRegistry'
import { createCharacter, type CreateCharacterRequest } from '../../api/characterReferences'

/**
 * "Esta es Juanita, estas son sus fotos y su voz": make a person or character once.
 * One operation behind the Wizard, MCP `characters.create`, the Character Creator form and POST /api/v1/character-kits/create.
 * The Wizard passes photos and the recording as URLs (uploads or workspace files); files from the computer go through
 * the Character Creator form, which uploads them first.
 */
export interface AgentCreateCharacterAction {
  type: 'create_character'
  name: string
  personKind?: 'fictional' | 'real' | 'inspired'
  photos: string[]
  photoTags?: ReferenceTags[]
  /** One of `photos`: the picture automatic tasks take for this character. */
  favoritePicture?: string
  invalidReferences?: boolean
  voiceAudio?: string
  transcript?: string
  language?: string
  lookNotes?: string
  personality?: string
}

const KINDS = ['fictional', 'real', 'inspired'] as const
const text = (value: unknown, limit: number): string => typeof value === 'string' ? value.trim().slice(0, limit) : ''
const localUrl = (value: unknown): string => {
  if (typeof value !== 'string' || value.length > 1200) return ''
  const url = value.trim()
  return url.startsWith('/api/v1/uploads/') || url.startsWith('/api/v1/file/') ? url : ''
}

function checkReferences(action: AgentCreateCharacterAction) {
  if (action.invalidReferences || action.photos.length > 8 || action.photos.some(url => !localUrl(url))
    || (action.voiceAudio !== undefined && !localUrl(action.voiceAudio))
    || (!action.voiceAudio && (action.transcript || action.language))
    || (action.photoTags && (action.photoTags.length !== action.photos.length || !action.photoTags.every(isReferenceTags)))
    || (action.favoritePicture !== undefined && !action.photos.includes(action.favoritePicture))) {
    throw new Error(i18n.t('characters:referenceTags.invalid'))
  }
}

export async function executeCreateCharacter(action: AgentCreateCharacterAction, workspace?: string) {
  checkReferences(action)
  const body: CreateCharacterRequest = { workspace: workspace || 'default', name: action.name, photos: action.photos }
  if (action.photoTags) body.photoTags = action.photoTags
  if (action.favoritePicture) body.favoritePicture = action.favoritePicture
  if (action.personKind) body.personKind = action.personKind
  if (action.personality) body.personality = action.personality
  if (action.lookNotes) body.lookNotes = action.lookNotes
  if (action.voiceAudio) body.voice = { audio: action.voiceAudio, ...(action.transcript ? { transcript: action.transcript } : {}), ...(action.language ? { language: action.language } : {}) }
  const made = await createCharacter(body)
  if (made.created) notifyCharacterKitsChanged(body.workspace)
  const heard = made.voice?.transcribed && made.voice.transcript ? ` Whisper heard: «${made.voice.transcript}».` : ''
  const warnings = made.warnings.filter(warning => warning.code !== 'exists').map(warning => ` ${warning.message}`).join('')
  return {
    message: made.created ? `${made.character.name} was created.${heard}${warnings}` : `${made.character.name} already exists; nothing was changed.`,
    metadata: made as unknown as Record<string, unknown>,
    target: { kind: 'character_kit' as const, id: made.character.id, title: made.character.name },
  }
}

export function registerCharacterCreateCapabilities(register: typeof defineCapability) {
  register<AgentCreateCharacterAction>({
    name: 'create_character',
    title: 'Create a person or character from photos and voice',
    description: 'Make one person or character in the active workspace in one go: a name, whether it is a real person, inspired by one or fictional, up to 8 photo URLs and an optional voice recording URL (/api/v1/uploads/... or /api/v1/file/...?workspace=W). Optional photo_tags describe each photo in the same order, with {} for unknown labels. Optional favorite_photo is one of photos: the picture automatic tasks take for this character. Without a transcript the server transcribes the recording with Whisper. A name that already exists returns that character and changes nothing. An image the user attached as visual evidence lists its source URL in the evidence: put that URL in photos. A voice recording cannot be attached here; take its URL, or send the user to Character Creator › "A person or character from photos and voice" for files on the computer.',
    useWhen: 'The user says who someone is and gives their photos or voice ("esta es Juanita, usa estas fotos", "crea a mi abuelo con esta grabación") or asks to save a person to reuse later.',
    parameters: ['name', 'person_kind', 'photos', 'photo_tags', 'favorite_photo', 'voice_audio', 'transcript', 'language', 'look_notes'],
    inputSchema: {
      type: 'object', additionalProperties: false,
      properties: {
        type: { const: 'create_character' }, name: { type: 'string', maxLength: 240 },
        person_kind: { enum: [...KINDS] },
        photos: { type: 'array', maxItems: 8, items: { type: 'string', maxLength: 1200 } },
        photo_tags: { type: 'array', maxItems: 8, items: {
          type: 'object', additionalProperties: false,
          properties: Object.fromEntries(Object.entries(referenceOptions).map(([field, options]) => [field, { enum: [...options] }])),
        } },
        favorite_photo: { type: 'string', maxLength: 1200 },
        voice_audio: { type: 'string', maxLength: 1200 },
        transcript: { type: 'string', maxLength: 4000 },
        language: { type: 'string', maxLength: 40 },
        personality: { type: 'string', maxLength: 4000 },
        look_notes: { type: 'string', maxLength: 4000 },
      },
      required: ['type', 'name'],
    },
    risk: 'edit', confirmation: 'none', progress: 'Creating the character',
    resolve(raw) {
      const name = text(raw.name, 240)
      if (!name) return null
      const kind = text(raw.person_kind, 20)
      const photos = Array.isArray(raw.photos) ? raw.photos.map(localUrl) : []
      const voiceAudio = localUrl(raw.voice_audio)
      const favorite = localUrl(raw.favorite_photo)
      const photoTags = Array.isArray(raw.photo_tags) && raw.photo_tags.every(isReferenceTags) ? raw.photo_tags : undefined
      // Keep failures visible through preparation. Returning null would silently drop the action.
      const invalid = (raw.photos !== undefined && !Array.isArray(raw.photos))
        || (raw.voice_audio !== undefined && !voiceAudio)
        || (raw.favorite_photo !== undefined && !favorite)
        || (raw.photo_tags !== undefined && !photoTags)
        || (raw.person_kind !== undefined && !KINDS.some(value => value === kind))
        || ['language', 'transcript'].some(key => raw[key] !== undefined && typeof raw[key] !== 'string')
      const transcript = text(raw.transcript, 4000), language = text(raw.language, 40), lookNotes = text(raw.look_notes, 4000)
      return {
        type: 'create_character', name, photos,
        ...(invalid ? { invalidReferences: true } : {}), ...(photoTags ? { photoTags } : {}), ...(favorite ? { favoritePicture: favorite } : {}),
        ...(KINDS.includes(kind as typeof KINDS[number]) ? { personKind: kind as AgentCreateCharacterAction['personKind'] } : {}),
        ...(voiceAudio ? { voiceAudio } : {}), ...(transcript ? { transcript } : {}), ...(language ? { language } : {}),
        ...(text(raw.personality, 4000) ? { personality: text(raw.personality, 4000) } : {}),
        ...(lookNotes ? { lookNotes } : {}),
      }
    },
    validate(action) { return action.name ? [] : ['a name is required'] },
    async prepare(action) { checkReferences(action); return action },
    async execute(action, context) { return context.adapters.characterKit.createCharacter(action, context.workspace) },
    correlate(_action, outcome) { return outcome.target },
    async track(_action, outcome) { return outcome },
    report: { targetKind: 'character_kit', successState: 'completed' },
    summarize(_action, outcome) { return outcome.message },
    presentation: { destination: 'character_kit', anchors: ['portrait'], replay: 'atomic' },
  })
}
