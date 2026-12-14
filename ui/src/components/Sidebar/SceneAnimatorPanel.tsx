import { controlLabel, controlReason, firstControlReason } from '../../i18n/controlLabel'
import i18n from 'i18next'
import { withCharacterPoseDimensions } from '../../lib/characterPoseDimensions'
import { sceneAudioWav, supportsSceneAac } from '../../features/sceneFx/audioExport'
import { waitForSceneImages } from '../../lib/sceneMediaReady'
import { mixFxAudio } from '../../features/sceneFx/mix'
import { encodeSpeechAudio } from '../../features/scene3d/speech/encodeAudio'
import { h264LevelCodec } from '../../features/scene3d/exportMp4'
import { presentSceneDocument, useSceneDocumentHandoff } from '../../features/sceneFx/handoff'
import { galleryWorkspaceEpoch, galleryWorkspaceName } from '../../stores/gallerySlice'
import { SceneFxControls } from '../../features/sceneFx/SceneFxControls'
import { SceneFxOverlay } from '../../features/sceneFx/SceneFxOverlay'
import { needsFrameSource } from '../../features/sceneFx/paint'
import { adoptPreparedSceneDocument, withFxShowcase } from '../../features/sceneFx/showcase'
import { KineticTextControls } from '../common/KineticTextControls'
import { Scene2DTemplateDialog } from '../../features/scene2d/Scene2DTemplateDialog'
import { RenderQualityPicker } from '../../features/render/RenderQualityPicker'
import { serverLevel, type RenderChoice } from '../../features/render/renderEstimate.ts'
import { ExportReviewPanel } from '../../features/render/ExportReviewPanel.tsx'
import { reviewFromArtifact, type ExportReviewInput } from '../../features/render/exportReview.ts'
import { renderOnServer } from '../../features/render/serverSceneExport.ts'
import { KineticTextOverlay } from '../common/KineticTextOverlay'
import { CelStudio } from '../../features/scene2d/cel/CelStudio'
import { ImageLayerPreview } from '../../features/scene2d/ImageLayerPreview'
import { exportedPicture, loadSequenceImages, type SequenceImages } from '../../features/scene2d/sequenceMedia'
import { CelPreview } from '../../features/scene2d/cel/CelPreview'
import { CelAudio } from '../../features/scene2d/cel/CelAudio'
import { audioPreview } from '../../features/scene2d/cel/previewSound'
import { LiveRhythmStore, SceneFinalPreview, SceneFinishControls, SceneMotionControls } from '../../features/scene2d/boostControls'
import { beatEnvelope } from '../../lib/scene2d/motion'
import { parseKineticTexts } from '../../lib/kineticText'
import { memo, useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import type { ParseKeys } from 'i18next'
import { AlignHorizontalJustifyCenter, AlignVerticalJustifyCenter, Box, Camera, ChevronDown, ChevronUp, CloudRain, Copy, CopyPlus, Download, Eye, EyeOff, FileJson, Film, FolderOpen, Grid3X3, Image as ImageIcon, Loader2, Lock, Magnet, Mic, Play, Plus, Redo2, Save, Trash2, Undo2, Unlock, Video } from 'lucide-react'
import { ArrayBufferTarget, Muxer } from 'mp4-muxer'
import { useUiTranslation } from '../../i18n'
import { useStore } from '../../stores/useStore'
import { defaultSpeechModel } from '../../lib/preferredModels'
import { analyzeAudio, deleteCharacterKit, fetchCharacterKitLibrary, fetchOutputs, generateLlmText, saveCharacterKit, saveScene as saveSceneOutput, saveSceneRecording, uploadImage } from '../../api/client'

import type { AssetExplorerPurpose } from '../common/assetExplorer.ts'
import {
  applyLayerSourceCommit,
  bindKindFromCatalogType,
  bindLocalLayerFiles,
  captureLayerBind,
  catalogLayerOutput,
  makeLiveLayerSource,
  type LayerBindSink,
} from '../../lib/sceneLayerBind.ts'
import {
  bindKindFromLayerType,
  explorerPurposeForBindKind,
  type LayerSourceCapture,
  type SceneLayerBindKind,
} from '../../lib/sceneLayerSource.ts'
import { SceneAnimatorAudioInput, SceneAnimatorExplorer, SceneAnimatorNarrativeSetup } from './SceneAnimatorExplorer'
import { generateSceneSpeechClip } from '../../lib/sceneSpeech'
import { SceneRecipePanel } from './SceneRecipePanel'
import { TemplateComposerDialog } from '../../features/sceneTemplates/TemplateComposerDialog'
import type { SceneRecipe } from '../../lib/sceneRecipe'
import { sceneToRecipe } from '../../lib/sceneToRecipe'
import { parseSceneFile, sceneFileName, serializeSceneFile } from '../../lib/sceneFile'
import { SceneHandoffRecovery } from '../../lib/sceneRecovery'
import { SceneLibraryDialog } from './SceneLibraryDialog'
import { PENDING_SCENE_KEY } from '../../lib/sceneOutput'
import { loadAgentLibraryScene } from '../../lib/agentSceneOpen'
import { normalizeSceneLookupName } from '../../lib/sceneLibrary'
import { assessNarrativeAsset } from '../../lib/assetSuitability'
import { getSceneClipTime } from '../../lib/sceneClip'
import { sanitizeSceneMotion } from '../../lib/sceneMotion'
import { applySceneRhythmToLayer, buildSceneRhythmMap, type SceneRhythmCueSource, type SceneRhythmProfile } from '../../lib/sceneRhythm'
import { applyCutoutDialogue, bindCutoutFaceToPose, ensureCutoutFacePlayback, findCutoutMouthLayers, isCutoutFaceLayer, normalizeAlignedCutoutUnits, planAlignedCutoutDialogue, planCutoutDialogue, rebuildCutoutDialogueLayers, type SceneDialogueBeat } from '../../lib/cutoutDialogue'
import { captureCharacterKitFaceAnchor, characterKitAssetFromLayer, claimUnusedCharacterKitId, createCharacterKit, emptyCharacterKitLibrary, mountCharacterKitLayers, syncMountedCharacterKitLayers, syncSceneCharacterKits, type CharacterKit, type CharacterKitAlphaStatus, type CharacterMouthState } from '../../lib/characterKit'
import { consumeFaceRigHandoff, FACE_RIG_HANDOFF_EVENT, kitFromFaceRigHandoff } from '../../lib/characterKitHandoff'
import { rememberCharacterKitLibrary, rememberVideo3dScene } from '../../features/agent/wizardLabSession'
import { carrySceneSidecars, createNarrativeScene, getNarrativeTemplate, type NarrativeSceneId, type NarrativeTemplateInput } from '../../lib/sceneNarrative'
import { applySceneCopilotProposal, buildSceneCopilotSystemPrompt, buildSceneScopeCopilotSystemPrompt, describeSceneCopilotProposal, parseSceneCopilotProposal, SCENE_COPILOT_JSON_SCHEMA, type SceneCopilotProposal } from '../../lib/sceneCopilot'
import { evaluateSceneLayer, getSceneEvents, getSceneKeyframes, getSceneLayerTiming, mapSceneAnimationPoints, normalizeSceneEvents, normalizeSceneKeyframes, sceneProgressFromSeconds, sceneTimeToLayerTime, sceneVideoTime, withNormalizedSceneTiming, withSceneKeyframes } from '../../lib/sceneTimeline'
import { seamOccluderDataUri, type SeamOccluderKind } from '../../lib/seamOccluder'
import type { AudioAnalysisResult, Scene, SceneAnimationEvent, SceneAtmosphereKind, SceneBlendMode, SceneCurve, SceneFrameRate, SceneKeyframe, SceneMask } from '../../types'
import { canonicalSceneFps } from '../../lib/sceneFps.ts'
import { createSceneEvaluator, type SceneEvaluator } from '../../lib/scene2d/evaluate'
import { layerPicturePoint, paintScene2D } from '../../lib/scene2d/paint'
import { videosSettled } from '../../lib/scene2d/videoSettle'
import { assignZ, breakDependencyCycles, dependencyWouldCycleIn, layerMediaMissing, normalizeScene2DLayers, normalizeZ } from '../../lib/scene2d/normalize'
import { ATMOSPHERE_KINDS, ATMOSPHERE_OPACITY, ATMOSPHERE_PRESETS, DEFAULT_EFFECTS, clipsToLayer, drawAtmosphere, effectFilter, finiteNumber, hasCanvasFilterEffects, isVisualLayer, normalizedAtmosphere, normalizedEffects, normalizedStrip, stripFlipCss } from '../../lib/scene2d/layerStyle'
import type { AnimatorLayer, AnimatorLayerType, AnimatorScene, Atmosphere, LayerEffects, LayerStrip, Point, VisualAnimatorLayer, VisualLayerType } from '../../lib/scene2d/types'
import { SceneTimeline } from './SceneTimeline'
import { CylinderPanoramaComparison } from './CylinderPanoramaComparison'
import { CharacterKitLibraryPanel } from '../../features/characters/CharacterKitLibraryPanel'
import type { CharacterKitEditorTab } from '../../features/characters/characterKitGuide'
import { listenForAgentSceneControl, listenForAgentSceneRhythm, listenForAgentSceneWorkflow } from '../../features/agent/agentUiBus'

type ParallaxPreset = 'background' | 'midground' | 'foreground'
type PresetCategory = 'classic' | 'game' | 'cinematic'
type Preset = { id: string; category: PresetCategory; start: Point; end: Point; duration: number; spin: boolean; curve: SceneCurve; requiresTarget?: boolean; preview: string; poster: string }
type CameraPreset = { id: string; start: Point; end: Point; duration: number; curve: SceneCurve; shake?: { amount: number; frequency: number; seed?: number } }
type PhotoMotionPreset = CameraPreset
type Gesture = { id: string; mode: 'move' | 'resize' | 'orbit'; startX: number; startY: number; x: number; y: number; scale: number; rotationX: number; rotationY: number }
type ModelViewerAnimationElement = HTMLElement & { loaded?: boolean; availableAnimations?: string[]; animationName?: string; currentTime: number; duration: number; pause: () => void }
type SpeechRecognizer = { lang: string; continuous: boolean; interimResults: boolean; start: () => void; stop: () => void; onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onerror: (() => void) | null; onend: (() => void) | null }
type SpeechRecognizerConstructor = new () => SpeechRecognizer

const makePoint = (x: number, y: number, scale: number): Point => ({ x, y, scale })
const scene3dKey = (key: string) => key as ParseKeys<'scene3d'>
const CAMERA_PRESETS: CameraPreset[] = [
  { id: 'camera-locked', start: { x: 50, y: 50, scale: 1, rotation: 0 }, end: { x: 50, y: 50, scale: 1, rotation: 0 }, duration: 5, curve: 'linear' },
  { id: 'camera-pan-right', start: { x: 35, y: 50, scale: 1, rotation: 0 }, end: { x: 65, y: 50, scale: 1, rotation: 0 }, duration: 5, curve: 'ease' },
  { id: 'camera-pan-left', start: { x: 65, y: 50, scale: 1, rotation: 0 }, end: { x: 35, y: 50, scale: 1, rotation: 0 }, duration: 5, curve: 'ease' },
  { id: 'camera-push-in', start: { x: 50, y: 50, scale: 1, rotation: 0 }, end: { x: 50, y: 50, scale: 1.55, rotation: 0 }, duration: 6, curve: 'ease' },
  { id: 'camera-pull-out', start: { x: 50, y: 50, scale: 1.6, rotation: 0 }, end: { x: 50, y: 50, scale: 1, rotation: 0 }, duration: 5, curve: 'ease' },
  { id: 'camera-crane-up', start: { x: 50, y: 68, scale: 1.15, rotation: 0 }, end: { x: 50, y: 34, scale: 1, rotation: 0 }, duration: 5, curve: 'ease' },
  { id: 'camera-dutch-drift', start: { x: 44, y: 54, scale: 1.05, rotation: -6 }, end: { x: 57, y: 46, scale: 1.28, rotation: 7 }, duration: 6, curve: 'ease' },
  { id: 'camera-handheld', start: { x: 50, y: 50, scale: 1.08, rotation: 0 }, end: { x: 51, y: 49, scale: 1.12, rotation: .6 }, duration: 6, curve: 'ease', shake: { amount: .75, frequency: 3.2, seed: 1.7 } },
  { id: 'camera-whip-pan', start: { x: 28, y: 50, scale: 1.18, rotation: -2 }, end: { x: 72, y: 50, scale: 1.05, rotation: 2 }, duration: 1.1, curve: 'dramatic', shake: { amount: .35, frequency: 7, seed: 3.1 } },
  { id: 'camera-dolly', start: { x: 36, y: 57, scale: 1.5, rotation: -2 }, end: { x: 58, y: 46, scale: .92, rotation: 0 }, duration: 5.5, curve: 'ease' },
]
const PHOTO_MOTION_PRESETS: PhotoMotionPreset[] = [
  { id: 'photo-documentary-push', start: { x: 50, y: 51, scale: 1.04, rotation: 0 }, end: { x: 48, y: 47, scale: 1.3, rotation: 0 }, duration: 7, curve: 'ease' },
  { id: 'photo-ken-burns-left', start: { x: 43, y: 50, scale: 1.18, rotation: 0 }, end: { x: 57, y: 50, scale: 1.24, rotation: 0 }, duration: 8, curve: 'ease' },
  { id: 'photo-ken-burns-right', start: { x: 57, y: 50, scale: 1.18, rotation: 0 }, end: { x: 43, y: 50, scale: 1.24, rotation: 0 }, duration: 8, curve: 'ease' },
  { id: 'photo-portrait-rise', start: { x: 50, y: 58, scale: 1.12, rotation: 0 }, end: { x: 50, y: 42, scale: 1.3, rotation: 0 }, duration: 7, curve: 'ease' },
  { id: 'photo-reveal-pullback', start: { x: 52, y: 48, scale: 1.42, rotation: 0 }, end: { x: 50, y: 50, scale: 1.06, rotation: 0 }, duration: 7, curve: 'ease' },
  { id: 'photo-diagonal-discovery', start: { x: 42, y: 58, scale: 1.08, rotation: 0 }, end: { x: 58, y: 42, scale: 1.32, rotation: 0 }, duration: 7.5, curve: 'ease' },
  { id: 'photo-intimate-closeup', start: { x: 51, y: 53, scale: 1.1, rotation: 0 }, end: { x: 46, y: 45, scale: 1.43, rotation: 0 }, duration: 8, curve: 'ease' },
  { id: 'photo-dutch-tension', start: { x: 47, y: 53, scale: 1.12, rotation: -2.5 }, end: { x: 54, y: 47, scale: 1.34, rotation: 3 }, duration: 6.5, curve: 'ease' },
  { id: 'photo-handheld-memory', start: { x: 50, y: 51, scale: 1.12, rotation: -.3 }, end: { x: 49, y: 48, scale: 1.22, rotation: .4 }, duration: 7, curve: 'ease' },
  { id: 'photo-rostrum-scan', start: { x: 50, y: 40, scale: 1.26, rotation: 0 }, end: { x: 50, y: 60, scale: 1.26, rotation: 0 }, duration: 8, curve: 'ease' },
]
const PRESETS: Preset[] = ([
  ['turntable', 50, 50, 50, 50, .8, .8, 5, true, 'linear'], ['meteor', -10, 82, 112, 18, .22, .65, 2, true, 'dramatic'], ['space-cruise', 8, 54, 92, 43, .48, .68, 5, true, 'ease'], ['hover', 50, 54, 50, 46, .7, .76, 4, true, 'ease'], ['landing', 50, -12, 50, 60, .2, .82, 4, false, 'bounce'], ['liftoff', 50, 68, 54, -15, .82, .28, 3, false, 'dramatic'], ['zoom-in', 50, 50, 50, 50, .18, 1.35, 3, true, 'dramatic'], ['zoom-out', 50, 50, 50, 50, 1.25, .18, 3, true, 'ease'], ['drift-right', 25, 50, 75, 50, .68, .68, 6, false, 'linear'], ['drift-left', 75, 50, 25, 50, .68, .68, 6, false, 'linear'], ['diagonal-rise', 20, 82, 78, 22, .38, .82, 4, true, 'ease'], ['diagonal-drop', 78, 16, 24, 84, .82, .35, 3, true, 'dramatic'], ['pop', 50, 50, 50, 50, .05, .85, 1, true, 'bounce'], ['glide', -8, 72, 108, 70, .4, .52, 4, false, 'ease'], ['pass-camera', 16, 50, 90, 50, .18, 1.5, 3, true, 'dramatic'], ['vibrate', 49, 51, 51, 49, .72, .75, 2, false, 'bounce'], ['orbit-sweep', 18, 70, 86, 30, .32, .9, 5, true, 'ease'], ['center-reveal', 50, 105, 50, 52, .35, .9, 3, true, 'ease'], ['exit-frame', 50, 50, 120, -10, .8, .25, 2, true, 'dramatic'], ['floating-logo', 50, 45, 50, 55, .72, .72, 4, true, 'ease'],
].map(([id, sx, sy, ex, ey, ss, es, duration, spin, curve]) => ({ id: id as string, category: 'classic' as const, start: makePoint(sx as number, sy as number, ss as number), end: makePoint(ex as number, ey as number, es as number), duration: duration as number, spin: spin as boolean, curve: curve as SceneCurve })) as Array<Omit<Preset, 'preview' | 'poster'>>).concat([
  { id: 'orbit-layer', category: 'cinematic', start: makePoint(50, 50, .45), end: makePoint(50, 50, .45), duration: 5, spin: true, curve: 'linear', requiresTarget: true },
  { id: 'game-spawn', category: 'game', start: { x: 50, y: 55, scale: .05, opacity: 0 }, end: { x: 50, y: 50, scale: .8, opacity: 1 }, duration: 1.2, spin: true, curve: 'bounce' },
  { id: 'loot-drop', category: 'game', start: makePoint(50, -18, .35), end: makePoint(50, 72, .72), duration: 1.4, spin: true, curve: 'bounce' },
  { id: 'item-pickup', category: 'game', start: { x: 50, y: 68, scale: .72, opacity: 1 }, end: { x: 50, y: 20, scale: .12, opacity: 0 }, duration: .9, spin: true, curve: 'dramatic' },
  { id: 'projectile-launch', category: 'game', start: makePoint(-12, 58, .16), end: makePoint(115, 42, .5), duration: .75, spin: true, curve: 'dramatic' },
  { id: 'boss-entrance', category: 'game', start: { x: 50, y: -20, scale: .18, opacity: 0 }, end: { x: 50, y: 58, scale: 1.25, opacity: 1 }, duration: 2.2, spin: false, curve: 'bounce' },
  { id: 'dodge-dash', category: 'game', start: makePoint(30, 55, .82), end: makePoint(78, 50, .68), duration: .55, spin: false, curve: 'dramatic' },
  { id: 'hit-knockback', category: 'game', start: makePoint(55, 48, .88), end: makePoint(32, 58, .62), duration: .65, spin: true, curve: 'bounce' },
  { id: 'power-up-rise', category: 'game', start: { x: 50, y: 78, scale: .3, opacity: .25 }, end: { x: 50, y: 42, scale: 1.05, opacity: 1 }, duration: 1.8, spin: true, curve: 'bounce' },
  { id: 'cinematic-push', category: 'cinematic', start: makePoint(38, 55, .28), end: makePoint(54, 48, 1.18), duration: 5.5, spin: false, curve: 'ease' },
  { id: 'hero-flyover', category: 'cinematic', start: makePoint(-18, 22, .22), end: makePoint(118, 72, 1.15), duration: 4.2, spin: true, curve: 'ease' },
  { id: 'fade-reveal', category: 'cinematic', start: { x: 50, y: 50, scale: .78, opacity: 0 }, end: { x: 50, y: 50, scale: .92, opacity: 1 }, duration: 2.5, spin: false, curve: 'ease' },
  { id: 'foreground-parallax', category: 'cinematic', start: makePoint(-28, 50, 1.55), end: makePoint(128, 50, 1.55), duration: 7, spin: false, curve: 'linear' },
  { id: 'crane-reveal', category: 'cinematic', start: { x: 50, y: 112, scale: 1.3, opacity: .2 }, end: { x: 50, y: 45, scale: .72, opacity: 1 }, duration: 4.5, spin: false, curve: 'ease' },
  { id: 'portal-arrival', category: 'cinematic', start: { x: 50, y: 50, scale: .02, opacity: 0 }, end: { x: 50, y: 50, scale: 1, opacity: 1 }, duration: 1.6, spin: true, curve: 'dramatic' },
]).map(preset => ({ ...preset, preview: `/preset-previews/${preset.id}.webm`, poster: `/preset-previews/${preset.id}.webp` }))

const DEFAULT_COMPOSITION: NonNullable<Scene['composition']> = { showGrid: false, gridSize: 10, snap: false, safeArea: 'none' }
const ATMOSPHERE_LABELS: Record<SceneAtmosphereKind, string> = {
  rain: 'Cinematic rain',
  snow: 'Falling snow',
  dust: 'Floating dust',
  embers: 'Rising embers',
  fog: 'Rolling fog',
  smoke: 'Drifting smoke',
  ash: 'Falling ash',
  fireflies: 'Fireflies',
  confetti: 'Confetti shower',
  bokeh: 'Dreamy bokeh',
  sparkles: 'Magic sparkles',
  bubbles: 'Underwater bubbles',
  speedlines: 'Speed lines',
  leaves: 'Falling leaves',
}
const ATMOSPHERE_DESCRIPTIONS: Record<SceneAtmosphereKind, string> = {
  rain: 'Layered rain streaks with depth and wind.',
  snow: 'Soft flakes with gentle lateral drift.',
  dust: 'Warm motes for interiors, ruins and sunbeams.',
  embers: 'Glowing particles rising from fire or destruction.',
  fog: 'Large translucent banks moving across the frame.',
  smoke: 'Soft plumes that rise and disperse with the wind.',
  ash: 'Irregular grey fallout for burned or volcanic scenes.',
  fireflies: 'Warm wandering lights with organic pulsing.',
  confetti: 'Multicolour rotating pieces for celebrations.',
  bokeh: 'Large dreamy lights with a slow cinematic drift.',
  sparkles: 'Twinkling four-point stars for magical reveals.',
  bubbles: 'Outlined bubbles rising through underwater shots.',
  speedlines: 'Fast directional streaks for action and impacts.',
  leaves: 'Rotating autumn leaves with varied warm colours.',
}
const blankScene = (): AnimatorScene => ({ version: 1, name: i18n.t('untitledScene', { ns: 'studio', defaultValue: 'Untitled scene' }), width: 1280, height: 720, fps: 30, duration: 5, layers: [], composition: { ...DEFAULT_COMPOSITION } })
const AUTOSAVE_KEY = 'maestro-scene-animator-autosave-v1'
const HISTORY_LIMIT = 80
const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
const isMissing = (source: string) => source.startsWith('blob:')
const findLayerElements = (root: HTMLElement | null, id: string) => Array.from(root?.querySelectorAll<HTMLElement>('[data-layer-id]') ?? []).filter(element => element.dataset.layerId === id)
const findLayerElement = (root: HTMLElement | null, id: string) => findLayerElements(root, id)[0] ?? null
/** Places the effects that start on a layer (a laser from a cutout's rifle) in the live preview as the export does. */
const previewLayerPoint = (scene: AnimatorScene, evaluator: SceneEvaluator, stage: { current: HTMLElement | null }, progress: number) =>
  (scene.sfx ?? []).some(cue => cue.from?.layerId)
    ? layerPicturePoint(scene, scene, evaluator, layer => findLayerElement(stage.current, layer.id) as HTMLVideoElement | HTMLImageElement | null, progress, progress * scene.duration)
    : undefined
const modelViewerCanvas = (element: HTMLElement | null) => {
  const root = element?.shadowRoot
  if (!root) return null
  const rendered = root.querySelector<HTMLCanvasElement>('#webgl-canvas')
  if (rendered) return rendered
  const canvases = Array.from(root.querySelectorAll<HTMLCanvasElement>('canvas'))
  return canvases.find(canvas => canvas.getBoundingClientRect().width > 0) ?? canvases.at(-1) ?? null
}
const iconFor = (type: AnimatorLayerType) => type === 'camera' ? <Camera size={13} /> : type === 'effect' ? <CloudRain size={13} /> : type === 'model3d' ? <Box size={13} /> : type === 'video' ? <Video size={13} /> : <ImageIcon size={13} />
const PARALLAX_PRESETS: Record<ParallaxPreset, number> = { background: .3, midground: .7, foreground: 1.2 }
const RESOLUTIONS = [
  ['HD landscape', 1280, 720], ['Full HD landscape', 1920, 1080], ['4K landscape', 3840, 2160],
  ['Square', 1080, 1080], ['HD portrait', 720, 1280], ['Full HD portrait', 1080, 1920], ['4K portrait', 2160, 3840],
] as const

const ANIMATED_FIELDS = ['x', 'y', 'scale', 'opacity', 'rotation'] as const
type AnimatedField = typeof ANIMATED_FIELDS[number]

const endpointValue = (layer: AnimatorLayer, endpoint: 'start' | 'end', field: AnimatedField) => {
  const value = layer.animation[endpoint][field]
  if (typeof value === 'number') return value
  return field === 'opacity' ? layer.transform.opacity : field === 'rotation' ? layer.transform.rotation ?? 0 : 0
}

const reconcileLegacyKeyframeUpdate = (before: AnimatorLayer, after: AnimatorLayer): AnimatorLayer => {
  if (!before.animation.keyframes?.length || after.animation.keyframes !== before.animation.keyframes) return after
  let frames = getSceneKeyframes(before)
  for (const field of ANIMATED_FIELDS) {
    const beforeStart = endpointValue(before, 'start', field)
    const beforeEnd = endpointValue(before, 'end', field)
    const afterStart = endpointValue(after, 'start', field)
    const afterEnd = endpointValue(after, 'end', field)
    const startChanged = Math.abs(afterStart - beforeStart) > 1e-9
    const endChanged = Math.abs(afterEnd - beforeEnd) > 1e-9
    if (!startChanged && !endChanged) continue
    const transformChanged = field in before.transform && field in after.transform && before.transform[field as keyof typeof before.transform] !== after.transform[field as keyof typeof after.transform]
    if (startChanged && endChanged && transformChanged && (field === 'scale' || field === 'opacity') && Math.abs(afterStart - afterEnd) < 1e-9) {
      frames = frames.map(frame => ({ ...frame, [field]: afterStart }))
    } else if (startChanged && endChanged && Math.abs((afterStart - beforeStart) - (afterEnd - beforeEnd)) < 1e-9) {
      const delta = afterStart - beforeStart
      frames = frames.map(frame => ({ ...frame, [field]: frame[field] + delta }))
    } else {
      frames = frames.map((frame, index) => index === 0 && startChanged ? { ...frame, [field]: afterStart } : index === frames.length - 1 && endChanged ? { ...frame, [field]: afterEnd } : frame)
    }
  }
  if (before.animation.curve !== after.animation.curve) frames = frames.map(frame => ({ ...frame, curve: after.animation.curve }))
  return withSceneKeyframes(after, frames, after.animation.duration) as AnimatorLayer
}

const MotionPresetCard = memo(function MotionPresetCard({ preset, selected, onSelect }: { preset: Preset; scopeId: string; selected: boolean; onSelect: () => void }) {
  const { t } = useUiTranslation('scene3d')
  const videoRef = useRef<HTMLVideoElement>(null)
  const [hovered, setHovered] = useState(false)
  const play = () => { setHovered(true); const video = videoRef.current; if (!video) return; video.currentTime = 0; void video.play().catch(() => {}) }
  const stop = () => { setHovered(false); const video = videoRef.current; if (!video) return; video.pause(); video.currentTime = 0 }
  return <button type="button" onClick={onSelect} onPointerEnter={play} onPointerLeave={stop} onFocus={play} onBlur={stop} className={`overflow-hidden rounded border text-left transition-colors ${selected ? 'border-accent-blue bg-accent-blue/10 ring-1 ring-accent-blue/40' : 'border-border bg-bg-primary hover:border-accent-blue/70'}`}>
    <div className="relative aspect-video overflow-hidden bg-[#07111f]"><img src={preset.poster} alt="" className="absolute inset-0 h-full w-full object-cover" /><video ref={videoRef} src={preset.preview} poster={preset.poster} muted loop playsInline preload="metadata" className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity ${hovered ? 'opacity-100' : 'opacity-0'}`} /></div>
    <div className="flex min-h-9 items-center justify-between gap-1 px-1.5 py-1"><span className="line-clamp-2 text-[9px] leading-tight text-text-secondary">{t(scene3dKey(`motionPresets.${preset.id}`))}</span><span className="flex shrink-0 flex-col items-end gap-0.5">{preset.category !== 'classic' && <span className={`rounded px-1 py-0.5 text-[7px] uppercase ${preset.category === 'game' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-purple-500/15 text-purple-300'}`}>{t(`categories.${preset.category}`)}</span>}{preset.requiresTarget && <span className="rounded bg-accent-blue/15 px-1 py-0.5 text-[8px] text-accent-blue">{t('animator.twoLayers')}</span>}</span></div>
  </button>
}, (previous, next) => previous.preset === next.preset && previous.scopeId === next.scopeId && previous.selected === next.selected)

const PhotoMotionPresetCard = memo(function PhotoMotionPresetCard({ preset, source, selected, onSelect }: { preset: PhotoMotionPreset; source: string; scopeId: string; selected: boolean; onSelect: () => void }) {
  const { t } = useUiTranslation('scene3d')
  const [hovered, setHovered] = useState(false)
  const camera = hovered ? preset.end : preset.start
  const previewTransform = `translate(${(50 - camera.x) * .55}%, ${(50 - camera.y) * .55}%) scale(${camera.scale}) rotate(${-Number(camera.rotation ?? 0)}deg)`
  return <button
    type="button"
    title={t(scene3dKey(`photoPresets.${preset.id}.description`))}
    onClick={onSelect}
    onPointerEnter={() => setHovered(true)}
    onPointerLeave={() => setHovered(false)}
    onFocus={() => setHovered(true)}
    onBlur={() => setHovered(false)}
    className={`overflow-hidden rounded border text-left transition-colors ${selected ? 'border-cyan-300 bg-cyan-400/10 ring-1 ring-cyan-300/40' : 'border-border bg-bg-primary hover:border-cyan-400/70'}`}
  >
    <div className="relative aspect-video overflow-hidden bg-[#07111f]">
      <img
        src={source}
        alt=""
        className="absolute inset-[-8%] h-[116%] w-[116%] object-cover"
        style={{ transform: previewTransform, transition: hovered ? `transform ${Math.min(3.5, preset.duration * .5)}s ease-in-out` : 'transform 220ms ease-out' }}
      />
      {preset.shake && <span className="absolute right-1 top-1 rounded bg-black/55 px-1 py-0.5 text-[7px] text-cyan-100">{t('animator.organic')}</span>}
    </div>
    <div className="px-1.5 py-1">
      <div className="text-[9px] leading-tight text-text-secondary">{t(scene3dKey(`photoPresets.${preset.id}.label`))}</div>
      <div className="mt-0.5 line-clamp-2 text-[7px] leading-tight text-text-muted">{t(scene3dKey(`photoPresets.${preset.id}.description`))}</div>
    </div>
  </button>
}, (previous, next) => previous.preset === next.preset && previous.source === next.source && previous.scopeId === next.scopeId && previous.selected === next.selected)

function AtmospherePreview({ atmosphere, seconds, width, height, layerId }: { atmosphere: Atmosphere; seconds: number; width: number; height: number; layerId: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const pixelWidth = Math.max(1, Math.round(width))
  const pixelHeight = Math.max(1, Math.round(height))
  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    context.clearRect(0, 0, canvas.width, canvas.height)
    context.save()
    context.translate(canvas.width / 2, canvas.height / 2)
    drawAtmosphere(context, atmosphere, seconds, canvas.width, canvas.height)
    context.restore()
  }, [atmosphere, seconds, pixelWidth, pixelHeight])
  return <canvas ref={canvasRef} data-layer-id={layerId} width={pixelWidth} height={pixelHeight} className="h-full w-full" />
}

function seekAnimatorReview(
  time: number,
  duration: number,
  recording: boolean,
  frame: number | null,
  setPlaying: (value: boolean) => void,
  sync: (seconds: number) => void,
  setProgress: (value: number) => void,
) {
  if (recording) return
  if (frame) cancelAnimationFrame(frame)
  setPlaying(false)
  sync(time)
  setProgress(Math.max(0, Math.min(1, time / Math.max(0.1, duration))))
}

export function SceneAnimatorPanel() {
  const { t } = useUiTranslation('scene3d')
  const { t: studioT } = useUiTranslation('studio')
  const { t: commonT } = useUiTranslation('common')
  const outputs = useStore(s => s.outputs)
  const loadOutputs = useStore(s => s.loadOutputs)
  const workspace = useStore(s => s.activeWorkspace)
  const setGenerationMode = useStore(s => s.setGenerationMode)
  const setSidebarMode = useStore(s => s.setSidebarMode)
  const setMediaFilter = useStore(s => s.setMediaFilter)
  const setSidebarOpen = useStore(s => s.setSidebarOpen)
  const selectedSpeechModel = useStore(s => s.selectedModelPerAudioSubMode.speech ?? defaultSpeechModel(s.models))
  const [scene, setScene] = useState<AnimatorScene>(blankScene)
  const sceneRef = useRef(scene)
  const sceneRecovery = useRef(new SceneHandoffRecovery())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [templateComposerOpen, setTemplateComposerOpen] = useState(false)
  const [userTemplatesOpen, setUserTemplatesOpen] = useState(false)
  const [assetExplorer, setAssetExplorer] = useState<AssetExplorerPurpose | null>(null)
  const [playing, setPlaying] = useState(false)
  const [recording, setRecording] = useState(false)
  const renderChoiceRef = useRef<RenderChoice>({ level: 'draft', shutter: 0 })
  const [publishing, setPublishing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [progress, setProgress] = useState(0)
  const [flash, setFlash] = useState<{ x: number; y: number } | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [receiptReview, setReceiptReview] = useState<ExportReviewInput | null>(null)
  const [motionText, setMotionText] = useState('')
  const [reassignId, setReassignId] = useState<string | null>(null)
  const [jsonOpen, setJsonOpen] = useState(false)
  const [selectedPresetId, setSelectedPresetId] = useState('')
  const [narrativeTemplateId, setNarrativeTemplateId] = useState<NarrativeSceneId>('inner-thought')
  const [narrativeHero, setNarrativeHero] = useState('')
  const [narrativePlate, setNarrativePlate] = useState('')
  const [narrativePlateLoopReady, setNarrativePlateLoopReady] = useState(false)
  const [narrativeProp, setNarrativeProp] = useState('')
  const [narrativeForeground, setNarrativeForeground] = useState('')
  const [narrativeMood, setNarrativeMood] = useState<NonNullable<NarrativeTemplateInput['controls']>['mood']>('calm')
  const [narrativeIntensity, setNarrativeIntensity] = useState<1 | 2 | 3>(2)
  const [narrativeDirection, setNarrativeDirection] = useState<NonNullable<NarrativeTemplateInput['controls']>['direction']>('right')
  const [narrativeCamera, setNarrativeCamera] = useState<NonNullable<NarrativeTemplateInput['controls']>['camera']>('restrained')
  const [narrativePalette, setNarrativePalette] = useState<NonNullable<NarrativeTemplateInput['controls']>['palette']>('natural')
  const [narrativeVoiceSpace, setNarrativeVoiceSpace] = useState<NonNullable<NarrativeTemplateInput['controls']>['voiceSpace']>('center')
  const [copilotIntent, setCopilotIntent] = useState('')
  const [copilotBusy, setCopilotBusy] = useState(false)
  const [copilotProposal, setCopilotProposal] = useState<SceneCopilotProposal | null>(null)
  const [copilotProposalRevision, setCopilotProposalRevision] = useState<number | null>(null)
  const [copilotError, setCopilotError] = useState<string | null>(null)
  const [copilotListening, setCopilotListening] = useState(false)
  const [sceneCopilotIntent, setSceneCopilotIntent] = useState('')
  const [sceneCopilotBusy, setSceneCopilotBusy] = useState(false)
  const [sceneCopilotProposal, setSceneCopilotProposal] = useState<SceneCopilotProposal | null>(null)
  const [sceneCopilotProposalRevision, setSceneCopilotProposalRevision] = useState<number | null>(null)
  const [sceneCopilotError, setSceneCopilotError] = useState<string | null>(null)
  const [sceneAudioPrompt, setSceneAudioPrompt] = useState('')
  const [sceneAudioBusy, setSceneAudioBusy] = useState(false)
  const [sceneAudioError, setSceneAudioError] = useState<string | null>(null)
  const [rhythmTrackId, setRhythmTrackId] = useState('')
  const [rhythmAnalysis, setRhythmAnalysis] = useState<AudioAnalysisResult | null>(null)
  const [rhythmAnalysisTrackId, setRhythmAnalysisTrackId] = useState('')
  const agentRhythmAnalysesRef = useRef(new Map<string, AudioAnalysisResult>())
  const [rhythmBusy, setRhythmBusy] = useState(false)
  const [rhythmError, setRhythmError] = useState<string | null>(null)
  const [rhythmCueSource, setRhythmCueSource] = useState<SceneRhythmCueSource>('beats')
  const [rhythmProfile, setRhythmProfile] = useState<SceneRhythmProfile>('pulse')
  const [rhythmIntensity, setRhythmIntensity] = useState(.65)
  const [cutoutDialogueText, setCutoutDialogueText] = useState('')
  const [cutoutDialogueStart, setCutoutDialogueStart] = useState(0)
  const [cutoutDialogueEnd, setCutoutDialogueEnd] = useState(5)
  const [cutoutDialogueTrackId, setCutoutDialogueTrackId] = useState('')
  const [cutoutDialogueBusy, setCutoutDialogueBusy] = useState(false)
  const [characterKitLibrary, setCharacterKitLibrary] = useState(emptyCharacterKitLibrary)
  const [characterKitDraft, setCharacterKitDraft] = useState<CharacterKit | null>(null)
  const [characterKitName, setCharacterKitName] = useState('')
  const [characterKitPoseId, setCharacterKitPoseId] = useState('base')
  const [characterKitMouthState, setCharacterKitMouthState] = useState<CharacterMouthState>('wide')
  const [characterKitAlphaStatus, setCharacterKitAlphaStatus] = useState<CharacterKitAlphaStatus>('transparent')
  const [characterKitEditorTab, setCharacterKitEditorTab] = useState<CharacterKitEditorTab>('face-rig')
  const [characterKitBusy, setCharacterKitBusy] = useState(false)
  const [characterKitError, setCharacterKitError] = useState<string | null>(null)
  const characterKitLibraryRef = useRef(characterKitLibrary)
  characterKitLibraryRef.current = characterKitLibrary
  useEffect(() => {
    rememberCharacterKitLibrary(characterKitLibrary)
  }, [characterKitLibrary])
  useEffect(() => {
    rememberVideo3dScene({
      scene_id: scene.name || '',
      title: scene.name || '',
      layers: scene.layers?.length || 0,
      state: scene.layers?.length ? 'ready' : 'empty',
    })
  }, [scene])
  const [chainFromPlayhead, setChainFromPlayhead] = useState(false)
  const [selectedKeyframeId, setSelectedKeyframeId] = useState<string | null>(null)
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null)
  const [historyRevision, setHistoryRevision] = useState(0)
  const historyRevisionRef = useRef(0)
  const [lastAutosaveAt, setLastAutosaveAt] = useState<number | null>(null)
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [cylinderCompareOpen, setCylinderCompareOpen] = useState(false)
  const [previewWidth, setPreviewWidth] = useState(1280)
  const [clipsByLayer, setClipsByLayer] = useState<Record<string, string[]>>({})
  const [clipDurationsByLayer, setClipDurationsByLayer] = useState<Record<string, number>>({})

  const canvasRef = useRef<HTMLDivElement>(null)
  const retroCanvasRef = useRef<HTMLCanvasElement>(null)
  const animationRef = useRef<number | null>(null)
  const recordingAnimationRef = useRef<number | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const recipeContextRef = useRef<{ prompt: string } | null>(null)
  const recordingStreamRef = useRef<MediaStream | null>(null)
  const modelInputRef = useRef<HTMLInputElement>(null)
  const mediaInputRef = useRef<HTMLInputElement>(null)
  const overlayInputRef = useRef<HTMLInputElement>(null)
  const motionInputRef = useRef<HTMLInputElement>(null)
  const sceneInputRef = useRef<HTMLInputElement>(null)
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({})
  const flashTimerRef = useRef<number | null>(null)
  const gestureRef = useRef<Gesture | null>(null)
  const localFilesRef = useRef<Record<string, File>>({})
  const generationRef = useRef(0)
  const workspaceRef = useRef(workspace)
  const recordingRef = useRef(recording)
  const publishingRef = useRef(publishing)
  const savingRef = useRef(saving)
  const pendingBindRef = useRef<LayerSourceCapture | null>(null)
  recordingRef.current = recording
  publishingRef.current = publishing
  savingRef.current = saving
  const keyframeClipboardRef = useRef('')
  const pastScenesRef = useRef<AnimatorScene[]>([])
  const futureScenesRef = useRef<AnimatorScene[]>([])
  const lastHistoryAtRef = useRef(0)
  const progressRef = useRef(progress)
  progressRef.current = progress
  const selected = scene.layers.find(layer => layer.id === selectedId) ?? null
  const activeNarrativeId = scene.narrative?.templateId ?? narrativeTemplateId
  const copilotSuggestions = selected ? (() => {
    if (selected.type === 'camera') return [t('animator.suggestionCamera1'), t('animator.suggestionCamera2')]
    if (activeNarrativeId === 'inner-thought') return [t('animator.suggestionThought1'), t('animator.suggestionThought2')]
    if (activeNarrativeId === 'run-travel-parallax') return [t('animator.suggestionRun1'), t('animator.suggestionRun2')]
    if (selected.type === 'model3d') return [t('animator.suggestionModel1'), t('animator.suggestionModel2')]
    return [t('animator.suggestionDefault1'), t('animator.suggestionDefault2')]
  })() : []
  const composition = { ...DEFAULT_COMPOSITION, ...scene.composition }
  const fps: SceneFrameRate = canonicalSceneFps(scene.fps)
  const snapCoordinate = (value: number) => composition.snap ? Math.round(value / Math.max(1, composition.gridSize)) * Math.max(1, composition.gridSize) : value
  const generatedModels = outputs.filter(output => output.type === 'model3d' && /\.glb$/i.test(output.name))
  const generatedMedia = outputs.filter(output => output.type === 'image' || output.type === 'video')
  const generatedAudio = outputs.filter(output => output.type === 'audio')
  const dialogueAudioTracks = [...(scene.audioTracks ?? [])].sort((a, b) => Number(b.kind === 'speech') - Number(a.kind === 'speech'))
  const selectedDialogueTrack = dialogueAudioTracks.find(track => track.id === cutoutDialogueTrackId)
    ?? dialogueAudioTracks.find(track => track.kind === 'speech')
    ?? dialogueAudioTracks[0]
  const rhythmAudioTracks = [...(scene.audioTracks ?? [])].sort((a, b) => Number(b.kind === 'music') - Number(a.kind === 'music'))
  const selectedRhythmTrack = rhythmAudioTracks.find(track => track.id === rhythmTrackId)
    ?? rhythmAudioTracks.find(track => track.kind === 'music')
    ?? rhythmAudioTracks[0]
  const activeRhythmAnalysis = selectedRhythmTrack?.id === rhythmAnalysisTrackId ? rhythmAnalysis : null
  const narrativeVisuals = outputs.filter(output => output.type === 'model3d' || output.type === 'image' || output.type === 'video')
  const narrativeTemplate = getNarrativeTemplate(narrativeTemplateId)!
  const narrativeAssetByName = (name: string) => narrativeVisuals.find(asset => asset.name === name)
  const narrativeSuitability = (role: 'hero' | 'plate' | 'prop' | 'foreground', name: string) => {
    const asset = narrativeAssetByName(name)
    const type = asset?.type === 'image' || asset?.type === 'video' || asset?.type === 'model3d' ? asset.type : undefined
    return assessNarrativeAsset(role, type, name)
  }
  const previewShortSide = Math.min(previewWidth, previewWidth * scene.height / Math.max(1, scene.width))
  const selectedModelId = selected?.type === 'model3d' ? selected.id : null
  const selectedModelSource = selected?.type === 'model3d' ? selected.source : null
  const selectedModelClip = selected?.type === 'model3d' ? selected.animation.clip : undefined

  /** The video elements the stage holds for the scene's video layers (what an export frame must wait for). */
  const sceneVideoElements = () => sceneRef.current.layers.filter(layer => layer.type === 'video')
    .flatMap(layer => findLayerElements(canvasRef.current, layer.id))
    .filter((element): element is HTMLVideoElement => element instanceof HTMLVideoElement)
  const syncSceneMedia = useCallback((sceneSeconds: number) => {
    sceneRef.current.layers.filter(layer => layer.type === 'model3d').forEach(layer => {
      findLayerElements(canvasRef.current, layer.id).forEach(element => {
        const viewer = element as ModelViewerAnimationElement
        if (typeof viewer.pause !== 'function') return
        if (!layer.animation.clip) { viewer.pause(); if (Number.isFinite(viewer.currentTime)) viewer.currentTime = 0; return }
        const applyTime = () => {
          viewer.pause()
          const duration = finiteNumber(viewer.duration, 0)
          if (duration > 0) viewer.currentTime = getSceneClipTime(layer, sceneSeconds, duration)
        }
        if (viewer.animationName !== layer.animation.clip) { viewer.animationName = layer.animation.clip; queueMicrotask(applyTime) }
        else applyTime()
      })
    })
    sceneRef.current.layers.filter(layer => layer.type === 'video').forEach(layer => {
      findLayerElements(canvasRef.current, layer.id).forEach(element => {
        if (!(element instanceof HTMLVideoElement)) return
        element.pause()
        const duration = finiteNumber(element.duration, 0)
        if (duration <= 0) return
        const target = sceneVideoTime(layer, sceneSeconds, duration, fps)
        if (Math.abs(element.currentTime - target) > 1 / (fps * 2)) {
          try { element.currentTime = target } catch { /* Metadata can disappear while a source is being reassigned. */ }
        }
      })
    })
  }, [fps])

  useEffect(() => { void import('@google/model-viewer') }, [])
  useEffect(() => {
    const element = canvasRef.current
    if (!element) return
    const update = () => setPreviewWidth(Math.max(1, element.getBoundingClientRect().width))
    update()
    if (typeof ResizeObserver === 'undefined') { window.addEventListener('resize', update); return () => window.removeEventListener('resize', update) }
    const observer = new ResizeObserver(update); observer.observe(element)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    const layer = sceneRef.current.layers.find(item => item.id === selectedId)
    setSelectedPresetId('')
    setCopilotProposal(null); setCopilotError(null)
    setSelectedKeyframeId(id => id && layer && getSceneKeyframes(layer).some(frame => frame.id === id) ? id : null)
    setSelectedEventId(id => id && layer && getSceneEvents(layer).some(event => event.id === id) ? id : null)
  }, [selectedId])
  useEffect(() => {
    // Playback and recording synchronize media in their own animation loops.
    // Avoid seeking every GLB/video twice per frame, which can make otherwise
    // smooth motion appear to vibrate.
    if (playing || recording) return
    // The scene object intentionally resynchronizes clips after inspector edits.
    const frame = requestAnimationFrame(() => syncSceneMedia(progress * scene.duration))
    return () => cancelAnimationFrame(frame)
  }, [playing, progress, recording, scene, syncSceneMedia])
  // Rigged GLBs expose their baked clips through model-viewer's
  // availableAnimations; poll briefly after selection until the model loads.
  useEffect(() => {
    if (!selectedModelId) return
    let timer: number | null = null
    const read = () => {
      const element = findLayerElement(canvasRef.current, selectedModelId) as ModelViewerAnimationElement | null
      const clips = element?.availableAnimations ?? []
      if (clips.length > 0) {
        setClipsByLayer(current => JSON.stringify(current[selectedModelId]) === JSON.stringify(clips) ? current : { ...current, [selectedModelId]: clips })
        const duration = finiteNumber(element?.duration, 0)
        if (duration > 0) {
          setClipDurationsByLayer(current => current[selectedModelId] === duration ? current : { ...current, [selectedModelId]: duration })
          syncSceneMedia(progressRef.current * sceneRef.current.duration)
        }
        if ((!selectedModelClip || duration > 0) && timer !== null) window.clearInterval(timer)
      }
    }
    read()
    timer = window.setInterval(read, 800)
    return () => { if (timer !== null) window.clearInterval(timer) }
  }, [selectedModelId, selectedModelSource, selectedModelClip, syncSceneMedia])
  useEffect(() => { void loadOutputs() }, [loadOutputs])
  useEffect(() => {
    if (workspaceRef.current !== workspace) generationRef.current += 1
    workspaceRef.current = workspace
  }, [workspace])
  useEffect(() => {
    let cancelled = false
    setCharacterKitBusy(true); setCharacterKitError(null)
    void fetchCharacterKitLibrary(workspace).then(library => {
      if (cancelled) return
      setCharacterKitLibrary(library)
      const handoff = consumeFaceRigHandoff()
      if (handoff && (handoff.workspace === workspace || workspace === 'default')) {
        setCharacterKitDraft(kitFromFaceRigHandoff(handoff, library))
        setCharacterKitPoseId('base')
        setCharacterKitEditorTab('face-rig')
        setMessage(t('animator.openedKit'))
        return
      }
      const active = library.kits[library.activeId]
      if (active) {
        setCharacterKitDraft(structuredClone(active))
        setCharacterKitEditorTab(active.base?.reviewState === 'approved' || Object.values(active.poses).some(pose => pose.reviewState === 'approved') ? 'face-rig' : 'kit')
      } else {
        setCharacterKitDraft(null)
      }
    }).catch(error => {
      if (!cancelled) setCharacterKitError(error instanceof Error ? error.message : t('animator.kitLoadFailed'))
    }).finally(() => { if (!cancelled) setCharacterKitBusy(false) })
    return () => { cancelled = true }
  }, [workspace, t])
  useEffect(() => {
    const onHandoff = () => {
      const handoff = consumeFaceRigHandoff()
      if (!handoff) return
      setCharacterKitDraft(kitFromFaceRigHandoff(handoff, characterKitLibraryRef.current))
      setCharacterKitPoseId('base')
      setCharacterKitEditorTab('face-rig')
      setMessage(t('animator.openedKitNote'))
    }
    window.addEventListener(FACE_RIG_HANDOFF_EVENT, onHandoff)
    return () => window.removeEventListener(FACE_RIG_HANDOFF_EVENT, onHandoff)
  }, [t])
  useEffect(() => () => {
    if (animationRef.current) cancelAnimationFrame(animationRef.current)
    if (recordingAnimationRef.current) cancelAnimationFrame(recordingAnimationRef.current)
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
    const recorder = mediaRecorderRef.current
    if (recorder) {
      recorder.ondataavailable = null; recorder.onerror = null; recorder.onstop = null
      if (recorder.state !== 'inactive') { try { recorder.stop() } catch { /* Recorder may already be shutting down. */ } }
    }
    recordingStreamRef.current?.getTracks().forEach(track => track.stop())
  }, [])

  useEffect(() => { sceneRef.current = scene }, [scene])
  useEffect(() => {
    if (!Object.keys(characterKitLibrary.kits).length) return
    const current = sceneRef.current
    const synced = syncSceneCharacterKits(current.layers, characterKitLibrary, current) as AnimatorLayer[]
    if (synced === current.layers) return
    const next = { ...current, layers: synced }
    sceneRef.current = next
    setScene(next)
  }, [characterKitLibrary])
  useEffect(() => { historyRevisionRef.current = historyRevision }, [historyRevision])
  const replaceScene = (next: AnimatorScene) => { sceneRef.current = next; setScene(next) }
  const updateScene = useCallback((updater: (current: AnimatorScene) => AnimatorScene) => {
    const current = sceneRef.current
    let next = updater(current)
    if (next === current) return
    const removesLockedLayer = current.layers.some(layer => layer.locked && !next.layers.some(candidate => candidate.id === layer.id))
    if (removesLockedLayer) { setMessage(t('animator.unlockBeforeDelete')); return }
    const removedIds = new Set(current.layers.filter(layer => !next.layers.some(candidate => candidate.id === layer.id)).map(layer => layer.id))
    if (removedIds.size > 0) next = { ...next, layers: next.layers.map(layer => ({ ...layer, relationship: layer.relationship && removedIds.has(layer.relationship.targetLayerId) ? undefined : layer.relationship, animation: { ...layer.animation, orbit: layer.animation.orbit && removedIds.has(layer.animation.orbit.targetLayerId) ? undefined : layer.animation.orbit } })) }
    const now = Date.now()
    if (pastScenesRef.current.length === 0 || now - lastHistoryAtRef.current > 350) {
      pastScenesRef.current.push(current)
      if (pastScenesRef.current.length > HISTORY_LIMIT) pastScenesRef.current.shift()
    }
    lastHistoryAtRef.current = now
    futureScenesRef.current = []
    sceneRef.current = next
    setScene(next)
    setHistoryRevision(value => value + 1)
  }, [t])
  const undoScene = () => {
    const previous = pastScenesRef.current.pop()
    if (!previous) return
    futureScenesRef.current.push(sceneRef.current)
    replaceScene(previous); lastHistoryAtRef.current = 0; setHistoryRevision(value => value + 1)
    setSelectedId(id => id && previous.layers.some(layer => layer.id === id) ? id : null); setSelectedKeyframeId(null); setSelectedEventId(null); setMessage(t('animator.undo'))
  }
  const redoScene = () => {
    const next = futureScenesRef.current.pop()
    if (!next) return
    pastScenesRef.current.push(sceneRef.current)
    replaceScene(next); lastHistoryAtRef.current = 0; setHistoryRevision(value => value + 1)
    setSelectedId(id => id && next.layers.some(layer => layer.id === id) ? id : null); setSelectedKeyframeId(null); setSelectedEventId(null); setMessage(t('animator.redo'))
  }
  const updateLayer = (id: string, updater: (layer: AnimatorLayer) => AnimatorLayer) => updateScene(current => {
    const target = current.layers.find(layer => layer.id === id)
    if (!target) return current
    let updated = reconcileLegacyKeyframeUpdate(target, updater(target))
    if (target.relationship?.type === 'follow' && updated.relationship === target.relationship) {
      const dx = updated.transform.x - target.transform.x
      const dy = updated.transform.y - target.transform.y
      if (dx || dy) updated = { ...updated, relationship: { ...target.relationship, offsetX: (target.relationship.offsetX ?? 0) + dx, offsetY: (target.relationship.offsetY ?? 0) + dy } }
    }
    if (target.locked) {
      const changedKeys = (Object.keys(updated) as Array<keyof AnimatorLayer>).filter(key => updated[key] !== target[key])
      if (changedKeys.some(key => key !== 'visible' && key !== 'locked')) return current
    }
    const activatesCamera = updated.type === 'camera' && updated.visible
    return { ...current, layers: current.layers.map(layer => layer.id === id ? updated : activatesCamera && layer.type === 'camera' ? { ...layer, visible: false } : layer) }
  })
  const updateLayerDuration = (id: string, value: number, minimum = .1) => updateScene(current => {
    if (current.layers.find(layer => layer.id === id)?.locked) return current
    const duration = Math.max(minimum, value)
    return {
      ...current,
      duration: Math.max(current.duration, duration),
      layers: current.layers.map(layer => {
        if (layer.id !== id) return layer
        if (layer.locked) return layer
        const previousDuration = Math.max(.1, layer.animation.duration)
        const keyframes = layer.animation.keyframes?.map(frame => ({ ...frame, time: frame.time * duration / previousDuration }))
        const events = layer.animation.events?.map(event => ({ ...event, time: event.time * duration / previousDuration }))
        return { ...layer, animation: { ...layer.animation, duration, keyframes, events, trimStart: (layer.animation.trimStart ?? 0) * duration / previousDuration, trimEnd: (layer.animation.trimEnd ?? previousDuration) * duration / previousDuration } }
      }),
    }
  })
  const updateLayerTiming = (id: string, patch: Partial<Pick<AnimatorLayer['animation'], 'offset' | 'speed' | 'loop' | 'trimStart' | 'trimEnd'>>) => updateScene(current => {
    if (current.layers.find(layer => layer.id === id)?.locked) return current
    let sceneEnd = current.duration
    const layers = current.layers.map(layer => {
      if (layer.id !== id) return layer
      if (layer.locked) return layer
      const updated = withNormalizedSceneTiming({ ...layer, animation: { ...layer.animation, ...patch } }) as AnimatorLayer
      const timing = getSceneLayerTiming(updated)
      sceneEnd = Math.max(sceneEnd, timing.offset + timing.span / timing.speed)
      return updated
    })
    return { ...current, duration: sceneEnd, layers }
  })
  const updateLayerEndpoint = (id: string, endpoint: 'start' | 'end', patch: Partial<Point>) => updateLayer(id, layer => {
    if (!layer.animation.keyframes?.length) return { ...layer, animation: { ...layer.animation, [endpoint]: { ...layer.animation[endpoint], ...patch } } }
    const frames = getSceneKeyframes(layer)
    const index = endpoint === 'start' ? 0 : frames.length - 1
    const keyframe = frames[index]
    frames[index] = {
      ...keyframe,
      ...patch,
      opacity: patch.opacity ?? keyframe.opacity,
      rotation: patch.rotation ?? keyframe.rotation,
    }
    return withSceneKeyframes(layer, frames) as AnimatorLayer
  })
  const updateLayerCurve = (id: string, curve: SceneCurve) => updateLayer(id, layer => ({
    ...layer,
    animation: {
      ...layer.animation,
      curve,
      keyframes: layer.animation.keyframes?.map(frame => ({ ...frame, curve })),
    },
  }))
  const setLayerVisibility = (id: string, visible: boolean) => updateScene(current => {
    const target = current.layers.find(layer => layer.id === id)
    return {
      ...current,
      layers: current.layers.map(layer => ({
        ...layer,
        visible: target?.type === 'camera' && visible && layer.type === 'camera' ? layer.id === id : layer.id === id ? visible : layer.visible,
      })),
    }
  })
  const flashAt = (x: number, y: number, layerId = selectedId) => {
    const layer = scene.layers.find(item => item.id === layerId)
    const point = layer && isVisualLayer(layer)
      ? applyCameraTransform({ x, y, scale: 1, opacity: 1, rotation: 0, z: layer.z }, layer, progress)
      : { x, y }
    setFlash({ x: point.x, y: point.y })
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
    flashTimerRef.current = window.setTimeout(() => setFlash(null), 550)
  }
  const addLayer = (type: VisualLayerType, source: string, name: string, thumbnail?: string, localFile?: File) => {
    const id = uid()
    if (localFile) localFilesRef.current[id] = localFile
    updateScene(current => {
      const foregroundCount = current.layers.filter(layer => layer.type === 'model3d' || layer.type === 'overlay').length
      const offset = type === 'model3d' || type === 'overlay' ? Math.min(24, foregroundCount * 6) : 0
      const scale = type === 'model3d' ? .7 : 1
      const layer: AnimatorLayer = { id, name, type, source, thumbnail, visible: true, z: 0, parallax: 1, transform: { x: 50 + offset, y: 50 + offset / 3, scale, opacity: 1, rotation: 0, rotationX: 75, rotationY: 0 }, animation: { start: makePoint(50 + offset, 50 + offset / 3, scale), end: makePoint(50 + offset, 50 + offset / 3, scale), duration: current.duration, curve: 'linear', spin: type === 'model3d', rotationSpeed: 35 } }
      const ordered = normalizeZ(current.layers)
      const layers = type === 'image' || type === 'video' ? [layer, ...ordered] : [...ordered, layer]
      return { ...current, layers: normalizeZ(layers) }
    })
    setSelectedId(id); setAddOpen(false); setAssetExplorer(null)
  }
  const addAtmosphere = (kind: SceneAtmosphereKind) => {
    const id = uid()
    const preset = ATMOSPHERE_PRESETS[kind]
    const opacity = ATMOSPHERE_OPACITY[kind]
    const luminous = kind === 'embers' || kind === 'fireflies' || kind === 'bokeh' || kind === 'sparkles' || kind === 'bubbles' || kind === 'speedlines'
    updateScene(current => {
      const layer: AnimatorLayer = {
        id,
        name: ATMOSPHERE_LABELS[kind],
        type: 'effect',
        source: `maestro-effect:${kind}`,
        visible: true,
        z: Math.max(0, ...current.layers.map(item => item.z)) + 10,
        fill: true,
        parallax: 0,
        atmosphere: { ...preset },
        effects: { ...DEFAULT_EFFECTS, blendMode: luminous ? 'screen' : 'normal' },
        transform: { x: 50, y: 50, scale: 1, opacity, rotation: 0 },
        animation: {
          start: { x: 50, y: 50, scale: 1, opacity, rotation: 0 },
          end: { x: 50, y: 50, scale: 1, opacity, rotation: 0 },
          duration: current.duration,
          curve: 'linear',
        },
      }
      return { ...current, layers: normalizeZ([...current.layers, layer]) }
    })
    setSelectedId(id); setAddOpen(false); setAssetExplorer(null)
  }
  const addCamera = () => {
    const id = uid()
    updateScene(current => {
      const cameraCount = current.layers.filter(layer => layer.type === 'camera').length
      const camera: AnimatorLayer = {
        id,
        name: t('animator.cameraN', { n: cameraCount + 1 }),
        type: 'camera',
        source: '',
        visible: true,
        z: 0,
        transform: { x: 50, y: 50, scale: 1, opacity: 1, rotation: 0 },
        animation: {
          start: { x: 50, y: 50, scale: 1, rotation: 0 },
          end: { x: 50, y: 50, scale: 1, rotation: 0 },
          duration: current.duration,
          curve: 'ease',
        },
      }
      const layers = current.layers.map(layer => layer.type === 'camera' ? { ...layer, visible: false } : layer)
      return { ...current, layers: normalizeZ([...layers, camera]) }
    })
    setSelectedId(id); setAddOpen(false); setAssetExplorer(null); setProgress(0)
  }
  const duplicateLayer = (id: string) => {
    const original = sceneRef.current.layers.find(layer => layer.id === id)
    if (!original) return
    const duplicateId = uid()
    if (localFilesRef.current[id]) localFilesRef.current[duplicateId] = localFilesRef.current[id]
    updateScene(current => {
      const source = current.layers.find(layer => layer.id === id)
      if (!source) return current
      const clone = structuredClone(source) as AnimatorLayer
      clone.id = duplicateId
      clone.name = `${source.name} copy`
      clone.locked = false
      clone.visible = source.type === 'camera' ? false : source.visible
      clone.z = source.z + 5
      clone.animation.keyframes = clone.animation.keyframes?.map(frame => ({ ...frame, id: uid() }))
      clone.animation.events = clone.animation.events?.map(event => ({ ...event, id: uid() }))
      if (isVisualLayer(clone)) {
        clone.transform = { ...clone.transform, x: clone.transform.x + 3, y: clone.transform.y + 3 }
        clone.animation = mapSceneAnimationPoints(clone, point => ({ ...point, x: point.x + 3, y: point.y + 3 }))
      }
      return { ...current, layers: normalizeZ([...current.layers, clone]) }
    })
    setSelectedId(duplicateId); setSelectedKeyframeId(null); setSelectedEventId(null); setMessage(t('animator.duplicated', { name: original.name }))
  }
  const liveLayerSource = () => makeLiveLayerSource({
    generation: generationRef.current,
    workspaceId: workspaceRef.current,
    recording: recordingRef.current,
    publishing: publishingRef.current,
    saving: savingRef.current,
    layers: sceneRef.current.layers,
  })
  const layerBindSink: LayerBindSink = {
    addLayer,
    reassignLayer: (layerId, source, name, thumbnail) => {
      const previous = sceneRef.current.layers.find(layer => layer.id === layerId)
      if (previous?.source.startsWith('blob:')) URL.revokeObjectURL(previous.source)
      delete localFilesRef.current[layerId]
      updateLayer(layerId, layer => ({ ...layer, source, name, thumbnail: thumbnail ?? layer.thumbnail, missingAsset: false }))
      setReassignId(current => current === layerId ? null : current)
    },
  }
  const openLayerPicker = (kind: SceneLayerBindKind, reassignLayerId: string | null) => {
    pendingBindRef.current = captureLayerBind(liveLayerSource(), kind, reassignLayerId)
    setReassignId(reassignLayerId); setAssetExplorer(explorerPurposeForBindKind(kind)); setAddOpen(false)
  }
  const startLocalLayerPick = (kind: SceneLayerBindKind, reassignLayerId: string | null, input: { current: HTMLInputElement | null }) => {
    pendingBindRef.current = captureLayerBind(liveLayerSource(), kind, reassignLayerId)
    setReassignId(reassignLayerId); setAddOpen(false); input.current?.click()
  }
  const pickLocalLayerFiles = async (kind: SceneLayerBindKind, files: File[]) => {
    pendingBindRef.current = await bindLocalLayerFiles(liveLayerSource, pendingBindRef.current, kind, files, layerBindSink, message => setMessage(message || t('animator.saveFailed')))
  }
  const translateLayer = (id: string, x: number, y: number, useSnap = true) => updateLayer(id, layer => {
    const nextX = useSnap ? snapCoordinate(x) : x; const nextY = useSnap ? snapCoordinate(y) : y
    const dx = nextX - layer.transform.x; const dy = nextY - layer.transform.y
    return { ...layer, transform: { ...layer.transform, x: nextX, y: nextY }, animation: mapSceneAnimationPoints(layer, point => ({ ...point, x: point.x + dx, y: point.y + dy })) }
  })
  const resizeLayer = (id: string, scale: number) => updateLayer(id, layer => ({ ...layer, transform: { ...layer.transform, scale }, animation: mapSceneAnimationPoints(layer, point => ({ ...point, scale })) }))
  const startGesture = (event: ReactPointerEvent<HTMLElement>, layer: AnimatorLayer, mode: Gesture['mode']) => {
    if (layer.locked) { event.preventDefault(); event.stopPropagation(); setSelectedId(layer.id); setMessage(t('animator.unlockBeforeMove')); return }
    event.preventDefault(); event.stopPropagation(); setSelectedId(layer.id)
    gestureRef.current = { id: layer.id, mode, startX: event.clientX, startY: event.clientY, x: layer.transform.x, y: layer.transform.y, scale: layer.transform.scale, rotationX: layer.transform.rotationX ?? 75, rotationY: layer.transform.rotationY ?? 0 }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const moveGesture = (event: ReactPointerEvent<HTMLElement>) => {
    const gesture = gestureRef.current; const bounds = canvasRef.current?.getBoundingClientRect(); if (!gesture || !bounds) return
    if (gesture.mode === 'move') {
      const screenX = (event.clientX - gesture.startX) / bounds.width * 100
      const screenY = (event.clientY - gesture.startY) / bounds.height * 100
      const view = cameraState(progress); const radians = view.rotation * Math.PI / 180; const cos = Math.cos(radians); const sin = Math.sin(radians); const zoom = Math.max(.05, view.scale); const aspect = scene.width / Math.max(1, scene.height)
      const x = gesture.x + (screenX * cos - screenY / aspect * sin) / zoom
      const y = gesture.y + (screenX * aspect * sin + screenY * cos) / zoom
      translateLayer(gesture.id, x, y); flashAt(x, y, gesture.id)
    }
    else if (gesture.mode === 'resize') { const zoom = Math.max(.05, cameraState(progress).scale); resizeLayer(gesture.id, Math.max(.05, Math.min(3, gesture.scale + (event.clientX - gesture.startX + event.clientY - gesture.startY) / Math.min(bounds.width, bounds.height) / zoom))) }
    else updateLayer(gesture.id, layer => ({ ...layer, transform: { ...layer.transform, rotationY: gesture.rotationY + (event.clientX - gesture.startX) * .8, rotationX: Math.max(1, Math.min(179, gesture.rotationX + (event.clientY - gesture.startY) * .5)) } }))
  }
  const endGesture = () => { gestureRef.current = null }
  const evaluator = createSceneEvaluator(scene)
  const applyCameraTransform = evaluator.applyCameraTransform
  const activeCameraLayer = evaluator.activeCameraLayer
  const cameraState = evaluator.cameraState
  const layerState = (layer: AnimatorLayer, time = progress, visited?: Set<string>, applyShake = true) => evaluator.layerState(layer, time, visited, applyShake)
  const renderedLayerStates = (layer: AnimatorLayer, time = progress) => evaluator.renderedLayerStates(layer, time)
  const seamCoverStates = (layer: AnimatorLayer, time = progress) => evaluator.seamCoverStates(layer, time)
  const moveLayerZ = (id: string, direction: 1 | -1) => updateScene(current => {
    const layers = normalizeZ(current.layers)
    const moving = layers.find(layer => layer.id === id)
    if (!moving || moving.locked) return current
    // Cameras have a priority order of their own and must not consume a
    // foreground/background click intended for a visual layer.
    const peers = layers.filter(layer => moving.type === 'camera' ? layer.type === 'camera' : isVisualLayer(layer))
    const index = peers.findIndex(layer => layer.id === id)
    const target = index + direction
    if (index < 0 || target < 0 || target >= peers.length) return current
    const other = peers[target]
    if (other.locked) return current
    const swapped = layers.map(layer => layer.id === moving.id ? { ...layer, z: other.z } : layer.id === other.id ? { ...layer, z: moving.z } : layer)
    return { ...current, layers: assignZ(swapped.sort((a, b) => a.z - b.z)) }
  })
  const sendToBack = (id: string) => updateScene(current => {
    const layers = normalizeZ(current.layers)
    const layer = layers.find(item => item.id === id)
    if (!layer || layer.locked) return current
    return { ...current, layers: assignZ([layer, ...layers.filter(item => item.id !== id)]) }
  })
  const resetSceneMedia = () => syncSceneMedia(0)
  const animate = (from = 0) => {
    const started = performance.now() - from * 1000
    syncSceneMedia(from); setPlaying(true)
    const frame = (now: number) => {
      const elapsed = Math.max(from, Math.min(scene.duration, (now - started) / 1000))
      const finished = elapsed >= scene.duration
      // Preview follows the display refresh rate. The selected 30/60 FPS is an
      // export cadence, not a reason to quantize interactive playback.
      const next = finished ? 1 : elapsed / scene.duration
      syncSceneMedia(next * scene.duration); setProgress(next)
      if (!finished) animationRef.current = requestAnimationFrame(frame)
      else { setPlaying(false); Object.values(videoRefs.current).forEach(video => video?.pause()) }
    }
    animationRef.current = requestAnimationFrame(frame)
  }
  const applyCharacterKitsToScene = (library = characterKitLibraryRef.current) => {
    const current = sceneRef.current
    const synced = syncSceneCharacterKits(current.layers, library, current) as AnimatorLayer[]
    if (synced === current.layers) return current
    const next = { ...current, layers: synced }
    sceneRef.current = next
    setScene(next)
    return next
  }
  const prepareFacePlayback = () => {
    const current = applyCharacterKitsToScene()
    const layers = ensureCutoutFacePlayback(current.layers, current.duration, fps, current.dialogueBeats ?? [], cutoutDialogueText) as AnimatorLayer[]
    if (layers === current.layers) return
    const next = { ...current, layers }
    sceneRef.current = next
    setScene(next)
  }
  const playFrom = (from: number) => {
    prepareFacePlayback()
    if (animationRef.current) cancelAnimationFrame(animationRef.current)
    setProgress(from / scene.duration)
    animate(from)
  }
  const play = () => playFrom(0)
  const appendPresetAtPlayhead = (layer: AnimatorLayer, preset: Pick<Preset, 'start' | 'end' | 'duration' | 'curve'> | CameraPreset) => {
    const sceneTime = Math.round(progress * scene.duration * fps) / fps
    const timing = getSceneLayerTiming(layer)
    // Do not clamp to the old trim-out: a layer that already ended must hold
    // its last pose until the requested scene frame, then continue there.
    const localTime = timing.trimStart + Math.max(0, sceneTime - timing.offset) * timing.speed
    const current = evaluateSceneLayer(layer, localTime)
    const startOpacity = preset.start.opacity ?? 1
    const endOpacity = preset.end.opacity ?? startOpacity
    const startRotation = preset.start.rotation ?? 0
    const endRotation = preset.end.rotation ?? startRotation
    const endTime = localTime + preset.duration * timing.speed
    const end: SceneKeyframe = {
      id: uid(),
      time: endTime,
      x: current.x + preset.end.x - preset.start.x,
      y: current.y + preset.end.y - preset.start.y,
      scale: Math.max(.01, current.scale * preset.end.scale / Math.max(.01, preset.start.scale)),
      opacity: Math.max(0, Math.min(1, current.opacity + endOpacity - startOpacity)),
      rotation: current.rotation + endRotation - startRotation,
      curve: preset.curve,
    }
    const join: SceneKeyframe = { id: uid(), time: localTime, ...current, curve: preset.curve }
    const before = getSceneKeyframes(layer).filter(frame => frame.time < localTime - .000001)
    const frames = [...before, join, end]
    const duration = Math.max(layer.animation.duration, endTime)
    return withSceneKeyframes({
      ...layer,
      animation: {
        ...layer.animation,
        loop: false,
        trimEnd: duration,
      },
    }, frames, duration) as AnimatorLayer
  }
  const applyPreset = (presetId: string) => {
    if (!selected || selected.type === 'camera' || selected.locked) return
    const preset = PRESETS.find(item => item.id === presetId)
    if (!preset) return
    const target = scene.layers.find(layer => layer.id !== selected.id && layer.type === 'model3d' && !dependencyWouldCycle(selected.id, layer.id)) ?? scene.layers.find(layer => layer.id !== selected.id && isVisualLayer(layer) && !dependencyWouldCycle(selected.id, layer.id))
    if (preset.requiresTarget && !target) { setMessage(t('animator.needSecondLayer')); return }
    if (chainFromPlayhead && !preset.requiresTarget) {
      const sceneTime = Math.round(progress * scene.duration * fps) / fps
      const nextDuration = Math.max(scene.duration, sceneTime + preset.duration)
      updateLayer(selected.id, layer => appendPresetAtPlayhead(layer, preset))
      updateScene(current => ({ ...current, duration: Math.max(current.duration, sceneTime + preset.duration) }))
      setProgress(sceneTime / nextDuration); setSelectedPresetId(preset.id); setSelectedKeyframeId(null); setMessage(t('animator.chainedFromFrame', { preset: t(scene3dKey(`cameraPresets.${preset.id}`)), frame: Math.round(sceneTime * fps) }))
      return
    }
    updateLayer(selected.id, layer => ({ ...layer, relationship: preset.requiresTarget ? undefined : layer.relationship, animation: { start: preset.start, end: preset.end, duration: preset.duration, curve: preset.curve, events: normalizeSceneEvents(layer.animation.events, preset.duration, layer.id), spin: preset.spin, rotationSpeed: layer.animation.rotationSpeed, clip: layer.animation.clip, clipOffset: layer.animation.clipOffset, clipSpeed: layer.animation.clipSpeed, clipReverse: layer.animation.clipReverse, clipLoop: layer.animation.clipLoop, clipTrimStart: layer.animation.clipTrimStart, clipTrimEnd: layer.animation.clipTrimEnd, orbit: preset.requiresTarget && target ? { targetLayerId: target.id, radiusX: 18, radiusY: 9, turns: 2, phase: 0, count: 1, facing: 'fixed', centerOffsetX: 0, centerOffsetY: 0 } : undefined } }))
    updateScene(current => ({ ...current, duration: Math.max(current.duration, preset.duration) }))
    setMessage(preset.requiresTarget ? t('animator.orbitTarget', { name: target?.name }) : null); setSelectedKeyframeId(null); setProgress(0)
  }
  const applyCameraPreset = (presetId: string) => {
    if (!selected || selected.type !== 'camera' || selected.locked) return
    const preset = CAMERA_PRESETS.find(item => item.id === presetId)
    if (!preset) return
    if (chainFromPlayhead) {
      const sceneTime = Math.round(progress * scene.duration * fps) / fps
      const nextDuration = Math.max(scene.duration, sceneTime + preset.duration)
      updateLayer(selected.id, layer => {
        const chained = appendPresetAtPlayhead(layer, preset)
        const timing = getSceneLayerTiming(layer)
        const startTime = timing.trimStart + Math.max(0, sceneTime - timing.offset) * timing.speed
        return { ...chained, animation: { ...chained.animation, shake: preset.shake ? { ...preset.shake, startTime, endTime: startTime + preset.duration * timing.speed } : undefined } }
      })
      updateScene(current => ({ ...current, duration: Math.max(current.duration, sceneTime + preset.duration) }))
      setProgress(sceneTime / nextDuration); setSelectedPresetId(preset.id); setSelectedKeyframeId(null); setMessage(t('animator.cameraChainedFromFrame', { preset: t(scene3dKey(`cameraPresets.${preset.id}`)), frame: Math.round(sceneTime * fps) }))
      return
    }
    updateLayer(selected.id, layer => ({ ...layer, transform: { ...layer.transform, x: preset.start.x, y: preset.start.y, scale: preset.start.scale, rotation: preset.start.rotation ?? 0 }, animation: { ...layer.animation, start: { ...preset.start }, end: { ...preset.end }, keyframes: undefined, events: normalizeSceneEvents(layer.animation.events, preset.duration, layer.id), duration: preset.duration, curve: preset.curve, offset: 0, speed: 1, loop: false, trimStart: 0, trimEnd: preset.duration, shake: preset.shake, orbit: undefined } }))
    updateScene(current => ({ ...current, duration: Math.max(current.duration, preset.duration) }))
    setSelectedPresetId(preset.id); setSelectedKeyframeId(null); setProgress(0); setMessage(t('animator.presetApplied', { preset: t(scene3dKey(`cameraPresets.${preset.id}`)), name: selected.name }))
  }
  const applyPhotoMotionPreset = (presetId: string) => {
    if (!selected || selected.type !== 'image' || selected.locked) return
    const preset = PHOTO_MOTION_PRESETS.find(item => item.id === presetId)
    if (!preset) return
    const photoId = selected.id
    updateScene(current => {
      const currentPhoto = current.layers.find(layer => layer.id === photoId)
      if (!currentPhoto || currentPhoto.type !== 'image' || currentPhoto.locked) return current
      const reusableCamera = current.layers.find(layer => layer.type === 'camera' && layer.visible && !layer.locked)
        ?? current.layers.find(layer => layer.type === 'camera' && !layer.locked)
      const cameraId = reusableCamera?.id ?? uid()
      const camera: AnimatorLayer = {
        ...(reusableCamera ?? {
          id: cameraId,
          name: '',
          type: 'camera',
          source: '',
          visible: true,
          z: 0,
          transform: { x: 50, y: 50, scale: 1, opacity: 1, rotation: 0 },
          animation: { start: makePoint(50, 50, 1), end: makePoint(50, 50, 1), duration: preset.duration, curve: preset.curve },
        }),
        name: t('animator.photoCamera', { label: t(scene3dKey(`cameraPresets.${preset.id}`)) }),
        visible: true,
        relationship: undefined,
        transform: { x: preset.start.x, y: preset.start.y, scale: preset.start.scale, opacity: 1, rotation: preset.start.rotation ?? 0 },
        animation: {
          start: { ...preset.start },
          end: { ...preset.end },
          duration: preset.duration,
          curve: preset.curve,
          offset: 0,
          speed: 1,
          loop: false,
          trimStart: 0,
          trimEnd: preset.duration,
          shake: preset.shake,
        },
      }
      const photo: AnimatorLayer = {
        ...currentPhoto,
        fill: true,
        parallax: 1,
        transform: { ...currentPhoto.transform, x: 50, y: 50, scale: 1.2, opacity: 1, rotation: 0 },
        animation: {
          ...currentPhoto.animation,
          start: { x: 50, y: 50, scale: 1.2, opacity: 1, rotation: 0 },
          end: { x: 50, y: 50, scale: 1.2, opacity: 1, rotation: 0 },
          keyframes: undefined,
          duration: preset.duration,
          curve: 'linear',
          offset: 0,
          speed: 1,
          loop: false,
          trimStart: 0,
          trimEnd: preset.duration,
          orbit: undefined,
        },
      }
      const remaining = normalizeZ(current.layers
        .filter(layer => layer.id !== photoId && layer.id !== cameraId)
        .map(layer => layer.type === 'camera' && !layer.locked ? { ...layer, visible: false } : layer))
      return { ...current, duration: preset.duration, layers: assignZ([photo, ...remaining, camera]) }
    })
    setSelectedPresetId(preset.id)
    setSelectedKeyframeId(null)
    setSelectedEventId(null)
    setProgress(0)
    setMessage(t('animator.photoPrepared', { preset: t(scene3dKey(`cameraPresets.${preset.id}`)), duration: preset.duration }))
  }
  const confirmPresetRemoval = () => window.confirm(t('animator.removeEffect'))
  const removeLayerMotionPreset = () => {
    if (!selected || selected.locked || !confirmPresetRemoval()) return
    const point = {
      x: selected.transform.x,
      y: selected.transform.y,
      scale: selected.transform.scale,
      opacity: selected.transform.opacity,
      rotation: selected.transform.rotation ?? 0,
    }
    updateLayer(selected.id, layer => ({
      ...layer,
      relationship: undefined,
      animation: {
        ...layer.animation,
        start: { ...point },
        end: { ...point },
        keyframes: undefined,
        offset: 0,
        speed: 1,
        loop: false,
        trimStart: 0,
        trimEnd: layer.animation.duration,
        spin: false,
        orbit: undefined,
        shake: undefined,
      },
    }))
    setSelectedPresetId('')
    setSelectedKeyframeId(null)
    setProgress(0)
    setMessage(t('animator.removedMotion', { name: selected.name }))
  }
  const removePhotoMotionPreset = (presetId: string) => {
    if (!selected || selected.type !== 'image' || selected.locked || !confirmPresetRemoval()) return
    const preset = PHOTO_MOTION_PRESETS.find(item => item.id === presetId)
    if (!preset) return
    const photoId = selected.id
    updateScene(current => ({
      ...current,
      layers: current.layers
        .filter(layer => !(layer.type === 'camera' && layer.name === t('animator.photoCamera', { label: t(scene3dKey(`cameraPresets.${preset.id}`)) })))
        .map(layer => layer.id === photoId ? {
          ...layer,
          animation: {
            ...layer.animation,
            start: { x: layer.transform.x, y: layer.transform.y, scale: layer.transform.scale, opacity: layer.transform.opacity, rotation: layer.transform.rotation ?? 0 },
            end: { x: layer.transform.x, y: layer.transform.y, scale: layer.transform.scale, opacity: layer.transform.opacity, rotation: layer.transform.rotation ?? 0 },
            keyframes: undefined,
            offset: 0,
            speed: 1,
            loop: false,
            trimStart: 0,
            trimEnd: layer.animation.duration,
            orbit: undefined,
          },
        } : layer),
    }))
    setSelectedPresetId('')
    setSelectedKeyframeId(null)
    setProgress(0)
    setMessage(t('animator.removedPreset', { preset: t(scene3dKey(`cameraPresets.${preset.id}`)), name: selected.name }))
  }
  const updateCameraTransform = (id: string, field: 'x' | 'y' | 'scale' | 'rotation', value: number) => updateLayer(id, layer => {
    if (layer.type !== 'camera') return layer
    const previous = field === 'rotation' ? layer.transform.rotation ?? 0 : layer.transform[field]
    if (field === 'scale') {
      const ratio = value / Math.max(.05, previous)
      return {
        ...layer,
        transform: { ...layer.transform, scale: value },
        animation: mapSceneAnimationPoints(layer, point => ({ ...point, scale: Math.max(.05, point.scale * ratio) })),
      }
    }
    const delta = value - previous
    return {
      ...layer,
      transform: { ...layer.transform, [field]: value },
      animation: mapSceneAnimationPoints(layer, point => ({ ...point, [field]: point[field] + delta })),
    }
  })
  const applyParallaxPreset = (id: string, preset: ParallaxPreset) => updateLayer(id, layer => {
    if (!isVisualLayer(layer)) return layer
    const parallax = PARALLAX_PRESETS[preset]
    if (preset !== 'background' || layer.type === 'model3d') return { ...layer, parallax }
    const overscan = 1.2
    return {
      ...layer,
      parallax,
      fill: true,
      transform: { ...layer.transform, scale: Math.max(overscan, layer.transform.scale) },
      animation: mapSceneAnimationPoints(layer, point => ({ ...point, scale: Math.max(overscan, point.scale) })),
    }
  })
  const dependencyWouldCycle = (layerId: string, targetId: string) => dependencyWouldCycleIn(scene.layers, layerId, targetId)
  const setLayerRelationship = (type: NonNullable<AnimatorLayer['relationship']>['type'] | 'none') => {
    if (!selected || selected.locked) return
    if (type === 'none') { updateLayer(selected.id, layer => ({ ...layer, relationship: undefined })); return }
    const existingTarget = selected.relationship && scene.layers.find(layer => layer.id === selected.relationship?.targetLayerId && isVisualLayer(layer))
    const target = existingTarget ?? scene.layers.find(layer => layer.id !== selected.id && isVisualLayer(layer) && !dependencyWouldCycle(selected.id, layer.id))
    if (!target) { setMessage(t('animator.needVisualLayer')); return }
    const selectedState = layerState(selected, progress, new Set(), false)
    const targetState = layerState(target, progress, new Set(), false)
    const facingAngle = Math.atan2((targetState.y - selectedState.y) * scene.height, (targetState.x - selectedState.x) * scene.width) * 180 / Math.PI
    updateLayer(selected.id, layer => ({
      ...layer,
      relationship: {
        type,
        targetLayerId: target.id,
        offsetX: selectedState.x - targetState.x,
        offsetY: selectedState.y - targetState.y,
        strength: 1,
        rotationOffset: type === 'lookAt' ? selectedState.rotation - facingAngle : 0,
      },
      animation: { ...layer.animation, orbit: undefined },
    }))
  }
  const setRelationshipTarget = (targetId: string) => {
    if (!selected?.relationship || selected.locked || dependencyWouldCycle(selected.id, targetId)) { setMessage(t('animator.cycleRelationship')); return }
    const target = scene.layers.find(layer => layer.id === targetId && isVisualLayer(layer))
    if (!target) return
    const selectedState = layerState(selected, progress, new Set(), false)
    const targetState = layerState(target, progress, new Set(), false)
    const facingAngle = Math.atan2((targetState.y - selectedState.y) * scene.height, (targetState.x - selectedState.x) * scene.width) * 180 / Math.PI
    updateLayer(selected.id, layer => ({ ...layer, relationship: layer.relationship ? { ...layer.relationship, targetLayerId: targetId, offsetX: selectedState.x - targetState.x, offsetY: selectedState.y - targetState.y, rotationOffset: layer.relationship.type === 'lookAt' ? selectedState.rotation - facingAngle : layer.relationship.rotationOffset } : undefined }))
  }
  const setOrbitTarget = (targetId: string) => {
    if (!selected || !isVisualLayer(selected) || selected.locked) return
    if (dependencyWouldCycle(selected.id, targetId)) { setMessage(t('animator.cycleOrbit')); return }
    updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, orbit: layer.animation.orbit ? { ...layer.animation.orbit, targetLayerId: targetId } : undefined } }))
  }
  const updateLayerEffects = (id: string, patch: Partial<LayerEffects>) => updateLayer(id, layer => ({ ...layer, effects: normalizedEffects({ ...normalizedEffects(layer.effects), ...patch }) }))
  const motion = (layer: AnimatorLayer) => ({ start: layer.animation.start, end: layer.animation.end, keyframes: layer.animation.keyframes, events: getSceneEvents(layer), duration: layer.animation.duration, curve: layer.animation.curve, offset: layer.animation.offset, speed: layer.animation.speed, loop: layer.animation.loop, trimStart: layer.animation.trimStart, trimEnd: layer.animation.trimEnd, spin: layer.animation.spin, rotationSpeed: layer.animation.rotationSpeed, shake: layer.animation.shake, orbit: layer.animation.orbit })
  const applyMotion = (raw: unknown) => {
    if (!selected || selected.locked) throw new Error('Select an unlocked layer before applying movement JSON.')
    const updated = sanitizeSceneMotion(raw, selected, {
      isValidOrbitTarget: targetId => targetId !== selected.id && scene.layers.some(layer => layer.id === targetId && isVisualLayer(layer)) && !dependencyWouldCycle(selected.id, targetId),
    }) as AnimatorLayer
    updateLayer(selected.id, () => updated)
    const timing = getSceneLayerTiming(updated)
    updateScene(current => ({ ...current, duration: Math.max(current.duration, timing.offset + timing.span / timing.speed) }))
    setSelectedKeyframeId(null); setSelectedEventId(null); setProgress(0)
  }
  const addKeyframeAtPlayhead = () => {
    if (!selected || selected.locked) { setMessage(t('animator.unlockBeforeKeyframes')); return }
    const sceneTime = progress * scene.duration
    const time = sceneTimeToLayerTime(selected, sceneTime)
    const frames = getSceneKeyframes(selected)
    const existing = frames.find(frame => Math.abs(frame.time - time) < .025)
    if (existing) { setSelectedKeyframeId(existing.id); setSelectedEventId(null); return }
    const point = evaluateSceneLayer(selected, time)
    const keyframe: SceneKeyframe = { id: uid(), time, ...point, curve: selected.animation.curve }
    updateLayer(selected.id, layer => withSceneKeyframes(layer, [...getSceneKeyframes(layer), keyframe], Math.max(layer.animation.duration, time)) as AnimatorLayer)
    updateScene(current => ({ ...current, duration: Math.max(current.duration, time) }))
    setSelectedKeyframeId(keyframe.id); setSelectedEventId(null)
    setMessage(t('animator.keyframeAdded', { local: time.toFixed(2), scene: sceneTime.toFixed(2) }))
  }
  const updateTimelineKeyframe = (keyframeId: string, patch: Partial<Omit<SceneKeyframe, 'id'>>) => {
    if (!selected || selected.locked) return
    const snappedPatch = { ...patch, x: patch.x === undefined ? undefined : snapCoordinate(patch.x), y: patch.y === undefined ? undefined : snapCoordinate(patch.y) }
    updateLayer(selected.id, layer => {
      const frames = getSceneKeyframes(layer)
      const index = frames.findIndex(frame => frame.id === keyframeId)
      if (index < 0) return layer
      const previousTime = index > 0 ? frames[index - 1].time + .01 : frames[index].time
      const nextTime = index < frames.length - 1 ? frames[index + 1].time - .01 : frames[index].time
      const time = index === 0 || index === frames.length - 1 ? frames[index].time : Math.max(previousTime, Math.min(nextTime, snappedPatch.time ?? frames[index].time))
      const updated = frames.map(frame => frame.id === keyframeId ? { ...frame, ...snappedPatch, x: snappedPatch.x ?? frame.x, y: snappedPatch.y ?? frame.y, time } : frame)
      return withSceneKeyframes(layer, updated) as AnimatorLayer
    })
  }
  const deleteTimelineKeyframe = () => {
    if (!selected || selected.locked || !selectedKeyframeId) return
    const frames = getSceneKeyframes(selected)
    const index = frames.findIndex(frame => frame.id === selectedKeyframeId)
    if (index <= 0 || index >= frames.length - 1) return
    updateLayer(selected.id, layer => withSceneKeyframes(layer, getSceneKeyframes(layer).filter(frame => frame.id !== selectedKeyframeId)) as AnimatorLayer)
    setSelectedKeyframeId(null)
    setMessage(t('animator.keyframeDeleted'))
  }
  const addEventAtPlayhead = () => {
    if (!selected || selected.locked) { setMessage(t('animator.unlockBeforeEvents')); return }
    const sceneTime = progress * scene.duration
    const time = sceneTimeToLayerTime(selected, sceneTime)
    const event: SceneAnimationEvent = { id: uid(), time, name: t('animator.eventN', { n: getSceneEvents(selected).length + 1 }) }
    updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, events: [...getSceneEvents(layer), event].sort((a, b) => a.time - b.time) } }))
    setSelectedKeyframeId(null); setSelectedEventId(event.id)
    setMessage(t('animator.eventAdded', { local: time.toFixed(2), scene: sceneTime.toFixed(2) }))
  }
  const updateTimelineEvent = (eventId: string, patch: Partial<Omit<SceneAnimationEvent, 'id'>>) => {
    if (!selected || selected.locked) return
    updateLayer(selected.id, layer => ({
      ...layer,
      animation: {
        ...layer.animation,
        events: getSceneEvents(layer).map(event => event.id === eventId ? {
          ...event,
          ...patch,
          time: Math.max(0, Math.min(layer.animation.duration, finiteNumber(patch.time, event.time))),
          name: patch.name === undefined ? event.name : patch.name.trim().slice(0, 100) || t('animator.defaultEvent'),
          payload: patch.payload === undefined ? event.payload : patch.payload.slice(0, 2000) || undefined,
        } : event).sort((a, b) => a.time - b.time),
      },
    }))
  }
  const deleteTimelineEvent = () => {
    if (!selected || selected.locked || !selectedEventId) return
    updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, events: getSceneEvents(layer).filter(event => event.id !== selectedEventId) } }))
    setSelectedEventId(null); setMessage(t('animator.eventDeleted'))
  }
  const copyTimelineKeyframes = () => {
    if (!selected) return
    const payload = JSON.stringify({ version: 1, keyframes: getSceneKeyframes(selected) }, null, 2)
    keyframeClipboardRef.current = payload
    void navigator.clipboard?.writeText(payload).catch(() => {})
    setMessage(t('animator.keyframesCopied', { count: getSceneKeyframes(selected).length }))
  }
  const pasteTimelineKeyframes = async () => {
    if (!selected || selected.locked) { setMessage(t('animator.unlockBeforePaste')); return }
    let text = keyframeClipboardRef.current
    try { text = await navigator.clipboard?.readText() || text } catch { /* Internal clipboard remains available. */ }
    if (!text) { setMessage(t('animator.copyFirst')); return }
    try {
      const parsed = JSON.parse(text) as { keyframes?: unknown }
      const frames = normalizeSceneKeyframes(Array.isArray(parsed) ? parsed : parsed.keyframes, selected)?.map(frame => ({ ...frame, id: uid() }))
      if (!frames) throw new Error('Clipboard does not contain at least two valid keyframes.')
      const pastedDuration = Math.max(.1, frames[frames.length - 1].time)
      updateLayer(selected.id, layer => withSceneKeyframes({ ...layer, animation: { ...layer.animation, trimStart: 0, trimEnd: pastedDuration } }, frames, pastedDuration) as AnimatorLayer)
      const timing = getSceneLayerTiming({ ...selected, animation: { ...selected.animation, duration: pastedDuration, trimStart: 0, trimEnd: pastedDuration } })
      const effectiveEnd = timing.offset + timing.span / timing.speed
      updateScene(current => ({ ...current, duration: Math.max(current.duration, effectiveEnd) }))
      setSelectedKeyframeId(frames[0].id); setSelectedEventId(null); setProgress(timing.offset / Math.max(.1, Math.max(scene.duration, effectiveEnd))); setMessage(t('animator.keyframesPasted', { count: frames.length }))
    } catch (error) { setMessage(error instanceof Error ? error.message : t('animator.invalidClipboard')) }
  }
  const exportScene = () => {
    try {
      const current = sceneRef.current
      const url = URL.createObjectURL(new Blob([serializeSceneFile(current)], { type: 'application/json;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url
      link.download = sceneFileName(current.name)
      link.rel = 'noopener'
      link.style.display = 'none'
      document.body.appendChild(link)
      link.click()
      window.setTimeout(() => { link.remove(); URL.revokeObjectURL(url) }, 1500)
      const localAssets = current.layers.filter(layer => layer.type !== 'camera' && layer.source.startsWith('blob:')).length
      setMessage(localAssets > 0 ? t('animator.jsonExportedLocal', { count: localAssets }) : t('animator.jsonExported'))
    } catch (error) { setMessage(error instanceof Error ? error.message : t('animator.jsonExportFailed')) }
  }
  const importScene = (text: string, successMessage?: string): boolean => {
    try {
      const incoming = parseSceneFile(text) as AnimatorScene
      const { width, height, layers: normalizedLayers } = normalizeScene2DLayers(incoming, isMissing)
      const layers = syncSceneCharacterKits(breakDependencyCycles(normalizedLayers), characterKitLibraryRef.current, { width, height }) as AnimatorLayer[]
      const duration = Math.min(3600, Math.max(.1, Number.isFinite(incoming.duration) ? incoming.duration : 5, ...layers.map(layer => { const timing = getSceneLayerTiming(layer); return timing.offset + timing.span / timing.speed })))
      const incomingComposition = incoming.composition as Partial<NonNullable<Scene['composition']>> | undefined
      const safeAreas: NonNullable<Scene['composition']>['safeArea'][] = ['none', 'action', 'title', 'vertical', 'all']
      const rawGridSize = typeof incomingComposition?.gridSize === 'number' && Number.isFinite(incomingComposition.gridSize) ? incomingComposition.gridSize : DEFAULT_COMPOSITION.gridSize
      const composition: NonNullable<Scene['composition']> = {
        showGrid: incomingComposition?.showGrid === true,
        gridSize: Math.max(1, Math.min(50, rawGridSize)),
        snap: incomingComposition?.snap === true,
        safeArea: safeAreas.includes(incomingComposition?.safeArea as NonNullable<Scene['composition']>['safeArea']) ? incomingComposition?.safeArea as NonNullable<Scene['composition']>['safeArea'] : 'none',
      }
      const previousObjectUrls = new Set(sceneRef.current.layers.flatMap(layer => [layer.source, layer.thumbnail].filter((value): value is string => Boolean(value?.startsWith('blob:')))))
      previousObjectUrls.forEach(url => URL.revokeObjectURL(url))
      const missingAssets = layers.filter(layer => layer.type !== 'camera' && layer.missingAsset).length
      generationRef.current += 1; pendingBindRef.current = null; localFilesRef.current = {}; pastScenesRef.current = []; futureScenesRef.current = []; lastHistoryAtRef.current = 0; replaceScene({ ...blankScene(), ...incoming, texts: parseKineticTexts(incoming.texts), name: typeof incoming.name === 'string' && incoming.name.trim() ? incoming.name : t('animator.importedScene'), width, height, fps: canonicalSceneFps(incoming.fps), duration, layers, composition }); setHistoryRevision(value => value + 1); setSelectedId(layers[0]?.id ?? null); setSelectedKeyframeId(null); setSelectedEventId(null); setProgress(0); setMessage(successMessage ?? `${t('animator.imported', { count: layers.length })}${missingAssets ? t('animator.reassignMissing', { count: missingAssets }) : ''}`); setJsonOpen(false)
      return true
    } catch (error) { setMessage(error instanceof Error ? error.message : t('animator.invalidSceneJson')); return false }
  }
  const importSceneFile = async (file: File) => {
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error('Scene JSON is unexpectedly large (maximum 20 MB).')
      importScene(await file.text())
    } catch (error) { setMessage(error instanceof Error ? error.message : t('animator.sceneReadFailed')) }
  }
  const loadMotionFile = async (file: File) => {
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('Movement JSON is unexpectedly large (maximum 2 MB).')
      setMotionText((await file.text()).replace(/^\uFEFF/, '').trim())
      setMessage(t('animator.motionLoaded', { name: file.name }))
    } catch (error) { setMessage(error instanceof Error ? error.message : t('animator.motionReadFailed')) }
  }
  useEffect(() => {
    const pending = sessionStorage.getItem(PENDING_SCENE_KEY)
    if (pending) {
      sessionStorage.removeItem(PENDING_SCENE_KEY)
      importScene(pending)
      return
    }
    const autosave = localStorage.getItem(AUTOSAVE_KEY)
    if (!autosave) return
    try {
      const parsed = JSON.parse(autosave) as Partial<AnimatorScene>
      if (parsed.version === 1 && Array.isArray(parsed.layers) && parsed.layers.length > 0) {
        importScene(autosave)
        setMessage(t('animator.autosaveRestored'))
      }
    } catch { localStorage.removeItem(AUTOSAVE_KEY) }
    // Scene restoration is intentionally a one-time mount operation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!scene.layers.length) return
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(AUTOSAVE_KEY, serializeSceneFile(scene))
        setLastAutosaveAt(Date.now())
      } catch {
        setMessage(t('animator.autosaveFailed'))
      }
    }, 700)
    return () => window.clearTimeout(timer)
  }, [scene, t])
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return
      const target = event.target as HTMLElement | null
      if (target?.matches('input, textarea, select, [contenteditable="true"]')) return
      const key = event.key.toLowerCase()
      if (key === 's') {
        event.preventDefault()
        void persistScene()
        return
      }
      if (key !== 'z') return
      event.preventDefault()
      if (event.shiftKey) redoScene(); else undoScene()
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
    // Rebind when history changes so keyboard state and buttons stay aligned.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyRevision])
  const paintScene = (canvas: HTMLCanvasElement, progress: number, exportModelCanvases?: Map<string, HTMLCanvasElement[]>, sequences?: SequenceImages) => paintScene2D(
    canvas, sceneRef.current, progress, createSceneEvaluator(sceneRef.current),
    (layer, instanceIndex) => layer.type === 'model3d'
      ? exportModelCanvases?.get(layer.id)?.[instanceIndex] ?? modelViewerCanvas(findLayerElements(canvasRef.current, layer.id)[instanceIndex] ?? null)
      : exportedPicture(sequences, layer.sequence, progress * sceneRef.current.duration)
        ?? findLayerElement(canvasRef.current, layer.id) as HTMLVideoElement | HTMLImageElement | null,
  )
  const sceneSecondsNow = progress * scene.duration
  const retroLive = (scene.sfx ?? []).some(cue => needsFrameSource(cue.kind) && sceneSecondsNow >= cue.start && sceneSecondsNow < cue.end)
  useEffect(() => {
    if (!retroLive) return
    const canvas = retroCanvasRef.current
    if (!canvas) return
    canvas.width = scene.width
    canvas.height = scene.height
    paintScene(canvas, progress)
  })
  // Compatibility fallback for browsers without WebCodecs. Chromium uses the
  // deterministic MP4 path below so slow WebGL frames never change timing.
  const recordCompatibilityWebm = (sequences: SequenceImages): Promise<Blob> => new Promise((resolve, reject) => {
    if (recording) { reject(new Error('A recording is already in progress.')); return }
    if (playing) { const error = new Error(t('animator.waitPreview')); setMessage(error.message); reject(error); return }
    prepareFacePlayback()
    const current = sceneRef.current
    const currentFps: SceneFrameRate = canonicalSceneFps(current.fps)
    if (!current.sfx?.length && !current.layers.some(layer => layer.visible && isVisualLayer(layer))) { const error = new Error(t('animator.addVisibleLayer')); setMessage(error.message); reject(error); return }
    if (!('MediaRecorder' in window)) { const error = new Error(t('animator.cannotRecord')); setMessage(error.message); reject(error); return }
    const canvas = document.createElement('canvas'); canvas.width = current.width; canvas.height = current.height; const context = canvas.getContext('2d'); if (!context) { reject(new Error('Could not create a recording canvas.')); return }
    if (!('filter' in context) && current.layers.some(layer => isVisualLayer(layer) && hasCanvasFilterEffects(normalizedEffects(layer.effects)))) { const error = new Error(t('animator.filterCapture')); setMessage(error.message); reject(error); return }
    let stream: MediaStream | null = null
    let recorder: MediaRecorder | null = null
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm'
    const videoBitsPerSecond = Math.round(Math.max(4_000_000, Math.min(60_000_000, current.width * current.height * currentFps * .12)))
    try {
      stream = canvas.captureStream(currentFps)
      recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond })
    } catch (error) {
      stream?.getTracks().forEach(track => track.stop())
      const message = error instanceof Error ? t('animator.recordingStartFailedDetail', { message: error.message }) : t('animator.recordingStartFailed')
      setMessage(message)
      reject(new Error(message))
      return
    }
    const captureStream = stream
    const mediaRecorder = recorder
    const chunks: Blob[] = []
    let failed = false
    let finishing = false
    const clearCapture = () => {
      if (recordingAnimationRef.current !== null) cancelAnimationFrame(recordingAnimationRef.current)
      recordingAnimationRef.current = null
      if (mediaRecorderRef.current === mediaRecorder) mediaRecorderRef.current = null
      if (recordingStreamRef.current === captureStream) recordingStreamRef.current = null
      captureStream.getTracks().forEach(track => track.stop())
      Object.values(videoRefs.current).forEach(video => video?.pause())
      setRecording(false)
    }
    const fail = (error: unknown) => {
      if (failed) return
      failed = true
      const detail = error instanceof Error ? error.message : String(error || 'Unknown recorder error')
      setMessage(t('animator.recordingFailed', { detail }))
      if (mediaRecorder.state !== 'inactive') {
        try { mediaRecorder.stop() } catch { clearCapture() }
      } else clearCapture()
      reject(error instanceof Error ? error : new Error(detail))
    }
    mediaRecorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
    mediaRecorder.onerror = event => fail((event as Event & { error?: DOMException }).error ?? new Error('MediaRecorder reported an error.'))
    mediaRecorder.onstop = () => {
      if (!failed && chunks.length > 0) {
        const blob = new Blob(chunks, { type: mime })
        clearCapture()
        resolve(blob)
        return
      }
      clearCapture()
      if (!failed) {
        const error = new Error('Recording stopped without producing video data.')
        setMessage(error.message)
        reject(error)
      }
    }
    mediaRecorderRef.current = mediaRecorder
    recordingStreamRef.current = captureStream
    resetSceneMedia(); setRecording(true); setProgress(0); setMessage(null)
    recordingAnimationRef.current = requestAnimationFrame(() => {
      try {
        paintScene(canvas, 0, undefined, sequences)
        mediaRecorder.start(250)
      } catch (error) { fail(error); return }
      const started = performance.now(); let syncedFrame = 0
      const finish = () => {
        if (finishing) return
        finishing = true
        try {
          const readyProgress = Math.min(1, syncedFrame / currentFps / current.duration)
          setProgress(readyProgress); paintScene(canvas, readyProgress, undefined, sequences)
          syncSceneMedia(current.duration)
          recordingAnimationRef.current = requestAnimationFrame(() => {
            try {
              setProgress(1); paintScene(canvas, 1, undefined, sequences)
              if (mediaRecorder.state !== 'inactive') mediaRecorder.stop(); else clearCapture()
            } catch (error) { fail(error) }
          })
        } catch (error) { fail(error) }
      }
      const frame = (now: number) => {
        try {
          const elapsed = Math.min(current.duration, (now - started) / 1000)
          if (elapsed >= current.duration) { finish(); return }
          const desiredFrame = Math.floor(elapsed * currentFps)
          if (desiredFrame !== syncedFrame) {
            const readyProgress = Math.min(1, syncedFrame / currentFps / current.duration)
            setProgress(readyProgress); paintScene(canvas, readyProgress, undefined, sequences)
            syncedFrame = desiredFrame
            syncSceneMedia(Math.min(current.duration, desiredFrame / currentFps))
          }
          recordingAnimationRef.current = requestAnimationFrame(frame)
        } catch (error) { fail(error) }
      }
      recordingAnimationRef.current = requestAnimationFrame(frame)
    })
  })
  const nextPaint = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))

  const createExportModelStage = async (current: AnimatorScene) => {
    const host = document.createElement('div')
    // model-viewer renders at its CSS size. Keep a separate, almost invisible
    // stage at the final output size instead of upscaling the small editor
    // preview canvas into the recording.
    host.style.cssText = 'position:fixed;left:0;top:0;z-index:-1;display:flex;flex-wrap:wrap;gap:1px;opacity:.001;pointer-events:none;contain:layout style paint;'
    document.body.append(host)
    const viewers = new Map<string, ModelViewerAnimationElement[]>()
    const canvases = new Map<string, HTMLCanvasElement[]>()
    const models = current.layers.filter((layer): layer is VisualAnimatorLayer => layer.visible && layer.type === 'model3d' && !layer.missingAsset && Boolean(layer.source))

    // Image, video and procedural-effect scenes do not need the hidden WebGL
    // stage. Waiting for two presentation frames for every encoded frame is
    // especially expensive in a background tab, where requestAnimationFrame
    // is throttled, and used to turn an eight-second cutaway into a multi-
    // minute export even though there was no model-viewer to synchronize.
    if (models.length === 0) {
      return {
        canvases,
        async renderFrame() {},
        dispose() { host.remove() },
      }
    }

    for (const layer of models) {
      const scales = [layer.transform.scale, layer.animation.start.scale, layer.animation.end.scale, ...getSceneKeyframes(layer).map(frame => frame.scale)]
      const maxScale = Math.max(.01, ...scales)
      const instanceCount = Math.max(1, renderedLayerStates(layer, 0).length)
      const width = Math.min(4096, Math.max(64, Math.ceil(current.width * .52 * maxScale)))
      const height = Math.min(4096, Math.max(64, Math.ceil(current.height * .75 * maxScale)))
      const entries: ModelViewerAnimationElement[] = []
      for (let index = 0; index < instanceCount; index += 1) {
        const viewer = document.createElement('model-viewer') as ModelViewerAnimationElement
        viewer.setAttribute('src', layer.source)
        viewer.setAttribute('camera-orbit', `${layer.transform.rotationY ?? 0}deg ${layer.transform.rotationX ?? 75}deg auto`)
        viewer.setAttribute('orientation', '0deg 0deg 0deg')
        viewer.setAttribute('interaction-prompt', 'none')
        viewer.setAttribute('shadow-intensity', '1')
        viewer.setAttribute('exposure', '1')
        viewer.style.cssText = `display:block;width:${width}px;height:${height}px;`
        host.append(viewer)
        entries.push(viewer)
      }
      viewers.set(layer.id, entries)
    }

    const deadline = Date.now() + 30000
    while (Date.now() < deadline) {
      let ready = true
      for (const entries of viewers.values()) {
        for (const viewer of entries) {
          const canvas = modelViewerCanvas(viewer)
          if (viewer.loaded !== true || !canvas || canvas.width < 64 || canvas.height < 64) { ready = false; break }
        }
        if (!ready) break
      }
      if (ready) break
      await new Promise(resolve => window.setTimeout(resolve, 80))
    }
    for (const [id, entries] of viewers) {
      const rendered = entries.map(viewer => modelViewerCanvas(viewer)).filter((canvas): canvas is HTMLCanvasElement => Boolean(canvas))
      if (rendered.length !== entries.length) {
        host.remove()
        throw new Error('The high-resolution 3D export stage did not paint in time.')
      }
      canvases.set(id, rendered)
    }
    await nextPaint()

    return {
      canvases,
      async renderFrame(progress: number) {
        for (const layer of models) {
          const entries = viewers.get(layer.id) ?? []
          const states = renderedLayerStates(layer, progress)
          entries.forEach((viewer, index) => {
            const state = states[index] ?? states[0]
            viewer.setAttribute('orientation', `0deg ${state?.modelYaw ?? 0}deg 0deg`)
            if (layer.animation.clip) {
              viewer.setAttribute('animation-name', layer.animation.clip)
              const clipTime = getSceneClipTime(layer, progress * current.duration, Math.max(.001, viewer.duration || 0))
              viewer.currentTime = clipTime
              viewer.pause()
            }
          })
        }
        // WebGL updates asynchronously after orientation/currentTime changes.
        // Two presentation cycles ensure the copied canvas is the requested frame.
        await nextPaint()
      },
      dispose() { host.remove() },
    }
  }

  const recordToBlob = async (): Promise<Blob> => {
    if (recording) throw new Error('A recording is already in progress.')
    if (playing) throw new Error(t('animator.waitPreview'))
    prepareFacePlayback()
    const sequences = await loadSequenceImages(sceneRef.current.layers)
    if (!('VideoEncoder' in window) || typeof VideoEncoder.isConfigSupported !== 'function') {
      setMessage(t('animator.webcodecsFallback'))
      return recordCompatibilityWebm(sequences)
    }
    const current = sceneRef.current
    const fps: SceneFrameRate = canonicalSceneFps(current.fps)
    if (!current.sfx?.length && !current.layers.some(layer => layer.visible && isVisualLayer(layer))) throw new Error(t('animator.addVisibleLayer'))
    const canvas = document.createElement('canvas')
    canvas.width = current.width
    canvas.height = current.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not create a recording canvas.')
    if (!('filter' in context) && current.layers.some(layer => isVisualLayer(layer) && hasCanvasFilterEffects(normalizedEffects(layer.effects)))) {
      throw new Error('This browser cannot render the scene filters at export quality. Use Chromium/Chrome to record this scene.')
    }

    const frameDurationUs = Math.round(1_000_000 / fps)
    const frameCount = Math.max(1, Math.round(current.duration * fps))
    const bitrate = Math.round(Math.max(8_000_000, Math.min(80_000_000, current.width * current.height * fps * .22)))
    const supported = await VideoEncoder.isConfigSupported({ codec: h264LevelCodec(current.width, current.height, fps), width: current.width, height: current.height, bitrate, framerate: fps, avc: { format: 'avc' } })
    if (!supported.supported || !supported.config) {
      throw new Error('This browser cannot encode a deterministic H.264 MP4 at the selected resolution.')
    }

    const mixedFx = await mixFxAudio(current.sfx, current.duration)
    const fxAudio = mixedFx && (await supportsSceneAac(mixedFx.numberOfChannels >= 2 ? 2 : 1)) ? mixedFx : undefined
    const target = new ArrayBufferTarget()
    const muxer = new Muxer({
      target,
      ...(fxAudio ? { audio: { codec: 'aac' as const, sampleRate: fxAudio.sampleRate, numberOfChannels: Math.min(2, Math.max(1, fxAudio.numberOfChannels || 1)) } } : {}),
      video: { codec: 'avc', width: current.width, height: current.height, frameRate: fps },
      fastStart: 'in-memory',
      firstTimestampBehavior: 'strict',
    })
    let encoderError: Error | null = null
    const encoder = new VideoEncoder({
      output: (chunk, metadata) => muxer.addVideoChunk(chunk, metadata),
      error: error => { encoderError = error instanceof Error ? error : new Error(String(error)) },
    })
    encoder.configure(supported.config)
    const exportStage = await createExportModelStage(current)
    try {
      resetSceneMedia()
      setRecording(true)
      setProgress(0)
      setMessage(t('animator.renderingFrames', { count: frameCount, fps }))
      for (let index = 0; index < frameCount; index += 1) {
        if (encoderError) throw encoderError
        const seconds = Math.min(current.duration, index / fps)
        const progress = sceneProgressFromSeconds(seconds, current.duration)
        syncSceneMedia(seconds)
        await videosSettled(sceneVideoElements())
        await exportStage.renderFrame(progress)
        if (!paintScene(canvas, progress, exportStage.canvases, sequences)) throw new Error('Could not paint export frame.')
        const frame = new VideoFrame(canvas, { timestamp: index * frameDurationUs, duration: frameDurationUs })
        encoder.encode(frame, { keyFrame: index % Math.max(1, fps * 2) === 0 })
        frame.close()
        if (encoder.encodeQueueSize > 8) await encoder.flush()
        setProgress((index + 1) / frameCount)
      }
      await encoder.flush()
      if (encoderError) throw encoderError
      if (fxAudio) await encodeSpeechAudio(muxer, fxAudio)
      muxer.finalize()
      return new Blob([target.buffer], { type: 'video/mp4' })
    } finally {
      encoder.close()
      exportStage.dispose()
      Object.values(videoRefs.current).forEach(video => video?.pause())
      setRecording(false)
    }
  }

  useSceneDocumentHandoff('2d', raw => {
    if (playing || recording || publishing) throw new Error('Stop playback/export before replacing the scene.')
    const incoming = raw as AnimatorScene
    const adopted = adoptPreparedSceneDocument(sceneRef.current, incoming)
    if (adopted.mode === 'retain') {
      updateScene(() => adopted.document)
      return
    }
    sceneRecovery.current.backup(sessionStorage, workspace, sceneRef.current)
    if (!importScene(JSON.stringify(adopted.document))) throw new Error('The prepared 2D scene could not be opened.')
  })
  const publishRecording = async (blob: Blob, current: Scene) => {
    const context = recipeContextRef.current
    const mixedPublish = await mixFxAudio(current.sfx, current.duration)
    const buffer = mixedPublish && !(await supportsSceneAac(mixedPublish.numberOfChannels >= 2 ? 2 : 1)) ? mixedPublish : undefined
    const serverAudio = buffer ? sceneAudioWav(buffer) : undefined
    const saved = await saveSceneRecording(blob, {
      scene: current,
      embeddedAudio: !serverAudio && Boolean(current.sfx?.some(cue => cue.sound && cue.volume)),
      prompt: context?.prompt ?? '',
      // A user can change every frame-affecting field after mounting the LLM
      // recipe. Persist the current scene as the recipe, rather than calling
      // the stale planning JSON a reproduction of the rendered MP4.
      recipe: sceneToRecipe(current) as unknown as Record<string, unknown>,
      workspace,
    }, serverAudio)
    await loadOutputs()
    setMessage(t('animator.mp4Saved', { name: saved.name }))
    return saved
  }
  const emptyScene = !scene.layers.length && !scene.sfx?.length
  const publishServerRender = async (choice: RenderChoice) => {
    const level = serverLevel(choice)
    if (!level) return
    setPublishing(true)
    setMessage(null)
    setReceiptReview(null)
    try {
      const saved = await renderOnServer({
        kind: 'video2d',
        workspace: workspace || 'default',
        document: sceneRef.current,
        level,
        shutter: choice.shutter,
        onProgress: (index, total) => setMessage(t('stage.renderProgress', { index, total })),
      })
      await loadOutputs()
      setReceiptReview(reviewFromArtifact(saved))
      setMessage(t('stage.renderSaved', { name: saved.name }))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('stage.renderFailed'))
    } finally {
      setPublishing(false)
    }
  }
  const record = () => {
    if (publishing) return
    if (serverLevel(renderChoiceRef.current)) {
      void publishServerRender(renderChoiceRef.current)
      return
    }
    setPublishing(true)
    setMessage(null)
    void waitForModelViewers()
      .then(() => recordToBlob())
      .then(blob => publishRecording(blob, sceneRef.current))
      .catch(error => setMessage(error instanceof Error ? error.message : t('animator.mp4Failed')))
      .finally(() => setPublishing(false))
  }
  const waitForModelViewers = async () => {
    await waitForSceneImages(canvasRef.current, sceneRef.current.layers)
    const root = canvasRef.current
    if (!root) return
    const deadline = Date.now() + 25000
    const expectedModelIds = new Set(
      sceneRef.current.layers
        .filter(layer => layer.type === 'model3d' && layer.visible && !layer.missingAsset && layer.source)
        .map(layer => layer.id),
    )
    if (!expectedModelIds.size) return
    while (Date.now() < deadline) {
      const viewers = [...root.querySelectorAll<ModelViewerAnimationElement>('model-viewer')]
      const ready = [...expectedModelIds].every(id => {
        const matches = viewers.filter(viewer => viewer.dataset.layerId === id)
        return matches.length > 0 && matches.every(viewer => {
          const canvas = modelViewerCanvas(viewer)
          return viewer.loaded === true && Boolean(canvas && canvas.width > 8 && canvas.height > 8)
        })
      })
      if (ready) {
        // `loaded` fires when the GLB is available, but model-viewer's WebGL
        // renderer still needs a presentation cycle before its canvas can be
        // copied into the recorder's 2D canvas. Two RAFs prevent the capture
        // from starting with several seconds of transparent model frames.
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
        await new Promise(resolve => window.setTimeout(resolve, 250))
        return
      }
      await new Promise(resolve => window.setTimeout(resolve, 250))
    }
    throw new Error(t('animator.modelsTimeout'))
  }
  const applyRecipeScene = async (recipe: SceneRecipe, nextScene: Scene, status: (message: string) => void, prompt: string) => {
    recipeContextRef.current = { prompt }
    importScene(JSON.stringify(nextScene), t('animator.recipeLoaded', { name: nextScene.name }))
    await new Promise(resolve => window.setTimeout(resolve, 120))
    status(t('animator.waitingModels'))
    await waitForModelViewers()
    if (recipe.record !== true && recipe.save !== true) {
      status(t('animator.modelsReady'))
    }
    if (recipe.record === true) {
      status(t('animator.recordingScene'))
      const blob = await recordToBlob()
      status(t('animator.convertingMp4'))
      const saved = await publishRecording(blob, nextScene)
      status(t('animator.mp4Ready', { name: saved.name }))
    }
    if (recipe.save === true) {
      status(t('animator.savingScene'))
      await persistScene()
    }
  }
  const templatePreview = () => {
    const current = sceneRef.current, canvas = document.createElement('canvas'), scale = Math.min(1, 960 / Math.max(current.width, current.height))
    canvas.width = Math.max(1, Math.round(current.width * scale)); canvas.height = Math.max(1, Math.round(current.height * scale))
    paintScene(canvas, progress)
    return canvas.toDataURL('image/jpeg', 0.85)
  }
  const persistScene = async (): Promise<string | null> => {
    const current = sceneRef.current
    if (!current.layers.length && !current.sfx?.length) { setMessage(t('animator.addLayerBeforeSave')); return null }
    setSaving(true); setMessage(null)
    try {
      const preview = document.createElement('canvas')
      const previewScale = Math.min(1, 1280 / Math.max(current.width, current.height))
      preview.width = Math.max(1, Math.round(current.width * previewScale)); preview.height = Math.max(1, Math.round(current.height * previewScale))
      paintScene(preview, progress)
      const layers = await Promise.all(current.layers.map(async layer => {
        if (layer.type === 'camera') return layer
        if (!layer.source.startsWith('blob:')) return layer
        const file = localFilesRef.current[layer.id]
        if (!file) return { ...layer, missingAsset: true }
        const uploaded = await uploadImage(file)
        return { ...layer, source: uploaded.url, missingAsset: false }
      }))
      const persisted = { ...current, layers }
      const saved = await saveSceneOutput(persisted, preview.toDataURL('image/png'), workspace)
      sceneRecovery.current.markSaved(workspace, persisted)
      replaceScene(persisted); localFilesRef.current = {}; await loadOutputs()
      setMessage(t('animator.sceneSaved', { name: saved.name }))
      return saved.name
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('animator.saveFailed'))
      return null
    } finally {
      setSaving(false)
    }
  }
  const kitAssetFromSelected = () => {
    if (!selected) throw new Error('Select an image or overlay layer first.')
    return characterKitAssetFromLayer(selected, workspace, { alphaStatus: characterKitAlphaStatus, reviewState: 'approved' })
  }
  const createKitFromSelected = () => {
    try {
      const asset = kitAssetFromSelected()
      const next = createCharacterKit(
        characterKitName || selected?.name || 'Untitled character',
        'cutout',
        Object.keys(characterKitLibraryRef.current.kits),
      )
      next.base = { ...asset, kind: 'image' }
      next.identityReference = { ...asset, id: `${asset.id}-identity`, kind: 'image' }
      next.provenance = [{ method: 'scene-layer-assignment', sourceLayerId: selected?.id, workspace }]
      setCharacterKitDraft(next); setCharacterKitName(''); setCharacterKitPoseId('base'); setCharacterKitError(null)
      setMessage(t('animator.kitCreated', { name: next.name }))
    } catch (error) { setCharacterKitError(error instanceof Error ? error.message : t('animator.kitCreateFailed')) }
  }
  const assignSelectedToKit = (slot: 'base' | 'pose' | 'mouth' | 'blink') => {
    if (!characterKitDraft) return
    try {
      const asset = kitAssetFromSelected()
      const now = new Date().toISOString()
      setCharacterKitDraft(current => {
        if (!current) return current
        if (slot === 'base') return { ...current, base: { ...asset, kind: 'image' }, updatedAt: now }
        if (slot === 'pose') return { ...current, poses: { ...current.poses, [characterKitPoseId.trim() || 'pose']: { ...asset, kind: 'image' } }, updatedAt: now }
        if (slot === 'mouth') return { ...current, mouth: { ...current.mouth, [characterKitMouthState]: { ...asset, kind: 'overlay' } }, updatedAt: now }
        return { ...current, eyes: { ...current.eyes, blink: { ...asset, kind: 'overlay' } }, updatedAt: now }
      })
      setCharacterKitError(null); setMessage(t('animator.assignedSlot', { name: asset.name, slot }))
    } catch (error) { setCharacterKitError(error instanceof Error ? error.message : t('animator.assignFailed')) }
  }
  const captureKitAnchor = () => {
    if (!characterKitDraft || !selected || !isCutoutFaceLayer(selected)) { setCharacterKitError(t('animator.selectOverlayFirst')); return }
    const poseLayerId = selected.faceBinding?.poseLayerId ?? (selected.relationship?.type === 'parent' ? selected.relationship.targetLayerId : '')
    const pose = scene.layers.find(layer => layer.id === poseLayerId)
    if (!pose) { setCharacterKitError(t('animator.bindBeforeAnchor')); return }
    const poseId = characterKitPoseId.trim() || 'base'
    const anchor = captureCharacterKitFaceAnchor(characterKitDraft, poseId, pose, selected, scene)
    const role = selected.faceBinding?.role ?? (/eye|blink/i.test(selected.name) ? 'blink' : 'mouth')
    setCharacterKitDraft(current => current ? {
      ...current,
      anchors: {
        ...current.anchors,
        [poseId]: role === 'blink'
          ? { mouth: current.anchors[poseId]?.mouth ?? anchor, mouthStates: current.anchors[poseId]?.mouthStates, eyes: anchor }
          : {
            ...current.anchors[poseId],
            mouth: current.anchors[poseId]?.mouth ?? anchor,
            mouthStates: { ...current.anchors[poseId]?.mouthStates, [characterKitMouthState]: anchor },
          },
      },
      updatedAt: new Date().toISOString(),
    } : current)
    setCharacterKitError(null); setMessage(role === 'blink' ? t('animator.capturedAnchorEye', { pose: poseId }) : t('animator.capturedAnchorMouth', { pose: poseId }))
  }
  const persistCharacterKitDraft = async (kit: CharacterKit, announce = false) => {
    try {
      const next = {
        ...claimUnusedCharacterKitId(kit, characterKitLibraryRef.current),
        updatedAt: new Date().toISOString(),
      }
      const library = await saveCharacterKit(workspace, characterKitLibraryRef.current, next)
      setCharacterKitLibrary(library)
      const saved = library.kits[next.id]
      if (!saved) return
      setCharacterKitDraft(structuredClone(saved))
      updateScene(current => {
        const synced = syncMountedCharacterKitLayers(current.layers, saved, characterKitPoseId.trim() || 'base', current) as AnimatorLayer[]
        const layers = ensureCutoutFacePlayback(synced, current.duration, fps, current.dialogueBeats ?? [], cutoutDialogueText) as AnimatorLayer[]
        return { ...current, layers }
      })
      if (announce) setMessage(t('animator.sceneSavedName', { name: next.name }))
    } catch (error) {
      setCharacterKitError(error instanceof Error ? error.message : t('animator.kitSaveFailed'))
    }
  }
  const persistCharacterKit = async () => {
    if (!characterKitDraft) return
    setCharacterKitBusy(true); setCharacterKitError(null)
    try {
      await persistCharacterKitDraft(characterKitDraft, true)
    } finally { setCharacterKitBusy(false) }
  }
  const mountCharacterKit = async () => {
    if (!characterKitDraft) return
    const mountedScene = sceneRef.current
    setCharacterKitBusy(true)
    try {
      const poseId = characterKitPoseId.trim() || 'base'
      const fittedKit = await withCharacterPoseDimensions(characterKitDraft, workspace, poseId)
      if (useStore.getState().activeWorkspace !== workspace || sceneRef.current !== mountedScene) return
      setCharacterKitDraft(fittedKit)
      setCharacterKitLibrary(current => ({ ...current, kits: { ...current.kits, [fittedKit.id]: fittedKit } }))
      const mounted = ensureCutoutFacePlayback(
        mountCharacterKitLayers(fittedKit, poseId, undefined, scene.duration, scene),
        scene.duration,
        fps,
        [],
        cutoutDialogueText,
      ) as AnimatorLayer[]
      const mountedIds = new Set(mounted.map(layer => layer.id))
      if (scene.layers.some(layer => mountedIds.has(layer.id))) {
        updateScene(current => {
          const synced = syncMountedCharacterKitLayers(current.layers, fittedKit, poseId, current) as AnimatorLayer[]
          const layers = ensureCutoutFacePlayback(synced, current.duration, fps, current.dialogueBeats ?? [], cutoutDialogueText) as AnimatorLayer[]
          return { ...current, layers }
        })
        setMessage(t('animator.kitAlreadyInScene', { name: characterKitDraft.name }))
        return
      }
      updateScene(current => ({ ...current, layers: normalizeZ([...current.layers, ...mounted]) }))
      setSelectedId(mounted[0].id); setMessage(t('animator.kitMountedPreview', { name: characterKitDraft.name }))
    } catch (error) { setCharacterKitError(error instanceof Error ? error.message : t('animator.kitMountFailed')) }
    finally { setCharacterKitBusy(false) }
  }
  const removeCharacterKit = async () => {
    if (!characterKitDraft || !window.confirm(t('animator.deleteKitConfirm', { name: characterKitDraft.name }))) return
    setCharacterKitBusy(true); setCharacterKitError(null)
    try {
      const library = await deleteCharacterKit(workspace, characterKitLibrary, characterKitDraft.id)
      setCharacterKitLibrary(library); setCharacterKitDraft(library.kits[library.activeId] ? structuredClone(library.kits[library.activeId]) : null)
      setMessage(t('animator.kitRemoved'))
    } catch (error) { setCharacterKitError(error instanceof Error ? error.message : t('animator.kitRemoveFailed')) }
    finally { setCharacterKitBusy(false) }
  }
  const numberInput = (label: string, value: number, change: (value: number) => void, min = -100, max = 200, step = 1, disabled = false) => <label className="text-[10px] text-text-muted">{label}<input aria-label={label} type="number" min={min} max={max} step={step} value={value} disabled={disabled} title={controlReason(disabled, 'disabled.unlockLayer')} onChange={event => { const next = Number(event.target.value); if (Number.isFinite(next)) change(next) }} className="mt-1 w-full rounded border border-border bg-bg-primary px-2 py-1 text-xs disabled:opacity-50" /></label>
  const mountNarrativeTemplate = () => {
    const asset = (name: string) => narrativeVisuals.find(item => item.name === name)
    const hero = asset(narrativeHero)
    const plate = asset(narrativePlate)
    const prop = asset(narrativeProp)
    const foreground = asset(narrativeForeground)
    const missing = narrativeTemplate.assetSlots.find(slot => slot.required && !({ hero, plate, prop, foreground }[slot.id]))
    if (missing) { setMessage(t('animator.chooseBeforeMount', { label: studioT(missing.labelKey as ParseKeys<'studio'>) })); return }
    const asInput = (item: typeof hero) => item ? {
      source: item.url,
      type: item.type === 'model3d' ? 'model3d' as const : item.type === 'video' ? 'video' as const : 'image' as const,
      name: item.name,
    } : undefined
    const input: NarrativeTemplateInput = { hero: asInput(hero), plate: plate ? { ...asInput(plate)!, seamlessHorizontal: narrativePlateLoopReady } : undefined, prop: asInput(prop), foreground: asInput(foreground), width: scene.width, height: scene.height, fps, controls: { mood: narrativeMood, intensity: narrativeIntensity, direction: narrativeDirection, camera: narrativeCamera, palette: narrativePalette, voiceSpace: narrativeVoiceSpace } }
    const next = createNarrativeScene(narrativeTemplateId, input) as AnimatorScene
    // A template replaces the composition, not the scene's audio or its
    // copilot history - neither of which it can produce. See carrySceneSidecars.
    updateScene(current => carrySceneSidecars(current, next))
    setSelectedId(next.layers.find(layer => layer.id === 'hero')?.id ?? next.layers.find(layer => layer.type !== 'camera')?.id ?? null)
    setSelectedKeyframeId(null); setSelectedEventId(null); setSelectedPresetId(''); setProgress(0)
    setMessage(t('animator.narrativeMounted', { title: narrativeTemplate.title, duration: next.duration }))
  }
  const sendImageToPanoramaLoop = () => {
    if (!selected || selected.type !== 'image' || !selected.source) return
    window.sessionStorage.setItem('hocuspocus:panorama-loop-source', JSON.stringify({ url: selected.source, name: selected.name }))
    setGenerationMode('image'); setSidebarMode('studio'); setMediaFilter('images'); setSidebarOpen(true)
  }
  const attachSceneAudio = (filename: string, name = filename, kind: 'speech' | 'music' | 'sfx' | 'audio' = 'audio', prompt?: string, model?: string) => {
    if (!filename) return
    updateScene(current => {
      if ((current.audioTracks ?? []).some(track => track.filename === filename)) return current
      return { ...current, audioTracks: [...(current.audioTracks ?? []), { id: uid(), filename, name, kind, startTime: 0, volume: 1, prompt, model }] }
    })
  }
  const generateSceneSpeech = async () => {
    const prompt = sceneAudioPrompt.trim()
    if (!prompt) return
    setSceneAudioBusy(true); setSceneAudioError(null)
    try {
      const clip = await generateSceneSpeechClip({
        prompt,
        model: selectedSpeechModel,
        durationSeconds: sceneRef.current.duration,
      })
      attachSceneAudio(clip.filename, clip.filename.replace(/\.[^.]+$/, ''), 'speech', prompt, selectedSpeechModel)
      setSceneAudioPrompt(''); await loadOutputs(); setMessage(t('animator.speechAttached'))
    } catch (error) {
      setSceneAudioError(error instanceof Error ? error.message : t('animator.speechFailed'))
    } finally {
      setSceneAudioBusy(false)
    }
  }
  const analyzeSceneRhythm = async () => {
    const track = selectedRhythmTrack
    if (!track) { setRhythmError(t('animator.attachAudioFirst')); return }
    setRhythmBusy(true); setRhythmError(null)
    try {
      const analysis = await analyzeAudio({ audio_path: track.filename, transcribe: false, extract_vocals: false })
      if (!analysis.beats.length) throw new Error('No stable beat grid was detected in this track.')
      setRhythmAnalysis(analysis); setRhythmAnalysisTrackId(track.id)
      setMessage(t('animator.rhythmReady', { bpm: analysis.bpm.toFixed(1), beats: analysis.beats.length, downbeats: analysis.downbeats.length }))
    } catch (error) {
      setRhythmAnalysis(null); setRhythmAnalysisTrackId('')
      setRhythmError(error instanceof Error ? error.message : t('animator.rhythmFailed'))
    } finally {
      setRhythmBusy(false)
    }
  }
  const applySceneRhythm = () => {
    const track = selectedRhythmTrack
    const analysis = activeRhythmAnalysis
    if (!track || !analysis) { setRhythmError(t('animator.analyzeBeforeApply')); return }
    if (!selected) { setRhythmError(t('animator.selectRhythmTarget')); return }
    if (selected.locked) { setRhythmError(t('animator.unlockBeforeRhythm', { name: selected.name })); return }
    try {
      const map = buildSceneRhythmMap(analysis, track.startTime, scene.duration, rhythmCueSource)
      if (!map.cues.length) throw new Error('The detected beats do not overlap the current scene duration and audio start time.')
      const profile = selected.type === 'camera' && rhythmProfile === 'peek' ? 'camera-punch' : rhythmProfile
      updateLayer(selected.id, layer => applySceneRhythmToLayer(layer, map, {
        profile,
        sceneDuration: scene.duration,
        intensity: rhythmIntensity,
      }) as AnimatorLayer)
      setSelectedKeyframeId(null); setSelectedEventId(null); setProgress(map.cues[0].time / scene.duration); setRhythmError(null)
      setMessage(t('animator.appliedRhythm', { count: map.cues.length, source: rhythmCueSource, track: track.name, name: selected.name }))
    } catch (error) {
      setRhythmError(error instanceof Error ? error.message : t('animator.rhythmApplyFailed'))
    }
  }
  const importSceneRef = useRef(importScene)
  const addLayerRef = useRef(addLayer)
  const addCameraRef = useRef(addCamera)
  const persistSceneRef = useRef(persistScene)
  const recordToBlobRef = useRef(recordToBlob)
  const publishRecordingRef = useRef(publishRecording)
  const waitForModelViewersRef = useRef(waitForModelViewers)
  importSceneRef.current = importScene
  addLayerRef.current = addLayer
  addCameraRef.current = addCamera
  persistSceneRef.current = persistScene
  recordToBlobRef.current = recordToBlob
  publishRecordingRef.current = publishRecording
  waitForModelViewersRef.current = waitForModelViewers
  useEffect(() => listenForAgentSceneWorkflow(async request => {
    const normalize = normalizeSceneLookupName
    const assertScene = () => {
      const current = sceneRef.current
      if (request.sceneName && normalize(request.sceneName) !== normalize(current.name)) {
        throw new Error(t('agent.sceneMismatch', { open: current.name, requested: request.sceneName }))
      }
      return current
    }
    const exactLayer = (name: string) => {
      const matches = sceneRef.current.layers.filter(layer => normalize(layer.name) === normalize(name))
      if (matches.length !== 1) throw new Error(matches.length ? t('agent.layerAmbiguous', { name }) : t('agent.layerMissing', { name }))
      return matches[0]
    }
    const exactOutput = async (name: string, types: Array<'audio' | 'image' | 'video' | 'model3d'>) => {
      const library = await fetchOutputs(0, 0, { workspace })
      const matches = library.outputs.filter(output => types.includes(output.type as typeof types[number]) && normalize(output.name) === normalize(name))
      if (matches.length !== 1) throw new Error(matches.length ? t('agent.outputAmbiguous', { name }) : t('agent.outputMissing', { name }))
      return matches[0]
    }
    if (request.type === 'create_3d_scene') {
      if (!request.reset && normalize(sceneRef.current.name) === normalize(request.sceneName)) {
        return { message: t('agent.sceneAlreadyOpen', { name: sceneRef.current.name }), sceneId: sceneRef.current.name, layerIds: sceneRef.current.layers.map(layer => layer.id) }
      }
      const next = blankScene()
      next.name = request.sceneName || t('agent.rhythmicSceneDefault')
      next.duration = Math.max(1, Math.min(600, request.durationSeconds))
      next.width = Math.max(320, Math.min(7680, Math.round(request.width)))
      next.height = Math.max(240, Math.min(4320, Math.round(request.height)))
      next.fps = request.fps
      replaceScene(next); setSelectedId(null); setProgress(0)
      return { message: t('agent.sceneCreated', { name: next.name }), sceneId: next.name }
    }
    if (request.type === 'set_3d_scene_properties') {
      const current = assertScene()
      const next = {
        ...current,
        duration: request.durationSeconds === undefined ? current.duration : Math.max(1, Math.min(600, request.durationSeconds)),
        width: request.width === undefined ? current.width : Math.max(320, Math.min(7680, Math.round(request.width))),
        height: request.height === undefined ? current.height : Math.max(240, Math.min(4320, Math.round(request.height))),
        fps: request.fps ?? current.fps,
      }
      replaceScene(next)
      return { message: t('agent.sceneAdjusted', { name: next.name, duration: next.duration, width: next.width, height: next.height, fps: next.fps ?? 30 }), sceneId: next.name }
    }
    if (request.type === 'add_3d_scene_layer') {
      assertScene()
      const existing = sceneRef.current.layers.filter(layer => normalize(layer.name) === normalize(request.layerName))
      if (existing.length > 1) throw new Error(t('agent.layerAmbiguous', { name: request.layerName }))
      if (existing[0]) return { message: t('agent.layerExists', { name: request.layerName }), sceneId: sceneRef.current.name, layerIds: [existing[0].id] }
      if (request.layerType === 'camera') {
        addCameraRef.current()
        const added = sceneRef.current.layers.at(-1)
        if (!added) throw new Error(t('agent.cameraCreateFailed'))
        updateScene(current => ({ ...current, layers: current.layers.map(layer => layer.id === added.id ? { ...layer, name: request.layerName } : layer) }))
        return { message: t('agent.cameraAdded', { name: request.layerName }), sceneId: sceneRef.current.name, layerIds: [added.id] }
      }
      if (!request.outputName) throw new Error(t('agent.visualNeedsOutput'))
      const output = await exactOutput(request.outputName, [request.layerType === 'overlay' ? 'image' : request.layerType])
      addLayerRef.current(request.layerType, output.url, request.layerName, output.thumbnail_url ?? undefined)
      const added = sceneRef.current.layers.find(layer => normalize(layer.name) === normalize(request.layerName))
      return { message: t('agent.layerAddedFrom', { name: request.layerName, output: output.name }), sceneId: sceneRef.current.name, layerIds: added ? [added.id] : [] }
    }
    if (request.type === 'update_3d_scene_layer') {
      assertScene(); const layer = exactLayer(request.layerName)
      updateScene(current => ({ ...current, layers: current.layers.map(item => item.id === layer.id ? { ...item, visible: request.visible ?? item.visible, locked: request.locked ?? item.locked } : item) }))
      return { message: t('agent.layerUpdated', { name: layer.name }), sceneId: sceneRef.current.name, layerIds: [layer.id] }
    }
    if (request.type === 'remove_3d_scene_layer') {
      assertScene(); const layer = exactLayer(request.layerName)
      if (layer.locked) throw new Error(t('agent.unlockBeforeDelete', { name: layer.name }))
      updateScene(current => ({ ...current, layers: current.layers.filter(item => item.id !== layer.id) }))
      return { message: t('agent.layerRemoved', { name: layer.name }), sceneId: sceneRef.current.name, layerIds: [layer.id] }
    }
    if (request.type === 'attach_3d_scene_audio' || request.type === 'analyze_3d_scene_audio') {
      assertScene()
      const output = await exactOutput(request.audioOutputName, ['audio'])
      let track = (sceneRef.current.audioTracks ?? []).find(item => normalize(item.filename) === normalize(output.name))
      if (!track) {
        track = { id: uid(), filename: output.name, name: output.name.replace(/\.[^.]+$/, ''), kind: 'music', startTime: 0, volume: 1 }
        const attached = track
        updateScene(current => ({ ...current, audioTracks: [...(current.audioTracks ?? []), attached] }))
      }
      setRhythmTrackId(track.id)
      if (request.type === 'attach_3d_scene_audio') return { message: t('agent.audioAttached', { name: output.name }), sceneId: sceneRef.current.name, audioTrackId: track.id, outputNames: [output.name] }
      let analysis = agentRhythmAnalysesRef.current.get(track.id)
      if (!analysis) {
        analysis = await analyzeAudio({ audio_path: track.filename, transcribe: false, extract_vocals: false })
        if (!analysis.beats.length) throw new Error(t('agent.noBeatGrid'))
        agentRhythmAnalysesRef.current.set(track.id, analysis)
      }
      setRhythmAnalysis(analysis); setRhythmAnalysisTrackId(track.id)
      return { message: t('agent.rhythmReady', { bpm: analysis.bpm.toFixed(1), beats: analysis.beats.length }), sceneId: sceneRef.current.name, audioTrackId: track.id, analysisId: track.id, bpm: analysis.bpm, beatCount: analysis.beats.length, downbeatCount: analysis.downbeats.length, rhythmGrid: { duration: analysis.duration, bpm: analysis.bpm, beats: analysis.beats.slice(0, 200), downbeats: analysis.downbeats.slice(0, 200) } }
    }
    if (request.type === 'apply_3d_choreography') {
      const current = assertScene(); const layer = exactLayer(request.layerName)
      if (layer.locked) throw new Error(t('agent.unlockBeforeKeyframes', { name: layer.name }))
      const track = (current.audioTracks ?? []).find(item => normalize(item.filename) === normalize(request.audioOutputName) || normalize(item.name) === normalize(request.audioOutputName))
      if (!track) throw new Error(t('agent.audioNotAttached', { name: request.audioOutputName }))
      let analysis = agentRhythmAnalysesRef.current.get(track.id)
      if (!analysis && request.rhythmGrid) {
        analysis = { duration: request.rhythmGrid.duration, sample_rate: 0, bpm: request.rhythmGrid.bpm, beats: request.rhythmGrid.beats, downbeats: request.rhythmGrid.downbeats, sections: [], onset_envelope: [], lyrics: null, vocals_path: null }
        agentRhythmAnalysesRef.current.set(track.id, analysis)
      }
      if (!analysis) throw new Error(t('agent.analyzeBeforeChoreography'))
      const map = buildSceneRhythmMap(analysis, track.startTime, current.duration, request.cueSource)
      if (!map.cues.length) throw new Error(t('agent.beatsMissDuration'))
      const profile = layer.type === 'camera' && request.profile === 'peek' ? 'camera-punch' : request.profile
      updateScene(sceneValue => ({ ...sceneValue, layers: sceneValue.layers.map(item => item.id === layer.id ? applySceneRhythmToLayer(item, map, { profile, sceneDuration: sceneValue.duration, intensity: request.intensity }) as AnimatorLayer : item) }))
      return { message: t('agent.choreographyApplied', { count: map.cues.length, cues: request.cueSource, name: layer.name }), sceneId: current.name, layerIds: [layer.id], audioTrackId: track.id, analysisId: track.id }
    }
    if (request.type === 'save_3d_scene') {
      assertScene(); const saved = await persistSceneRef.current()
      if (!saved) throw new Error(t('agent.saveFailed'))
      return { message: t('agent.savedAs', { name: saved }), sceneId: sceneRef.current.name, outputNames: [saved] }
    }
    if (request.type === 'export_3d_scene') {
      const current = assertScene()
      if (!current.sfx?.length && !current.layers.some(layer => layer.visible && isVisualLayer(layer))) throw new Error(t('agent.needVisibleLayer'))
      await waitForModelViewersRef.current()
      const saved = await publishRecordingRef.current(await recordToBlobRef.current(), sceneRef.current)
      return { message: t('agent.publishedMp4', { name: saved.name }), sceneId: current.name, outputNames: [saved.name] }
    }
    if (request.type === 'open_3d_scene') throw new Error(t('agent.openViaLibrary'))
    throw new Error(t('agent.unknownOperation'))
  }), [workspace, updateScene, t])
  useEffect(() => listenForAgentSceneControl(async request => {
    const current = sceneRef.current
    if (request.type === 'save_3d_scene') {
      if (request.sceneName && normalizeSceneLookupName(request.sceneName) !== normalizeSceneLookupName(current.name)) {
        throw new Error(t('agent.sceneMismatchSave', { open: current.name, requested: request.sceneName }))
      }
      const savedName = await persistSceneRef.current()
      if (!savedName) throw new Error(t('agent.saveOpenFailed'))
      return t('agent.savedEditable', { name: current.name, saved: savedName })
    }
    if (request.type === 'export_3d_scene') {
      if (request.sceneName && normalizeSceneLookupName(request.sceneName) !== normalizeSceneLookupName(current.name)) {
        throw new Error(t('agent.sceneMismatchExport', { open: current.name, requested: request.sceneName }))
      }
      if (!current.sfx?.length && !current.layers.some(layer => layer.visible && isVisualLayer(layer))) {
        throw new Error(t('agent.addVisibleLayer'))
      }
      setPublishing(true); setMessage(null)
      try {
        await waitForModelViewersRef.current()
        const blob = await recordToBlobRef.current()
        const saved = await publishRecordingRef.current(blob, sceneRef.current)
        return t('agent.exportedToVideos', { name: current.name, saved: saved.name })
      } catch (error) {
        setMessage(error instanceof Error ? error.message : t('animator.export3dFailed'))
        throw error
      } finally {
        setPublishing(false)
      }
    }

    const source = {
      epoch: galleryWorkspaceEpoch(),
      workspace: galleryWorkspaceName(useStore.getState()),
      generation: generationRef.current,
    }
    const stillCurrent = () => source.epoch === galleryWorkspaceEpoch()
      && source.workspace === galleryWorkspaceName(useStore.getState())
      && source.generation === generationRef.current
    const loaded = await loadAgentLibraryScene(request.sceneName, source.workspace, stillCurrent)
    if (!loaded.ok) {
      if (loaded.reason === 'stale') throw new Error(t('agent.workspaceChangedOpen'))
      if (loaded.reason === 'missing') {
        const available = loaded.availableTitles.map(name => `“${name}”`).join(', ')
        throw new Error(available
          ? t('agent.sceneMissingAvailable', { name: request.sceneName, available })
          : t('agent.sceneMissing', { name: request.sceneName }))
      }
      if (loaded.reason === 'ambiguous') throw new Error(t('agent.sceneAmbiguous', { name: request.sceneName }))
      throw new Error(t('agent.sceneLoadFailed', { name: request.sceneName }))
    }
    const next = loaded.scene as AnimatorScene
    const layerMatches = request.layerName
      ? next.layers.filter(layer => normalizeSceneLookupName(layer.name) === normalizeSceneLookupName(request.layerName))
      : []
    if (layerMatches.length > 1) throw new Error(t('agent.layersAmbiguousWizard', { name: request.layerName }))
    if (request.layerName && !layerMatches.length) throw new Error(t('agent.layerMissingInScene', { scene: next.name, name: request.layerName }))
    if (!stillCurrent()) throw new Error(t('agent.workspaceChangedOpen'))
    if (!importSceneRef.current(JSON.stringify(next), t('animator.openedLabel', { label: loaded.label }))) {
      throw new Error(t('agent.sceneOpenFailed', { name: request.sceneName }))
    }
    const target = layerMatches[0] ?? next.layers[0]
    setSelectedId(target?.id ?? null)
    const result = target
      ? t('agent.openedWithLayer', { scene: next.name, layer: target.name })
      : t('agent.openedEmpty', { scene: next.name })
    setMessage(result)
    return result
  }), [workspace, t])
  useEffect(() => listenForAgentSceneRhythm(async request => {
    const normalize = normalizeSceneLookupName
    const current = sceneRef.current
    if (request.sceneName && normalize(request.sceneName) !== normalize(current.name)) {
      throw new Error(t('agent.sceneMismatchRhythm', { open: current.name, requested: request.sceneName }))
    }
    const layerMatches = request.layerName
      ? current.layers.filter(layer => normalize(layer.name) === normalize(request.layerName))
      : []
    if (layerMatches.length > 1) throw new Error(t('agent.layersAmbiguousManual', { name: request.layerName }))
    const eligibleLayers = current.layers.filter(layer => layer.visible)
    const target = layerMatches[0]
      ?? (!request.layerName && selectedId ? current.layers.find(layer => layer.id === selectedId) : undefined)
      ?? (!request.layerName && eligibleLayers.length === 1 ? eligibleLayers[0] : undefined)
    if (!target) throw new Error(request.layerName
      ? t('agent.layerMissingInScene', { scene: current.name, name: request.layerName })
      : t('agent.pickUnambiguousLayer'))
    if (target.locked) throw new Error(t('agent.unlockBeforeRhythm', { name: target.name }))

    const attachedMatches = request.audioOutputName
      ? (current.audioTracks ?? []).filter(track => normalize(track.name) === normalize(request.audioOutputName) || normalize(track.filename) === normalize(request.audioOutputName))
      : []
    const outputMatches = request.audioOutputName
      ? outputs.filter(output => output.type === 'audio' && normalize(output.name) === normalize(request.audioOutputName))
      : []
    if (attachedMatches.length > 1 || outputMatches.length > 1) throw new Error(t('agent.audioAmbiguous', { name: request.audioOutputName }))
    let track: NonNullable<AnimatorScene['audioTracks']>[number] | undefined = attachedMatches[0]
    if (!track && outputMatches[0]) {
      track = { id: uid(), filename: outputMatches[0].name, name: outputMatches[0].name.replace(/\.[^.]+$/, ''), kind: 'music' as const, startTime: 0, volume: 1 }
    }
    if (!track && !request.audioOutputName) {
      const tracks = current.audioTracks ?? []
      track = tracks.find(item => item.kind === 'music') ?? (tracks.length === 1 ? tracks[0] : undefined)
    }
    if (!track) throw new Error(request.audioOutputName
      ? t('agent.audioMissing', { name: request.audioOutputName })
      : t('agent.attachAudioFirst'))

    setRhythmBusy(true); setRhythmError(null)
    try {
      const analysis = await analyzeAudio({ audio_path: track.filename, transcribe: false, extract_vocals: false })
      if (!analysis.beats.length) throw new Error(t('agent.noBeatGrid'))
      const map = buildSceneRhythmMap(analysis, track.startTime, current.duration, request.cueSource)
      if (!map.cues.length) throw new Error(t('agent.beatsMissCurrentDuration'))
      const profile = target.type === 'camera' && request.profile === 'peek' ? 'camera-punch' : request.profile
      updateScene(sceneValue => ({
        ...sceneValue,
        audioTracks: (sceneValue.audioTracks ?? []).some(item => item.id === track!.id)
          ? sceneValue.audioTracks : [...(sceneValue.audioTracks ?? []), track!],
        layers: sceneValue.layers.map(layer => layer.id === target.id
          ? applySceneRhythmToLayer(layer, map, { profile, sceneDuration: sceneValue.duration, intensity: request.intensity }) as AnimatorLayer
          : layer),
      }))
      setSelectedId(target.id); setSelectedKeyframeId(null); setSelectedEventId(null)
      setRhythmTrackId(track.id); setRhythmAnalysis(analysis); setRhythmAnalysisTrackId(track.id)
      setRhythmCueSource(request.cueSource); setRhythmProfile(profile); setRhythmIntensity(request.intensity)
      setProgress(map.cues[0].time / current.duration)
      const result = t('agent.rhythmApplied', {
        track: track.name,
        bpm: analysis.bpm.toFixed(1),
        beats: analysis.beats.length,
        downbeats: analysis.downbeats.length,
        count: map.cues.length,
        cues: request.cueSource,
        profile,
        layer: target.name,
      })
      setMessage(result)
      return result
    } catch (error) {
      setRhythmError(error instanceof Error ? error.message : t('agent.rhythmWizardFailed'))
      throw error
    } finally {
      setRhythmBusy(false)
    }
  }), [outputs, selectedId, updateScene, t])
  const animateModelDialogue = async () => {
    if (playing || recording || publishing || cutoutDialogueBusy) return
    if (selected?.type !== 'model3d' || !selectedDialogueTrack) { setMessage(t('animator.attachSpeechFirst')); return }
    const snapshot = structuredClone(scene)
    setCutoutDialogueBusy(true)
    try {
      const { speakLegacyModel } = await import('../../features/scene3d/speech/prepareProduction')
      await speakLegacyModel(snapshot, selected.id, selectedDialogueTrack.id, workspace, cutoutDialogueStart, cutoutDialogueEnd, cutoutDialogueText)
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)) }
    finally { setCutoutDialogueBusy(false) }
  }
  const animateCutoutDialogue = () => {
    if (selected?.type === 'model3d') { void animateModelDialogue(); return }
    const text = cutoutDialogueText.trim()
    if (!text) { setMessage(t('animator.writeDialogueFirst')); return }
    const poseLayerId = selected?.faceBinding?.poseLayerId
      ?? (selected?.relationship?.type === 'parent' && isCutoutFaceLayer(selected) ? selected.relationship.targetLayerId : undefined)
      ?? (selected && selected.type !== 'camera' && selected.type !== 'effect' && !isCutoutFaceLayer(selected) ? selected.id : undefined)
    const mouthLayers = findCutoutMouthLayers(scene.layers, poseLayerId)
    const primary = mouthLayers.open ?? mouthLayers.wide ?? mouthLayers.small ?? mouthLayers.round
    if (!primary) { setMessage(t('animator.addMouthFirst')); return }
    if (Object.values(mouthLayers).some(layer => layer?.locked)) { setMessage(t('animator.unlockMouths')); return }
    const start = Math.max(0, Math.min(scene.duration, cutoutDialogueStart))
    const end = Math.max(start + 1 / fps, Math.min(scene.duration, cutoutDialogueEnd))
    const plan = planCutoutDialogue(text, start, end, fps)
    const frames = applyCutoutDialogue(mouthLayers, plan)
    const beatId = uid()
    const audioTrackId = selectedDialogueTrack?.id
    updateScene(current => ({
      ...current,
      layers: current.layers.map(layer => frames[layer.id] ? { ...layer, animation: { ...layer.animation, keyframes: frames[layer.id], duration: current.duration, curve: 'hold' } } : layer),
      dialogueBeats: [...(current.dialogueBeats ?? []).filter(beat => !beat.mouthLayerIds.some(id => Object.keys(frames).includes(id))), { id: beatId, text, start, end, mouthLayerIds: Object.keys(frames), ...(audioTrackId ? { audioTrackId } : {}), confidence: 'known-text' }],
    }))
    setSelectedId(primary.id); setSelectedKeyframeId(null); setProgress(start / scene.duration)
    setMessage(t('animator.animatedMouths', { beats: plan.visemes.length, states: Object.keys(frames).length }))
  }
  const animateCutoutDialogueFromAudio = async () => {
    if (selected?.type === 'model3d') { await animateModelDialogue(); return }
    const poseLayerId = selected?.faceBinding?.poseLayerId
      ?? (selected?.relationship?.type === 'parent' && isCutoutFaceLayer(selected) ? selected.relationship.targetLayerId : undefined)
      ?? (selected && selected.type !== 'camera' && selected.type !== 'effect' && !isCutoutFaceLayer(selected) ? selected.id : undefined)
    const mouthLayers = findCutoutMouthLayers(scene.layers, poseLayerId)
    const primary = mouthLayers.open ?? mouthLayers.wide ?? mouthLayers.small ?? mouthLayers.round
    const track = selectedDialogueTrack
    if (!primary) { setMessage(t('animator.addMouthShort')); return }
    if (!track) { setMessage(t('animator.attachSpeechFirst')); return }
    if (Object.values(mouthLayers).some(layer => layer?.locked)) { setMessage(t('animator.unlockMouths')); return }
    setCutoutDialogueBusy(true)
    try {
      const analysis = await analyzeAudio({ audio_path: track.filename, transcribe: true, extract_vocals: true, lyrics_hint: track.prompt })
      const segments = (analysis.lyrics ?? []).filter(segment => segment.end > segment.start && segment.start + track.startTime < scene.duration)
      if (!segments.length) throw new Error('No spoken regions were found in this track.')
      // Use actual word boundaries whenever Whisper provides them.  Older
      // analyses remain valid: they fall back to one plan per segment.
      const units = normalizeAlignedCutoutUnits(segments.flatMap(segment => segment.words?.length
        ? segment.words.map(word => ({ text: word.text, start: word.start, end: word.end }))
        : [{ text: segment.text, start: segment.start, end: segment.end }]), track.startTime, scene.duration)
      if (!units.length) throw new Error('No spoken regions were found in this track.')
      const plan = planAlignedCutoutDialogue(units, fps)
      const framesByLayer = applyCutoutDialogue(mouthLayers, plan)
      const beatIds = units.map(() => uid())
      updateScene(current => ({
        ...current,
        layers: current.layers.map(layer => framesByLayer[layer.id] ? { ...layer, animation: { ...layer.animation, keyframes: framesByLayer[layer.id], duration: current.duration, curve: 'hold' } } : layer),
        dialogueBeats: [...(current.dialogueBeats ?? []).filter(beat => !beat.mouthLayerIds.some(id => Object.keys(framesByLayer).includes(id))), ...units.map((unit, index) => ({ id: beatIds[index], ...unit, mouthLayerIds: Object.keys(framesByLayer), audioTrackId: track.id, confidence: 'aligned-audio' as const }))],
      }))
      setCutoutDialogueText(segments.map(segment => segment.text).join(' ')); setCutoutDialogueStart(plan.start); setCutoutDialogueEnd(plan.end)
      setSelectedId(primary.id); setProgress(plan.start / scene.duration)
      setMessage(t('animator.detectedSpeech', { count: units.length, name: track.name }))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('animator.speechAnalyzeFailed'))
    } finally {
      setCutoutDialogueBusy(false)
    }
  }
  const bindCutoutFace = () => {
    if (!selected || selected.type === 'camera' || selected.type === 'effect' || isCutoutFaceLayer(selected)) {
      setMessage(t('animator.selectPoseFirst'))
      return
    }
    const next = bindCutoutFaceToPose(scene.layers, selected.id) as AnimatorLayer[]
    const bound = next.filter(layer => layer.relationship?.type === 'parent' && layer.relationship.targetLayerId === selected.id && isCutoutFaceLayer(layer)).length
    if (!bound) { setMessage(t('animator.addOverlaysFirst')); return }
    updateScene(current => ({ ...current, layers: bindCutoutFaceToPose(current.layers, selected.id) as AnimatorLayer[] }))
    setMessage(t('animator.boundOverlays', { count: bound, name: selected.name }))
  }
  const updateDialogueBeat = (beatId: string, patch: Partial<SceneDialogueBeat>) => {
    updateScene(current => {
      const previous = current.dialogueBeats ?? []
      const beats = previous.map(beat => beat.id === beatId ? { ...beat, ...patch } : beat)
      const clearLayerIds = previous.flatMap(beat => beat.mouthLayerIds)
      return { ...current, dialogueBeats: beats, layers: rebuildCutoutDialogueLayers(current.layers, beats, current.fps ?? 30, current.duration, clearLayerIds) as AnimatorLayer[] }
    })
  }
  const assignDialogueBeatSpeaker = (beatId: string, poseLayerId: string) => {
    const mouths = findCutoutMouthLayers(scene.layers, poseLayerId)
    const mouthLayerIds = Object.values(mouths).flatMap(layer => layer ? [layer.id] : []).filter((id, index, ids) => ids.indexOf(id) === index)
    if (!mouthLayerIds.length) { setMessage(t('animator.noMouthKit')); return }
    updateDialogueBeat(beatId, { mouthLayerIds })
    setMessage(t('animator.dialogueAssigned', { name: scene.layers.find(layer => layer.id === poseLayerId)?.name ?? poseLayerId }))
  }
  const removeDialogueBeat = (beatId: string) => {
    updateScene(current => {
      const previous = current.dialogueBeats ?? []
      const beats = previous.filter(beat => beat.id !== beatId)
      const clearLayerIds = previous.flatMap(beat => beat.mouthLayerIds)
      return { ...current, dialogueBeats: beats, layers: rebuildCutoutDialogueLayers(current.layers, beats, current.fps ?? 30, current.duration, clearLayerIds) as AnimatorLayer[] }
    })
  }
  const proposeCopilotEdit = async () => {
    if (!selected || !copilotIntent.trim()) return
    if (selected.locked) { setCopilotError(t('animator.unlockBeforeCopilot')); return }
    setCopilotBusy(true); setCopilotError(null); setCopilotProposal(null)
    try {
      const text = await generateLlmText({
        prompt: `USER INTENT:\n${copilotIntent.trim()}`,
        system_prompt: buildSceneCopilotSystemPrompt(sceneRef.current, selected, clipsByLayer[selected.id] ?? []),
        max_new_tokens: 1200,
        temperature: .1,
        top_p: .8,
        json_schema: SCENE_COPILOT_JSON_SCHEMA,
      })
      setCopilotProposal(parseSceneCopilotProposal(text, sceneRef.current, selected.id, 'layer', clipsByLayer[selected.id] ?? [])); setCopilotProposalRevision(historyRevisionRef.current)
    } catch (error) {
      setCopilotError(error instanceof Error ? error.message : t('animator.copilotFailed'))
    } finally {
      setCopilotBusy(false)
    }
  }
  const applyCopilotEdit = () => {
    if (!copilotProposal) return
    if (copilotProposalRevision !== historyRevisionRef.current) { setCopilotProposal(null); setCopilotProposalRevision(null); setCopilotError(t('animator.sceneChanged')); return }
    const proposal = copilotProposal
    const selectedLayerId = selected?.id
    updateScene(current => ({
      ...(applySceneCopilotProposal(current, proposal) as AnimatorScene),
      copilotAudit: [...(current.copilotAudit ?? []), {
        id: uid(),
        createdAt: new Date().toISOString(),
        scope: 'layer' as const,
        selectedLayerId,
        intent: copilotIntent.trim(),
        summary: proposal.summary,
        operations: proposal.operations.map(operation => ({ ...operation })),
        validation: 'applied' as const,
        model: 'configured-llm',
      }].slice(-100),
    }))
    setMessage(t('animator.copilotApplied', { summary: copilotProposal.summary }))
    setCopilotProposal(null); setCopilotProposalRevision(null)
  }
  const proposeSceneCopilotEdit = async () => {
    if (!sceneCopilotIntent.trim()) return
    setSceneCopilotBusy(true); setSceneCopilotError(null); setSceneCopilotProposal(null)
    try {
      const text = await generateLlmText({
        prompt: `USER INTENT:\n${sceneCopilotIntent.trim()}`,
        system_prompt: buildSceneScopeCopilotSystemPrompt(sceneRef.current),
        max_new_tokens: 900,
        temperature: .1,
        top_p: .8,
        json_schema: SCENE_COPILOT_JSON_SCHEMA,
      })
      setSceneCopilotProposal(parseSceneCopilotProposal(text, sceneRef.current, undefined, 'scene')); setSceneCopilotProposalRevision(historyRevisionRef.current)
    } catch (error) {
      setSceneCopilotError(error instanceof Error ? error.message : t('animator.sceneCopilotFailed'))
    } finally {
      setSceneCopilotBusy(false)
    }
  }
  const applySceneCopilotEdit = () => {
    if (!sceneCopilotProposal) return
    if (sceneCopilotProposalRevision !== historyRevisionRef.current) { setSceneCopilotProposal(null); setSceneCopilotProposalRevision(null); setSceneCopilotError(t('animator.sceneChanged')); return }
    const proposal = sceneCopilotProposal
    updateScene(current => ({
      ...(applySceneCopilotProposal(current, proposal) as AnimatorScene),
      copilotAudit: [...(current.copilotAudit ?? []), {
        id: uid(), createdAt: new Date().toISOString(), scope: 'scene' as const,
        intent: sceneCopilotIntent.trim(), summary: proposal.summary,
        operations: proposal.operations.map(operation => ({ ...operation })), validation: 'applied' as const, model: 'configured-llm',
      }].slice(-100),
    }))
    setMessage(t('animator.sceneCopilotApplied', { summary: proposal.summary }))
    setSceneCopilotProposal(null); setSceneCopilotProposalRevision(null)
  }
  const dictateCopilotIntent = () => {
    const root = window as unknown as { SpeechRecognition?: SpeechRecognizerConstructor; webkitSpeechRecognition?: SpeechRecognizerConstructor }
    const Recognition = root.SpeechRecognition ?? root.webkitSpeechRecognition
    if (!Recognition) { setCopilotError(t('animator.voiceUnavailable')); return }
    const recognition = new Recognition()
    recognition.lang = navigator.language || 'en-US'; recognition.continuous = false; recognition.interimResults = false
    recognition.onresult = event => {
      const transcript = Array.from(event.results).flatMap(result => Array.from(result)).map(result => result.transcript).join(' ').trim()
      if (transcript) setCopilotIntent(current => current ? `${current} ${transcript}` : transcript)
    }
    recognition.onerror = () => setCopilotError(t('animator.voiceError'))
    recognition.onend = () => setCopilotListening(false)
    setCopilotError(null); setCopilotListening(true); recognition.start()
  }
  const orbitPivot = (() => {
    if (!selected || !isVisualLayer(selected)) return null
    const orbit = selected?.animation.orbit
    const target = orbit && scene.layers.find(layer => layer.id === orbit.targetLayerId)
    if (!orbit || !target || !isVisualLayer(target)) return null
    const targetState = layerState(target, progress)
    return applyCameraTransform({ ...targetState, x: targetState.x + (orbit.centerOffsetX ?? 0), y: targetState.y + (orbit.centerOffsetY ?? 0) }, selected, progress)
  })()
  const renderLayer = (layer: AnimatorLayer) => {
    if (layer.type === 'camera') return null
    const effects = normalizedEffects(layer.effects)
    const states = renderedLayerStates(layer)
    const selection = selectedId === layer.id
    const effectStyle: CSSProperties = { filter: effectFilter(effects, previewShortSide / 100) }
    const previewHeight = previewWidth * scene.height / Math.max(1, scene.width)
    if (!layer.visible) return null
    const edgeMove = (event: ReactPointerEvent<HTMLElement>) => { if (layer.type !== 'model3d') return startGesture(event, layer, 'move'); const box = event.currentTarget.getBoundingClientRect(); const edge = (event.clientX - box.left) / box.width < .18 || (event.clientX - box.left) / box.width > .82 || (event.clientY - box.top) / box.height < .18 || (event.clientY - box.top) / box.height > .82; startGesture(event, layer, edge ? 'move' : 'orbit') }
    return states.map((state, index) => {
      const common: CSSProperties = { pointerEvents: layer.type === 'cel' ? 'none' : undefined, left: `${state.x}%`, top: `${state.y}%`, width: `${(layer.type === 'model3d' ? 52 : 100) * state.scale}%`, height: `${(layer.type === 'model3d' ? 75 : 100) * state.scale}%`, opacity: state.opacity, zIndex: state.z, transform: `translate(-50%, -50%) rotate(${state.rotation}deg)${stripFlipCss(state)}`, mixBlendMode: effects.blendMode }
      const layerShortSide = Math.min(previewWidth * (layer.type === 'model3d' ? .52 : 1) * state.scale, previewHeight * (layer.type === 'model3d' ? .75 : 1) * state.scale)
      const maskStyle: CSSProperties = { overflow: clipsToLayer(layer, effects.mask) ? 'hidden' : 'visible', borderRadius: effects.mask === 'ellipse' ? '50%' : effects.mask === 'rounded' ? `${layerShortSide * effects.maskRadius / 100}px` : undefined }
      const isPrimary = index === 0
      if (layer.missingAsset) return isPrimary ? <button key={`${layer.id}-missing`} onClick={() => setSelectedId(layer.id)} className={`absolute flex items-center justify-center border border-dashed border-red-400/70 bg-red-500/10 text-[10px] text-red-300 ${selection ? 'ring-2 ring-accent-blue ring-inset' : ''}`} style={common}>{t('animator.missingAsset')}</button> : null
      const atmosphere = layer.type === 'effect' ? normalizedAtmosphere(layer.atmosphere) : null
      const media = layer.type === 'cel'
        ? <CelPreview scene={scene} layer={layer} seconds={progress * scene.duration} width={previewWidth} scale={state.scale} />
        : atmosphere
        ? <AtmospherePreview atmosphere={atmosphere} seconds={progress * scene.duration} width={previewWidth} height={previewHeight} layerId={layer.id} />
        : layer.type === 'model3d'
        ? <model-viewer data-layer-id={layer.id} src={layer.source} orientation={`0deg ${state.modelYaw ?? 0}deg 0deg`} camera-orbit={`${layer.transform.rotationY ?? 0}deg ${layer.transform.rotationX ?? 75}deg auto`} interaction-prompt="none" animation-name={layer.animation.clip || undefined} animation-crossfade-duration="0" onLoad={() => syncSceneMedia(progressRef.current * sceneRef.current.duration)} shadow-intensity="1" exposure="1" loading="eager" className="scene-animator-model pointer-events-none h-full w-full" />
        : layer.type === 'video'
          ? <video data-layer-id={layer.id} ref={isPrimary ? element => { videoRefs.current[layer.id] = element } : undefined} src={layer.source} muted playsInline preload="auto" onLoadedMetadata={() => syncSceneMedia(progressRef.current * sceneRef.current.duration)} className={`h-full w-full ${layer.fill ? 'object-cover' : 'object-contain'}`} />
          : <ImageLayerPreview layer={layer} seconds={progress * scene.duration} />
      return <div key={`${layer.id}-${index}`} style={common} onPointerDown={layer.type === 'effect' ? undefined : edgeMove} onPointerMove={layer.type === 'effect' ? undefined : moveGesture} onPointerUp={layer.type === 'effect' ? undefined : endGesture} onPointerCancel={layer.type === 'effect' ? undefined : endGesture} className={`absolute touch-none ${layer.type === 'effect' ? 'pointer-events-none' : 'cursor-grab active:cursor-grabbing'} ${selection && isPrimary ? 'ring-2 ring-accent-blue ring-inset' : ''}`}><div className="h-full w-full" style={maskStyle}><div className="h-full w-full" style={effectStyle}>{media}</div></div>{selection && isPrimary && layer.type !== 'effect' && <button aria-label={t('animator.resizeLayer')} onPointerDown={event => startGesture(event, layer, 'resize')} onPointerMove={moveGesture} onPointerUp={endGesture} className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-white bg-accent-blue shadow" />}</div>
    }).concat(seamCoverStates(layer).map((state, index) => {
      const kind = normalizedStrip(layer.strip).seamOccluder.kind
      const coverScale = normalizedStrip(layer.strip).seamOccluder.scale
      const cover: CSSProperties = { left: `${state.x}%`, top: `${state.y}%`, width: `${8 * coverScale}%`, height: `${92 * coverScale}%`, opacity: state.opacity, zIndex: 18, transform: `translate(-50%, -50%) rotate(${state.rotation}deg)`, pointerEvents: 'none' }
      return <div key={`${layer.id}-seam-${index}`} className="absolute" style={cover}><img src={seamOccluderDataUri(kind)} alt="" draggable={false} className="h-full w-full object-contain object-bottom select-none" /></div>
    }))
  }
  const activeCamera = activeCameraLayer()
  const selectedEffects = selected && isVisualLayer(selected) ? normalizedEffects(selected.effects) : null
  const selectedStrip = selected && isVisualLayer(selected) ? normalizedStrip(selected.strip) : null
  const selectedAtmosphere = selected?.type === 'effect' ? normalizedAtmosphere(selected.atmosphere) : null
  const selectedClipDuration = selected ? clipDurationsByLayer[selected.id] ?? 0 : 0
  const relationshipTargets = selected ? scene.layers.filter(layer => layer.id !== selected.id && isVisualLayer(layer) && !dependencyWouldCycle(selected.id, layer.id)) : []
  const canUndo = historyRevision >= 0 && pastScenesRef.current.length > 0
  const canRedo = historyRevision >= 0 && futureScenesRef.current.length > 0
  const verticalSafeWidth = Math.min(100, (9 / 16) / (scene.width / Math.max(1, scene.height)) * 100)

  // Playback, recording or publishing: controls that change the scene wait.
  const busy = playing || recording || publishing
  const celAudio = audioPreview(scene, progress * scene.duration, playing)
  return <div className="flex min-h-[620px] flex-col overflow-clip rounded-xl border border-border bg-bg-tertiary xl:flex-row">
    <section className="flex min-w-0 flex-1 flex-col p-3 md:p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-1.5 text-xs font-medium"><Film size={15} className="text-accent-blue" /><input value={scene.name} onChange={event => updateScene(current => ({ ...current, name: event.target.value }))} aria-label={t('animator.sceneNameAria')} className="w-44 rounded border border-transparent bg-transparent px-1 py-0.5 text-xs font-medium hover:border-border focus:border-accent-blue focus:outline-none" /><span className="text-[10px] font-normal text-text-muted">{scene.width}×{scene.height}</span></div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => setLibraryOpen(true)} disabled={busy} title={controlReason(busy, 'disabled.actionInProgress')} className="rounded border border-border bg-bg-primary px-2.5 py-1.5 text-[10px] flex items-center gap-1 disabled:opacity-50"><FolderOpen size={12} /> {t('animator.openScene')}</button><button type="button" onClick={() => void persistScene()} disabled={saving || emptyScene || busy} title={firstControlReason([[saving, 'disabled.waitForSave'], [emptyScene, 'disabled.emptyScene'], [busy, 'disabled.actionInProgress']])} className="rounded border border-accent-blue/40 bg-accent-blue/10 px-2.5 py-1.5 text-[10px] text-accent-blue flex items-center gap-1 disabled:opacity-50">{saving ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}{saving ? t('animator.saving') : t('animator.saveScene')}</button><button onClick={play} disabled={emptyScene || busy} title={firstControlReason([[emptyScene, 'disabled.emptyScene'], [busy, 'disabled.actionInProgress']])} className="min-h-12 min-w-36 rounded-lg bg-cyan-300 px-5 py-3 text-sm font-bold text-slate-950 shadow-lg flex items-center justify-center gap-2 hover:bg-cyan-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-200 disabled:opacity-50"><Play size={22} fill="currentColor" /> {t('animator.preview')}</button><button onClick={record} disabled={recording || playing || publishing} title={firstControlReason([[recording, 'disabled.stopRecording'], [playing, 'disabled.stopPlayback'], [publishing, 'disabled.publishing']])} className="rounded bg-cta px-2.5 py-1.5 text-[10px] text-white flex items-center gap-1 disabled:opacity-50">{recording || publishing ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}{recording ? t('animator.recording') : publishing ? t('animator.savingMp4') : t('animator.exportMp4')}</button></div></div>
      <RenderQualityPicker width={scene.width} height={scene.height} fps={scene.fps || 30} duration={scene.duration} disabled={busy} title={controlReason(busy, 'disabled.actionInProgress')} capabilitiesUrl="/api/v1/scenes/video2d/export/capabilities" onChange={choice => { renderChoiceRef.current = choice }} />
      <ExportReviewPanel review={receiptReview} duration={scene.duration} onSeek={time => seekAnimatorReview(time, scene.duration, recording, animationRef.current, setPlaying, syncSceneMedia, setProgress)} />
      <div className="mb-2 flex items-center justify-end gap-1.5"><button type="button" onClick={undoScene} disabled={!canUndo} title={t('animator.undoTitle')} aria-label={t('animator.undoTitle')} className="rounded border border-border bg-bg-primary p-1.5 disabled:opacity-30"><Undo2 size={12} /></button><button type="button" onClick={redoScene} disabled={!canRedo} title={t('animator.redoTitle')} aria-label={t('animator.redoTitle')} className="rounded border border-border bg-bg-primary p-1.5 disabled:opacity-30"><Redo2 size={12} /></button><span className="ml-1 text-[8px] text-text-muted">{lastAutosaveAt ? t('animator.autosaved', { time: new Date(lastAutosaveAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }) : t('animator.autosaveWaiting')}</span></div>
      <div className="mb-3 flex flex-wrap items-center gap-1">{RESOLUTIONS.map(([label, width, height]) => <button key={label} disabled={playing || recording} title={firstControlReason([[playing, 'disabled.stopPlayback'], [recording, 'disabled.stopRecording']])} onClick={() => updateScene(current => ({ ...current, width, height }))} className={`rounded border px-1.5 py-1 text-[9px] disabled:opacity-40 ${scene.width === width && scene.height === height ? 'border-accent-blue bg-accent-blue/15 text-accent-blue' : 'border-border bg-bg-primary text-text-muted'}`}>{t(`resolutions.${label === 'HD landscape' ? 'hdLandscape' : label === 'Full HD landscape' ? 'fullHdLandscape' : label === '4K landscape' ? 'fourKLandscape' : label === 'Square' ? 'square' : label === 'HD portrait' ? 'hdPortrait' : label === 'Full HD portrait' ? 'fullHdPortrait' : 'fourKPortrait'}`)}</button>)}<span className="ml-auto flex items-center gap-1 pl-2 text-[8px] text-text-muted">{t('animator.frameRate')}{([24, 30, 60] as SceneFrameRate[]).map(rate => <button key={rate} type="button" disabled={playing || recording} title={firstControlReason([[playing, 'disabled.stopPlayback'], [recording, 'disabled.stopRecording']])} onClick={() => updateScene(current => ({ ...current, fps: rate }))} className={`rounded border px-1.5 py-1 text-[9px] disabled:opacity-40 ${fps === rate ? 'border-purple-300 bg-purple-400/10 text-purple-200' : 'border-border bg-bg-primary text-text-muted'}`}>{t('animator.fps', { rate })}</button>)}</span></div>
      <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded border border-border bg-bg-secondary p-1.5">
        <button type="button" onClick={() => updateScene(current => ({ ...current, composition: { ...composition, showGrid: !composition.showGrid } }))} className={`flex items-center gap-1 rounded border px-1.5 py-1 text-[9px] ${composition.showGrid ? 'border-accent-blue bg-accent-blue/10 text-accent-blue' : 'border-border text-text-muted'}`}><Grid3X3 size={10} /> {t('animator.grid')}</button>
        <button type="button" onClick={() => updateScene(current => ({ ...current, composition: { ...composition, snap: !composition.snap } }))} className={`flex items-center gap-1 rounded border px-1.5 py-1 text-[9px] ${composition.snap ? 'border-purple-300 bg-purple-400/10 text-purple-200' : 'border-border text-text-muted'}`}><Magnet size={10} /> {t('animator.snap')}</button>
        <label className="flex items-center gap-1 text-[8px] text-text-muted">{t('animator.gridPercent')}<input aria-label={t('animator.gridPercent')} type="number" min={1} max={50} step={1} value={composition.gridSize} onChange={event => { const value = Number(event.target.value); if (Number.isFinite(value)) updateScene(current => ({ ...current, composition: { ...composition, gridSize: Math.max(1, Math.min(50, value)) } })) }} className="w-12 rounded border border-border bg-bg-primary px-1 py-1 text-[9px]" /></label>
        <label className="ml-auto flex items-center gap-1 text-[8px] text-text-muted">{t('animator.safeArea')}<select aria-label={t('animator.safeArea')} value={composition.safeArea} onChange={event => updateScene(current => ({ ...current, composition: { ...composition, safeArea: event.target.value as NonNullable<Scene['composition']>['safeArea'] } }))} className="rounded border border-border bg-bg-primary px-1 py-1 text-[9px]"><option value="none">{t('animator.safeOff')}</option><option value="action">{t('animator.safeAction')}</option><option value="title">{t('animator.safeTitle')}</option><option value="vertical">{t('animator.safeVertical')}</option><option value="all">{t('animator.safeAll')}</option></select></label>
        {selected && isVisualLayer(selected) && <><button type="button" disabled={selected.locked} onClick={() => translateLayer(selected.id, 50, selected.transform.y, false)} title={t('animator.centerH')} aria-label={t('animator.centerH')} className="rounded border border-border p-1 text-text-muted disabled:opacity-30"><AlignHorizontalJustifyCenter size={11} /></button><button type="button" disabled={selected.locked} onClick={() => translateLayer(selected.id, selected.transform.x, 50, false)} title={t('animator.centerV')} aria-label={t('animator.centerV')} className="rounded border border-border p-1 text-text-muted disabled:opacity-30"><AlignVerticalJustifyCenter size={11} /></button></>}
      </div>
      {selected && isVisualLayer(selected) && selected.type !== 'model3d' && selected.type !== 'effect' && selected.type !== 'cel' && <button onClick={() => updateLayer(selected.id, layer => ({ ...layer, fill: !layer.fill, transform: { ...layer.transform, x: 50, y: 50, scale: 1 }, animation: mapSceneAnimationPoints(layer, point => ({ ...point, x: 50, y: 50, scale: 1 })) }))} className={`mb-3 rounded border px-2 py-1 text-[10px] ${selected.fill ? 'border-accent-blue bg-accent-blue/15 text-accent-blue' : 'border-border bg-bg-primary text-text-secondary'}`}>{selected.fill ? t('animator.fillEnabled') : t('animator.fillScreen')}</button>}
      {selected && isVisualLayer(selected) && selected.type !== 'model3d' && selected.type !== 'effect' && <button onClick={() => { sendToBack(selected.id); applyParallaxPreset(selected.id, 'background') }} className="mb-3 ml-1 rounded border border-border bg-bg-primary px-2 py-1 text-[10px] text-text-secondary">{t('animator.useAsBackground')}</button>}
      <div className="flex w-full justify-center">
      <div ref={canvasRef} className="relative isolate w-full overflow-hidden rounded-lg border border-border bg-[#0b1020]" style={{ aspectRatio: `${scene.width} / ${scene.height}`, maxWidth: `${68 * scene.width / scene.height}vh` }}>
        {[...scene.layers].sort((a, b) => a.z - b.z).map(renderLayer)}
        {composition.showGrid && <div className="pointer-events-none absolute inset-0 z-[990] opacity-35" style={{ backgroundImage: 'linear-gradient(to right, rgba(125,211,252,.55) 1px, transparent 1px), linear-gradient(to bottom, rgba(125,211,252,.55) 1px, transparent 1px)', backgroundSize: `${composition.gridSize}% ${composition.gridSize}%` }} />}
        {(composition.safeArea === 'action' || composition.safeArea === 'all') && <div className="pointer-events-none absolute inset-[5%] z-[991] border border-dashed border-emerald-300/80"><span className="absolute left-1 top-1 rounded bg-black/55 px-1 text-[7px] text-emerald-200">{t('animator.actionSafeBadge')}</span></div>}
        {(composition.safeArea === 'title' || composition.safeArea === 'all') && <div className="pointer-events-none absolute inset-[10%] z-[992] border border-dashed border-amber-300/80"><span className="absolute right-1 top-1 rounded bg-black/55 px-1 text-[7px] text-amber-200">{t('animator.titleSafeBadge')}</span></div>}
        {(composition.safeArea === 'vertical' || composition.safeArea === 'all') && <div className="pointer-events-none absolute inset-y-0 left-1/2 z-[993] -translate-x-1/2 border-x border-dashed border-fuchsia-300/90 bg-fuchsia-400/[.03]" style={{ width: `${verticalSafeWidth}%` }}><span className="absolute left-1 top-1 rounded bg-black/55 px-1 text-[7px] text-fuchsia-200">{t('animator.verticalBadge')}</span></div>}
        {retroLive && <canvas ref={retroCanvasRef} data-testid="scene-retro-look" className="pointer-events-none absolute inset-0 z-[896] h-full w-full" aria-hidden="true" />}
        {!retroLive && <SceneFxOverlay gain={celAudio.fx} cues={scene.sfx} seconds={progress * scene.duration} width={scene.width} height={scene.height} duration={scene.duration} playing={playing} layerPoint={previewLayerPoint(scene, evaluator, canvasRef, progress)} />}
        {!retroLive && <KineticTextOverlay cues={scene.texts} lyrics={scene.lyrics} seconds={progress * scene.duration} width={scene.width} height={scene.height} envelope={beatEnvelope(scene.rhythm, progress * scene.duration)} />}
        {activeCamera && <div className="pointer-events-none absolute left-2 top-2 z-[997] flex items-center gap-1 rounded bg-black/55 px-1.5 py-1 text-[8px] text-cyan-200"><Camera size={10} /> {activeCamera.name}</div>}
        {orbitPivot && <div className="pointer-events-none absolute z-[998] h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border border-cyan-300 bg-cyan-400/20 shadow-[0_0_8px_rgba(103,232,249,.9)]" style={{ left: `${orbitPivot.x}%`, top: `${orbitPivot.y}%` }}><span className="absolute left-1/2 top-[-5px] h-6 w-px -translate-x-1/2 bg-cyan-300/80" /><span className="absolute left-[-5px] top-1/2 h-px w-6 -translate-y-1/2 bg-cyan-300/80" /></div>}
        {flash && <div className="pointer-events-none absolute z-[999]" style={{ left: `${flash.x}%`, top: `${flash.y}%` }}><span className="absolute -left-6 -top-6 h-12 w-12 rounded-full border-2 border-white/90 animate-ping" /><span className="absolute -left-1.5 -top-1.5 h-3 w-3 rounded-full bg-white shadow-[0_0_20px_8px_rgba(96,165,250,.9)]" /></div>}
        <div className="absolute inset-x-0 bottom-0 z-[1000] h-1 bg-black/40"><div className="h-full bg-accent-blue" style={{ width: `${progress * 100}%` }} /></div>
      </div>
      </div>
      <p className="mt-2 text-[9px] text-text-muted">{t('animator.canvasHelp')}</p>
      <CelAudio {...celAudio} scene={scene} seconds={progress * scene.duration} workspace={workspace || 'default'} />
      <CelStudio scene={scene} selected={selected} seconds={progress * scene.duration} busy={busy} makeId={uid} workspace={workspace || 'default'}
        playing={playing} onPlay={playFrom}
        onUpdate={updateScene} onSelect={id => { setSelectedId(id); setSelectedKeyframeId(null); setSelectedEventId(null) }}
        onSeek={time => seekAnimatorReview(time, scene.duration, recording, animationRef.current, setPlaying, syncSceneMedia, setProgress)} />
      <SceneFxControls cues={scene.sfx} duration={scene.duration} disabled={busy} title={controlReason(busy, 'disabled.actionInProgress')} onChange={sfx => updateScene(current => ({ ...current, sfx }))} onShowcase={collection => updateScene(current => withFxShowcase(current, collection))} />
      <KineticTextControls cues={scene.texts} lyrics={scene.lyrics} duration={scene.duration} width={scene.width} height={scene.height} disabled={busy} title={controlReason(busy, 'disabled.actionInProgress')} onChange={texts => updateScene(current => ({ ...current, texts }))} onLyricsChange={lyrics => updateScene(current => ({ ...current, lyrics }))} />
      <SceneFinishControls finish={scene.finish} playing={playing} recording={recording} publishing={publishing} onChange={finish => updateScene(current => ({ ...current, finish }))} />
      <SceneFinalPreview scene={scene} seconds={progress * scene.duration} />
      <SceneMotionControls layer={selected} playing={playing} recording={recording} publishing={publishing} onPath={path => { if (selected) updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, path } })) }} onSequence={sequence => { if (selected) updateLayer(selected.id, layer => ({ ...layer, sequence, missingAsset: layerMediaMissing(layer, sequence) })) }} />
      <SceneTimeline
        layers={scene.layers}
        duration={scene.duration}
        fps={fps}
        currentTime={progress * scene.duration}
        selectedLayerId={selectedId}
        selectedKeyframeId={selectedKeyframeId}
        selectedEventId={selectedEventId}
        onScrub={time => { if (recording) return; if (animationRef.current) cancelAnimationFrame(animationRef.current); setPlaying(false); syncSceneMedia(time); setProgress(Math.max(0, Math.min(1, time / Math.max(.1, scene.duration)))) }}
        onSelectLayer={id => { setSelectedId(id); setSelectedKeyframeId(null); setSelectedEventId(null) }}
        onSelectKeyframe={(layerId, keyframeId, time) => { if (recording) return; setSelectedId(layerId); setSelectedKeyframeId(keyframeId); setSelectedEventId(null); syncSceneMedia(time); setProgress(Math.max(0, Math.min(1, time / Math.max(.1, scene.duration)))) }}
        onSelectEvent={(layerId, eventId, time) => { if (recording) return; setSelectedId(layerId); setSelectedKeyframeId(null); setSelectedEventId(eventId); syncSceneMedia(time); setProgress(Math.max(0, Math.min(1, time / Math.max(.1, scene.duration)))) }}
        onAddKeyframe={addKeyframeAtPlayhead}
        onAddEvent={addEventAtPlayhead}
        onDeleteKeyframe={deleteTimelineKeyframe}
        onDeleteEvent={deleteTimelineEvent}
        onCopyKeyframes={copyTimelineKeyframes}
        onPasteKeyframes={() => void pasteTimelineKeyframes()}
        onUpdateKeyframe={updateTimelineKeyframe}
        onUpdateEvent={updateTimelineEvent}
        onUpdateTiming={patch => selected && updateLayerTiming(selected.id, patch)}
      />
    </section>
    <aside className="w-full shrink-0 border-t border-border bg-bg-secondary p-3 overflow-y-auto space-y-3 xl:w-[300px] xl:border-l xl:border-t-0">
      <SceneAnimatorNarrativeSetup
        busy={busy}
        templateId={narrativeTemplateId}
        template={narrativeTemplate}
        visuals={narrativeVisuals}
        media={generatedMedia}
        hero={narrativeHero}
        plate={narrativePlate}
        plateLoopReady={narrativePlateLoopReady}
        prop={narrativeProp}
        foreground={narrativeForeground}
        mood={narrativeMood}
        intensity={narrativeIntensity}
        direction={narrativeDirection}
        camera={narrativeCamera}
        palette={narrativePalette}
        voiceSpace={narrativeVoiceSpace}
        suitability={narrativeSuitability}
        onTemplateId={setNarrativeTemplateId}
        onHero={setNarrativeHero}
        onPlate={name => { setNarrativePlate(name); setNarrativePlateLoopReady(false) }}
        onProp={setNarrativeProp}
        onForeground={setNarrativeForeground}
        onPlateLoopReady={setNarrativePlateLoopReady}
        onMood={setNarrativeMood}
        onIntensity={setNarrativeIntensity}
        onDirection={setNarrativeDirection}
        onCamera={setNarrativeCamera}
        onPalette={setNarrativePalette}
        onVoiceSpace={setNarrativeVoiceSpace}
        onMount={mountNarrativeTemplate}
      />
      <div className="space-y-1.5 rounded border border-cyan-400/30 bg-cyan-400/[.04] p-2">
        <div className="flex items-center justify-between"><span className="text-[10px] font-medium text-cyan-100">{t('animator.instructScene')}</span><span className="text-[8px] text-cyan-200/80">{t('animator.instructSceneMeta')}</span></div>
        <p className="text-[8px] leading-relaxed text-text-muted">{t('animator.instructSceneHelp')}</p>
        <textarea aria-label={t('animator.instructScenePlaceholder')} value={sceneCopilotIntent} disabled={sceneCopilotBusy} title={controlReason(sceneCopilotBusy, 'disabled.actionInProgress')} onChange={event => setSceneCopilotIntent(event.target.value)} placeholder={t('animator.instructScenePlaceholder')} rows={2} className="w-full resize-y rounded border border-border bg-bg-primary px-2 py-1 text-[10px] disabled:opacity-50" />
        <button type="button" disabled={!sceneCopilotIntent.trim() || sceneCopilotBusy} title={firstControlReason([[!sceneCopilotIntent.trim(), 'disabled.writeInstruction'], [sceneCopilotBusy, 'disabled.actionInProgress']])} onClick={() => void proposeSceneCopilotEdit()} className="w-full rounded border border-cyan-300/50 bg-cyan-400/10 px-2 py-1 text-[10px] text-cyan-100 disabled:opacity-40">{sceneCopilotBusy ? t('animator.planningScene') : t('animator.proposeScene')}</button>
        {sceneCopilotError && <p className="text-[8px] text-red-300">{sceneCopilotError}</p>}
        {sceneCopilotProposal && <div className="space-y-1 rounded border border-cyan-300/25 bg-black/15 p-1.5"><p className="text-[9px] text-cyan-100">{sceneCopilotProposal.summary}</p><ul className="space-y-0.5 text-[8px] text-text-secondary">{describeSceneCopilotProposal(scene, sceneCopilotProposal).map(line => <li key={line}>• {line}</li>)}</ul><div className="flex gap-1"><button type="button" onClick={applySceneCopilotEdit} className="flex-1 rounded bg-cyan-400/20 px-1.5 py-1 text-[9px] text-cyan-100">{t('animator.apply')}</button><button type="button" onClick={() => setSceneCopilotProposal(null)} className="rounded border border-border px-1.5 py-1 text-[9px] text-text-muted">{t('animator.discard')}</button></div></div>}
      </div>
      <div className="space-y-1.5 rounded border border-amber-400/30 bg-amber-400/[.04] p-2">
        <div className="flex items-center justify-between gap-2"><span className="text-[10px] font-medium text-amber-100">{t('animator.sceneAudio')}</span><span className="text-[8px] text-amber-200/75">{t('animator.sceneAudioMeta')}</span></div>
        <p className="text-[8px] leading-relaxed text-text-muted">{t('animator.sceneAudioHelp')}</p>
        <ModelCharacterLink layer={selected} workspace={workspace} disabled={busy} title={controlReason(busy, 'disabled.actionInProgress')}
          onChange={(id, characterKitRef) => updateLayer(id, layer => ({ ...layer, characterKitRef }))} />
        <textarea aria-label={t('animator.sceneAudioPlaceholder')} value={sceneAudioPrompt} disabled={sceneAudioBusy || busy} title={firstControlReason([[sceneAudioBusy, 'disabled.actionInProgress'], [busy, 'disabled.actionInProgress']])} onChange={event => setSceneAudioPrompt(event.target.value)} placeholder={t('animator.sceneAudioPlaceholder')} rows={2} className="w-full resize-y rounded border border-border bg-bg-primary px-2 py-1 text-[10px] disabled:opacity-50" />
        <button type="button" disabled={!sceneAudioPrompt.trim() || sceneAudioBusy || busy} title={firstControlReason([[!sceneAudioPrompt.trim(), 'disabled.writeInstruction'], [sceneAudioBusy, 'disabled.actionInProgress'], [busy, 'disabled.actionInProgress']])} onClick={() => void generateSceneSpeech()} className="w-full rounded border border-amber-300/50 bg-amber-400/10 px-2 py-1 text-[10px] text-amber-100 disabled:opacity-40">{sceneAudioBusy ? t('animator.generatingNarration') : t('animator.generateSpeech', { model: selectedSpeechModel })}</button>
        {generatedAudio.length > 0 && <SceneAnimatorAudioInput audio={generatedAudio} disabled={busy} title={controlReason(busy, 'disabled.actionInProgress')} onAttach={(filename, title, kind) => attachSceneAudio(filename, title, kind)} />}
        {(scene.audioTracks ?? []).length > 0 && <div className="space-y-1 rounded border border-amber-300/15 bg-black/15 p-1.5">{scene.audioTracks!.map(track => <div key={track.id} className="grid grid-cols-[1fr_44px_44px_18px] items-center gap-1 text-[8px]"><span title={track.prompt ?? track.name} className="truncate text-amber-100">{track.kind} · {track.name}</span><label className="text-text-muted">{t('animator.at')}<input aria-label={t('animator.startTrack', { name: track.name })} type="number" min="0" max={scene.duration} step="0.1" value={track.startTime} onChange={event => { const startTime = Number(event.target.value); if (Number.isFinite(startTime)) updateScene(current => ({ ...current, audioTracks: (current.audioTracks ?? []).map(item => item.id === track.id ? { ...item, startTime: Math.max(0, Math.min(current.duration, startTime)) } : item) })) }} className="mt-0.5 w-full rounded border border-border bg-bg-primary px-1 py-0.5 text-[8px]" /></label><label className="text-text-muted">{t('animator.vol')}<input aria-label={t('animator.volumeTrack', { name: track.name })} type="number" min="0" max="2" step="0.1" value={track.volume} onChange={event => { const volume = Number(event.target.value); if (Number.isFinite(volume)) updateScene(current => ({ ...current, audioTracks: (current.audioTracks ?? []).map(item => item.id === track.id ? { ...item, volume: Math.max(0, Math.min(2, volume)) } : item) })) }} className="mt-0.5 w-full rounded border border-border bg-bg-primary px-1 py-0.5 text-[8px]" /></label><button type="button" title={t('animator.removeTrack', { name: track.name })} aria-label={t('animator.removeTrack', { name: track.name })} onClick={() => updateScene(current => ({ ...current, audioTracks: (current.audioTracks ?? []).filter(item => item.id !== track.id) }))} className="mt-3 text-red-300"><Trash2 size={12} /></button></div>)}</div>}
        {rhythmAudioTracks.length > 0 && <div className="space-y-1.5 rounded border border-violet-300/25 bg-violet-400/[.045] p-1.5">
          <div className="flex items-center justify-between gap-2"><span className="text-[9px] font-medium text-violet-100">{t('animator.rhythmTitle')}</span><span className="text-[7px] text-violet-200/70">{t('animator.rhythmMeta')}</span></div>
          <label className="block text-[8px] text-text-muted">{t('animator.rhythmTrack')}<select aria-label={t('animator.rhythmTrack')} value={selectedRhythmTrack?.id ?? ''} disabled={rhythmBusy || busy} title={firstControlReason([[rhythmBusy, 'disabled.actionInProgress'], [busy, 'disabled.actionInProgress']])} onChange={event => { setRhythmTrackId(event.target.value); setRhythmError(null) }} className="mt-0.5 w-full rounded border border-border bg-bg-primary px-1.5 py-1 text-[9px] disabled:opacity-40">{rhythmAudioTracks.map(track => <option key={track.id} value={track.id}>{track.kind} · {track.name}</option>)}</select></label>
          <button type="button" disabled={!selectedRhythmTrack || rhythmBusy || busy} title={firstControlReason([[!selectedRhythmTrack, 'disabled.chooseTrack'], [rhythmBusy, 'disabled.actionInProgress'], [busy, 'disabled.actionInProgress']])} onClick={() => void analyzeSceneRhythm()} className="w-full rounded border border-violet-300/45 bg-violet-400/10 px-2 py-1 text-[9px] text-violet-100 disabled:opacity-40">{rhythmBusy ? t('animator.detectingBeats') : activeRhythmAnalysis ? t('animator.analyzeAgain') : t('animator.analyzeBpm')}</button>
          {activeRhythmAnalysis && <div className="rounded border border-violet-300/15 bg-black/15 px-1.5 py-1 text-[8px] text-violet-100">{t('animator.rhythmStats', { bpm: activeRhythmAnalysis.bpm.toFixed(1), beats: activeRhythmAnalysis.beats.length, downbeats: activeRhythmAnalysis.downbeats.length, sections: activeRhythmAnalysis.sections.length })}</div>}
          <div className="grid grid-cols-2 gap-1">
            <label className="text-[8px] text-text-muted">{t('animator.trigger')}<select aria-label={t('animator.trigger')} value={rhythmCueSource} onChange={event => setRhythmCueSource(event.target.value as SceneRhythmCueSource)} className="mt-0.5 w-full rounded border border-border bg-bg-primary px-1 py-1 text-[8px]"><option value="beats">{t('animator.everyBeat')}</option><option value="downbeats">{t('animator.downbeatsOnly')}</option></select></label>
            <label className="text-[8px] text-text-muted">{t('animator.reaction')}<select aria-label={t('animator.reaction')} value={rhythmProfile} onChange={event => setRhythmProfile(event.target.value as SceneRhythmProfile)} className="mt-0.5 w-full rounded border border-border bg-bg-primary px-1 py-1 text-[8px]"><option value="pulse">{t('animator.scalePulse')}</option><option value="bounce">{t('curves.bounce')}</option><option value="peek" disabled={selected?.type === 'camera'} title={controlReason(selected?.type === 'camera', 'disabled.cameraLayer')}>{t('animator.peekOnBeat')}</option><option value="camera-punch">{t('animator.cameraPunch')}</option></select></label>
          </div>
          <label className="block text-[8px] text-text-muted">{t('animator.intensityPercent', { percent: Math.round(rhythmIntensity * 100) })}<input aria-label={t('animator.intensityPercent', { percent: Math.round(rhythmIntensity * 100) })} type="range" min="0" max="1" step="0.05" value={rhythmIntensity} onChange={event => setRhythmIntensity(Number(event.target.value))} className="mt-0.5 w-full accent-violet-400" /></label>
          <button type="button" disabled={!activeRhythmAnalysis || !selected || selected.locked || rhythmBusy || busy} title={firstControlReason([[!activeRhythmAnalysis, 'disabled.noRhythm'], [!selected, 'disabled.selectLayer'], [Boolean(selected?.locked), 'disabled.unlockLayer'], [rhythmBusy, 'disabled.actionInProgress'], [busy, 'disabled.actionInProgress']])} onClick={applySceneRhythm} className="w-full rounded border border-violet-300/50 bg-violet-400/10 px-2 py-1 text-[9px] text-violet-100 disabled:opacity-40">{selected?.name ? t('animator.applyToLayer', { name: selected.name }) : t('animator.applyToSelected')}</button>
          <LiveRhythmStore analysis={activeRhythmAnalysis} track={selectedRhythmTrack} duration={scene.duration} playing={playing} recording={recording} publishing={publishing} rhythmBusy={rhythmBusy} onChange={rhythm => updateScene(current => ({ ...current, rhythm }))} />
          <p className="text-[7px] leading-relaxed text-text-muted">{t('animator.rhythmHelp')}</p>
        </div>}
        {rhythmError && <p className="text-[8px] text-red-300">{rhythmError}</p>}
        {sceneAudioError && <p className="text-[8px] text-red-300">{sceneAudioError}</p>}
      </div>
      <CharacterKitLibraryPanel
        library={characterKitLibrary}
        draft={characterKitDraft}
        poseId={characterKitPoseId}
        tab={characterKitEditorTab}
        busy={characterKitBusy}
        error={characterKitError}
        newName={characterKitName}
        alphaStatus={characterKitAlphaStatus}
        mouthState={characterKitMouthState}
        hasSelectedLayer={Boolean(selected)}
        selectedIsFace={Boolean(selected && isCutoutFaceLayer(selected))}
        disabled={busy} title={controlReason(busy, 'disabled.actionInProgress')}
        onSelectKit={(kit, tab) => { setCharacterKitDraft(kit); setCharacterKitPoseId('base'); setCharacterKitEditorTab(tab); setCharacterKitError(null) }}
        onNewNameChange={setCharacterKitName}
        onCreateFromSelected={createKitFromSelected}
        onDraftChange={setCharacterKitDraft}
        onPoseIdChange={setCharacterKitPoseId}
        onTabChange={setCharacterKitEditorTab}
        onAlphaStatusChange={setCharacterKitAlphaStatus}
        onMouthStateChange={setCharacterKitMouthState}
        onAssignSelected={assignSelectedToKit}
        onCaptureAnchor={captureKitAnchor}
        onSave={() => void persistCharacterKit()}
        onPutOnScene={mountCharacterKit}
        onDelete={() => void removeCharacterKit()}
        workspace={workspace}
        onLibrary={setCharacterKitLibrary}
        onCommit={kit => { setCharacterKitDraft(kit); void persistCharacterKitDraft(kit) }}
        onClose={() => { setCharacterKitDraft(null); setCharacterKitError(null) }}
        onStatus={setMessage}
      />
      <div className="space-y-1.5 rounded border border-rose-300/30 bg-rose-400/[.04] p-2">
        <div className="flex items-center justify-between gap-2"><span className="text-[10px] font-medium text-rose-100">{t('animator.cutoutTitle')}</span><span className="text-[8px] text-rose-200/75">{t('animator.cutoutMeta')}</span></div>
        <p className="text-[8px] leading-relaxed text-text-muted">{t('animator.cutoutHelp')}</p>
        <button type="button" disabled={!selected || busy} title={firstControlReason([[!selected, 'disabled.selectLayer'], [busy, 'disabled.actionInProgress']])} onClick={bindCutoutFace} className="w-full rounded border border-rose-300/30 bg-black/10 px-2 py-1 text-[9px] text-rose-100 disabled:opacity-40">{t('animator.bindFace')}</button>
        {dialogueAudioTracks.length > 0 && <label className="block text-[8px] text-text-muted">{t('animator.voiceTrack')}<select aria-label={t('animator.voiceTrackAria')} value={selectedDialogueTrack?.id ?? ''} onChange={event => setCutoutDialogueTrackId(event.target.value)} className="mt-0.5 w-full rounded border border-border bg-bg-primary px-2 py-1 text-[9px] text-text-secondary">{dialogueAudioTracks.map(track => <option key={track.id} value={track.id}>{track.kind === 'speech' ? t('animator.voice') : track.kind} · {track.name}</option>)}</select></label>}
        <textarea aria-label={t('animator.dialoguePlaceholder')} value={cutoutDialogueText} disabled={busy} title={controlReason(busy, 'disabled.actionInProgress')} onChange={event => setCutoutDialogueText(event.target.value)} placeholder={t('animator.dialoguePlaceholder')} rows={2} className="w-full resize-y rounded border border-border bg-bg-primary px-2 py-1 text-[10px] disabled:opacity-50" />
        <div className="grid grid-cols-2 gap-1"><label className="text-[8px] text-text-muted">{t('animator.start')}<input aria-label={t('animator.dialogueStartAria')} type="number" min="0" max={scene.duration} step="0.1" value={cutoutDialogueStart} onChange={event => setCutoutDialogueStart(Number(event.target.value) || 0)} className="mt-0.5 w-full rounded border border-border bg-bg-primary px-1 py-0.5 text-[9px]" /></label><label className="text-[8px] text-text-muted">{t('animator.end')}<input aria-label={t('animator.dialogueEndAria')} type="number" min="0" max={scene.duration} step="0.1" value={cutoutDialogueEnd} onChange={event => setCutoutDialogueEnd(Number(event.target.value) || scene.duration)} className="mt-0.5 w-full rounded border border-border bg-bg-primary px-1 py-0.5 text-[9px]" /></label></div>
        <div className="grid grid-cols-2 gap-1"><button type="button" disabled={!cutoutDialogueText.trim() || cutoutDialogueBusy || busy} title={firstControlReason([[!cutoutDialogueText.trim(), 'disabled.writeDialogue'], [cutoutDialogueBusy, 'disabled.actionInProgress'], [busy, 'disabled.actionInProgress']])} onClick={animateCutoutDialogue} className="rounded border border-rose-300/50 bg-rose-400/10 px-2 py-1 text-[10px] text-rose-100 disabled:opacity-40">{t('animator.animateFromLine')}</button><button type="button" disabled={cutoutDialogueBusy || !selectedDialogueTrack || busy} title={firstControlReason([[cutoutDialogueBusy, 'disabled.actionInProgress'], [!selectedDialogueTrack, 'disabled.chooseTrack'], [busy, 'disabled.actionInProgress']])} onClick={() => void animateCutoutDialogueFromAudio()} className="rounded border border-rose-300/50 bg-rose-400/10 px-2 py-1 text-[10px] text-rose-100 disabled:opacity-40">{cutoutDialogueBusy ? t('animator.analyzingSpeech') : t('animator.detectFromAudio')}</button></div>
        {(scene.dialogueBeats ?? []).length > 0 && <div className="space-y-1 rounded border border-rose-300/15 bg-black/10 p-1.5"><div className="text-[8px] text-rose-100/80">{t('animator.beats', { count: scene.dialogueBeats!.length })}</div>{scene.dialogueBeats!.map(beat => {
          const mouth = scene.layers.find(layer => beat.mouthLayerIds.includes(layer.id))
          const poseLayerId = mouth?.faceBinding?.poseLayerId ?? (mouth?.relationship?.type === 'parent' ? mouth.relationship.targetLayerId : '')
          const speakerPoses = scene.layers.filter(layer => !isCutoutFaceLayer(layer) && scene.layers.some(face => face.faceBinding?.poseLayerId === layer.id && face.faceBinding.role === 'mouth' || !face.faceBinding && face.relationship?.type === 'parent' && face.relationship.targetLayerId === layer.id && isCutoutFaceLayer(face)))
          return <div key={beat.id} className="space-y-1 rounded border border-rose-300/15 p-1"><div className="grid grid-cols-[1fr_20px] gap-1"><input aria-label={t('animator.dialogueTextAria', { id: beat.id })} value={beat.text} onChange={event => updateDialogueBeat(beat.id, { text: event.target.value })} className="rounded border border-border bg-bg-primary px-1 py-0.5 text-[8px]" /><button type="button" title={t('animator.deleteBeat')} aria-label={t('animator.deleteBeat')} onClick={() => removeDialogueBeat(beat.id)} className="text-red-300"><Trash2 size={10} /></button></div><div className="grid grid-cols-2 gap-1"><label className="text-[7px] text-text-muted">{t('animator.speaker')}<select aria-label={t('animator.speakerAria', { id: beat.id })} value={poseLayerId} onChange={event => assignDialogueBeatSpeaker(beat.id, event.target.value)} className="mt-0.5 w-full rounded border border-border bg-bg-primary px-1 py-0.5 text-[7px]"><option value="">{t('animator.unassigned')}</option>{speakerPoses.map(layer => <option key={layer.id} value={layer.id}>{layer.name}</option>)}</select></label><label className="text-[7px] text-text-muted">{t('animator.voice')}<select aria-label={t('animator.dialogueAudioAria', { id: beat.id })} value={beat.audioTrackId ?? ''} onChange={event => updateDialogueBeat(beat.id, { audioTrackId: event.target.value || undefined })} className="mt-0.5 w-full rounded border border-border bg-bg-primary px-1 py-0.5 text-[7px]"><option value="">{t('animator.noTrack')}</option>{dialogueAudioTracks.map(track => <option key={track.id} value={track.id}>{track.name}</option>)}</select></label></div><div className="grid grid-cols-3 gap-1"><label className="text-[7px] text-text-muted">{t('animator.start')}<input aria-label={t('animator.start')} type="number" min="0" max={scene.duration} step="0.05" value={beat.start} onChange={event => updateDialogueBeat(beat.id, { start: Math.max(0, Math.min(beat.end - 1 / fps, Number(event.target.value) || 0)) })} className="mt-0.5 w-full rounded border border-border bg-bg-primary px-1 py-0.5 text-[7px]" /></label><label className="text-[7px] text-text-muted">{t('animator.end')}<input aria-label={t('animator.end')} type="number" min="0" max={scene.duration} step="0.05" value={beat.end} onChange={event => updateDialogueBeat(beat.id, { end: Math.max(beat.start + 1 / fps, Math.min(scene.duration, Number(event.target.value) || scene.duration)) })} className="mt-0.5 w-full rounded border border-border bg-bg-primary px-1 py-0.5 text-[7px]" /></label><label className="text-[7px] text-text-muted">{t('animator.timing')}<select aria-label={t('animator.timing')} value={beat.confidence} onChange={event => updateDialogueBeat(beat.id, { confidence: event.target.value as SceneDialogueBeat['confidence'] })} className="mt-0.5 w-full rounded border border-border bg-bg-primary px-1 py-0.5 text-[7px]"><option value="known-text">{t('animator.known')}</option><option value="aligned-audio">{t('animator.aligned')}</option><option value="energy-fallback">{t('animator.energy')}</option></select></label></div><button type="button" onClick={() => { setSelectedId(mouth?.id ?? null); setProgress(beat.start / scene.duration) }} className="w-full text-[7px] text-rose-200/80">{t('animator.jumpToBeat', { count: beat.mouthLayerIds.length })}</button></div>
        })}</div>}
      </div>
      {selected && <div className="space-y-1 rounded border border-fuchsia-400/20 bg-fuchsia-400/[.025] p-2"><div className="text-[9px] text-fuchsia-100">{t('animator.suggestions', { name: selected.name })}</div><div className="flex flex-wrap gap-1">{copilotSuggestions.map(suggestion => <button key={suggestion} type="button" disabled={copilotBusy || selected.locked} title={firstControlReason([[copilotBusy, 'disabled.actionInProgress'], [selected.locked, 'disabled.unlockLayer']])} onClick={() => { setCopilotIntent(suggestion); setCopilotError(null) }} className="rounded border border-fuchsia-300/25 px-1.5 py-0.5 text-left text-[8px] text-fuchsia-100 hover:bg-fuchsia-400/10 disabled:opacity-40">{suggestion}</button>)}</div></div>}
      <SceneRecipePanel disabled={busy || saving} title={firstControlReason([[busy, 'disabled.actionInProgress'], [saving, 'disabled.waitForSave']])} outputs={outputs} characterKits={characterKitLibrary} onApply={applyRecipeScene} />
      <button type="button" disabled={busy || saving} title={firstControlReason([[busy, 'disabled.actionInProgress'], [saving, 'disabled.waitForSave']])} onClick={() => setTemplateComposerOpen(true)} className="w-full rounded border border-cyan-400/40 p-2 text-xs text-cyan-100 disabled:opacity-40">{t('animator.createFromLibrary')}</button>
      <button type="button" disabled={busy || saving} title={firstControlReason([[busy, 'disabled.actionInProgress'], [saving, 'disabled.waitForSave']])} onClick={() => setUserTemplatesOpen(true)} className="w-full rounded border border-border p-2 text-xs disabled:opacity-40">{t('animator.myTemplates')}</button>
      <a href="/scene-template-review" target="_blank" rel="noopener noreferrer" className="block rounded border border-cyan-500/30 p-2 text-center text-xs text-cyan-200">{t('animator.labCatalog')}</a>
      <div className="relative"><button onClick={() => setAddOpen(value => !value)} className="w-full rounded bg-accent-blue px-2.5 py-2 text-xs text-white flex items-center justify-center gap-1"><Plus size={13} /> {t('animator.addLayer')}</button>{addOpen && <div className="absolute z-[1100] mt-1 max-h-[75vh] w-full space-y-1 overflow-y-auto rounded border border-border bg-bg-primary p-1 shadow-xl"><button onClick={addCamera} className="w-full rounded px-2 py-1.5 text-left text-[11px] text-cyan-200 hover:bg-bg-hover">{t('animator.addCamera')}</button><div className="px-2 pt-1 text-[8px] font-medium uppercase tracking-wider text-text-muted">{t('animator.atmospherePresets')}</div><div className="grid grid-cols-2 gap-1">{ATMOSPHERE_KINDS.map(kind => <button key={kind} onClick={() => addAtmosphere(kind)} title={`${t(`atmosphere.labels.${kind}`)} — ${t(`atmosphere.descriptions.${kind}`, { defaultValue: ATMOSPHERE_DESCRIPTIONS[kind] })}`} className="truncate rounded border border-border px-2 py-1.5 text-left text-[9px] text-purple-200 hover:border-purple-400/60 hover:bg-bg-hover">{t(`atmosphere.labels.${kind}`)}</button>)}</div><button onClick={() => openLayerPicker('model3d', null)} className="w-full rounded px-2 py-1.5 text-left text-[11px] hover:bg-bg-hover">{t('animator.selectGenerated3d')}</button><button onClick={() => startLocalLayerPick('model3d', null, modelInputRef)} className="w-full rounded px-2 py-1.5 text-left text-[11px] hover:bg-bg-hover">{t('animator.importGlb')}</button><button onClick={() => openLayerPicker('media', null)} className="w-full rounded px-2 py-1.5 text-left text-[11px] hover:bg-bg-hover">{t('animator.selectGeneratedMedia')}</button><button onClick={() => startLocalLayerPick('media', null, mediaInputRef)} className="w-full rounded px-2 py-1.5 text-left text-[11px] hover:bg-bg-hover">{t('animator.importMedia')}</button><button onClick={() => openLayerPicker('overlay', null)} className="w-full rounded px-2 py-1.5 text-left text-[11px] hover:bg-bg-hover">{t('animator.chooseAsset')}</button><button onClick={() => startLocalLayerPick('overlay', null, overlayInputRef)} className="w-full rounded px-2 py-1.5 text-left text-[11px] hover:bg-bg-hover">{t('animator.importOverlay')}</button></div>}</div>
      <input ref={modelInputRef} aria-label={t('animator.importGlb')} type="file" accept=".glb,model/gltf-binary" className="hidden" data-testid="scene-layer-model-file" onChange={event => { const files = [...(event.target.files ?? [])]; event.currentTarget.value = ''; if (files.length) void pickLocalLayerFiles('model3d', files) }} /><input ref={mediaInputRef} aria-label={t('animator.importMedia')} type="file" accept="image/*,video/*" className="hidden" data-testid="scene-layer-media-file" onChange={event => { const files = [...(event.target.files ?? [])]; event.currentTarget.value = ''; if (files.length) void pickLocalLayerFiles('media', files) }} /><input ref={overlayInputRef} aria-label={t('animator.importOverlay')} type="file" accept="image/png,image/webp" multiple className="hidden" data-testid="scene-layer-overlay-file" onChange={event => { const files = [...(event.target.files ?? [])]; event.currentTarget.value = ''; if (files.length) void pickLocalLayerFiles('overlay', files) }} />
      <div><div className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-text-muted">{t('animator.layers')}</div><div className="space-y-1">{[...scene.layers].sort((a, b) => b.z - a.z).map(layer => <div key={layer.id} onClick={() => setSelectedId(layer.id)} className={`flex cursor-pointer items-center gap-1.5 rounded border p-1.5 text-[10px] ${selectedId === layer.id ? 'border-accent-blue bg-accent-blue/10' : 'border-border bg-bg-primary'}`}><div className="h-7 w-7 shrink-0 overflow-hidden rounded bg-bg-active flex items-center justify-center">{layer.thumbnail ? <img src={layer.thumbnail} alt="" className="h-full w-full object-cover" /> : iconFor(layer.type)}</div><div className="min-w-0 flex-1"><div className="truncate">{layer.name}</div><div className="text-[9px] text-text-muted">{t('animator.layerMeta', { type: t(`layerTypes.${layer.type}` as 'layerTypes.camera'), z: layer.z })}{layer.missingAsset ? t('animator.missingAssetSuffix') : ''}</div></div><button onClick={event => { event.stopPropagation(); updateLayer(layer.id, item => ({ ...item, visible: !item.visible })) }} title={t('animator.visibility')} aria-label={t('animator.visibility')}>{layer.visible ? <Eye size={12} /> : <EyeOff size={12} />}</button><div className="flex flex-col"><button title={t('animator.bringForward')} aria-label={t('animator.bringForward')} onClick={event => { event.stopPropagation(); moveLayerZ(layer.id, 1) }}><ChevronUp size={12} /></button><button title={t('animator.sendBackward')} aria-label={t('animator.sendBackward')} onClick={event => { event.stopPropagation(); moveLayerZ(layer.id, -1) }}><ChevronDown size={12} /></button></div><button onClick={event => { event.stopPropagation(); updateScene(current => ({ ...current, layers: normalizeZ(current.layers.filter(item => item.id !== layer.id)) })); if (selectedId === layer.id) setSelectedId(null) }} className="text-red-400" title={controlLabel('a11y.removeLayer')} aria-label={controlLabel('a11y.removeLayer')}><Trash2 size={12} /></button></div>)}</div></div>
      {selected && <label className={`flex cursor-pointer items-center justify-between gap-2 rounded border p-2 text-[9px] ${chainFromPlayhead ? 'border-purple-300/60 bg-purple-400/10 text-purple-100' : 'border-border bg-bg-primary text-text-secondary'}`}><span><span className="block font-medium">{t('animator.chainFromPlayhead')}</span><span className="block text-[8px] text-text-muted">{t('animator.chainHelp', { frame: Math.round(progress * scene.duration * fps) })}</span></span><input aria-label={t('animator.chainFromPlayhead')} type="checkbox" checked={chainFromPlayhead} onChange={event => setChainFromPlayhead(event.target.checked)} /></label>}
      {selected && <div className="grid grid-cols-2 gap-1.5"><button type="button" onClick={() => updateLayer(selected.id, layer => ({ ...layer, locked: !layer.locked }))} className={`flex items-center justify-center gap-1 rounded border py-1.5 text-[9px] ${selected.locked ? 'border-amber-400/60 bg-amber-400/10 text-amber-200' : 'border-border bg-bg-primary text-text-secondary'}`}>{selected.locked ? <Lock size={11} /> : <Unlock size={11} />}{selected.locked ? t('animator.locked') : t('animator.lockLayer')}</button><button type="button" onClick={() => duplicateLayer(selected.id)} className="flex items-center justify-center gap-1 rounded border border-border bg-bg-primary py-1.5 text-[9px] text-text-secondary"><CopyPlus size={11} /> {t('animator.duplicate')}</button>{selected.locked && <p className="col-span-2 text-[8px] text-amber-200/80">{t('animator.unlockHelp')}</p>}</div>}
      {selected?.type === 'camera' && <div className="space-y-2 border-t border-border pt-3">
        <div className="flex items-center justify-between"><span className="text-[10px] font-medium uppercase tracking-wider text-text-muted">{t('animator.cameraInspector')}</span><span className={`rounded px-1.5 py-0.5 text-[8px] ${activeCamera?.id === selected.id ? 'bg-cyan-400/15 text-cyan-200' : 'bg-bg-active text-text-muted'}`}>{activeCamera?.id === selected.id ? t('animator.activeCamera') : t('animator.inactive')}</span></div>
        <label className="text-[10px] text-text-muted">{t('animator.name')}<input aria-label={t('animator.name')} value={selected.name} onChange={event => updateLayer(selected.id, layer => ({ ...layer, name: event.target.value }))} className="mt-1 w-full rounded border border-border bg-bg-primary px-2 py-1 text-xs" /></label>
        <label className="flex items-center gap-1.5 text-[10px] text-text-secondary"><input aria-label={t('animator.useThisCamera')} type="checkbox" checked={selected.visible} onChange={event => setLayerVisibility(selected.id, event.target.checked)} /> {t('animator.useThisCamera')}</label>
        <div className="grid grid-cols-2 gap-1.5">
          {numberInput(t('animator.panX'), selected.transform.x, value => updateCameraTransform(selected.id, 'x', value), -100, 200, .5)}
          {numberInput(t('animator.panY'), selected.transform.y, value => updateCameraTransform(selected.id, 'y', value), -100, 200, .5)}
          {numberInput(t('animator.zoom'), selected.transform.scale, value => updateCameraTransform(selected.id, 'scale', Math.max(.05, value)), .05, 5, .05)}
          {numberInput(t('animator.rotation'), selected.transform.rotation ?? 0, value => updateCameraTransform(selected.id, 'rotation', value), -360, 360, .5)}
          {numberInput(t('animator.zPriority'), selected.z, value => updateLayer(selected.id, layer => ({ ...layer, z: value })))}
        </div>
        <div className="space-y-1.5"><div className="flex items-center justify-between"><span className="text-[10px] font-medium text-text-secondary">{t('animator.cameraShots')}</span><span className="text-[9px] text-text-muted">{t('animator.clickAgain')}</span></div><div className="grid grid-cols-2 gap-1">{CAMERA_PRESETS.map(preset => <button key={preset.id} onClick={() => selectedPresetId === preset.id ? removeLayerMotionPreset() : applyCameraPreset(preset.id)} className={`rounded border px-2 py-1.5 text-left text-[9px] ${selectedPresetId === preset.id ? 'border-cyan-300 bg-cyan-400/10 text-cyan-200' : 'border-border bg-bg-primary text-text-secondary hover:border-cyan-400/60'}`}>{t(scene3dKey(`cameraPresets.${preset.id}`))}</button>)}</div></div>
        <div className="grid grid-cols-2 gap-1.5">{(['start', 'end'] as const).map(key => <div key={key} className="space-y-1"><div className="text-[10px] capitalize text-text-muted">{t(key === 'start' ? 'animator.startCamera' : 'animator.endCamera')}</div>{numberInput(t('animator.x'), selected.animation[key].x, value => updateLayerEndpoint(selected.id, key, { x: value }))}{numberInput(t('animator.y'), selected.animation[key].y, value => updateLayerEndpoint(selected.id, key, { y: value }))}{numberInput(t('animator.zoom'), selected.animation[key].scale, value => updateLayerEndpoint(selected.id, key, { scale: Math.max(.05, value) }), .05, 5, .05)}{numberInput(t('animator.rotation'), selected.animation[key].rotation ?? selected.transform.rotation ?? 0, value => updateLayerEndpoint(selected.id, key, { rotation: value }), -360, 360, .5)}</div>)}</div>
        <div className="grid grid-cols-2 gap-1.5">{numberInput(t('animator.duration'), selected.animation.duration, value => updateLayerDuration(selected.id, value), .1, 30, .05)}<label className="text-[10px] text-text-muted">{t('animator.allCurves')}<select aria-label={t('animator.allCurves')} value={selected.animation.curve} onChange={event => updateLayerCurve(selected.id, event.target.value as SceneCurve)} className="mt-1 w-full rounded border border-border bg-bg-primary px-2 py-1 text-xs"><option value="linear">{t('curves.linear')}</option><option value="ease">{t('curves.ease')}</option><option value="dramatic">{t('curves.dramatic')}</option><option value="bounce">{t('curves.bounce')}</option><option value="hold">{t('curves.hold')}</option></select></label></div>
        <div className="space-y-1.5 rounded border border-border bg-bg-primary p-2">
          <label className="flex items-center gap-1.5 text-[10px] text-text-secondary"><input aria-label={t('animator.cameraShake')} type="checkbox" checked={Boolean(selected.animation.shake?.amount)} onChange={event => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, shake: event.target.checked ? { amount: layer.animation.shake?.amount || .35, frequency: layer.animation.shake?.frequency ?? 2, seed: layer.animation.shake?.seed ?? 1 } : undefined } }))} /> {t('animator.cameraShake')}</label>
          {Boolean(selected.animation.shake?.amount) && <div className="grid grid-cols-2 gap-1.5">{numberInput(t('animator.shakeAmount'), selected.animation.shake?.amount ?? .35, value => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, shake: { amount: Math.max(.01, Math.min(8, value)), frequency: layer.animation.shake?.frequency ?? 2, seed: layer.animation.shake?.seed ?? 1 } } })), .01, 8, .05)}{numberInput(t('animator.shakeHz'), selected.animation.shake?.frequency ?? 2, value => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, shake: { amount: layer.animation.shake?.amount ?? .35, frequency: Math.max(.1, Math.min(30, value)), seed: layer.animation.shake?.seed ?? 1 } } })), .1, 30, .1)}</div>}
          <p className="text-[8px] text-text-muted">{t('animator.shakeHelp')}</p>
        </div>
        <p className="text-[9px] text-text-muted">{t('animator.cameraHelp')}</p>
      </div>}
      {selected?.type === 'image' && <button type="button" onClick={sendImageToPanoramaLoop} className="w-full rounded border border-amber-300/45 bg-amber-400/10 px-2 py-1.5 text-[10px] text-amber-100">{t('animator.infiniteBackground')}</button>}
      {selected?.type === 'image' && selected.seamlessHorizontal && <button type="button" onClick={() => setCylinderCompareOpen(value => !value)} className="w-full rounded border border-cyan-300/40 bg-cyan-400/[.06] px-2 py-1.5 text-[10px] text-cyan-100">{cylinderCompareOpen ? t('animator.hideCylinder') : t('animator.compareCylinder')}</button>}
      {selected?.type === 'image' && !selected.seamlessHorizontal && <p className="rounded border border-cyan-300/15 bg-cyan-400/[.025] px-2 py-1.5 text-[8px] leading-relaxed text-cyan-100">{t('animator.cylinderLocked')}</p>}
      {selected?.type === 'image' && cylinderCompareOpen && <CylinderPanoramaComparison source={selected.source} onClose={() => setCylinderCompareOpen(false)} />}
      {selected?.type !== 'camera' && <>
      {selected ? <div className="border-t border-border pt-3 space-y-2"><div className="text-[10px] font-medium uppercase tracking-wider text-text-muted">{t('animator.layerInspector')}</div>{selected.missingAsset && bindKindFromLayerType(selected.type) && <div className="space-y-1 rounded border border-red-400/40 p-1.5"><div className="text-[10px] text-red-300">{t('animator.reassignAsset')}</div><div className="grid grid-cols-2 gap-1"><button type="button" onClick={() => startLocalLayerPick(bindKindFromLayerType(selected.type)!, selected.id, selected.type === 'model3d' ? modelInputRef : selected.type === 'overlay' ? overlayInputRef : mediaInputRef)} className="rounded border border-red-400/40 py-1 text-[9px] text-red-100">{commonT('picker.fromDevice')}</button><button type="button" onClick={() => openLayerPicker(bindKindFromLayerType(selected.type)!, selected.id)} className="rounded border border-red-400/40 py-1 text-[9px] text-red-100">{commonT('picker.fromLibrary')}</button></div></div>}<label className="text-[10px] text-text-muted">{t('animator.name')}<input aria-label={t('animator.name')} value={selected.name} onChange={event => updateLayer(selected.id, layer => ({ ...layer, name: event.target.value }))} className="mt-1 w-full rounded border border-border bg-bg-primary px-2 py-1 text-xs" /></label><div className="grid grid-cols-3 gap-1.5">{numberInput(t('animator.x'), selected.transform.x, value => { const delta = value - selected.transform.x; updateLayer(selected.id, layer => ({ ...layer, transform: { ...layer.transform, x: value }, animation: { ...layer.animation, start: { ...layer.animation.start, x: layer.animation.start.x + delta }, end: { ...layer.animation.end, x: layer.animation.end.x + delta } } })); flashAt(value, selected.transform.y) }, -100, 200)}{numberInput(t('animator.y'), selected.transform.y, value => { const delta = value - selected.transform.y; updateLayer(selected.id, layer => ({ ...layer, transform: { ...layer.transform, y: value }, animation: { ...layer.animation, start: { ...layer.animation.start, y: layer.animation.start.y + delta }, end: { ...layer.animation.end, y: layer.animation.end.y + delta } } })); flashAt(selected.transform.x, value) }, -100, 200)}{numberInput(t('animator.z'), selected.z, value => updateLayer(selected.id, layer => ({ ...layer, z: value })))}{numberInput(t('animator.scale'), selected.transform.scale, value => updateLayer(selected.id, layer => ({ ...layer, transform: { ...layer.transform, scale: value }, animation: { ...layer.animation, start: { ...layer.animation.start, scale: value }, end: { ...layer.animation.end, scale: value } } })), .05, 3, .05)}{numberInput(t('animator.opacity'), selected.transform.opacity, value => updateLayer(selected.id, layer => ({ ...layer, transform: { ...layer.transform, opacity: value }, animation: { ...layer.animation, start: { ...layer.animation.start, opacity: value }, end: { ...layer.animation.end, opacity: value } } })), 0, 1, .05)}{numberInput(t('animator.rotation'), selected.transform.rotation ?? 0, value => updateLayer(selected.id, layer => { const previous = layer.transform.rotation ?? 0; const delta = value - previous; return { ...layer, transform: { ...layer.transform, rotation: value }, animation: { ...layer.animation, start: { ...layer.animation.start, rotation: layer.animation.start.rotation === undefined ? undefined : layer.animation.start.rotation + delta }, end: { ...layer.animation.end, rotation: layer.animation.end.rotation === undefined ? undefined : layer.animation.end.rotation + delta } } } }), -360, 360)} </div><label className="flex items-center gap-1.5 text-[10px] text-text-secondary"><input aria-label={t('animator.visible')} type="checkbox" checked={selected.visible} onChange={event => updateLayer(selected.id, layer => ({ ...layer, visible: event.target.checked }))} /> {t('animator.visible')}</label><div className="space-y-1.5 rounded border border-fuchsia-400/30 bg-fuchsia-400/[.04] p-2"><div className="flex items-center justify-between"><span className="text-[10px] font-medium text-fuchsia-100">{t('animator.instructLayer', { name: selected.name })}</span><span className="text-[8px] text-fuchsia-200/80">{t('animator.thisItemOnly')}</span></div><p className="text-[8px] leading-relaxed text-text-muted">{t('animator.instructLayerHelp')}</p><textarea aria-label={t('animator.instructLayerPlaceholder')} value={copilotIntent} disabled={copilotBusy || selected.locked} title={firstControlReason([[copilotBusy, 'disabled.actionInProgress'], [selected.locked, 'disabled.unlockLayer']])} onChange={event => setCopilotIntent(event.target.value)} placeholder={t('animator.instructLayerPlaceholder')} rows={2} className="w-full resize-y rounded border border-border bg-bg-primary px-2 py-1 text-[10px] disabled:opacity-50" /><button type="button" disabled={!copilotIntent.trim() || copilotBusy || selected.locked} title={firstControlReason([[!copilotIntent.trim(), 'disabled.writeInstruction'], [copilotBusy, 'disabled.actionInProgress'], [selected.locked, 'disabled.unlockLayer']])} onClick={() => void proposeCopilotEdit()} className="w-full rounded border border-fuchsia-300/50 bg-fuchsia-400/10 px-2 py-1 text-[10px] text-fuchsia-100 disabled:opacity-40">{copilotBusy ? t('animator.planningEdit') : t('animator.proposeChanges')}</button>{copilotError && <p className="text-[8px] text-red-300">{copilotError}</p>}{copilotProposal && <div className="space-y-1 rounded border border-fuchsia-300/25 bg-black/15 p-1.5"><p className="text-[9px] text-fuchsia-100">{copilotProposal.summary}</p><ul className="space-y-0.5 text-[8px] text-text-secondary">{describeSceneCopilotProposal(scene, copilotProposal).map(line => <li key={line}>• {line}</li>)}</ul><div className="flex gap-1"><button type="button" onClick={applyCopilotEdit} className="flex-1 rounded bg-fuchsia-400/20 px-1.5 py-1 text-[9px] text-fuchsia-100">{t('animator.apply')}</button><button type="button" onClick={() => setCopilotProposal(null)} className="rounded border border-border px-1.5 py-1 text-[9px] text-text-muted">{t('animator.discard')}</button></div></div>}</div>{selected.type === 'image' && <div className="space-y-1.5 rounded border border-cyan-400/30 bg-cyan-400/[.04] p-2"><div className="flex items-center justify-between"><span className="text-[10px] font-medium text-cyan-100">{t('animator.photoMotion')}</span><span className="text-[8px] text-text-muted">{t('animator.oneClickShot')}</span></div><p className="text-[8px] text-text-muted">{t('animator.photoMotionHelp')}</p><div className="grid max-h-[390px] grid-cols-2 gap-1.5 overflow-y-auto pr-0.5">{PHOTO_MOTION_PRESETS.map(preset => <PhotoMotionPresetCard key={preset.id} preset={preset} source={selected.thumbnail ?? selected.source} scopeId={selected.id} selected={selectedPresetId === preset.id} onSelect={() => selectedPresetId === preset.id ? removePhotoMotionPreset(preset.id) : applyPhotoMotionPreset(preset.id)} />)}</div></div>}<div className="space-y-1.5"><div className="flex items-center justify-between"><span className="text-[10px] font-medium text-text-secondary">{t('animator.motionPresets')}</span><span className="text-[9px] text-text-muted">{t('animator.hoverPreview')}</span></div><div className="grid max-h-[370px] grid-cols-2 gap-1.5 overflow-y-auto pr-0.5">{PRESETS.map(preset => <MotionPresetCard key={preset.id} preset={preset} scopeId={selected.id} selected={selectedPresetId === preset.id} onSelect={() => { if (selectedPresetId === preset.id) removeLayerMotionPreset(); else { setSelectedPresetId(preset.id); applyPreset(preset.id) } }} />)}</div></div><div className="grid grid-cols-2 gap-1.5">{(['start', 'end'] as const).map(key => <div key={key} className="space-y-1"><div className="text-[10px] text-text-muted capitalize">{t(key === 'start' ? 'animator.startMotion' : 'animator.endMotion')}</div>{numberInput(t('animator.x'), selected.animation[key].x, value => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, [key]: { ...layer.animation[key], x: value } } })))}{numberInput(t('animator.y'), selected.animation[key].y, value => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, [key]: { ...layer.animation[key], y: value } } })))}{numberInput(t('animator.scale'), selected.animation[key].scale, value => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, [key]: { ...layer.animation[key], scale: value } } })), .05, 3, .05)}</div>)}</div><div className="grid grid-cols-2 gap-1.5">{numberInput(t('animator.duration'), selected.animation.duration, value => updateLayerDuration(selected.id, value, 1), 1, 30)}<label className="text-[10px] text-text-muted">{t('animator.curve')}<select aria-label={t('animator.curve')} value={selected.animation.curve} onChange={event => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, curve: event.target.value as SceneCurve } }))} className="mt-1 w-full rounded border border-border bg-bg-primary px-2 py-1 text-xs"><option value="linear">{t('curves.linear')}</option><option value="ease">{t('curves.ease')}</option><option value="dramatic">{t('curves.dramatic')}</option><option value="bounce">{t('curves.bounce')}</option></select></label></div>{selected.type === 'model3d' && <div className="grid grid-cols-2 gap-1.5"><label className="flex items-end gap-1.5 pb-1 text-[10px]"><input aria-label={t('animator.autoSpin')} type="checkbox" checked={Boolean(selected.animation.spin)} onChange={event => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, spin: event.target.checked } }))} /> {t('animator.autoSpin')}</label>{numberInput(t('animator.spinPerSec'), selected.animation.rotationSpeed ?? 35, value => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, rotationSpeed: value } })), 0, 720)}</div>}{selected.type === 'model3d' && (clipsByLayer[selected.id]?.length ?? 0) > 0 && <div className="space-y-2 rounded border border-emerald-400/30 bg-emerald-400/[.04] p-2"><label className="text-[10px] text-text-muted">{t('animator.skeletalAnimation')}<select aria-label={t('animator.skeletalAnimation')} value={selected.animation.clip ?? ''} disabled={selected.locked} title={controlReason(selected.locked, 'disabled.unlockLayer')} onChange={event => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, clip: event.target.value || undefined, clipOffset: layer.animation.clipOffset ?? 0, clipSpeed: layer.animation.clipSpeed ?? 1, clipLoop: layer.animation.clipLoop ?? true, clipReverse: layer.animation.clipReverse ?? false, clipTrimStart: 0, clipTrimEnd: undefined } }))} className="mt-1 w-full rounded border border-border bg-bg-primary px-2 py-1 text-xs disabled:opacity-50"><option value="">{t('animator.off')}</option>{(clipsByLayer[selected.id] ?? []).map(clip => <option key={clip} value={clip}>{clip}</option>)}</select></label>{selected.animation.clip && <><div className="grid grid-cols-2 gap-1.5">{numberInput(t('animator.clipOffset'), selected.animation.clipOffset ?? 0, value => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, clipOffset: value } })), 0, scene.duration, 1 / fps, selected.locked)}{numberInput(t('animator.clipSpeed'), selected.animation.clipSpeed ?? 1, value => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, clipSpeed: value } })), .05, 8, .05, selected.locked)}{numberInput(t('animator.clipTrimIn'), selected.animation.clipTrimStart ?? 0, value => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, clipTrimStart: value, clipTrimEnd: layer.animation.clipTrimEnd !== undefined && layer.animation.clipTrimEnd <= value ? value + .001 : layer.animation.clipTrimEnd } })), 0, Math.max(0, (selectedClipDuration || 3600) - .001), 1 / fps, selected.locked)}{numberInput(t('animator.clipTrimOut'), selected.animation.clipTrimEnd ?? selectedClipDuration, value => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, clipTrimEnd: Math.max((layer.animation.clipTrimStart ?? 0) + .001, value) } })), .001, selectedClipDuration || 3600, 1 / fps, selected.locked)}</div><div className="flex flex-wrap gap-3 text-[9px] text-text-secondary"><label className="flex items-center gap-1"><input aria-label={t('animator.loopClip')} type="checkbox" checked={selected.animation.clipLoop !== false} disabled={selected.locked} title={controlReason(selected.locked, 'disabled.unlockLayer')} onChange={event => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, clipLoop: event.target.checked } }))} /> {t('animator.loopClip')}</label><label className="flex items-center gap-1"><input aria-label={t('animator.reverse')} type="checkbox" checked={Boolean(selected.animation.clipReverse)} disabled={selected.locked} title={controlReason(selected.locked, 'disabled.unlockLayer')} onChange={event => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, clipReverse: event.target.checked } }))} /> {t('animator.reverse')}</label><button type="button" disabled={selected.locked} title={controlReason(selected.locked, 'disabled.unlockLayer')} onClick={() => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, clipTrimStart: 0, clipTrimEnd: undefined } }))} className="ml-auto text-[8px] text-emerald-200 disabled:opacity-40">{t('animator.fullClip')}</button></div><p className="text-[8px] text-text-muted">{selectedClipDuration > 0 ? t('animator.clipLength', { seconds: selectedClipDuration.toFixed(2) }) : t('animator.readingClip')} {t('animator.clipSamplerHelp')}</p></>}</div>}</div> : <p className="text-[10px] text-text-muted">{t('animator.selectLayer')}</p>}
      {selected && <button type="button" disabled={copilotBusy || selected.locked || copilotListening} title={firstControlReason([[copilotBusy, 'disabled.actionInProgress'], [selected.locked, 'disabled.unlockLayer'], [copilotListening, 'disabled.dictation']])} onClick={dictateCopilotIntent} className="flex w-full items-center justify-center gap-1 rounded border border-fuchsia-300/35 bg-fuchsia-400/[.04] px-2 py-1 text-[9px] text-fuchsia-100 disabled:opacity-40"><Mic size={11} />{copilotListening ? t('animator.listening') : t('animator.dictate', { name: selected.name })}</button>}
      {selected?.type === 'effect' && selectedAtmosphere && <div className="space-y-2 rounded border border-purple-400/30 bg-purple-400/[.04] p-2">
        <div className="flex items-center justify-between"><span className="text-[10px] font-medium text-purple-100">{t('animator.particles')}</span><span className="text-[8px] text-text-muted">{t('animator.previewWebm')}</span></div>
        <p className="text-[8px] text-purple-100/70">{t(`atmosphere.descriptions.${selectedAtmosphere.kind}`)}</p>
        <label className="text-[9px] text-text-muted">{t('animator.effect')}<select aria-label={t('animator.effect')} value={selectedAtmosphere.kind} disabled={selected.locked} title={controlReason(selected.locked, 'disabled.unlockLayer')} onChange={event => { const kind = event.target.value as SceneAtmosphereKind; updateLayer(selected.id, layer => ({ ...layer, name: ATMOSPHERE_LABELS[kind], source: `maestro-effect:${kind}`, atmosphere: { ...ATMOSPHERE_PRESETS[kind] } })) }} className="mt-0.5 w-full rounded border border-border bg-bg-tertiary px-2 py-1 text-[10px] disabled:opacity-50">{ATMOSPHERE_KINDS.map(kind => <option key={kind} value={kind}>{t(`atmosphere.labels.${kind}`)}</option>)}</select></label>
        <div className="grid grid-cols-2 gap-1.5">
          {numberInput(t('animator.density'), selectedAtmosphere.density, value => updateLayer(selected.id, layer => ({ ...layer, atmosphere: { ...normalizedAtmosphere(layer.atmosphere), density: Math.round(value) } })), 5, 240, 1, selected.locked)}
          {numberInput(t('animator.speed'), selectedAtmosphere.speed, value => updateLayer(selected.id, layer => ({ ...layer, atmosphere: { ...normalizedAtmosphere(layer.atmosphere), speed: value } })), .05, 4, .05, selected.locked)}
          {numberInput(t('animator.particleSize'), selectedAtmosphere.size, value => updateLayer(selected.id, layer => ({ ...layer, atmosphere: { ...normalizedAtmosphere(layer.atmosphere), size: value } })), .2, 8, .05, selected.locked)}
          {numberInput(t('animator.wind'), selectedAtmosphere.wind, value => updateLayer(selected.id, layer => ({ ...layer, atmosphere: { ...normalizedAtmosphere(layer.atmosphere), wind: value } })), -100, 100, 1, selected.locked)}
        </div>
        <label className="flex items-center justify-between gap-2 text-[9px] text-text-muted">{t('animator.particleColor')}<input aria-label={t('animator.particleColor')} type="color" value={selectedAtmosphere.color} disabled={selected.locked} title={controlReason(selected.locked, 'disabled.unlockLayer')} onChange={event => updateLayer(selected.id, layer => ({ ...layer, atmosphere: { ...normalizedAtmosphere(layer.atmosphere), color: event.target.value } }))} className="h-7 w-12 rounded border border-border bg-bg-tertiary disabled:opacity-50" /></label>
        <p className="text-[8px] text-text-muted">{t('animator.particlesHelp')}</p>
      </div>}
      {selected && isVisualLayer(selected) && selected.type !== 'effect' && <div className="space-y-2 rounded border border-border bg-bg-primary p-2">
        <div className="flex items-center justify-between"><span className="text-[10px] font-medium text-text-secondary">{t('animator.parallax')}</span><span className="text-[9px] text-text-muted">{t('animator.zUnchanged')}</span></div>
        <div className="grid grid-cols-3 gap-1">{(['background', 'midground', 'foreground'] as const).map(preset => <button key={preset} onClick={() => applyParallaxPreset(selected.id, preset)} className={`rounded border px-1 py-1.5 text-[8px] capitalize ${Math.abs((selected.parallax ?? 1) - PARALLAX_PRESETS[preset]) < .001 ? 'border-cyan-300 bg-cyan-400/10 text-cyan-200' : 'border-border text-text-muted hover:border-cyan-400/60'}`}>{t(`animator.parallax${preset[0].toUpperCase()}${preset.slice(1)}` as 'animator.parallaxBackground')}</button>)}</div>
        {numberInput(t('animator.parallaxStrength'), selected.parallax ?? 1, value => updateLayer(selected.id, layer => ({ ...layer, parallax: Math.max(0, Math.min(2, value)) })), 0, 2, .05)}
        <p className="text-[9px] text-text-muted">{t('animator.parallaxHelp')}</p>
      </div>}
      {selected && selectedEffects && <div className="space-y-2 rounded border border-border bg-bg-primary p-2">
        <div className="flex items-center justify-between"><span className="text-[10px] font-medium text-text-secondary">{t('animator.effectsMask')}</span><button type="button" disabled={selected.locked} title={controlReason(selected.locked, 'disabled.unlockLayer')} onClick={() => updateLayer(selected.id, layer => ({ ...layer, effects: undefined }))} className="text-[8px] text-text-muted hover:text-text-primary disabled:opacity-40">{t('animator.reset')}</button></div>
        <div className="grid grid-cols-2 gap-1.5">
          <label className="text-[9px] text-text-muted">{t('animator.blend')}<select aria-label={t('animator.blend')} value={selectedEffects.blendMode} disabled={selected.locked} title={controlReason(selected.locked, 'disabled.unlockLayer')} onChange={event => updateLayerEffects(selected.id, { blendMode: event.target.value as SceneBlendMode })} className="mt-0.5 w-full rounded border border-border bg-bg-tertiary px-1.5 py-1 text-[10px] disabled:opacity-50"><option value="normal">{t('animator.blendNormal')}</option><option value="screen">{t('animator.blendScreen')}</option><option value="multiply">{t('animator.blendMultiply')}</option><option value="overlay">{t('animator.blendOverlay')}</option><option value="lighten">{t('animator.blendLighten')}</option><option value="darken">{t('animator.blendDarken')}</option></select></label>
          <label className="text-[9px] text-text-muted">{t('animator.mask')}<select aria-label={t('animator.mask')} value={selectedEffects.mask} disabled={selected.locked} title={controlReason(selected.locked, 'disabled.unlockLayer')} onChange={event => updateLayerEffects(selected.id, { mask: event.target.value as SceneMask })} className="mt-0.5 w-full rounded border border-border bg-bg-tertiary px-1.5 py-1 text-[10px] disabled:opacity-50"><option value="none">{t('animator.maskRect')}</option><option value="rounded">{t('animator.maskRounded')}</option><option value="ellipse">{t('animator.maskEllipse')}</option></select></label>
        </div>
        {selectedEffects.mask === 'rounded' && numberInput(t('animator.cornerRadius'), selectedEffects.maskRadius, value => updateLayerEffects(selected.id, { maskRadius: value }), 0, 50, 1, selected.locked)}
        <div className="grid grid-cols-2 gap-1.5">{numberInput(t('animator.blur'), selectedEffects.blur, value => updateLayerEffects(selected.id, { blur: value }), 0, 3, .05, selected.locked)}{numberInput(t('animator.glow'), selectedEffects.glow, value => updateLayerEffects(selected.id, { glow: value }), 0, 5, .05, selected.locked)}{numberInput(t('animator.shadow'), selectedEffects.shadow, value => updateLayerEffects(selected.id, { shadow: value }), 0, 8, .1, selected.locked)}{numberInput(t('animator.brightness'), selectedEffects.brightness, value => updateLayerEffects(selected.id, { brightness: value }), 0, 3, .05, selected.locked)}{numberInput(t('animator.contrast'), selectedEffects.contrast, value => updateLayerEffects(selected.id, { contrast: value }), 0, 3, .05, selected.locked)}{numberInput(t('animator.saturation'), selectedEffects.saturation, value => updateLayerEffects(selected.id, { saturation: value }), 0, 4, .05, selected.locked)}{numberInput(t('animator.hue'), selectedEffects.hue, value => updateLayerEffects(selected.id, { hue: value }), -180, 180, 1, selected.locked)}</div>
        <p className="text-[8px] text-text-muted">{t('animator.effectsHelp')}</p>
      </div>}
      {selected && selectedStrip && <div className="space-y-2 rounded border border-fuchsia-400/30 bg-fuchsia-400/[.04] p-2">
        <div className="flex items-center justify-between"><span className="text-[10px] font-medium text-fuchsia-100">{t('animator.infiniteStrip')}</span><label className="flex items-center gap-1 text-[9px] text-text-secondary"><input aria-label={t('animator.enabled')} type="checkbox" checked={selectedStrip.enabled} disabled={selected.locked} title={controlReason(selected.locked, 'disabled.unlockLayer')} onChange={event => updateLayer(selected.id, layer => ({ ...layer, strip: { ...normalizedStrip(layer.strip), enabled: event.target.checked } }))} /> {t('animator.enabled')}</label></div>
        <p className="text-[8px] text-text-muted">{t('animator.stripHelp')}</p>
        <div className="grid grid-cols-2 gap-1.5">
          {numberInput(t('animator.copies'), selectedStrip.count, value => updateLayer(selected.id, layer => ({ ...layer, strip: { ...normalizedStrip(layer.strip), count: Math.round(value) } })), 1, 12, 1, selected.locked)}
          {numberInput(t('animator.spacing'), selectedStrip.spacing, value => updateLayer(selected.id, layer => ({ ...layer, strip: { ...normalizedStrip(layer.strip), spacing: value } })), 2, 200, 1, selected.locked)}
          {numberInput(t('animator.speedPerSec'), selectedStrip.speed, value => updateLayer(selected.id, layer => ({ ...layer, strip: { ...normalizedStrip(layer.strip), speed: value } })), 0, 300, 1, selected.locked)}
          {numberInput(t('animator.startPhase'), selectedStrip.phase, value => updateLayer(selected.id, layer => ({ ...layer, strip: { ...normalizedStrip(layer.strip), phase: value } })), -1000, 1000, 1, selected.locked)}
        </div>
        <label className="text-[9px] text-text-muted">{t('animator.direction')}<select aria-label={t('animator.direction')} value={selectedStrip.direction} disabled={selected.locked} title={controlReason(selected.locked, 'disabled.unlockLayer')} onChange={event => updateLayer(selected.id, layer => ({ ...layer, strip: { ...normalizedStrip(layer.strip), direction: event.target.value as LayerStrip['direction'] } }))} className="mt-0.5 w-full rounded border border-border bg-bg-tertiary px-2 py-1 text-[10px] disabled:opacity-50"><option value="down">{t('animator.dirDown')}</option><option value="up">{t('animator.dirUp')}</option><option value="right">{t('animator.dirRight')}</option><option value="left">{t('animator.dirLeft')}</option></select></label>
        <label className="text-[9px] text-text-muted">{t('animator.seamCover')}<select aria-label={t('animator.seamCover')} value={selectedStrip.seamOccluder.enabled ? selectedStrip.seamOccluder.kind : 'off'} disabled={selected.locked || !selectedStrip.enabled} title={firstControlReason([[selected.locked, 'disabled.unlockLayer'], [!selectedStrip.enabled, 'disabled.stripOff']])} onChange={event => updateLayer(selected.id, layer => ({ ...layer, strip: { ...normalizedStrip(layer.strip), seamOccluder: { ...normalizedStrip(layer.strip).seamOccluder, enabled: event.target.value !== 'off', kind: event.target.value === 'off' ? normalizedStrip(layer.strip).seamOccluder.kind : event.target.value as SeamOccluderKind } } }))} className="mt-0.5 w-full rounded border border-border bg-bg-tertiary px-2 py-1 text-[10px] disabled:opacity-50"><option value="off">{t('animator.off')}</option><option value="pole">{t('animator.seamPole')}</option><option value="lamp">{t('animator.seamLamp')}</option><option value="tree">{t('animator.seamTree')}</option><option value="column">{t('animator.seamColumn')}</option></select></label>
        {selectedStrip.seamOccluder.enabled && <><>{numberInput(t('animator.coverScale'), selectedStrip.seamOccluder.scale, value => updateLayer(selected.id, layer => ({ ...layer, strip: { ...normalizedStrip(layer.strip), seamOccluder: { ...normalizedStrip(layer.strip).seamOccluder, scale: value } } })), .45, 1.8, .05, selected.locked)}</>{numberInput(t('animator.coverOpacity'), selectedStrip.seamOccluder.opacity, value => updateLayer(selected.id, layer => ({ ...layer, strip: { ...normalizedStrip(layer.strip), seamOccluder: { ...normalizedStrip(layer.strip).seamOccluder, opacity: value } } })), .2, 1, .05, selected.locked)}</>}
        <p className="text-[8px] text-text-muted">{t('animator.seamHelp')}</p>
        {selected.type === 'model3d' && selectedStrip.count > 4 && <p className="text-[8px] text-amber-200">{t('animator.glbCap')}</p>}
      </div>}
      </>}
      {selected && <div className="space-y-2 rounded border border-border bg-bg-primary p-2">
        <div className="flex items-center justify-between"><span className="text-[10px] font-medium text-text-secondary">{t('animator.relationship')}</span><span className="text-[8px] text-text-muted">{t('animator.sceneSpace')}</span></div>
        <label className="text-[9px] text-text-muted">{t('animator.behaviour')}<select aria-label={t('animator.behaviour')} value={selected.relationship?.type ?? 'none'} disabled={selected.locked} title={controlReason(selected.locked, 'disabled.unlockLayer')} onChange={event => setLayerRelationship(event.target.value as NonNullable<AnimatorLayer['relationship']>['type'] | 'none')} className="mt-0.5 w-full rounded border border-border bg-bg-tertiary px-2 py-1 text-[10px] disabled:opacity-50"><option value="none">{t('animator.independent')}</option>{selected.type !== 'camera' && <option value="parent">{t('animator.parentChild')}</option>}<option value="follow">{t('animator.followLayer')}</option>{selected.type !== 'camera' && <option value="lookAt">{t('animator.lookAtLayer')}</option>}</select></label>
        {selected.relationship && <>
          <label className="text-[9px] text-text-muted">{t('animator.target')}<select aria-label={t('animator.target')} value={selected.relationship.targetLayerId} disabled={selected.locked} title={controlReason(selected.locked, 'disabled.unlockLayer')} onChange={event => setRelationshipTarget(event.target.value)} className="mt-0.5 w-full rounded border border-border bg-bg-tertiary px-2 py-1 text-[10px] disabled:opacity-50">{relationshipTargets.map(layer => <option key={layer.id} value={layer.id}>{t('animator.targetOption', { name: layer.name, type: layer.type })}</option>)}</select></label>
          {selected.relationship.type === 'follow' && <div className="grid grid-cols-3 gap-1">{numberInput(t('animator.offsetX'), selected.relationship.offsetX ?? 0, value => updateLayer(selected.id, layer => ({ ...layer, relationship: layer.relationship ? { ...layer.relationship, offsetX: value } : undefined })), -200, 200, .5)}{numberInput(t('animator.offsetY'), selected.relationship.offsetY ?? 0, value => updateLayer(selected.id, layer => ({ ...layer, relationship: layer.relationship ? { ...layer.relationship, offsetY: value } : undefined })), -200, 200, .5)}{numberInput(t('animator.strength'), selected.relationship.strength ?? 1, value => updateLayer(selected.id, layer => ({ ...layer, relationship: layer.relationship ? { ...layer.relationship, strength: Math.max(0, Math.min(1, value)) } : undefined })), 0, 1, .05)}</div>}
          {selected.relationship.type === 'lookAt' && numberInput(t('animator.angleOffset'), selected.relationship.rotationOffset ?? 0, value => updateLayer(selected.id, layer => ({ ...layer, relationship: layer.relationship ? { ...layer.relationship, rotationOffset: value } : undefined })), -360, 360, 1)}
          <p className="text-[8px] text-text-muted">{selected.relationship.type === 'parent' ? t('animator.parentHelp') : selected.relationship.type === 'follow' ? t('animator.followHelp') : t('animator.lookAtHelp')}</p>
        </>}
      </div>}
      {selected && isVisualLayer(selected) && selected.animation.orbit && <div className="rounded border border-accent-blue/40 bg-accent-blue/10 p-2 space-y-2">
        <div className="flex items-center justify-between"><span className="text-[10px] font-medium text-accent-blue">{t('animator.orbit')}</span><button onClick={() => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, orbit: undefined } }))} className="text-[9px] text-text-muted hover:text-red-400">{t('animator.remove')}</button></div>
        <label className="text-[10px] text-text-muted">{t('animator.orbitAround')}<select aria-label={t('animator.orbitAround')} value={selected.animation.orbit.targetLayerId} disabled={selected.locked} title={controlReason(selected.locked, 'disabled.unlockLayer')} onChange={event => setOrbitTarget(event.target.value)} className="mt-1 w-full rounded border border-border bg-bg-primary px-2 py-1 text-xs disabled:opacity-50">{scene.layers.filter(layer => layer.id !== selected.id && isVisualLayer(layer) && !dependencyWouldCycle(selected.id, layer.id)).map(layer => <option key={layer.id} value={layer.id}>{t('animator.targetOption', { name: layer.name, type: layer.type })}</option>)}</select></label>
        <div className="grid grid-cols-2 gap-1.5">{numberInput(t('animator.radiusX'), selected.animation.orbit.radiusX, value => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, orbit: layer.animation.orbit ? { ...layer.animation.orbit, radiusX: Math.max(0, value) } : undefined } })), 0, 100, 1)}{numberInput(t('animator.radiusY'), selected.animation.orbit.radiusY, value => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, orbit: layer.animation.orbit ? { ...layer.animation.orbit, radiusY: Math.max(0, value) } : undefined } })), 0, 100, 1)}{numberInput(t('animator.orbitCopies'), selected.animation.orbit.count ?? 1, value => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, orbit: layer.animation.orbit ? { ...layer.animation.orbit, count: Math.round(value) } : undefined } })), 1, 12, 1)}{numberInput(t('animator.turns'), selected.animation.orbit.turns, value => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, orbit: layer.animation.orbit ? { ...layer.animation.orbit, turns: value } : undefined } })), -20, 20, .25)}{numberInput(t('animator.centerOffsetX'), selected.animation.orbit.centerOffsetX ?? 0, value => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, orbit: layer.animation.orbit ? { ...layer.animation.orbit, centerOffsetX: value } : undefined } })), -100, 100, .5)}{numberInput(t('animator.centerOffsetY'), selected.animation.orbit.centerOffsetY ?? 0, value => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, orbit: layer.animation.orbit ? { ...layer.animation.orbit, centerOffsetY: value } : undefined } })), -100, 100, .5)}{numberInput(t('animator.startPhaseDeg'), selected.animation.orbit.phase, value => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, orbit: layer.animation.orbit ? { ...layer.animation.orbit, phase: value } : undefined } })), -360, 360, 5)}<label className="text-[10px] text-text-muted">{t('animator.facing')}<select aria-label={t('animator.facing')} value={selected.animation.orbit.facing ?? 'fixed'} disabled={selected.locked} title={controlReason(selected.locked, 'disabled.unlockLayer')} onChange={event => updateLayer(selected.id, layer => ({ ...layer, animation: { ...layer.animation, orbit: layer.animation.orbit ? { ...layer.animation.orbit, facing: event.target.value as NonNullable<NonNullable<AnimatorLayer['animation']['orbit']>['facing']> } : undefined } }))} className="mt-1 w-full rounded border border-border bg-bg-primary px-2 py-1 text-xs disabled:opacity-50"><option value="fixed">{t('animator.facingFixed')}</option><option value="center">{t('animator.facingCenter')}</option><option value="outward">{t('animator.facingOutward')}</option></select></label></div>
        <p className="text-[9px] text-text-muted">{t('animator.orbitHelp')}</p>
      </div>}
      <div className="border-t border-border pt-3 space-y-2">
        <div className="grid grid-cols-2 gap-1.5">
          <button disabled={!selected} title={controlReason(!selected, 'disabled.selectLayer')} onClick={() => selected && navigator.clipboard.writeText(JSON.stringify({ version: 1, motion: motion(selected) }, null, 2)).then(() => setMessage(t('animator.movementCopied')))} className="rounded border border-border bg-bg-primary py-1.5 text-[10px] flex justify-center gap-1 disabled:opacity-40"><Copy size={11} /> {t('animator.copyMovement')}</button>
          <button onClick={() => void persistScene()} disabled={saving || !scene.layers.length} title={firstControlReason([[saving, 'disabled.waitForSave'], [!scene.layers.length, 'disabled.emptyScene']])} className="rounded bg-accent-blue py-1.5 text-[10px] text-white flex justify-center gap-1 disabled:opacity-40">{saving ? <Loader2 size={11} className="animate-spin" /> : <Film size={11} />} {saving ? t('animator.saving') : t('animator.saveScene')}</button>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button onClick={exportScene} className="rounded border border-border bg-bg-primary py-1.5 text-[10px] flex justify-center gap-1"><Download size={11} /> {t('animator.exportScene')}</button>
          <button onClick={() => setLibraryOpen(true)} className="rounded border border-border bg-bg-primary py-1.5 text-[10px] flex justify-center gap-1"><FolderOpen size={11} /> {t('animator.openScene')}</button>
        </div>
        <input ref={sceneInputRef} aria-label={`${commonT('picker.fromDevice')} · ${t('library.fromJson')}`} type="file" accept="application/json,.json" className="hidden" onChange={event => { const file = event.target.files?.[0]; event.currentTarget.value = ''; if (file) void importSceneFile(file) }} />
        <button onClick={() => setJsonOpen(value => !value)} className="w-full rounded border border-border bg-bg-primary py-1.5 text-[10px] flex justify-center gap-1"><FileJson size={11} /> {jsonOpen ? t('animator.closeJson') : t('animator.jsonTools')}</button>
        {jsonOpen && <div className="space-y-1.5"><textarea aria-label={t('animator.pasteJson')} value={motionText} onChange={event => setMotionText(event.target.value)} placeholder={t('animator.pasteJson')} rows={4} className="w-full rounded border border-border bg-bg-primary p-1.5 text-[9px] font-mono" /><div className="flex gap-1.5"><button disabled={!selected || !motionText.trim()} title={firstControlReason([[!selected, 'disabled.selectLayer'], [!motionText.trim(), 'disabled.writeMotion']])} onClick={() => { try { applyMotion(JSON.parse(motionText.replace(/^\uFEFF/, '').trim())); setMessage(t('animator.movementApplied')) } catch (error) { setMessage(error instanceof Error ? error.message : t('animator.invalidMotionJson')) } }} className="rounded bg-accent-blue px-2 py-1 text-[10px] text-white disabled:opacity-40">{t('animator.applyMovement')}</button><button onClick={() => motionInputRef.current?.click()} className="rounded border border-border px-2 py-1 text-[10px]">{t('animator.loadMovement')}</button></div><input ref={motionInputRef} aria-label={t('animator.loadMovement')} type="file" accept="application/json,.json" className="hidden" onChange={event => { const file = event.target.files?.[0]; event.currentTarget.value = ''; if (file) void loadMotionFile(file) }} /></div>}
        <div className="rounded border border-border bg-bg-primary p-2 text-[9px] text-text-muted whitespace-pre-wrap">{t('animator.motionJsonHelp')}</div>
      </div>
      {message && <p className="text-[10px] text-text-secondary">{message}</p>}
    </aside>
    {userTemplatesOpen && <Scene2DTemplateDialog scene={scene} workspace={workspace} disabled={saving} title={controlReason(saving, 'disabled.waitForSave')} preview={templatePreview} onClose={() => setUserTemplatesOpen(false)}
      onApply={(summary, next) => importScene(JSON.stringify(next), t('animator.templateApplied', { name: summary.title }))} />}
    {templateComposerOpen && <TemplateComposerDialog key={workspace} workspace={workspace} onClose={() => setTemplateComposerOpen(false)} onApply={next => importScene(JSON.stringify(next), t('animator.templateFromLibrary'))} />}
    <SceneAnimatorExplorer
      purpose={assetExplorer}
      models={generatedModels}
      media={generatedMedia}
      visuals={narrativeVisuals}
      audio={generatedAudio}
      names={{ hero: narrativeHero, plate: narrativePlate, prop: narrativeProp, foreground: narrativeForeground }}
      handlers={{
        addLayer: (type, url, name, thumbnail) => {
          const kind = bindKindFromCatalogType(type)
          const live = liveLayerSource()
          const capture = pendingBindRef.current?.kind === kind ? pendingBindRef.current : captureLayerBind(live, kind, pendingBindRef.current?.reassignId ?? reassignId)
          applyLayerSourceCommit(live, capture, catalogLayerOutput(type, url, name, thumbnail), layerBindSink)
          pendingBindRef.current = null
        },
        setHero: setNarrativeHero,
        setPlate: name => { setNarrativePlate(name); setNarrativePlateLoopReady(false) },
        setProp: setNarrativeProp,
        setForeground: setNarrativeForeground,
        attachAudio: (filename, title, kind) => attachSceneAudio(filename, title, kind),
      }}
      onClose={() => { pendingBindRef.current = null; setReassignId(null); setAssetExplorer(null) }}
    />
    <SceneLibraryDialog
      open={libraryOpen}
      workspace={workspace}
      onClose={() => setLibraryOpen(false)}
      onPickFile={() => { setLibraryOpen(false); sceneInputRef.current?.click() }}
      onOpenScene={(next, label) => {
        importScene(JSON.stringify(next), t('animator.openedLabel', { label }))
        setLibraryOpen(false)
      }}
      onOpenWorld3D={(document) => {
        const source = { epoch: galleryWorkspaceEpoch(), workspace: galleryWorkspaceName(useStore.getState()) }
        const current = () => source.epoch === galleryWorkspaceEpoch()
          && source.workspace === galleryWorkspaceName(useStore.getState())
        setLibraryOpen(false)
        useStore.getState().setMediaFilter('world3d')
        void presentSceneDocument('3d', document, current)
      }}
    />
  </div>
}
import { ModelCharacterLink } from '../../features/characters/ModelCharacterLink'
