import type { Scene, SceneLayer } from '../../../types'
import { sceneTimeToLayerTime } from '../../sceneTimeline'
import { actorFrame } from './acting'
import { paintActor } from './figure'
import { lightActor } from './lighting'
import type { LightSource } from './reflections'
import { paintPlate } from './plates'
import type { Ctx } from './ink'
import { clipsToLayer, hasCanvasFilterEffects } from '../layerStyle'
import type { LayerEffects } from '../types'

// A canvas filter acts on each individual path. Composite the whole cel once for non-default
// filters, opacity and blend modes, and skip the expensive identity CSS filter in the common case.
const planes = new WeakMap<HTMLCanvasElement, Ctx>()
function planeFor(canvas: HTMLCanvasElement): Ctx {
  const found = planes.get(canvas)
  if (found && found.canvas.width === canvas.width && found.canvas.height === canvas.height) return found
  const plane = document.createElement('canvas')
  plane.width = canvas.width
  plane.height = canvas.height
  const ctx = plane.getContext('2d')
  if (!ctx) throw new Error('Unable to allocate cel compositing surface.')
  planes.set(canvas, ctx)
  return ctx
}
export function drawCelLayer(c: Ctx, scene: Scene, layer: SceneLayer, seconds: number,
                             width: number, height: number, effects: LayerEffects, lights: LightSource[] = []) {
  if (!c.globalAlpha) return
  if (!hasCanvasFilterEffects(effects)) c.filter = 'none'
  const lit = layer.cel?.kind === 'actor' && (layer.cel.lighting || (layer.cel.reflectedLight && lights.length))
  if (!lit && c.filter === 'none' && c.globalAlpha === 1 && c.globalCompositeOperation === 'source-over') {
    paintCel(c, scene, layer, seconds, width, height)
    return
  }
  const plane = planeFor(c.canvas)
  plane.resetTransform()
  plane.clearRect(0, 0, c.canvas.width, c.canvas.height)
  plane.setTransform(c.getTransform())
  paintCel(plane, scene, layer, seconds, width, height, lights)
  c.resetTransform()
  c.drawImage(plane.canvas, 0, 0)
}

/** One shared clock and brush for the live stage, review thumbnails and both MP4 renderers. */
export function paintCel(c: Ctx, scene: Scene, layer: SceneLayer, seconds: number,
                         width: number, height: number, lights: LightSource[] = []) {
  const cel = layer.cel
  if (!cel || width <= 0 || height <= 0 || c.globalAlpha <= 0) return
  c.save()
  c.translate(0, -height * .5)
  c.scale(height / 1000, height / 1000)
  c.lineCap = 'round'
  c.lineJoin = 'round'
  const span = 1000 * width / height
  if (clipsToLayer(layer, 'none')) {
    c.beginPath()
    c.rect(-span / 2, 0, span, 1000)
    c.clip()
  }
  if (cel.kind === 'actor') {
    c.save()
    const pose = actorFrame(cel, layer, seconds, scene.fps ?? 30, scene.audioTracks)
    paintActor(c, cel, pose)
    c.restore()
    if (cel.lighting || (cel.reflectedLight && lights.length)) {
      lightActor(c, planeFor(c.canvas), cel, seconds, pose, lights)
    }
  } else paintPlate(c, cel, cel.reducedMotion ? 0 : sceneTimeToLayerTime(layer, seconds), span)
  c.restore()
}
