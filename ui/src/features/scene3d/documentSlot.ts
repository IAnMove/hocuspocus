import { parseAppearance } from './cinematicSettings'
import { parseImageLook } from './imageLook'
import { parseClipPlayback, parseMotion } from './performance.ts'
import { parseSlotRhythm } from './rhythm'
import { parseSpeech } from './speech/track'
import { parseCharacterKitRef, parseCharacterVoice, parseCharacterVoicesByLanguage } from '../../lib/characterVoice'
import { parseMediaScreen } from './mediaScreen.ts'
import { parseScene3DLoop } from './backdrop.ts'
import { durableScene3DSourceUrl, parseScene3DSourceRef } from './slotSource.ts'
import { ATMOS_SET_IDS, isAtmosId } from './atmos/registryIds.ts'
import { parseClipCues } from './clipCues.ts'
import { parseHold } from './handHold.ts'
import { parseSplatFloor } from './splatItem.ts'
import type { Scene3DDressing, Scene3DSlot } from './types.ts'
import { parseFaceDecal } from './faceDecal'
import { isMotionLab } from './motionlab/types'

const DRESSINGS = new Set<Scene3DDressing>(['none', 'street', 'space', 'treadmill', 'cafe', 'drive-city', 'drive-coast', 'drive-tunnel', 'citadel', 'workshop', 'chase-street', 'retro-lab', 'observatory', 'broadcast-plaza', 'open-sea', 'lunar', 'rooftop', 'hangar', 'desert', 'train', 'space-lane', 'jungle', 'snow', 'casino', 'pixel-lake', 'pixel-peaks', 'pixel-gallery', 'pixel-city', 'pixel-desert', 'pixel-coast', 'pixel-forest', 'pixel-viaduct', 'pixel-volcano', 'pixel-drivein', 'pixel-garden', 'pixel-reef', 'pixel-valley', 'pixel-fair', 'pixel-village', 'pixel-falls', 'pixel-orbit', 'pixel-tulips', 'pixel-alley', 'pixel-castle', 'pixel-beach', 'pixel-lanterns', 'pixel-window', 'pixel-express', 'pixel-daycycle', 'pixel-eclipse', 'pixel-seasons', 'pixel-cathedral', 'pixel-koi', 'pixel-caravan', 'pixel-synthwave', 'pixel-monsoon', 'pixel-marsh', 'pixel-launch', 'pixel-grotto', 'pixel-starry', 'pixel-dawnmist', 'pixel-motel', 'pixel-tidal', 'pixel-mirage', 'pixel-meadow', 'pixel-fjord', 'pixel-clockwork', 'pixel-orrery', 'pixel-rainbow', 'pixel-risingcity', 'pixel-abyss', 'pixel-blizzard', 'pixel-lantern', 'pixel-empire', 'pixel-startrails', 'pixel-wheat', 'pixel-pool', 'pixel-piazza', ...ATMOS_SET_IDS])

export function parseDressing(value?: string): Scene3DDressing | undefined {
  if (value && (DRESSINGS.has(value as Scene3DDressing) || isAtmosId(value) || isMotionLab(value))) return value as Scene3DDressing
  return undefined
}

function textureRepeat(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(16, Math.max(1, value)) : undefined
}

function drift(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value !== 0 ? Math.min(10, Math.max(-10, value)) : undefined
}

function parseSlotMedia(media: Scene3DSlot['media']): Scene3DSlot['media'] {
  return media === 'image' || media === 'screen' || media === 'splat' ? media : 'model3d'
}

function parseSurface(surface: Scene3DSlot['surface']) {
  return surface === 'environment' || surface === 'floor' || surface === 'wall' || surface === 'cutout' ? surface : undefined
}

function parsePerformance(performance: Scene3DSlot['performance']) {
  return performance === 'typing' || performance === 'idle' ? performance : undefined
}

function validCharacterIdentity(value: NonNullable<Scene3DSlot['character']>) {
  return value && typeof value.id === 'string' && !!value.id && value.id.length <= 160
    && typeof value.name === 'string' && value.name.length <= 300
}
function normalizeCharacter(character: Scene3DSlot['character']) {
  if (character === undefined) return undefined
  if (!validCharacterIdentity(character)) throw new Error('Invalid character identity.')
  if (character.libraryRevision !== undefined && (!Number.isInteger(character.libraryRevision) || character.libraryRevision < 0)) throw new Error('Invalid character revision.')
  return { id: character.id, name: character.name,
    ...(character.kitRef !== undefined ? { kitRef: parseCharacterKitRef(character.kitRef) } : {}),
    ...(character.voice !== undefined ? { voice: parseCharacterVoice(character.voice) } : {}),
    ...(character.voicesByLanguage !== undefined ? { voicesByLanguage: parseCharacterVoicesByLanguage(character.voicesByLanguage) } : {}),
    ...(character.libraryRevision !== undefined ? { libraryRevision: character.libraryRevision } : {}) }
}
export function normalizeScene3DSlot(slot: Scene3DSlot): Scene3DSlot {
  const sourceUrl = durableScene3DSourceUrl(typeof slot.sourceUrl === 'string' ? slot.sourceUrl : '')
  const sourceRef = parseScene3DSourceRef(slot.sourceRef)
  const next: Scene3DSlot = {
    ...slot, sourceUrl, sourceRef: sourceUrl && sourceRef ? sourceRef : undefined,
    character: normalizeCharacter(slot.character),
    speech: parseSlotMedia(slot.media) === 'model3d' ? parseSpeech(slot.speech) : undefined,
    media: parseSlotMedia(slot.media), screen: parseMediaScreen(slot.screen),
    loop: parseScene3DLoop(slot.loop), clipPlayback: parseClipPlayback(slot.clipPlayback), motion: parseMotion(slot.motion),
    appearance: parseAppearance(slot.appearance),
    imageLook: slot.media === 'image' && slot.surface === 'cutout' ? parseImageLook(slot.imageLook) : undefined,
    surface: parseSurface(slot.surface),
    grounded: slot.grounded === true, textureRepeat: textureRepeat(slot.textureRepeat), drift: drift(slot.drift),
    ...tiltField(slot.rotationX, 'rotationX'), ...tiltField(slot.rotationZ, 'rotationZ'),
    inPlace: slot.inPlace === true ? true : undefined,
    performance: parsePerformance(slot.performance),
    ...(typeof slot.gaze === 'string' && slot.gaze && slot.gaze.length <= 120 ? { gaze: slot.gaze } : { gaze: undefined }),
    rhythm: parseSlotRhythm(slot.rhythm),
  }
  const clips = next.media === 'model3d' ? parseClipCues(slot.clips) : undefined
  if (clips) next.clips = clips
  else delete next.clips
  if (next.collide !== false) delete next.collide
  const hold = holdable(next) ? parseHold(slot.hold, slot.id) : undefined
  if (hold) next.hold = hold
  else delete next.hold
  if (next.media === 'splat') next.splat = parseSplatFloor(slot.splat)
  else delete next.splat
  const faceDecal = parseFaceDecal(slot.faceDecal)
  if (faceDecal && next.media === 'model3d') next.faceDecal = faceDecal
  else delete next.faceDecal
  if (typeof next.rotationX !== 'number' || !Number.isFinite(next.rotationX)) delete next.rotationX
  if (typeof next.rotationZ !== 'number' || !Number.isFinite(next.rotationZ)) delete next.rotationZ
  return next
}

function tiltField(value: number | undefined, key: 'rotationX' | 'rotationZ'): Pick<Scene3DSlot, 'rotationX' | 'rotationZ'> {
  if (typeof value !== 'number' || !Number.isFinite(value)) return {}
  return { [key]: value }
}

function holdable(slot: Scene3DSlot) {
  if (slot.media !== 'model3d' && slot.media !== 'image') return false
  if (slot.loop?.cylinder || slot.surface === 'floor' || slot.surface === 'wall' || slot.surface === 'environment') return false
  return true
}
