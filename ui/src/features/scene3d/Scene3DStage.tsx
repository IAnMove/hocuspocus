import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { useUiTranslation } from '../../i18n'
import { bindScreenMedia } from './screenMediaRuntime'
import { prepareWorldSfxMedia, worldSfxMediaReady } from '../sceneFx/worldRuntime'
import { worldSfxAtTime } from '../sceneFx/worldMotion'
import { namedSceneMeshes, namedSceneNodes } from './screenPlane'
import { slotMountKey } from './backdrop'
import { applyHairStrands } from './hairStrands.ts'
import { applyAtlasProjection } from './atlasProjection.ts'
import { SPLAT_CLOUD_NAME, createSplatMount, ensureSparkRenderer, loadSplatCloud, poseSplatMount } from './splatItem.ts'
import { createTransformGizmo, type TransformMode, type TransformPatch } from './transformGizmo.ts'
import { createEditOrbit } from './editOrbit'
import { createSelectionHighlight } from './selectionHighlight'
import { pickSceneId } from './scenePick'
import type { EditView } from './editCamera'
import { Box3, Frustum, Matrix4, TextureLoader } from 'three'
import { estimateFace, manualFace, FACE_PROFILES, type PlacementMode } from './speech/calibration'
import type { FacePlacement } from './speech/types'
import { pickFace } from './speech/pickFace'
import { mountPuppet, puppetOf } from './puppet/puppetActor'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { adoptCafeMaps, loadCafeMaps } from './cafeSet.ts'
import { syncDressing } from './dressing.ts'
import { isAtmosDressing } from './atmos/index.ts'
import { adoptDriveMaps, isDriveDressing, loadDriveMaps } from './driveSet.ts'
import {
  applyLight,
  catalogFromClips,
  createWorld,
  disposeObject,
  disposeWorld,
  fitGltf,
  imageBackdropMesh,
  type GpuWorld,
  paintWorld,
  placeSlot,
  placeholderMesh,
  poseLoadedSlot,
  prepareBackdropTexture,
  pruneSlots,
  resizeWorld,
  renderWorld,
  setWorldExportQuality,
  setWorldSize,
  slotNeedsReload,
  syncSlotClip,
  worldAssetsReady,
} from './gpu.ts'
import type { Scene3DClipCatalogEntry, Scene3DDocument, Scene3DSlot, Vec3 } from './types.ts'
import type { ExportRenderQuality } from './exportQuality.ts'
import { staticGeometry } from './staticGeometry'
import type { GeometrySample } from './geometryChecks.ts'
import { toModelPoint, toModelSpace } from './walkPath.ts'

type Props = {
  document: Scene3DDocument
  sceneSeconds: number
  selectedId?: string
  selectedWorldSfxId?: string
  transformMode?: TransformMode
  editing?: boolean
  freeView?: boolean
  onTransform?: (slotId: string, patch: TransformPatch) => void
  onSelect?: (slotId: string) => void
  onSlotClips?: (slotId: string, clips: Scene3DClipCatalogEntry[]) => void
  onSlotMeshes?: (slotId: string, meshes: string[], nodes: string[], puppet: boolean) => void
}

export type Scene3DStageHandle = {
  paint: (seconds: number, document?: Scene3DDocument) => HTMLCanvasElement | null
  ready: (slots: readonly Scene3DSlot[]) => boolean
  setExportSize: (width: number, height: number) => void
  setExportQuality: (enabled: boolean, render?: ExportRenderQuality) => void
  restoreSize: () => void
  canvas: () => HTMLCanvasElement | null
  beginExport: (document: Scene3DDocument) => void
  endExport: () => void
  facePlacement?: (slotId: string, profile: PlacementMode) => FacePlacement | undefined
  pickFace?: (slotId: string, x: number, y: number, previous?: FacePlacement) => FacePlacement | undefined
  prepareFrame?: (seconds: number, document: Scene3DDocument) => Promise<void>
  /** Scene points in the loaded model's own space (undo position, turn and fit scale), for a walk bake. */
  modelSpacePath?: (slotId: string, points: readonly Vec3[]) => [number, number][] | undefined
  /** One scene point in the loaded model's own space, for a sit/reach/look bake. */
  modelSpacePoint?: (slotId: string, point: Vec3) => [number, number, number] | undefined
  /** World boxes of every loaded model and the camera at one scene time, for the geometry checks. */
  geometrySample?: (seconds: number, document: Scene3DDocument) => GeometrySample | undefined
  /** The edit camera, when free view is on. Null while the shot camera is showing. */
  editViewPose?: () => EditView | null
  /** Aim the edit camera at one slot, or at the stage when nothing is selected. */
  frameSelection?: (slotId?: string) => void
}

/** Boxes of the loaded models after a paint. Skinned meshes are measured in their current pose. */
function sampleWorldGeometry(world: GpuWorld, document: Scene3DDocument, seconds: number): GeometrySample {
  world.camera.updateMatrixWorld()
  const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(world.camera.projectionMatrix, world.camera.matrixWorldInverse))
  const slots: GeometrySample['slots'] = []
  for (const slot of document.slots) {
    const gpu = world.slots.get(slot.id)
    if (!gpu || gpu.kind !== 'model' || !gpu.loaded || !gpu.root.visible) continue
    gpu.root.updateMatrixWorld(true)
    const box = new Box3().setFromObject(gpu.root, true)
    if (box.isEmpty()) continue
    slots.push({
      // A grounded slot stands on its own height; a character placed near the world floor is meant to stand on it
      // (one placed high up is taken as flying on purpose).
      id: slot.id, character: gpu.animations.length > 0, ground: slot.grounded ? slot.position[1] : 0,
      onFloor: Boolean(slot.grounded) || (slot.position[1] >= -1 && slot.position[1] <= 0.25),
      min: box.min.toArray() as Vec3, max: box.max.toArray() as Vec3, visible: frustum.intersectsBox(box),
      parts: gpu.animations.length ? undefined : staticGeometry(gpu.root, box),
    })
  }
  return { t: seconds, camera: world.camera.position.toArray() as Vec3, slots }
}

function loadScreen(world: GpuWorld, slot: Scene3DSlot, onError: (message: string) => void, onReady: () => void) {
  const gpu = world.slots.get(slot.id), screen = slot.screen
  if (!gpu || !screen?.sourceUrl || slot.speech?.facePack) return
  const abort = new AbortController(); gpu.screenAbort = abort
  void bindScreenMedia(gpu.root, screen, slot.media === 'screen', abort.signal, () => {
    if (!abort.signal.aborted && world.slots.get(slot.id) === gpu) renderWorld(world)
  }, slot.media === 'image' ? { look: slot.imageLook } : undefined).then(media => {
    if (world.slots.get(slot.id) !== gpu || abort.signal.aborted) { media.dispose(); return }
    gpu.screen = media
    onReady()
  }).catch(error => {
    if (abort.signal.aborted || world.slots.get(slot.id) !== gpu) return
    gpu.screenError = error instanceof Error ? error : new Error(String(error)); onError(gpu.screenError.message)
  })
}

function loadSlotGltf(
  world: GpuWorld,
  slot: Scene3DSlot,
  loader: GLTFLoader,
  cancelled: () => boolean,
  liveSlot: () => Scene3DSlot | undefined,
  onClips: ((slotId: string, clips: Scene3DClipCatalogEntry[]) => void) | undefined,
  onLoaded: (slot: Scene3DSlot, gltf: GLTF) => void,
) {
  const url = slot.sourceUrl
  if (!url) return
  loader.load(
    url,
    (gltf: GLTF) => {
      if (cancelled()) {
        disposeObject(gltf.scene)
        return
      }
      const live = liveSlot()
      if (!live || slotMountKey(live) !== slotMountKey(slot) || live.media !== 'model3d') {
        disposeObject(gltf.scene)
        return
      }
      applyHairStrands(gltf.scene)
      applyAtlasProjection(gltf.scene)
      gltf.scene.userData.speechPlacements = { ...Object.fromEntries(FACE_PROFILES.map(profile => [profile, estimateFace(gltf.scene, profile)])), bounds: manualFace(gltf.scene) }
      const baseScale = fitGltf(gltf.scene, live)
      placeSlot(world, live, gltf.scene, gltf.animations, baseScale, true)
      mountPuppet(gltf.scene, live.id)
      onLoaded(live, gltf)
      onClips?.(live.id, catalogFromClips(gltf.animations))
    },
    undefined,
    () => undefined,
  )
}

function loadSplatSlot(
  world: GpuWorld,
  slot: Scene3DSlot,
  cancelled: () => boolean,
  liveSlot: () => Scene3DSlot | undefined,
  repaint: () => void,
) {
  const url = slot.sourceUrl
  if (!url) return
  void ensureSparkRenderer(world).then(() => loadSplatCloud(url)).then(mesh => {
    if (cancelled()) {
      disposeObject(mesh)
      return
    }
    const live = liveSlot()
    if (!live || slotMountKey(live) !== slotMountKey(slot) || live.media !== 'splat') {
      disposeObject(mesh)
      return
    }
    const root = createSplatMount()
    root.getObjectByName(SPLAT_CLOUD_NAME)?.add(mesh)
    poseSplatMount(root, live)
    placeSlot(world, live, root, [], 1, true)
    repaint()
  }).catch(() => undefined)
}

function loadSlotImage(
  world: GpuWorld,
  slot: Scene3DSlot,
  cancelled: () => boolean,
  liveSlot: () => Scene3DSlot | undefined,
  repaint: () => void,
) {
  const url = slot.sourceUrl
  if (!url) { repaint(); return }
  new TextureLoader().load(
    url,
    (texture: import('three').Texture) => {
      if (cancelled()) {
        texture.dispose()
        return
      }
      const live = liveSlot()
      if (!live || slotMountKey(live) !== slotMountKey(slot) || live.media !== 'image') {
        texture.dispose()
        return
      }
      prepareBackdropTexture(texture)
      placeSlot(world, live, imageBackdropMesh(live, texture), [], 1, true)
      repaint()
    },
    undefined,
    () => undefined,
  )
}

function paintHighlight(
  world: GpuWorld,
  highlight: ReturnType<typeof createSelectionHighlight> | null,
  selectedId?: string,
  hoverId?: string,
) {
  highlight?.sync(
    selectedId ? world.slots.get(selectedId)?.root : undefined,
    hoverId ? world.slots.get(hoverId)?.root : undefined,
  )
}

export const Scene3DStage = forwardRef<Scene3DStageHandle, Props>(function Scene3DStage(
  { document, sceneSeconds, onSlotClips, onSlotMeshes, selectedId, selectedWorldSfxId, transformMode = 'translate', editing = false, freeView = false, onTransform, onSelect },
  ref,
) {
  const { t } = useUiTranslation('scene3dEditor')
  const [screenErrors, setScreenErrors] = useState<Record<string, string>>({})
  const screenError = document.slots.some(slot => screenErrors[slot.id] === slotMountKey(slot))
  const hostRef = useRef<HTMLDivElement>(null)
  const worldRef = useRef<GpuWorld | null>(null)
  const gizmoRef = useRef<ReturnType<typeof createTransformGizmo> | null>(null)
  const interactionRef = useRef({ onTransform, onSelect })
  useEffect(() => { interactionRef.current = { onTransform, onSelect } }, [onTransform, onSelect])
  const documentRef = useRef(document)
  const secondsRef = useRef(sceneSeconds)
  useEffect(() => { secondsRef.current = sceneSeconds }, [sceneSeconds])
  const onSlotClipsRef = useRef(onSlotClips)
  const onSlotMeshesRef = useRef(onSlotMeshes)
  const exportLockRef = useRef<Scene3DDocument | null>(null)
  const orbitRef = useRef<ReturnType<typeof createEditOrbit> | null>(null)
  const highlightRef = useRef<ReturnType<typeof createSelectionHighlight> | null>(null)
  const hoverRef = useRef('')
  const selectedRef = useRef(selectedId)
  useEffect(() => { selectedRef.current = selectedId }, [selectedId])

  useEffect(() => {
    if (exportLockRef.current) return
    documentRef.current = document
  }, [document])

  useEffect(() => {
    onSlotClipsRef.current = onSlotClips
    onSlotMeshesRef.current = onSlotMeshes
  }, [onSlotClips, onSlotMeshes])

  useImperativeHandle(ref, () => ({
    async prepareFrame(seconds, frozen) {
      const world = worldRef.current
      if (!world) return
      // Export dimensions may have changed the projected portal aspect. Mount
      // its current surface before awaiting media, including the first frame.
      paintWorld(world, frozen, seconds)
      await prepareWorldSfxMedia(world.worldSfx, frozen.worldSfx, seconds)
      await world.room?.seek(seconds)
      await Promise.all(frozen.slots.map(slot => slot.screen ? world.slots.get(slot.id)?.screen?.seek(seconds, slot.screen) : undefined))
    },
    paint(seconds, frozen) {
      const world = worldRef.current
      if (!world) return null
      paintWorld(world, frozen ?? exportLockRef.current ?? documentRef.current, seconds)
      return world.renderer.domElement
    },
    ready(slots) {
      const world = worldRef.current
      return Boolean(world && worldAssetsReady(world, slots) && worldSfxMediaReady(world.worldSfx, (exportLockRef.current ?? documentRef.current).worldSfx))
    },
    setExportSize(width, height) {
      const world = worldRef.current
      if (world) setWorldSize(world, width, height)
    },
    setExportQuality(enabled, render) {
      const world = worldRef.current
      if (!world) return
      setWorldExportQuality(world, enabled, render)
      const doc = documentRef.current
      if (isAtmosDressing(doc.dressing)) syncDressing(world, doc.dressing, undefined, doc.atmos)
    },
    restoreSize() {
      const world = worldRef.current
      const host = hostRef.current
      if (!world || !host) return
      resizeWorld(world, host)
      world.freeView = false
      paintWorld(world, documentRef.current, secondsRef.current)
      orbitRef.current?.resume()
      paintHighlight(world, highlightRef.current, selectedRef.current, hoverRef.current)
      renderWorld(world)
    },
    canvas() {
      return worldRef.current?.renderer.domElement ?? null
    },
    geometrySample(seconds, frozen) {
      const world = worldRef.current
      if (!world) return undefined
      paintWorld(world, frozen, seconds)
      return sampleWorldGeometry(world, frozen, seconds)
    },
    modelSpacePath(slotId, points) {
      const gpu = worldRef.current?.slots.get(slotId)
      const slot = documentRef.current.slots.find(item => item.id === slotId)
      if (!gpu || !slot || gpu.kind !== 'model' || !gpu.loaded) return undefined
      return toModelSpace(points, { position: slot.position, rotationY: slot.rotationY, scale: gpu.baseScale * slot.scale })
    },
    modelSpacePoint(slotId, point) {
      const gpu = worldRef.current?.slots.get(slotId)
      const slot = documentRef.current.slots.find(item => item.id === slotId)
      if (!gpu || !slot || gpu.kind !== 'model' || !gpu.loaded) return undefined
      return toModelPoint(point, { position: slot.position, rotationY: slot.rotationY, scale: gpu.baseScale * slot.scale })
    },
    facePlacement(slotId, profile) {
      const placement = worldRef.current?.slots.get(slotId)?.root.userData.speechPlacements?.[profile] as FacePlacement | undefined
      return placement ? structuredClone(placement) : undefined
    },
    pickFace(slotId, x, y, previous) {
      const world = worldRef.current, root = world?.slots.get(slotId)?.root
      return world && root ? pickFace(root, world.camera, world.renderer.domElement, x, y, previous) : undefined
    },
    beginExport(next) {
      orbitRef.current?.hold()
      highlightRef.current?.sync()
      gizmoRef.current?.hide()
      exportLockRef.current = next
      documentRef.current = next
    },
    endExport() {
      exportLockRef.current = null
      documentRef.current = document
    },
    editViewPose() {
      return orbitRef.current?.pose() ?? null
    },
    frameSelection(slotId) {
      const world = worldRef.current
      const orbit = orbitRef.current
      if (!world || !orbit) return
      orbit.frame(slotId ? world.slots.get(slotId)?.root : undefined)
      renderWorld(world)
    },
  }))

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const world = createWorld(host, documentRef.current.light, documentRef.current.camera.fov)
    worldRef.current = world
    let orbit: ReturnType<typeof createEditOrbit> | null = null
    gizmoRef.current = createTransformGizmo(
      world,
      (id, patch) => interactionRef.current.onTransform?.(id, patch),
      id => interactionRef.current.onSelect?.(id),
      dragging => orbit?.setGizmoDragging(dragging),
    )
    orbit = createEditOrbit(world)
    orbitRef.current = orbit
    const highlight = createSelectionHighlight(world.scene)
    highlightRef.current = highlight
    const hover = (event: PointerEvent) => {
      if (exportLockRef.current) return
      const id = pickSceneId(world, event.clientX, event.clientY)
      if (id === hoverRef.current) return
      hoverRef.current = id
      paintHighlight(world, highlight, selectedRef.current, id)
      renderWorld(world)
    }
    host.addEventListener('pointermove', hover)
    const resize = () => {
      if (exportLockRef.current) return
      resizeWorld(world, host)
      paintWorld(world, documentRef.current, secondsRef.current)
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(host)
    return () => {
      observer.disconnect()
      host.removeEventListener('pointermove', hover)
      orbit?.dispose()
      orbitRef.current = null
      highlight.dispose()
      highlightRef.current = null
      gizmoRef.current?.dispose()
      gizmoRef.current = null
      disposeWorld(world)
      worldRef.current = null
    }
  }, [])

  useEffect(() => {
    const world = worldRef.current
    if (!world || exportLockRef.current) return
    applyLight(world.dir, document.light)
  }, [document.light])

  useEffect(() => {
    const world = worldRef.current
    if (!world || exportLockRef.current) return
    if (document.dressing === 'cafe') {
      world.dressingReady = false
      syncDressing(world, 'cafe')
      let gone = false
      void loadCafeMaps().then(maps => {
        if (!adoptCafeMaps(maps, () => !gone && worldRef.current === world)) return
        syncDressing(world, 'cafe', { cafe: maps })
        world.dressingReady = true
      })
      return () => { gone = true }
    }
    if (isDriveDressing(document.dressing)) {
      world.dressingReady = false
      syncDressing(world, document.dressing)
      let gone = false
      void loadDriveMaps().then(maps => {
        if (!adoptDriveMaps(maps, () => !gone && worldRef.current === world)) return
        syncDressing(world, document.dressing, { drive: maps })
        world.dressingReady = true
      })
      return () => { gone = true }
    }
    world.dressingReady = true
    syncDressing(world, document.dressing, undefined, document.atmos, document.motionLab)
  }, [document.dressing, document.atmos, document.motionLab])

  useEffect(() => {
    const world = worldRef.current
    if (!world || exportLockRef.current) return
    const loader = new GLTFLoader()
    const repaint = () => {
      if (!exportLockRef.current) paintWorld(world, documentRef.current, secondsRef.current)
    }
    const bindScreen = (slot: Scene3DSlot) => loadScreen(world, slot,
      () => setScreenErrors(current => ({ ...current, [slot.id]: slotMountKey(slot) })),
      () => {
        setScreenErrors(current => {
          if (!(slot.id in current)) return current
          const next = { ...current }; delete next[slot.id]; return next
        })
        repaint()
      })
    pruneSlots(world, document.slots)
    for (const slot of document.slots) {
      const current = world.slots.get(slot.id)
      if (!slotNeedsReload(current, slot) && current) {
        poseLoadedSlot(current, slot)
        syncSlotClip(world, slot)
        continue
      }
      placeSlot(world, slot, placeholderMesh(slot), [], 1, !slot.sourceUrl)
      if (slot.media === 'screen') { bindScreen(slot); continue }
      const live = () => documentRef.current.slots.find(item => item.id === slot.id)
      const gone = () => worldRef.current !== world
      if (slot.media === 'splat') {
        loadSplatSlot(world, slot, gone, live, repaint)
        continue
      }
      if (slot.media === 'image') {
        loadSlotImage(world, slot, gone, live, () => { bindScreen(live() ?? slot); repaint() })
        continue
      }
      loadSlotGltf(world, slot, loader, gone, live, (slotId, clips) => {
        onSlotClipsRef.current?.(slotId, clips)
        repaint()
      }, (loaded, gltf) => {
        onSlotMeshesRef.current?.(loaded.id, namedSceneMeshes(gltf.scene), namedSceneNodes(gltf.scene), !!puppetOf(gltf.scene))
        bindScreen(loaded)
        repaint()
      })
    }
  }, [document.slots])

  useEffect(() => {
    const world = worldRef.current
    if (!world || exportLockRef.current) return
    const orbit = orbitRef.current
    if (!freeView) orbit?.setFree(false)
    paintWorld(world, document, sceneSeconds)
    if (freeView) orbit?.setFree(true)
    paintHighlight(world, highlightRef.current, selectedId, hoverRef.current)
    renderWorld(world)
    const worldCue = document.worldSfx?.find(cue => cue.id === selectedWorldSfxId)
    gizmoRef.current?.sync(
      selectedWorldSfxId ? undefined : document.slots.find(slot => slot.id === selectedId),
      transformMode,
      editing,
      worldCue ? worldSfxAtTime(worldCue, sceneSeconds) : undefined,
    )
  }, [document, sceneSeconds, selectedId, selectedWorldSfxId, transformMode, editing, freeView])

  return <><div ref={hostRef} className="absolute inset-0" data-testid="scene3d-stage" />
    {screenError && <p role="alert" className="absolute bottom-2 left-2 z-10 rounded bg-black/90 p-2 text-xs text-red-200">{t('screens.failed')}</p>}</>
})
