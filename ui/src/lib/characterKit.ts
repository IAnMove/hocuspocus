import type { ReferenceTags } from './characterReferenceTags'
import type { SceneFaceBindingState, SceneLayer } from '../types'
import type { SceneRecipeInventoryItem } from './sceneRecipe'
import { usableCharacterAsset, type CharacterKitReviewPolicy } from './characterKitReview'
import { assertFacePatchPose, facePatchSceneTransform, isFacePatchCompatible, type FacePatchMetadata } from './characterFacePatch'
import { CHARACTER_MOUTH_STATES, mouthStateForSound, type CharacterMouthState } from './characterMouthStates'
import { characterRestPoseSource } from './characterRestPose'
import { characterKitFavorite } from './characterFavorite'
import { characterVoiceFor, isDesignVoice, isReferenceVoice, speechEngineName } from './characterVoice'
import type { KitAnimation } from './characterAnimations'
export type { CharacterMouthState } from './characterMouthStates'
export type CharacterKitStyle = 'cutout' | 'children-illustration' | 'anime-2d'
export type CharacterKitReviewState = 'pending' | 'approved' | 'rejected'
export type CharacterKitAlphaStatus = 'unknown' | 'transparent' | 'opaque'

export interface CharacterKitAsset {
  id: string
  name: string
  source: string
  kind: 'image' | 'overlay'
  alphaStatus: CharacterKitAlphaStatus
  reviewState: CharacterKitReviewState
  prompt?: string
  model?: string
  workspace?: string
  /** Intrinsic raster dimensions, resolved when mounting the pose. */
  width?: number
  height?: number
  referenceTags?: ReferenceTags
  facePatch?: FacePatchMetadata
}

export interface CharacterFaceAnchor {
  offsetX: number
  offsetY: number
  scale: number
  rotation: number
}

export interface CharacterKit {
  /** Additive to the existing 2D kit; scene utterances never live in the character. */
  speech3d?: {
    model: import('../features/scene3d/types').Scene3DSourceRef
    digest: string
    settings?: import('../features/scene3d/speech/profiles').FaceSettings
  }
  voice?: import('./characterVoice').CharacterVoice
  /** Dedicated voices per spoken language; `voice` covers the rest. */
  voicesByLanguage?: import('./characterVoice').CharacterVoicesByLanguage
  version: 1
  id: string
  /** Per-kit save counter. An episode pin names one. A kit saved before pinning has none. */
  revision?: number
  name: string
  style: CharacterKitStyle
  identityReference?: CharacterKitAsset
  base?: CharacterKitAsset
  restPose?: { asset: CharacterKitAsset; fingerprint: string }
  poses: Record<string, CharacterKitAsset>
  mouth: Partial<Record<CharacterMouthState, CharacterKitAsset>>
  mouthMapping?: import('./characterMouthStates').CharacterMouthMapping
  mouthPrompts?: Partial<Record<CharacterMouthState, string>>
  mouthGenerationMode?: 'description' | 'reference'
  /** Lips Creator drafts keep replacements separate from the approved drawings. */
  mouthCandidates?: Partial<Record<CharacterMouthState, CharacterKitAsset>>
  eyes: Partial<Record<'open' | 'blink', CharacterKitAsset>>
  anchors: Record<string, {
    /** Legacy/default mouth placement used when a state-specific anchor is absent. */
    mouth: CharacterFaceAnchor
    /** Optional per-mouth-state placement for generated facial variants. */
    mouthStates?: Partial<Record<CharacterMouthState, CharacterFaceAnchor>>
    eyes?: CharacterFaceAnchor
    /** false: the eyes are hidden in this pose (sunglasses), so it never blinks. */
    blink?: boolean
    /** This pose's own closed eyes (flat rig); without it the kit blink is scaled onto the pose. */
    blinkSource?: string
    /** How the last flat rig placed the eyes and the mouth: white-eye search, anime landmarks, or a user hint. */
    eyesSource?: 'whites' | 'landmarks' | 'hint'
    mouthSource?: 'whites' | 'landmarks' | 'hint'
    /** Brow boxes from the anime landmarks, in pose pixels. The editor does not draw them. */
    brows?: [[number, number, number, number], [number, number, number, number]]
    /** This pose's own mouth drawings (flat-rig warp mouths, cut from its drawing), placed at `mouth`; they share
     * the review of the kit's mouth for the same state. See characterKitMouthSource. */
    mouthSources?: Partial<Record<CharacterMouthState, string>>
    /** See-through class PNGs for this pose (eyewhite, mouth, …), saved with the rig. */
    layers?: Record<string, string>
  }>
  provenance: Array<Record<string, unknown>>
  /** Small animations (walk, wave, anime expressions): a sprite sheet of poses of this character, by animation id. */
  animations?: Record<string, KitAnimation>
  /** Style + traits the user picked; Face Rig fills overlay prompts from this. */
  lookNotes?: string
  personality?: string
  /** Local uploads, primary first. Never rendered as poses. */
  portraitPhotos?: string[]
  identityId?: string
  portraitTags?: Record<string, ReferenceTags>
  /** Who the character is: invented, a real person, or inspired by a real person. */
  personKind?: 'fictional' | 'real' | 'inspired'
  /** The picture automatic tasks take for this character: one of its pictures, as the character index names it. */
  favoritePicture?: string
  /** The character's own 3D models (GLB URLs as the character index names them): a bust and a full body in a T or A pose. */
  models3d?: { bust?: string; body?: string }
  files?: { url: string; kind: string; name: string; note?: string; addedAt?: string }[]
  createdAt?: string
  updatedAt?: string
}

/** Pose-local mouth placement: percent of the character, not of the 16:9 frame. */
export const DEFAULT_CHARACTER_MOUTH_ANCHOR: CharacterFaceAnchor = { offsetX: 0, offsetY: -18, scale: .05, rotation: 0 }
/** Pose-local blink placement. Smaller than a mouth pack that covers the whole head. */
export const DEFAULT_CHARACTER_BLINK_ANCHOR: CharacterFaceAnchor = { offsetX: 0, offsetY: -28, scale: .12, rotation: 0 }

export interface CharacterKitLibrary {
  version: 1
  revision: number
  activeId: string
  kits: Record<string, CharacterKit>
}

export const emptyCharacterKitLibrary = (): CharacterKitLibrary => ({ version: 1, revision: 0, activeId: '', kits: {} })

/** Story/Series cast lists every kit. Video 3D talkers may require a saved GLB. */
export function listCharacterKitsFrom(
  kits: CharacterKit[],
  options: { requireSpeech3d?: boolean } = {},
): CharacterKit[] {
  const listed = options.requireSpeech3d ? kits.filter(kit => Boolean(kit.speech3d)) : [...kits]
  return listed.sort((left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id))
}

export function listCharacterKits(
  library: CharacterKitLibrary,
  options: { requireSpeech3d?: boolean } = {},
): CharacterKit[] {
  return listCharacterKitsFrom(Object.values(library.kits), options)
}

/**
 * Canonical still for MiniMax / Story identity: the owner's favorite picture, else the identity photo, else the base
 * pose. When the favorite is the base drawing, its composed resting face is the still, as before.
 */
export function characterKitStillSource(kit: CharacterKit): string | undefined {
  const favorite = characterKitFavorite(kit)
  if (favorite && !favorite.isBase) return favorite.source
  const rest = characterRestPoseSource(kit)
  if (rest) return rest
  const asset = kit.identityReference ?? kit.base
  return asset?.source || undefined
}

/** TTS lives on the kit. Series provider/voiceId are fallbacks when nothing is linked. */
export function resolvedCharacterTts(
  kit?: CharacterKit,
  fallback?: { provider?: string; voiceId?: string },
  language?: string,
): { source: 'kit' | 'profile' | 'none'; voiceId?: string; voiceName?: string; provider?: string; instructions?: string; engine?: string } {
  const voice = characterVoiceFor(kit, language)
  if (voice) {
    return {
      source: 'kit',
      engine: speechEngineName(voice.model),
      voiceId: voice.voiceId,
      ...(isReferenceVoice(voice) || isDesignVoice(voice) ? { voiceName: voice.name } : {}),
      provider: voice.provider,
      instructions: voice.instructions,
    }
  }
  if (fallback?.voiceId) {
    return { source: 'profile', voiceId: fallback.voiceId, provider: fallback.provider }
  }
  return { source: 'none' }
}

const cleanId = (value: string) => value.trim().toLocaleLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120)

// getRandomValues is also available on plain-HTTP LAN sessions; randomUUID is not.
function randomIdSuffix(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(8))
  return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('')
}

function wipedAssetId(parentId: string): string {
  return `${parentId.slice(0, 70)}-wiped-${randomIdSuffix()}${randomIdSuffix()}`
}

/** Prefer a stable slug from the display name. Never reuse a taken library id. */
export function nextCharacterKitId(name: string, takenIds: Iterable<string> = []): string {
  const base = cleanId(name) || `character-${Date.now().toString(36)}`
  const used = new Set([...takenIds].filter(Boolean))
  if (!used.has(base)) return base
  let candidate = `${base.slice(0, 100)}-${randomIdSuffix()}`
  while (used.has(candidate)) candidate = `${base.slice(0, 100)}-${randomIdSuffix()}`
  return candidate
}

function retargetKitIdentity(kit: CharacterKit, nextId: string): CharacterKit {
  if (kit.id === nextId) return kit
  const rewrite = (asset?: CharacterKitAsset) => {
    if (!asset) return asset
    return { ...asset, id: asset.id.startsWith(`${kit.id}-`) ? `${nextId}${asset.id.slice(kit.id.length)}` : asset.id }
  }
  return {
    ...kit,
    id: nextId,
    identityReference: rewrite(kit.identityReference),
    base: rewrite(kit.base),
    poses: Object.fromEntries(Object.entries(kit.poses).map(([key, asset]) => [key, rewrite(asset)!])),
    mouth: Object.fromEntries(Object.entries(kit.mouth).map(([key, asset]) => [key, rewrite(asset)!])),
    eyes: Object.fromEntries(Object.entries(kit.eyes).map(([key, asset]) => [key, rewrite(asset)!])),
    updatedAt: new Date().toISOString(),
  }
}

/**
 * A brand-new Scene Animator / Face Rig draft that collided on the name slug
 * must not PATCH over an existing actor. Editing the opened kit keeps its id.
 */
export function claimUnusedCharacterKitId(kit: CharacterKit, library: CharacterKitLibrary): CharacterKit {
  const existing = library.kits[kit.id]
  if (!existing) return kit
  const method = typeof kit.provenance[0]?.method === 'string' ? kit.provenance[0].method : ''
  const freshDraft = method === 'scene-layer-assignment' || method === 'character-creator-handoff'
  if (!freshDraft) return kit
  if (existing.base?.source && existing.base.source === kit.base?.source) return kit
  if (existing.identityReference?.source && existing.identityReference.source === kit.identityReference?.source) return kit
  return retargetKitIdentity(kit, nextCharacterKitId(kit.name, Object.keys(library.kits)))
}

export function createCharacterKit(
  name: string,
  style: CharacterKitStyle = 'cutout',
  takenIds: Iterable<string> = [],
): CharacterKit {
  const now = new Date().toISOString()
  const id = nextCharacterKitId(name, takenIds)
  return { version: 1, id, name: name.trim() || 'Untitled character', style, poses: {}, mouth: {}, eyes: {}, anchors: {}, provenance: [], createdAt: now, updatedAt: now }
}

/** Attach a generated full-body pose as pending review. Does not approve it. */
export function registerGeneratedKitPose(
  kit: CharacterKit,
  poseId: string,
  asset: CharacterKitAsset,
): CharacterKit {
  const normalizedPoseId = poseId.trim() || 'base'
  if (!asset.source || asset.source.startsWith('blob:')) throw new Error('Generated poses need a persistent source.')
  const nextAsset: CharacterKitAsset = { ...asset, kind: 'image', reviewState: 'pending' }
  return {
    ...kit,
    base: normalizedPoseId === 'base' ? nextAsset : kit.base,
    poses: normalizedPoseId === 'base' ? kit.poses : { ...kit.poses, [normalizedPoseId]: nextAsset },
    provenance: [...kit.provenance, { method: 'character-kit-pose-generate', poseId: normalizedPoseId, source: nextAsset.source }],
    updatedAt: new Date().toISOString(),
  }
}

/** A changed image is a new pending asset. Never inherit visual approval from its parent. */
export function registerWipedKitPose(
  kit: CharacterKit,
  poseId: string,
  asset: CharacterKitAsset,
): CharacterKit {
  const normalizedPoseId = poseId.trim() || 'base'
  if (!asset.source || asset.source.startsWith('blob:')) throw new Error('Wiped poses need a persistent source.')
  const current = normalizedPoseId === 'base' ? kit.base : kit.poses[normalizedPoseId]
  if (!current) throw new Error(`Character Kit “${kit.name}” has no ${normalizedPoseId} pose to wipe.`)
  if (asset.source === current.source) throw new Error('Save the changed pose as a new image before replacing it.')
  const nextAsset: CharacterKitAsset = {
    ...current,
    ...asset,
    kind: 'image',
    id: asset.id === current.id ? wipedAssetId(current.id) : asset.id,
    reviewState: 'pending',
  }
  return {
    ...kit,
    base: normalizedPoseId === 'base' ? nextAsset : kit.base,
    poses: normalizedPoseId === 'base' ? kit.poses : { ...kit.poses, [normalizedPoseId]: nextAsset },
    provenance: [...kit.provenance, {
      method: 'character-kit-mouth-wipe',
      poseId: normalizedPoseId,
      original: current.source,
      source: nextAsset.source,
    }],
    updatedAt: new Date().toISOString(),
  }
}

export function characterKitAssetFromLayer(
  layer: SceneLayer,
  workspace: string,
  options: { alphaStatus?: CharacterKitAlphaStatus; reviewState?: CharacterKitReviewState; prompt?: string; model?: string } = {},
): CharacterKitAsset {
  if (layer.type !== 'image' && layer.type !== 'overlay') throw new Error('Character Kit assets must be image or overlay layers.')
  if (!layer.source || layer.source.startsWith('blob:')) throw new Error('Save or upload this layer before adding it to a Character Kit.')
  return {
    id: cleanId(layer.id) || `asset-${Date.now().toString(36)}`,
    name: layer.name,
    source: layer.source,
    kind: layer.type,
    alphaStatus: options.alphaStatus ?? (layer.type === 'overlay' ? 'unknown' : 'opaque'),
    reviewState: options.reviewState ?? 'pending',
    workspace,
    ...(options.prompt ? { prompt: options.prompt } : {}),
    ...(options.model ? { model: options.model } : {}),
  }
}

export function captureCharacterKitFaceAnchor(kit: CharacterKit, poseId: string, pose: SceneLayer,
  face: SceneLayer, viewport: { width: number; height: number }): CharacterFaceAnchor {
  const asset = poseId === 'base' ? kit.base : kit.poses[poseId]
  const dimensions = asset?.width && asset.height ? { width: asset.width, height: asset.height } : undefined
  return captureCharacterFaceAnchor(pose, face, dimensions, viewport)
}

export function captureCharacterFaceAnchor(pose: SceneLayer, face: SceneLayer,
  source?: { width: number; height: number }, viewport?: { width: number; height: number }): CharacterFaceAnchor {
  if (source && viewport) {
    const fit = Math.min(viewport.width / source.width, viewport.height / source.height) * Math.max(.001, pose.transform.scale)
    const edge = Math.max(source.width, source.height) * fit
    const dx = (face.transform.x - pose.transform.x) * viewport.width / 100
    const dy = (face.transform.y - pose.transform.y) * viewport.height / 100
    const angle = (pose.transform.rotation ?? 0) * Math.PI / 180
    return { offsetX: (dx * Math.cos(angle) + dy * Math.sin(angle)) * 100 / edge,
      offsetY: (-dx * Math.sin(angle) + dy * Math.cos(angle)) * 100 / edge,
      scale: face.transform.scale * Math.min(viewport.width, viewport.height) / edge,
      rotation: (face.transform.rotation ?? 0) - (pose.transform.rotation ?? 0) }
  }
  const poseScale = Math.max(.001, pose.transform.scale)
  return {
    offsetX: (face.transform.x - pose.transform.x) / poseScale,
    offsetY: (face.transform.y - pose.transform.y) / poseScale,
    scale: face.transform.scale / poseScale,
    rotation: (face.transform.rotation ?? 0) - (pose.transform.rotation ?? 0),
  }
}

/** Map a pose-local Face Rig anchor onto a character at any scene scale. */
export function appliedCharacterFaceTransform(
  pose: SceneLayer['transform'],
  anchor: CharacterFaceAnchor,
): SceneLayer['transform'] {
  const poseScale = Math.max(.001, pose.scale)
  return {
    x: pose.x + anchor.offsetX * poseScale,
    y: pose.y + anchor.offsetY * poseScale,
    scale: poseScale * Math.max(.001, anchor.scale),
    opacity: 1,
    rotation: (pose.rotation ?? 0) + (anchor.rotation ?? 0),
  }
}

/** Character Creator anchors use a square around the source, not scene percentages. */
export function fittedCharacterFaceTransform(pose: SceneLayer['transform'], anchor: CharacterFaceAnchor,
  source: { width: number; height: number }, viewport: { width: number; height: number }): SceneLayer['transform'] {
  const fit = Math.min(viewport.width / source.width, viewport.height / source.height) * pose.scale
  const edge = Math.max(source.width, source.height) * fit
  const angle = (pose.rotation ?? 0) * Math.PI / 180
  const dx = anchor.offsetX * edge / 100, dy = anchor.offsetY * edge / 100
  return { x: pose.x + (dx * Math.cos(angle) - dy * Math.sin(angle)) * 100 / viewport.width,
    y: pose.y + (dx * Math.sin(angle) + dy * Math.cos(angle)) * 100 / viewport.height,
    scale: anchor.scale * edge / Math.min(viewport.width, viewport.height), opacity: 1,
    rotation: (pose.rotation ?? 0) + anchor.rotation }
}

const stateForBinding = (state: CharacterMouthState): SceneFaceBindingState => state

/** The drawing a pose shows for a mouth state. Flat-rig warp mouths are cut from each pose's own drawing
 * (`anchors[pose].mouthSources`) and the kit's mouth holds the base pose's: while it does, each pose shows its own
 * and a pose without any shows none, never another pose's face. A drawing put on the kit later (a pack, a generated
 * mouth) is shared by every pose again. */
export function characterKitMouthSource(kit: CharacterKit, poseId: string, state: CharacterMouthState): string | undefined {
  const asset = kit.mouth[state]
  if (!asset) return undefined
  if (kit.anchors.base?.mouthSources?.[state] !== asset.source || poseId === 'base') return asset.source
  return kit.anchors[poseId]?.mouthSources?.[state]
}

/** Whether a pose talks with its own drawing (flat-rig warp mouths). */
export function characterKitPoseHasOwnMouths(kit: CharacterKit, poseId: string): boolean {
  return Boolean(kit.anchors[poseId]?.mouthSources && Object.keys(kit.anchors[poseId]!.mouthSources!).length)
}

/** Layer id. An instance key is added only when the same kit is mounted more than once in one shot. */
export function characterKitLayerId(kitId: string, part: string, instanceKey?: number | string): string {
  return instanceKey === undefined ? `kit-${kitId}-${part}` : `kit-${kitId}-${instanceKey}-${part}`
}

export function mountCharacterKitLayers(
  kit: CharacterKit,
  poseId = 'base',
  transform: SceneLayer['transform'] = { x: 50, y: 55, scale: .72, opacity: 1, rotation: 0 },
  duration = 10,
  viewport = { width: 1280, height: 720 },
  reviewPolicy: CharacterKitReviewPolicy = 'approved',
  instanceKey?: number | string,
): SceneLayer[] {
  const poseAsset = poseId === 'base' ? kit.base : kit.poses[poseId]
  if (!poseAsset) throw new Error(`Character Kit “${kit.name}” has no ${poseId} pose.`)
  if (!usableCharacterAsset(poseAsset, reviewPolicy)) throw new Error(`Review and approve ${poseAsset.name} before mounting it.`)
  const layerId = (part: string) => characterKitLayerId(kit.id, part, instanceKey)
  const poseLayerId = layerId(`pose-${cleanId(poseId) || 'base'}`)
  const animation = { start: { ...transform }, end: { ...transform }, duration, curve: 'hold' as const }
  const pose: SceneLayer = {
    id: poseLayerId, name: `${kit.name} · ${poseId}`, type: 'image', source: poseAsset.source,
    visible: true, locked: false, z: 20, fill: false, parallax: 1, transform: { ...transform }, animation,
  }
  const anchors = kit.anchors[poseId] ?? kit.anchors.base
  const mouthAnchor = anchors?.mouth ?? DEFAULT_CHARACTER_MOUTH_ANCHOR
  const faceTransform = (anchor: CharacterFaceAnchor) => poseAsset.width && poseAsset.height
    ? fittedCharacterFaceTransform(transform, anchor, { width: poseAsset.width, height: poseAsset.height }, viewport)
    : appliedCharacterFaceTransform(transform, anchor)
  const layers: SceneLayer[] = [pose]
  const restState = mouthStateForSound('rest', kit.mouthMapping)
  let z = 21
  for (const state of CHARACTER_MOUTH_STATES) {
    const asset = kit.mouth[state]
    const source = characterKitMouthSource(kit, poseId, state)
    if (!asset || !source || !usableCharacterAsset(asset, reviewPolicy)) continue
    assertFacePatchPose(asset, poseId, poseAsset.source)
    const anchor = anchors?.mouthStates?.[state] ?? mouthAnchor
    const placed = asset.facePatch ? facePatchSceneTransform(transform, anchor, asset.facePatch, viewport) : faceTransform(anchor)
    const mouthTransform = { ...placed, opacity: state === restState ? 1 : 0 }
    layers.push({
      id: layerId(`mouth-${state}`), name: `${kit.name} Mouth ${state}`, type: 'overlay', source,
      visible: true, locked: false, z: z++, fill: false, parallax: 1, transform: mouthTransform,
      animation: { start: { ...mouthTransform }, end: { ...mouthTransform }, duration, curve: 'hold' },
      faceBinding: { poseLayerId, role: 'mouth', state: stateForBinding(state), ...(kit.mouthMapping ? { mouthMapping: { ...kit.mouthMapping } } : {}) },
      relationship: { type: 'parent', targetLayerId: poseLayerId },
    })
  }
  const openEyes = kit.eyes.open
  if (openEyes?.reviewState === 'approved') {
    const openTransform = { ...faceTransform(anchors?.eyes ?? DEFAULT_CHARACTER_BLINK_ANCHOR), opacity: 1 }
    layers.push({
      id: layerId('eyes-open'), name: `${kit.name} Eyes open`, type: 'overlay', source: openEyes.source,
      visible: true, locked: false, z: z++, fill: false, parallax: 1, transform: openTransform,
      animation: { start: { ...openTransform, opacity: 1 }, end: { ...openTransform, opacity: 1 }, duration, curve: 'hold' },
      faceBinding: { poseLayerId, role: 'eyes', state: 'open' },
      relationship: { type: 'parent', targetLayerId: poseLayerId },
    })
  }
  const blink = kit.eyes.blink
  if (blink?.reviewState === 'approved' && anchors?.blink !== false) {
    const eyeTransform = { ...faceTransform(anchors?.eyes ?? DEFAULT_CHARACTER_BLINK_ANCHOR), opacity: 0 }
    layers.push({
      id: layerId('eyes-blink'), name: `${kit.name} Eyes blink`, type: 'overlay', source: anchors?.blinkSource ?? blink.source,
      visible: true, locked: false, z: z++, fill: false, parallax: 1, transform: eyeTransform,
      animation: { start: { ...eyeTransform, opacity: 0 }, end: { ...eyeTransform, opacity: 0 }, duration, curve: 'hold' },
      faceBinding: { poseLayerId, role: 'blink', state: 'blink' },
      relationship: { type: 'parent', targetLayerId: poseLayerId },
    })
  }
  return layers
}

/** Push current Face Rig anchors onto a pose that is already in the scene. */
export function syncMountedCharacterKitLayers(
  layers: SceneLayer[],
  kit: CharacterKit,
  poseId = 'base',
  viewport = { width: 1280, height: 720 },
  instanceKey?: number | string,
): SceneLayer[] {
  const poseLayerId = characterKitLayerId(kit.id, `pose-${cleanId(poseId) || 'base'}`, instanceKey)
  const pose = layers.find(layer => layer.id === poseLayerId)
  if (!pose) return layers
  const sourcePose = poseId === 'base' ? kit.base : kit.poses[poseId]
  // A pending/replaced pose must not silently alter an already-authored scene,
  // or throw from React's automatic library-sync effect. Explicit mounting still rejects it.
  if (!sourcePose || sourcePose.reviewState !== 'approved') return layers
  if (Object.values(kit.mouth).some(asset => asset?.reviewState === 'approved'
    && !isFacePatchCompatible(asset, poseId, sourcePose.source))) return layers
  const mounted = mountCharacterKitLayers(kit, poseId, pose.transform, pose.animation?.duration ?? 10, viewport, 'approved', instanceKey)
  const byId = new Map(mounted.map(layer => [layer.id, layer]))
  const next = layers.map(layer => {
    const replacement = byId.get(layer.id)
    if (!replacement) return layer
    const keyframes = layer.animation?.keyframes
    if (keyframes?.length) {
      return {
        ...layer,
        source: replacement.source,
        transform: { ...replacement.transform, opacity: layer.transform.opacity },
        animation: {
          ...layer.animation,
          start: { ...replacement.animation.start, opacity: layer.animation.start.opacity ?? 1 },
          end: { ...replacement.animation.end, opacity: layer.animation.end.opacity ?? 1 },
          keyframes: keyframes.map(frame => ({
            ...frame,
            x: replacement.transform.x,
            y: replacement.transform.y,
            scale: replacement.transform.scale,
            rotation: replacement.transform.rotation ?? frame.rotation ?? 0,
          })),
        },
      }
    }
    return { ...replacement, z: layer.z }
  })
  const extras = mounted.filter(layer => !layers.some(existing => existing.id === layer.id))
  if (!extras.length) return next
  const top = Math.max(...next.map(layer => layer.z), 20)
  return [...next, ...extras.map((layer, index) => ({ ...layer, z: top + index + 1 }))]
}

export function parseCharacterKitPoseLayerId(layerId: string, knownKitIds?: readonly string[]): { kitId: string, poseId: string, instanceKey?: number } | null {
  const match = layerId.match(/^kit-(.+)-pose-(.+)$/)
  if (!match) return null
  const head = match[1]
  const poseId = match[2]
  const known = knownKitIds ? new Set(knownKitIds) : null
  if (!known || known.has(head)) return { kitId: head, poseId }
  const numbered = head.match(/^(.*)-(\d+)$/)
  if (numbered && known.has(numbered[1]) && !known.has(head)) {
    return { kitId: numbered[1], poseId, instanceKey: Number(numbered[2]) }
  }
  return { kitId: head, poseId }
}

/** Re-apply the live Character Kit library onto any kit puppets already in a scene. */
export function syncSceneCharacterKits(layers: SceneLayer[], library: CharacterKitLibrary, viewport = { width: 1280, height: 720 }): SceneLayer[] {
  const known = Object.keys(library.kits)
  const poseLayerIds = new Set<string>()
  for (const layer of layers) {
    if (parseCharacterKitPoseLayerId(layer.id, known)) poseLayerIds.add(layer.id)
    const bound = layer.faceBinding?.poseLayerId
    if (bound && parseCharacterKitPoseLayerId(bound, known)) poseLayerIds.add(bound)
  }
  let next = layers
  for (const poseLayerId of poseLayerIds) {
    const parsed = parseCharacterKitPoseLayerId(poseLayerId, known)
    const kit = parsed ? library.kits[parsed.kitId] : undefined
    if (!parsed || !kit) continue
    next = syncMountedCharacterKitLayers(next, kit, parsed.poseId, viewport, parsed.instanceKey)
  }
  return next
}

export function characterKitInventory(library: CharacterKitLibrary): Array<Record<string, unknown>> {
  return Object.values(library.kits).map(kit => ({
    id: kit.id,
    name: kit.name,
    style: kit.style,
    poses: [kit.base?.reviewState === 'approved' ? 'base' : '', ...Object.entries(kit.poses).filter(([, asset]) => asset.reviewState === 'approved').map(([id]) => id)].filter(Boolean),
    mouth: Object.entries(kit.mouth).filter(([, asset]) => asset?.reviewState === 'approved').map(([state]) => state),
    eyes: Object.entries(kit.eyes).filter(([, asset]) => asset?.reviewState === 'approved').map(([state]) => state),
  }))
}

/** Flatten only reviewed kit pieces into the existing bounded recipe inventory.
 * The active kit is ordered first so its complete face set survives the global
 * inventory cap even in a large workspace. */
export function characterKitRecipeInventory(library: CharacterKitLibrary): SceneRecipeInventoryItem[] {
  const ordered = Object.values(library.kits).sort((a, b) => Number(b.id === library.activeId) - Number(a.id === library.activeId))
  return ordered.flatMap(kit => {
    const items: SceneRecipeInventoryItem[] = []
    const add = (asset: CharacterKitAsset | undefined, role: string) => {
      if (!asset || asset.reviewState !== 'approved') return
      items.push({
        name: `${kit.id}/${role}`,
        kind: 'image',
        source: asset.source,
        description: `APPROVED_CHARACTER_KIT id=${kit.id}; name=${kit.name}; style=${kit.style}; role=${role}; alpha=${asset.alphaStatus}. Keep body, pose and face pieces from this same kit.`,
      })
    }
    add(kit.base, 'base')
    for (const [poseId, asset] of Object.entries(kit.poses)) add(asset, `pose/${poseId}`)
    for (const [state, asset] of Object.entries(kit.mouth)) add(asset, `mouth/${state}`)
    for (const [state, asset] of Object.entries(kit.eyes)) add(asset, `eyes/${state}`)
    return items
  })
}
