import { createRoot } from 'react-dom/client'
import '../../i18n'
import '../../index.css'
import { Scene3DStage, type Scene3DStageHandle } from './Scene3DStage'
import { parseScene3DDocument } from './document'
import { assertLiveContext } from './contextGuard'
import { waitForWorld3DAssets } from './exportFlow'
import { startWorld3DExport, finishWorld3DExport, paintWorld3DExportFrame } from './exportLock'
import { scene3dPlaybackSpeed } from './clock'
import { paintSceneFx } from '../sceneFx/paint'
import { ensureTextFonts, paintKineticTexts, paintSceneLyrics } from '../../lib/kineticText'
import { paintClipNumber } from './performance'
import { mixSceneSpeech } from './speech/audio'
import { sceneAudioWavDataUrl } from '../sceneFx/audioExport'
import { FrameAccumulator, motionBlurOf, renderQualityOf, subframeTimes, type MotionBlur } from './exportQuality'
import { heldFrameTime, holdBlock, motionStepOf, shiftHeldFrame, stopMotionJitterOf, stopMotionOffset } from '../stopMotion'
import { checkGeometry, geometrySampleTimes, restContacts, type GeometryReport, type GeometrySample } from './geometryChecks'
import type { Scene3DDocument } from './types'

/** The export plan: output size, plus the supersampling and MSAA of the quality level. A template
 * thumbnail plan adds `placeholders` (empty slots drawn as in the editor). */
type Size = { width: number; height: number; fps?: number; supersample?: number; samples?: number; subframes?: number; shutter?: number; placeholders?: boolean }
type Renderer = {
  load: (raw: unknown, size: Size) => Promise<void>
  frame: (seconds: number) => Promise<string>
  audio: () => Promise<string>
  checkGeometry: () => Promise<GeometryReport>
  dispose: () => void
}
declare global { interface Window { __world3dExport: Renderer } }

const root = createRoot(document.getElementById('root')!)
let stage: Scene3DStageHandle | null = null
let snapshot: Scene3DDocument | null = null
let blur: MotionBlur = motionBlurOf(null)
let fps = 30
/** The stage's own WebGL canvas, as the last paint returned it. */
let painted: HTMLCanvasElement | null = null
const canvas = document.createElement('canvas')

/** Paint one moment and copy it before anything else can run; a lost context must never pass as a black picture. */
function copyStage(context: CanvasRenderingContext2D, time: number) {
  painted = paintWorld3DExportFrame(stage!, snapshot!, time)
  context.drawImage(painted, 0, 0, canvas.width, canvas.height)
  assertLiveContext(painted, time)
}

/** Paint each subframe at the output size and average them; overlays are painted once, after. */
async function paintBlurred(context: CanvasRenderingContext2D, times: number[]) {
  const accumulator = new FrameAccumulator(canvas.width * canvas.height * 4)
  for (const time of times) {
    await stage!.prepareFrame?.(time, snapshot!)
    copyStage(context, time)
    accumulator.add(context.getImageData(0, 0, canvas.width, canvas.height).data)
  }
  const image = context.createImageData(canvas.width, canvas.height)
  image.data.set(accumulator.result())
  context.putImageData(image, 0, 0)
}

window.__world3dExport = {
  async load(raw, size) {
    const scene = parseScene3DDocument(raw)
    if (!scene) throw new Error('Invalid World3D snapshot')
    root.render(<Scene3DStage ref={value => { stage = value }} document={scene} sceneSeconds={0} editing={false} />)
    const deadline = Date.now() + 25000
    while (!stage) {
      if (Date.now() > deadline) throw new Error('World3D stage did not mount')
      await new Promise(resolve => setTimeout(resolve, 20))
    }
    // Load props and resources before locking the stage for deterministic export.
    await waitForWorld3DAssets(stage, scene, 90000)
    await ensureTextFonts(scene.texts)
    snapshot = startWorld3DExport(stage, scene, size, renderQualityOf(size))
    blur = motionBlurOf(size)
    fps = size.fps ?? 30
    canvas.width = size.width
    canvas.height = size.height
    // Blurred frames read back every subframe; a sharp export keeps the default canvas.
    canvas.getContext('2d', { willReadFrequently: blur.subframes > 1 })
  },
  async frame(seconds) {
    if (!stage || !snapshot) throw new Error('Load a World3D snapshot first')
    const speed = scene3dPlaybackSpeed(snapshot.playbackSpeed)
    const played = seconds * speed
    const step = motionStepOf(snapshot.motionStep)
    const time = step ? heldFrameTime(played, fps, step) : played
    const context = canvas.getContext('2d')!
    // A supersampled stage is larger than the output; scale it down with the high-quality filter.
    context.imageSmoothingQuality = 'high'
    // A hold is one picture. Blur would smear it, so it stays on the sharp path.
    if (blur.subframes > 1 && !step) {
      await paintBlurred(context, subframeTimes(time, blur, speed / fps, snapshot.duration))
    } else {
      await stage.prepareFrame?.(time, snapshot)
      copyStage(context, time)
    }
    paintSceneFx(context, canvas.width, canvas.height, time, snapshot.sfx)
    paintKineticTexts(context, canvas.width, canvas.height, time, snapshot.texts)
    paintSceneLyrics(context, canvas.width, canvas.height, time, snapshot.lyrics)
    paintClipNumber(context, canvas.width, canvas.height, snapshot.clipNumber)
    const jitter = stopMotionJitterOf(snapshot.stopMotionJitter)
    if (step && jitter > 0) shiftHeldFrame(context, canvas.width, canvas.height, stopMotionOffset(holdBlock(time, fps, step), jitter))
    const png = canvas.toDataURL('image/png')
    assertLiveContext(painted, time)   // the loss can reach the page after the copy
    return png
  },
  /** The same mix as the browser export (voices, soundtrack, sound effects), as a WAV data URL; '' when silent. */
  async audio() {
    if (!snapshot) throw new Error('Load a World3D snapshot first')
    assertLiveContext(painted, snapshot.duration)   // asked for after the last frame
    const buffer = await mixSceneSpeech(snapshot)
    return buffer ? sceneAudioWavDataUrl(buffer) : ''
  },
  /** Geometry warnings over the shot, before any frame is rendered. The stage is a pure function of time,
   * so sampling here does not change the frames that follow. */
  async checkGeometry() {
    if (!stage || !snapshot) throw new Error('Load a World3D snapshot first')
    const samples: GeometrySample[] = []
    for (const time of geometrySampleTimes(snapshot.duration)) {
      await stage.prepareFrame?.(time, snapshot)
      const sample = stage.geometrySample?.(time, snapshot)
      if (sample) samples.push(sample)
    }
    return checkGeometry(samples, restContacts(snapshot.slots))
  },
  dispose() {
    if (stage && snapshot) finishWorld3DExport(stage)
    root.unmount()
    snapshot = null
  },
}
