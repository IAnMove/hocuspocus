import { loadedModelBounds } from './modelBounds'
import { RoomSetRuntime } from './roomSetRuntime'
import { applyN64Look, withN64Look } from './n64Look'
import { ToonLook, resolveToon, type ToonTarget } from './toonLook'
import { imageCutoutMesh, poseImageCutout } from './imageCutout'
import { CinematicRuntime } from './cinematicRuntime'
import { MaterializationRuntime } from './materialization'
import { framingFov, framingPose } from './framing'
import { shakeCamera } from './cameraShake.ts'
import { SpeechFaceRuntime, speechFace } from './speech/runtime'
import { FACE_PACK_SCREEN_ERROR, FacePackRuntime } from './speech/facePack'
import { FaceDecalRuntime, setBlankFaceHidden } from './faceDecal'
import { screenGeometry } from './screenGeometry'
import type { ScreenMediaRuntime } from './screenMediaRuntime'
import { framingAnchor, markRestPose } from './framingAnchor'
import { flattenRootMotion } from './rootMotion'
import {
  AdditiveBlending,
  AnimationMixer,
  type AnimationAction,
  BackSide,
  Box3,
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  ClampToEdgeWrapping,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  LoopOnce,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type Material,
  type Texture,
} from 'three'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { atmosEye, isAtmosDressing, prepareAtmosShadows, releaseAtmosShadows, resolveAtmos } from './atmos/index.ts'
import { cameraEyeAtTime, cameraLookAtTime } from './camera.ts'
import { parseFootContacts, performanceClipTime, slotPoseAtTime } from './performance.ts'
import { rhythmicCameraEye, rhythmicLightIntensity, rhythmicSlotPose } from './rhythm'
import { stabilizeGroundDepth, stabilizeSceneSurfaces } from './depthStability'
import { cylinderUvOffset, isCylinderBackdrop, slotMountKey } from './backdrop.ts'
import { scene3dSlotColor } from './document.ts'
import { paintDrive } from './driveMotion.ts'
import { applyTypingPose, resetTypingPose } from './typingPose.ts'
import { paintWorkshop } from './workshopSet.ts'
import { paintCitadel } from './citadelSet.ts'
import { paintActionSet } from './actionSets.ts'
import { paintMotionLab } from './motionlab/runtime'
import type { Scene3DClipCatalogEntry, Scene3DDocument, Scene3DLight, Scene3DSlot, Vec3 } from './types.ts'
import { syncWorldSfx, type WorldSfxGpu } from '../sceneFx/worldRuntime'
import { paintPixelWorld } from './pixel/pixelWorldSet'
import { syncScreenGlow } from './pixel/screenGlow'
import { lightningGlow } from '../sceneFx/lightningMesh'
import type { PixelPalette } from './pixel/pixelPalettes'
import { DRAFT_RENDER, type ExportRenderQuality } from './exportQuality'
import { EnvironmentLighting, applyLook } from './environmentLighting'
import { applyLensShift } from './lensShift'
import { clipWeightsAt, parseClipCues, type Scene3DClipCue } from './clipCues'
import { findHandBone, followHand, parseHold } from './handHold'
import { DirectionMemory } from './directionalSprite.ts'
import { awaitsView, cameraPass, walkedSlot } from './directionalPaint.ts'
import { tintSprite } from './directionalLight.ts'
import { createSplatMount, poseSplatMount, releaseSpark, studioFloorHiddenForSplat } from './splatItem.ts'
import { paintImageFades } from './imageFade.ts'
import { applySlotTilt } from './slotTilt'
import { isPuppetPart, puppetOf } from './puppet/puppetActor'
import { paintPuppets } from './puppet/puppetStage'

export const CYLINDER_RADIUS = 12
export const CYLINDER_HEIGHT = 18

export const MAX_VIEW_WIDTH = 1280
export const MAX_VIEW_HEIGHT = 720
export const MAX_PIXEL_RATIO = 1.25

export type SlotGpu = {
  sourceUrl: string
  mountKey: string
  clipKey: string
  root: Object3D
  baseScale: number
  animations: GLTF['animations']
  mixer: AnimationMixer | null
  kind: 'model' | 'image' | 'splat'
  loopTexture: Texture | null
  loopSpeed: number
  looping: boolean
  /** Texture scroll in uv per second (a set sliding past a running cast). */
  drift: number
  loaded: boolean
  contactShadow?: Mesh
  appearance?: MaterializationRuntime
  speechFace?: SpeechFaceRuntime
  facePack?: FacePackRuntime
  faceDecal?: FaceDecalRuntime
  /** `hidden`: the unpainted face patch was hidden; `none`: checked, nothing to hide. */
  blankFace?: 'hidden' | 'none'
  screen?: ScreenMediaRuntime
  screenAbort?: AbortController
  screenError?: Error
  /** The mixer of a clip sequence (`slot.clips`), keyed by the clips it binds. */
  cues?: { key: string; mixer: AnimationMixer; actions: (AnimationAction | null)[] }
}

export type GpuWorld = {
  room?: RoomSetRuntime
  roomKey?: string
  cinema?: CinematicRuntime
  renderer: WebGLRenderer
  scene: Scene
  camera: PerspectiveCamera
  dir: DirectionalLight
  floor: Mesh
  /** Spark's renderer, added once while a splat slot is in the scene. */
  spark?: Object3D
  dressing: Object3D | null
  dressingReady: boolean
  driveWheels: Mesh[]
  driveRoad: Texture | null
  driveMovers: Object3D[]
  driveSpeed: number
  slots: Map<string, SlotGpu>
  worldSfx?: Map<string, WorldSfxGpu>
  /** The pixel-world mood of the frame being painted, if any. */
  pixelPalette?: PixelPalette | null
  /** Supersampling and composer MSAA of a server export; absent in preview and draft. */
  exportRender?: ExportRenderQuality
  /** Set while an export paints frames (any quality); the editor preview leaves it unset. */
  exporting?: boolean
  /** The edit camera is orbiting. Preview paints leave the shot camera document alone. */
  freeView?: boolean
  /** A template thumbnail export keeps the editor's placeholders for empty slots. */
  exportPlaceholders?: boolean
  /** Environment light of scenes that ask for it (`document.lighting`). */
  lighting?: EnvironmentLighting
  /** Cel shading and ink of model slots (`renderLook: 'toon'`), created on the first scene that asks for it. */
  toon?: ToonLook
  /** The sector each directional figure holds from frame to frame (directionalSprite.ts). */
  directions?: DirectionMemory
}

export function clipKeyOf(clip: Scene3DSlot['clip']): string {
  return clip ? `${clip.index}\0${clip.name}` : ''
}

export function catalogFromClips(animations: GLTF['animations']): Scene3DClipCatalogEntry[] {
  return animations.map((clip: { name: string; duration: number; userData?: Record<string, unknown> }, index: number) => {
    const contacts = parseFootContacts(clip.userData?.hocuspocus_contacts)
    return {
      index,
      name: clip.name,
      durationSeconds: Number.isFinite(clip.duration) && clip.duration > 0 ? clip.duration : null,
      ...(contacts.length ? { contacts } : {}),
    }
  })
}

function isTexture(value: unknown): value is Texture {
  return Boolean(value && typeof value === 'object' && 'isTexture' in value)
}

export function disposeMaterial(material: Material) {
  material.dispose()
  for (const value of Object.values(material)) {
    if (isTexture(value)) value.dispose()
  }
}

export function disposeObject(object: Object3D) {
  object.traverse((child: Object3D) => {
    if (!(child instanceof Mesh)) return
    child.geometry.dispose()
    const materials = Array.isArray(child.material) ? child.material : [child.material]
    for (const material of materials) disposeMaterial(material)
  })
}

export function viewSize(host: HTMLElement) {
  const width = host.clientWidth || 640
  const height = host.clientHeight || 360
  const portrait = height > width
  const maxW = portrait ? MAX_VIEW_HEIGHT : MAX_VIEW_WIDTH
  const maxH = portrait ? MAX_VIEW_WIDTH : MAX_VIEW_HEIGHT
  const scale = Math.min(1, maxW / width, maxH / height)
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

function poseAtmos(world: GpuWorld, document: Scene3DDocument, seconds: number, eye: Vec3): Vec3 {
  if (!isAtmosDressing(document.dressing)) {
    releaseAtmosShadows(world)
    return eye
  }
  const high = world.renderer.shadowMap.enabled && world.dir.shadow.mapSize.x >= 2048
  const resolved = resolveAtmos(document.atmos, high ? 'high' : 'low', document.dressing)
  applyLight(world.dir, { kind: 'directional', direction: resolved.sun, intensity: document.light.intensity, color: resolved.sunColor })
  prepareAtmosShadows(world)
  hideEmptyAtmosSlots(world, document)
  return atmosEye(eye, seconds, document.duration, document.camera.family)
}

function hideEmptyAtmosSlots(world: GpuWorld, document: Scene3DDocument) {
  for (const slot of document.slots) {
    if (slot.media !== 'model3d' || slot.sourceUrl) continue
    const gpu = world.slots.get(slot.id)
    if (!gpu) continue
    gpu.root.visible = false
    if (gpu.contactShadow) gpu.contactShadow.visible = false
  }
}

export function applyLight(dir: DirectionalLight, light: Scene3DLight) {
  dir.color = new Color(light.color)
  dir.intensity = light.intensity
  dir.position
    .set(-light.direction[0], -light.direction[1], -light.direction[2])
    .normalize()
    .multiplyScalar(6)
}

export function prepareBackdropTexture(texture: Texture) {
  texture.wrapS = RepeatWrapping
  texture.wrapT = ClampToEdgeWrapping
  texture.colorSpace = SRGBColorSpace
  texture.needsUpdate = true
  return texture
}

export function makeStripeTexture(): Texture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 16
  const ctx = canvas.getContext('2d')
  if (ctx) {
    for (let i = 0; i < 8; i += 1) {
      ctx.fillStyle = i % 2 ? '#4a6078' : '#1c2838'
      ctx.fillRect(i * 32, 0, 32, 16)
    }
  }
  return prepareBackdropTexture(new CanvasTexture(canvas))
}

export function imageBackdropMesh(slot: Scene3DSlot, texture: Texture | null): Mesh {
  if (slot.surface === 'cutout') return imageCutoutMesh(slot, texture)
  if (texture && slot.surface && slot.surface !== 'environment') {
    texture.wrapT = RepeatWrapping
    const repeat = slot.textureRepeat ?? (slot.surface === 'floor' ? 4 : 2)
    texture.repeat.set(repeat, repeat)
    texture.needsUpdate = true
  }
  const MaterialType = slot.surface && slot.surface !== 'environment' ? MeshStandardMaterial : MeshBasicMaterial
  const material = new MaterialType({
    map: texture,
    color: texture ? 0xffffff : 0x243044,
    depthWrite: Boolean(slot.surface),
    side: isCylinderBackdrop(slot) ? BackSide : DoubleSide,
  })
  const scale = Math.max(0.05, slot.scale)
  if (isCylinderBackdrop(slot)) {
    const mesh = new Mesh(new CylinderGeometry(CYLINDER_RADIUS, CYLINDER_RADIUS, CYLINDER_HEIGHT, 48, 1, true), material)
    mesh.position.set(0, CYLINDER_HEIGHT * 0.35 * scale, 0)
    mesh.scale.setScalar(scale)
    mesh.rotation.y = slot.rotationY
    mesh.renderOrder = -1
    return mesh
  }
  const mesh = new Mesh(new PlaneGeometry(2, 1.125), material)
  mesh.rotation.order = 'YXZ'
  mesh.position.set(slot.position[0], slot.position[1] + (slot.surface === 'floor' ? 0 : 2.2), slot.position[2])
  mesh.rotation.x = slot.surface === 'floor' ? -Math.PI / 2 : 0
  mesh.rotation.y = slot.rotationY
  mesh.scale.setScalar(scale)
  mesh.renderOrder = -1
  return mesh
}

function firstMap(root: Object3D): Texture | null {
  let found: Texture | null = null
  root.traverse((child: Object3D) => {
    if (found || !(child instanceof Mesh)) return
    const material = Array.isArray(child.material) ? child.material[0] : child.material
    if (material && 'map' in material && isTexture(material.map)) found = material.map
  })
  return found
}

export function placeholderMesh(slot: Scene3DSlot) {
  if (slot.media === 'splat') {
    const mount = createSplatMount()
    poseSplatMount(mount, slot)
    return mount
  }
  if (slot.media === 'screen') return screenGeometry(slot)
  if (slot.media === 'image') {
    const texture = isCylinderBackdrop(slot) ? makeStripeTexture() : null
    return imageBackdropMesh(slot, texture)
  }
  const color = scene3dSlotColor(slot.slot)
  const mesh = new Mesh(
    new BoxGeometry(0.6, 1.6, 0.6).translate(0, 0.8, 0),
    new MeshStandardMaterial({ color: new Color(color[0] / 255, color[1] / 255, color[2] / 255) }),
  )
  mesh.position.fromArray(slot.position)
  mesh.scale.setScalar(slot.scale)
  applySlotTilt(mesh, slot)
  return mesh
}

export function fitGltf(root: Object3D, slot: Scene3DSlot) {
  const box = loadedModelBounds(root)
  const size = new Vector3()
  box.getSize(size)
  const baseScale = 1.7 / Math.max(size.y, 0.001)
  root.scale.setScalar(baseScale * slot.scale)
  root.position.set(slot.position[0], slot.position[1], slot.position[2])
  applySlotTilt(root, slot)
  return baseScale
}

export function bindMixer(root: Object3D, animations: GLTF['animations'], slot: Scene3DSlot) {
  if (!slot.clip) return null
  const clip = animations[slot.clip.index]
  if (!clip || clip.name !== slot.clip.name) return null
  if (slot.inPlace) flattenRootMotion(root, clip)
  const mixer = new AnimationMixer(root)
  const action = mixer.clipAction(clip)
  action.setLoop(LoopOnce, 1)
  action.clampWhenFinished = true
  action.play()
  return mixer
}

/** Re-enable clamped actions so seeking backwards is independent of prior paints. */
export function seekBoundMixer(mixer: AnimationMixer, clip: GLTF['animations'][number], time: number) {
  const action = mixer.clipAction(clip)
  action.paused = false
  action.enabled = true
  mixer.setTime(time)
}

export function dropSlot(world: GpuWorld, slotId: string) {
  const current = world.slots.get(slotId)
  if (!current) return
  current.mixer?.stopAllAction()
  current.cues?.mixer.stopAllAction()
  current.appearance?.clear()
  current.speechFace?.dispose()
  current.facePack?.dispose()
  current.faceDecal?.dispose()
  current.screenAbort?.abort()
  current.screen?.dispose()
  world.scene.remove(current.root)
  if (current.contactShadow) {
    world.scene.remove(current.contactShadow)
    disposeObject(current.contactShadow)
  }
  disposeObject(current.root)
  world.slots.delete(slotId)
}

export function placeSlot(
  world: GpuWorld,
  slot: Scene3DSlot,
  root: Object3D,
  animations: GLTF['animations'],
  baseScale = 1,
  loaded = true,
) {
  dropSlot(world, slot.id)
  world.scene.add(root)
  // Before any clip moves it: the camera frames these points wherever the slot later places the model.
  if (slot.media === 'model3d') markRestPose(root)
  const contactShadow = slot.media === 'model3d' ? new Mesh(new CircleGeometry(.4, 24), new MeshBasicMaterial({ color: 0x03070d, transparent: true, opacity: .25, depthWrite: false })) : undefined
  if (contactShadow) {
    contactShadow.rotation.x = -Math.PI / 2
    world.scene.add(contactShadow)
  }
  applyMeshShadows(root, world.renderer.shadowMap.enabled, slot.media === 'model3d')
  applyGlowBlending(root)
  if (contactShadow && world.renderer.shadowMap.enabled) contactShadow.visible = false
  const kind = slot.media === 'image' ? 'image' : slot.media === 'splat' ? 'splat' : 'model'
  world.slots.set(slot.id, {
    contactShadow,
    sourceUrl: slot.sourceUrl,
    mountKey: slotMountKey(slot),
    clipKey: clipKeyOf(slot.clip),
    root,
    baseScale,
    animations,
    mixer: kind === 'model' ? bindMixer(root, animations, slot) : null,
    kind,
    loopTexture: firstMap(root),
    loopSpeed: slot.loop?.speed ?? 0,
    looping: isCylinderBackdrop(slot),
    drift: slot.drift ?? 0,
    loaded,
  })
}

function speechAssetsReady(gpu: SlotGpu | undefined, slot: Scene3DSlot): boolean {
  if (!slot.speech?.enabled) return true
  if (!slot.sourceUrl) throw new Error('Choose a 3D model before exporting a speech scene.')
  if (puppetOf(gpu?.root)) return true
  if (slot.speech.facePack) {
    if (!slot.screen) throw new Error(FACE_PACK_SCREEN_ERROR)
    if (gpu?.facePack?.error) throw gpu.facePack.error
    return Boolean(gpu?.facePack?.ready)
  }
  if (!slot.speech.face) {
    if (!gpu?.loaded) return false
    if (!speechFace(gpu.root, slot.speech)) throw new Error('Calibrate the face before exporting a speech scene: the model has no Head bone to place it on.')
  }
  if (gpu?.speechFace?.error) throw gpu.speechFace.error
  return Boolean(gpu?.speechFace?.ready)
}

function screenAssetsReady(gpu: SlotGpu | undefined, slot: Scene3DSlot): boolean {
  if (slot.screen && gpu?.mountKey !== slotMountKey(slot)) return false
  if (gpu?.screenError) throw gpu.screenError
  if (gpu?.screen?.error) throw gpu.screen.error
  if (slot.screen?.sourceUrl && !slot.speech?.facePack && !gpu?.screen?.ready) return false
  return true
}

function faceDecalAssetsReady(gpu: SlotGpu | undefined, slot: Scene3DSlot): boolean {
  const decal = slot.faceDecal
  if (!decal || slot.media !== 'model3d') return true
  if (!decal.center || !decal.radii || !decal.art) throw new Error('A 2D face needs a center, radii and art before export.')
  if (!gpu?.loaded) return false
  if (gpu.faceDecal?.error) throw gpu.faceDecal.error
  return Boolean(gpu.faceDecal?.ready)
}

export function worldAssetsReady(world: GpuWorld, slots: readonly Scene3DSlot[]): boolean {
  if (!world.dressingReady || (world.room && !world.room.ready)) return false
  return slots.every(slot => {
    const gpu = world.slots.get(slot.id)
    if (!speechAssetsReady(gpu, slot) || !screenAssetsReady(gpu, slot) || !faceDecalAssetsReady(gpu, slot)) return false
    if (!slot.sourceUrl) return true
    return Boolean(gpu && gpu.mountKey === slotMountKey(slot) && gpu.loaded)
  })
}

export function clipMatches(gpu: Pick<SlotGpu, 'clipKey' | 'animations'>, index: number) {
  const clip = gpu.animations[index]
  return Boolean(clip && gpu.clipKey === `${index}\0${clip.name}`)
}

function groundLoadedSlot(gpu: SlotGpu, slot: Scene3DSlot) {
  // A puppet already stands on its own zero, and its bouncing must not push it into the air.
  if (slot.grounded && gpu.kind === 'model' && !puppetOf(gpu.root)) {
    gpu.root.updateMatrixWorld(true)
    const bounds = new Box3().setFromObject(gpu.root, true)
    if (Number.isFinite(bounds.min.y)) gpu.root.position.y += slot.position[1] - bounds.min.y
    if (gpu.contactShadow && !gpu.animations.length && !bounds.isEmpty()) {
      const size = bounds.getSize(new Vector3()), center = bounds.getCenter(new Vector3())
      gpu.contactShadow.position.set(center.x, slot.position[1] + .025, center.z)
      gpu.contactShadow.scale.set(Math.max(.1, size.x), Math.max(.1, size.z), 1)
    }
  }
}

function syncActorSpeech(world: GpuWorld, gpu: SlotGpu, slot: Scene3DSlot, sceneSeconds: number) {
  if (puppetOf(gpu.root)) return
  const packed = Boolean(slot.speech?.facePack) && !slot.speech?.face
  const face = gpu.loaded && gpu.kind === 'model' && !packed ? speechFace(gpu.root, slot.speech) : undefined
  if (face) {
    gpu.speechFace ??= new SpeechFaceRuntime(() => renderWorld(world))
    gpu.speechFace.sync(gpu.root, slot.speech, sceneSeconds)
  } else if (gpu.speechFace) {
    gpu.speechFace.sync(gpu.root, undefined, sceneSeconds)
  }
  if (gpu.loaded && gpu.kind === 'model' && (slot.speech?.facePack || gpu.facePack)) {
    gpu.facePack ??= new FacePackRuntime(() => renderWorld(world))
    gpu.facePack.sync(gpu.root, slot.speech, slot.screen, sceneSeconds)
  }
  if (gpu.loaded && gpu.kind === 'model' && (slot.faceDecal || gpu.faceDecal)) {
    gpu.faceDecal ??= new FaceDecalRuntime(() => renderWorld(world))
    gpu.faceDecal.sync(gpu.root, slot.faceDecal, sceneSeconds)
  }
  syncBlankFace(gpu, slot)
}

/** A face patch nothing paints (no decal, no face pack) is hidden; the moment something paints it, it shows again. */
function syncBlankFace(gpu: SlotGpu, slot: Scene3DSlot) {
  if (!gpu.loaded || gpu.kind !== 'model') return
  const painted = Boolean(slot.faceDecal || gpu.faceDecal || slot.speech?.facePack || gpu.facePack)
  if (!painted && !gpu.blankFace) gpu.blankFace = setBlankFaceHidden(gpu.root, true) ? 'hidden' : 'none'
  else if (painted && gpu.blankFace === 'hidden') { setBlankFaceHidden(gpu.root, false); gpu.blankFace = undefined }
}

/** One action per distinct clip of the sequence, rebuilt only when the clips change. */
function cueActions(gpu: Pick<SlotGpu, 'root' | 'animations' | 'cues'>, cues: readonly Scene3DClipCue[]) {
  const key = cues.map(cue => clipKeyOf(cue.clip)).join('|')
  if (gpu.cues?.key !== key) {
    gpu.cues?.mixer.stopAllAction()
    const mixer = new AnimationMixer(gpu.root)
    const actions = cues.map(cue => {
      const clip = gpu.animations[cue.clip.index]
      return clip && clip.name === cue.clip.name ? mixer.clipAction(clip) : null
    })
    gpu.cues = { key, mixer, actions }
  }
  return gpu.cues
}

/** Drop the sequence mixer so a later single-clip mixer can own the skeleton again.
 * Two mixers on the same root leave the last cue pose in place: PropertyBindings do not overwrite each other. */
function releaseClipCues(gpu: Pick<SlotGpu, 'cues'>) {
  if (!gpu.cues) return
  gpu.cues.mixer.stopAllAction()
  gpu.cues.mixer.update(0)
  gpu.cues = undefined
}

/** Pose a model from its clip sequence at `sceneSeconds`: every action is set from scratch, then evaluated once.
 * Two cues of the same clip share one action, so a fade between them shows the heavier cue (a cut).
 * An empty list releases a previous sequence so a single `clip` can drive the model again. */
export function paintClipCues(gpu: Pick<SlotGpu, 'root' | 'animations' | 'cues'>, cues: readonly Scene3DClipCue[], sceneSeconds: number, shotDuration: number) {
  if (!cues.length) { releaseClipCues(gpu); return }
  const bound = cueActions(gpu, cues)
  const weights = clipWeightsAt(cues, sceneSeconds, shotDuration, clip => gpu.animations[clip.index]?.duration ?? null)
  const chosen = new Map<AnimationAction, { weight: number; localTime: number }>()
  for (const entry of weights) {
    const action = bound.actions[entry.cueIndex]
    const previous = action && chosen.get(action)
    if (action && (!previous || entry.weight > previous.weight)) chosen.set(action, { weight: entry.weight, localTime: entry.localTime })
  }
  const total = [...chosen.values()].reduce((sum, item) => sum + item.weight, 0)
  for (const action of new Set(bound.actions)) {
    if (!action) continue
    const pick = chosen.get(action)
    action.enabled = Boolean(pick)
    action.paused = false
    action.weight = pick && total > 0 ? pick.weight / total : 0
    action.time = pick?.localTime ?? 0
    action.play()
  }
  bound.mixer.update(0)
}

/** Slots whose contact shadow this frame hid because a hand is carrying them. */
const handHeldShadows = new WeakSet<SlotGpu>()

/** After every actor is posed, props with `hold` copy that frame's hand bone. No stored previous pose.
 * An appearance is synced again in the hand: its reveal plane comes from the prop's bounds where it is drawn. */
function carryHeldProps(world: GpuWorld, slots: readonly Scene3DSlot[], sceneSeconds: number) {
  for (const slot of slots) {
    const gpu = world.slots.get(slot.id)
    if (!gpu) continue
    const hold = parseHold(slot.hold, slot.id)
    const carrier = hold && slots.find(item => item.id === hold.carrier && item.media === 'model3d')
    const carrierRoot = carrier ? world.slots.get(carrier.id)?.root : undefined
    const bone = hold && carrierRoot ? findHandBone(carrierRoot, hold.hand) : undefined
    if (!hold || !bone) {
      releaseHandShadow(gpu, world)
      continue
    }
    followHand(gpu.root, bone, hold.offset ?? [0, 0, 0], slot.rotationY, hold.rotation)
    if (slot.appearance && gpu.appearance) gpu.appearance.sync(gpu.root, slot.appearance, sceneSeconds)
    handHeldShadows.add(gpu)
    if (gpu.contactShadow) gpu.contactShadow.visible = false
  }
}

/** Show the blob again only for a prop that this painter had hidden. Other slots keep the visibility paintActor chose. */
function releaseHandShadow(gpu: SlotGpu, world: GpuWorld) {
  if (!handHeldShadows.has(gpu)) return
  handHeldShadows.delete(gpu)
  if (gpu.contactShadow && !world.renderer?.shadowMap?.enabled) gpu.contactShadow.visible = true
}

function paintSlotSequence(gpu: SlotGpu, slot: Scene3DSlot, sceneSeconds: number, shotDuration: number) {
  // Invalid or missing cues release a previous sequence, so the single clip drives the model again.
  if (gpu.kind === 'model') paintClipCues(gpu, parseClipCues(slot.clips) ?? [], sceneSeconds, shotDuration)
}

/** The slot's single bound clip; a slot with a sequence has none. */
function singleClip(gpu: SlotGpu, slot: Scene3DSlot) {
  if (parseClipCues(slot.clips)) return undefined
  return gpu.animations.find((_clip: { duration?: number }, index: number) => clipMatches(gpu, index))
}

function paintActor(world: GpuWorld, slot: Scene3DSlot, sceneSeconds: number, shotDuration: number) {
  const gpu = world.slots.get(slot.id)
  if (!gpu) return
  // A directional figure is painted once, in the camera pass, with the drawing its angle asks for.
  if (gpu.screen && slot.screen && !awaitsView(slot)) void gpu.screen.seek(sceneSeconds, slot.screen).catch(() => {})
  poseLoadedSlot(gpu, slot)
  resetTypingPose(gpu.root)
  paintSlotSequence(gpu, slot, sceneSeconds, shotDuration)
  const clip = singleClip(gpu, slot)
  const local = performanceClipTime(slot.performance === 'idle' ? 0 : sceneSeconds, clip?.duration ?? null, slot.clipPlayback)
  if (local != null && clip && gpu.mixer) seekBoundMixer(gpu.mixer, clip, local)
  if (slot.performance === 'idle' && clip && gpu.mixer) {
    // Centre the model at rest, not its pose of the moment: an arm swinging forward must not slide the body back.
    const [centerX, , centerZ] = framingAnchor(gpu.root, 'center')
    gpu.root.position.x += slot.position[0] - centerX; gpu.root.position.z += slot.position[2] - centerZ
    gpu.root.rotation.y += Math.sin(sceneSeconds * .8) * .025
  }
  groundLoadedSlot(gpu, slot)
  if (slot.performance === 'typing') applyTypingPose(gpu.root, slot, sceneSeconds)
  syncActorSpeech(world, gpu, slot, sceneSeconds)
  if (slot.appearance || gpu.appearance) {
    gpu.appearance ??= new MaterializationRuntime()
    gpu.appearance.sync(gpu.root, slot.appearance, sceneSeconds)
    if (gpu.contactShadow) gpu.contactShadow.visible = gpu.root.visible
  }
  if (gpu.contactShadow && world.renderer.shadowMap.enabled) gpu.contactShadow.visible = false
}

/** Palette mood, sky motion and the light that screens throw. */
function paintPixelLight(world: GpuWorld, document: Scene3DDocument, slots: readonly Scene3DSlot[], sceneSeconds: number) {
  const screens = syncScreenGlow(world.scene, slots, id => world.slots.get(id)?.screen, document.pixelWorld?.screenGlow ?? 0)
  // Lightning in the scene lights the painted world at the moment it strikes.
  const flash = Math.max(0, ...(document.worldSfx ?? []).filter(cue => cue.kind === 'lightning').map(cue => lightningGlow(cue, sceneSeconds)))
  world.pixelPalette = paintPixelWorld(world.dressing, world.scene, world.dir, document.pixelWorld, sceneSeconds, world.renderer.domElement?.height ?? document.height, flash, screens)
}

export function paintWorld(world: GpuWorld, document: Scene3DDocument, sceneSeconds: number) {
  const roomKey = JSON.stringify(document.room)
  if (world.roomKey !== roomKey) {
    world.room?.dispose(); world.room = document.room ? new RoomSetRuntime(document.room) : undefined
    world.roomKey = roomKey
    if (world.room) world.scene.add(world.room.root)
  }
  document = withN64Look(document)
  if (world.dir) applyLight(world.dir, document.light)
  if (world.room) {
    if (world.dir) world.dir.intensity *= world.room.sunBreath(sceneSeconds)
    void world.room.seek(sceneSeconds).catch(() => {})
  }
  syncEnvironmentLighting(world, document)
  const posedSlots = document.slots.map(slot => walkedSlot({ ...slot, ...rhythmicSlotPose(slot, slotPoseAtTime(slot, sceneSeconds, document.duration), sceneSeconds, document.rhythm) }, slot.position, sceneSeconds))
  applyLoopOffset(world, sceneSeconds)
  paintCitadel(world.dressing, sceneSeconds)
  paintWorkshop(world.dressing, sceneSeconds, document.workshopScreen)
  paintActionSet(world.dressing, sceneSeconds)
  paintMotionLab(world.dressing, sceneSeconds)
  const bg = document.slots.find(isCylinderBackdrop)
  paintDrive(world, sceneSeconds, bg?.loop?.speed ?? world.driveSpeed)
  for (const slot of posedSlots) paintActor(world, slot, sceneSeconds, document.duration)
  paintImageFades(world.slots, posedSlots, sceneSeconds)
  hideEmptyCutoutsInExport(world, document.slots)
  carryHeldProps(world, posedSlots, sceneSeconds)
  stabilizeSceneSurfaces(document.slots, world.slots)
  paintPixelLight(world, document, posedSlots, sceneSeconds)
  const framing = document.camera.family === 'fixed' ? undefined : document.camera.framing
  const target = posedSlots.find(slot => slot.id === framing?.targetSlot)
  const root = target && world.slots.get(target.id)?.root
  const shot = framing && target && root ? framingPose(framing, framingAnchor(root, framing.anchor, framing.track), target, sceneSeconds, document.duration) : null
  const rawEye = shot?.eye ?? cameraEyeAtTime(document.camera, sceneSeconds, document.duration, posedSlots)
  const look = shot?.look ?? cameraLookAtTime(document.camera, sceneSeconds, document.duration, posedSlots)
  const posed = poseAtmos(world, document, sceneSeconds, rhythmicCameraEye(rawEye, look, sceneSeconds, document.rhythm))
  const shaken = shakeCamera(document.camera.shake, sceneSeconds, posed, look)
  if (!(world.freeView && !world.exporting)) {
    world.camera.fov = framingFov(framing, document.camera.fov, sceneSeconds, document.duration)
    world.camera.position.set(...shaken.eye)
    world.camera.lookAt(...shaken.look)
    world.camera.rotateZ((shot?.roll ?? 0) + shaken.roll)
    applyLensShift(world.camera, document.camera.lensShift)
  }
  cameraPass(document, posedSlots, { memory: world.directions ??= new DirectionMemory(), eye: shaken.eye, t: sceneSeconds }, (painted, tint) => {
    paintActor(world, painted, sceneSeconds, document.duration)
    tintSprite(world.slots.get(painted.id)?.root, tint)
  })
  world.camera.updateProjectionMatrix()
  world.camera.updateMatrixWorld()
  paintPuppets(world, posedSlots, world.camera.position.toArray(), sceneSeconds)
  paintWorldSfx(world, document, sceneSeconds, posedSlots)
  if (!studioFloorHiddenForSplat(document.slots) && world.spark) releaseSpark(world)
  renderFrame(world, document, sceneSeconds)
}

const exportCutoutVisibility = new WeakMap<GpuWorld, Map<Object3D, boolean>>()

function restoreExportCutouts(world: GpuWorld) {
  exportCutoutVisibility.get(world)?.forEach((visible, root) => { root.visible = visible })
  exportCutoutVisibility.delete(world)
}

/** A cutout with no picture is an editor placeholder, whether the slot waits for an image or for a
 * model (a room template's cast marks are model slots with a cutout surface). An export draws nothing
 * in its place, so a shot whose figure was left empty still renders as a clean plate. A template
 * thumbnail (`exportPlaceholders`) keeps the placeholder, so the picture shows where the cast stands. */
export function hideEmptyCutoutsInExport(world: GpuWorld, slots: readonly Scene3DSlot[]) {
  if (!world.exporting || world.exportPlaceholders) { restoreExportCutouts(world); return }
  let hidden = exportCutoutVisibility.get(world)
  if (!hidden) { hidden = new Map(); exportCutoutVisibility.set(world, hidden) }
  for (const slot of slots) {
    const empty = (slot.media === 'image' || slot.media === 'model3d') && slot.surface === 'cutout' && !slot.sourceUrl
      && !slot.screen?.sourceUrl
    const gpu = empty ? world.slots.get(slot.id) : undefined
    if (gpu) {
      if (!hidden.has(gpu.root)) hidden.set(gpu.root, gpu.root.visible)
      gpu.root.visible = false
    }
  }
}

function paintWorldSfx(world: GpuWorld, document: Scene3DDocument, sceneSeconds: number, posedSlots: readonly Scene3DSlot[]) {
  world.worldSfx ??= new Map()
  if (!world.scene) return
  syncWorldSfx(world.scene, world.worldSfx, document.worldSfx, sceneSeconds, posedSlots.map(slot => ({
    id: slot.id,
    position: slot.position,
    rotationY: slot.rotationY,
    scale: slot.scale,
    root: world.slots.get(slot.id)?.root,
  })), { width: world.renderer.domElement?.width ?? document.width, height: world.renderer.domElement?.height ?? document.height })
}

/** Once created the cinematic runtime stays, so it can clear what the previous scene set. */
function usesCinema(world: GpuWorld, document: Scene3DDocument) {
  return Boolean(world.cinema || document.environment || document.worldSfx?.length || document.pixelWorld || document.screenBackdrop
    || document.slots.some(s => s.surface === 'environment') || isAtmosDressing(document.dressing))
}

/** The cinematic runtime once a scene needs it (environment, world effects, pixel world, atmos), else a plain render. */
function renderFrame(world: GpuWorld, document: Scene3DDocument, sceneSeconds: number) {
  const cinematic = Boolean(document.environment || document.worldSfx?.length || isAtmosDressing(document.dressing))
  syncToonLook(world, document, sceneSeconds)
  if (usesCinema(world, document)) {
    world.cinema ??= new CinematicRuntime(world)
    world.cinema.sync(document, sceneSeconds)
    if (world.dir) world.dir.intensity = rhythmicLightIntensity(world.dir.intensity, sceneSeconds, document.rhythm)
    applyN64Look(world.scene, document.renderLook === 'n64')
    applyLook(world.renderer, document, cinematic)
    if (studioFloorHiddenForSplat(document.slots)) world.floor.visible = false
    drawWorld(world, () => world.cinema!.render(document))
  } else {
    if (world.dir) world.dir.intensity = rhythmicLightIntensity(world.dir.intensity, sceneSeconds, document.rhythm)
    applyN64Look(world.scene, false)
    applyLook(world.renderer, document, cinematic)
    if (studioFloorHiddenForSplat(document.slots)) world.floor.visible = false
    drawWorld(world, () => world.renderer.render(world.scene, world.camera))
  }
}

function syncToonLook(world: GpuWorld, document: Scene3DDocument, sceneSeconds: number) {
  const settings = resolveToon(document)
  if (!settings && !world.toon) return
  world.toon ??= new ToonLook()
  // Toon materials take no environment map; the look gives its diffuse light back as flat fill.
  const environment = world.scene.environment ? world.scene.environmentIntensity : 0
  world.toon.sync(settings, settings ? toonTargets(world, document, sceneSeconds) : [], environment)
}

/** Model slots only: image cutouts, backdrops, screens and sets keep their authored look. */
function toonTargets(world: GpuWorld, document: Scene3DDocument, sceneSeconds: number): ToonTarget[] {
  const targets: ToonTarget[] = []
  for (const slot of document.slots) {
    const root = slot.media === 'model3d' ? world.slots.get(slot.id)?.root : undefined
    // A model that is still materializing gets no ink: its hull would show the whole silhouette early.
    if (root && !puppetOf(root)) targets.push({ root, outline: !slot.appearance || sceneSeconds >= slot.appearance.start + slot.appearance.duration })
  }
  return targets
}

/** Every draw of the world goes through here so redraws between paints keep the toon look. */
function drawWorld(world: GpuWorld, render: () => void) {
  if (world.toon) world.toon.draw(render)
  else render()
}

/** Created on the first scene that asks for environment light, then kept so it can clear it again. */
function syncEnvironmentLighting(world: GpuWorld, document: Scene3DDocument) {
  if (!document.lighting && !world.lighting) return
  world.lighting ??= new EnvironmentLighting()
  world.lighting.sync(world.renderer, world.scene, document)
}

export function setWorldSize(world: GpuWorld, width: number, height: number) {
  world.renderer.setPixelRatio(1)
  world.renderer.setSize(Math.max(2, width), Math.max(2, height), false)
  world.camera.aspect = Math.max(2, width) / Math.max(2, height)
  world.camera.updateProjectionMatrix()
}

export function applyLoopOffset(world: GpuWorld, sceneSeconds: number) {
  for (const gpu of world.slots.values()) {
    if (!gpu.loopTexture) continue
    gpu.loopTexture.offset.x = gpu.looping ? cylinderUvOffset(sceneSeconds, gpu.loopSpeed) : gpu.drift ? sceneSeconds * gpu.drift : 0
  }
}

export function syncSlotClip(world: GpuWorld, slot: Scene3DSlot) {
  const current = world.slots.get(slot.id)
  if (!current) return
  const nextKey = clipKeyOf(slot.clip)
  if (current.clipKey === nextKey) return
  resetTypingPose(current.root)
  current.mixer?.stopAllAction()
  current.mixer = bindMixer(current.root, current.animations, slot)
  current.clipKey = nextKey
}

export function slotNeedsReload(current: SlotGpu | undefined, slot: Scene3DSlot): boolean {
  return !current || current.mountKey !== slotMountKey(slot)
}

export function pruneSlots(world: GpuWorld, slots: readonly Scene3DSlot[]) {
  const wanted = new Set(slots.map(slot => slot.id))
  for (const id of [...world.slots.keys()]) {
    if (!wanted.has(id)) dropSlot(world, id)
  }
}

/** A material the clean-up marked as a glow on black (``extras.hocusBlend: additive``) adds its light to the picture
 * instead of painting its black square: a fairy's light, a flame, a spark. */
export function applyGlowBlending(root: Object3D) {
  root.traverse((child: Object3D) => {
    if (!(child instanceof Mesh)) return
    for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
      if (!material || material.userData?.hocusBlend !== 'additive') continue
      material.blending = AdditiveBlending
      material.transparent = true
      material.depthWrite = false
      material.needsUpdate = true
    }
  })
}

function applyMeshShadows(root: Object3D, enabled: boolean, cast: boolean) {
  root.traverse((child: Object3D) => {
    // Cloth sets its own shadow: only the skin under the fibres casts one.
    if (!(child instanceof Mesh) || isPuppetPart(child)) return
    child.castShadow = enabled && cast
    child.receiveShadow = enabled
  })
}

export function setWorldExportQuality(world: GpuWorld, enabled: boolean, render: ExportRenderQuality = DRAFT_RENDER) {
  world.exportRender = enabled && (render.samples > 0 || render.supersample > 1) ? { ...render } : undefined
  world.exporting = enabled
  world.exportPlaceholders = enabled && render.placeholders === true
  if (!enabled) restoreExportCutouts(world)
  world.cinema?.setRenderQuality(world.exportRender)
  world.renderer.shadowMap.enabled = enabled
  world.renderer.shadowMap.type = PCFSoftShadowMap
  world.dir.castShadow = enabled
  world.floor.receiveShadow = enabled
  if (enabled) {
    world.dir.shadow.mapSize.set(2048, 2048)
    world.dir.shadow.bias = -0.0006
    world.dir.shadow.normalBias = 0.02
    const cam = world.dir.shadow.camera
    cam.near = 0.4
    cam.far = 48
    cam.left = -14
    cam.right = 14
    cam.top = 14
    cam.bottom = -14
    cam.updateProjectionMatrix()
  }
  applyMeshShadows(world.floor, enabled, false)
  if (world.dressing) applyMeshShadows(world.dressing, enabled, true)
  for (const gpu of world.slots.values()) {
    applyMeshShadows(gpu.root, enabled, gpu.kind === 'model')
    if (gpu.contactShadow) gpu.contactShadow.visible = !enabled
  }
}

export function createWorld(host: HTMLDivElement, light: Scene3DLight, fov: number): GpuWorld {
  const renderer = new WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO))
  renderer.outputColorSpace = SRGBColorSpace
  renderer.shadowMap.enabled = false
  renderer.domElement.style.display = 'block'
  renderer.domElement.style.width = '100%'
  renderer.domElement.style.height = '100%'
  host.append(renderer.domElement)
  const scene = new Scene()
  scene.background = new Color(0x10141c)
  const camera = new PerspectiveCamera(fov, 16 / 9, 0.05, 200)
  scene.add(new HemisphereLight(0xc8d8ff, 0x2a2118, 0.55))
  const dir = new DirectionalLight(light.color, light.intensity)
  applyLight(dir, light)
  scene.add(dir)
  const floor = new Mesh(
    new CircleGeometry(11.5, 48),
    new MeshStandardMaterial({ color: 0x1c222c, roughness: 0.92 }),
  )
  floor.rotation.x = -Math.PI / 2
  floor.name = 'world-floor'
  stabilizeGroundDepth(floor)
  scene.add(floor)
  return {
    renderer, scene, camera, dir, floor, dressing: null, dressingReady: true,
    driveWheels: [], driveRoad: null, driveMovers: [], driveSpeed: 0,
    slots: new Map(),
    worldSfx: new Map(),
  }
}

export function disposeWorld(world: GpuWorld) {
  releaseSpark(world)
  world.room?.dispose()
  world.cinema?.dispose()
  world.lighting?.dispose()
  world.toon?.dispose()
  for (const id of [...world.slots.keys()]) dropSlot(world, id)
  if (world.scene && world.worldSfx) syncWorldSfx(world.scene, world.worldSfx, [], 0, [])
  disposeObject(world.scene)
  world.renderer.dispose()
  world.renderer.forceContextLoss()
  world.renderer.domElement.remove()
}

export function resizeWorld(world: GpuWorld, host: HTMLDivElement) {
  const size = viewSize(host)
  world.renderer.setSize(size.width, size.height, false)
  world.camera.aspect = size.width / size.height
  world.camera.updateProjectionMatrix()
}

export function poseLoadedSlot(current: SlotGpu, slot: Scene3DSlot) {
  if (current.contactShadow) {
    current.contactShadow.position.set(slot.position[0], slot.position[1] + .025, slot.position[2])
    current.contactShadow.scale.set(slot.scale, slot.scale * .65, 1)
  }
  current.loopSpeed = slot.loop?.speed ?? 0
  current.looping = isCylinderBackdrop(slot)
  current.drift = slot.drift ?? 0
  const scale = Math.max(0.05, slot.scale)
  if (current.kind === 'splat') {
    poseSplatMount(current.root, slot)
    return
  }
  if (current.kind === 'image' && isCylinderBackdrop(slot)) {
    current.root.position.set(0, CYLINDER_HEIGHT * 0.35 * scale, 0)
    current.root.rotation.y = slot.rotationY
    current.root.scale.setScalar(scale)
    return
  }
  if (current.kind === 'image' && slot.surface === 'cutout') {
    poseImageCutout(current.root, slot)
    return
  }
  if (current.kind === 'image') {
    current.root.rotation.order = 'YXZ'
    current.root.position.set(slot.position[0], slot.position[1] + (slot.surface === 'floor' ? 0 : 2.2), slot.position[2])
    current.root.rotation.x = slot.surface === 'floor' ? -Math.PI / 2 : 0
    current.root.rotation.y = slot.rotationY
    current.root.scale.setScalar(scale)
    return
  }
  current.root.position.set(slot.position[0], slot.position[1], slot.position[2])
  applySlotTilt(current.root, slot)
  current.root.scale.setScalar(current.baseScale * slot.scale)
}

/** All interaction/media redraws share preview and export postprocessing. */
export function renderWorld(world: GpuWorld) {
  drawWorld(world, () => {
    if (world.cinema) world.cinema.render()
    else world.renderer.render(world.scene, world.camera)
  })
}
