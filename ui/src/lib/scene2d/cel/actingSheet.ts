import type { Scene } from '../../../types'
import type { AnimatorLayer, AnimatorScene } from '../types'
import { actorFrame } from './acting'
import type { Actor } from './contract'
import { paintActor } from './figure'
import { lastPicture } from './shots'
import { actorOffset } from './stride'

export type Take = { scene: AnimatorScene; layer: AnimatorLayer; actor: Actor; seconds: number }
export const TILE = { width: 672, height: 960 }
export const MAX_TILES = 24
const scale = 1320

/** Sample the actor in scene time (voice and layer offsets included).
 * A sheet holds at most 4032 x 3840 pixels, even for a 4K scene. */
export function sheetPlan(take: Take, requested = MAX_TILES, hold?: number) {
  const { scene, actor, seconds } = take
  const fps = scene.fps ?? 30
  const last = Math.max(0, lastPicture(fps * scene.duration))
  const first = Math.max(0, Math.min(last, Math.round(seconds * fps)))
  const speaking = actor.speech?.length || actor.cues?.length
  const step = hold === 1 || hold === 2 || hold === 3 ? hold : speaking ? 1 : actor.exposure ?? 2
  const limit = Math.min(MAX_TILES, Math.ceil((last + 1 - first) / step))
  const count = Math.min(limit, Math.max(1, Math.round(requested)))
  const columns = Math.min(count, 6), rows = Math.ceil(count / columns)
  const duration = Math.max(.1, Math.min(count * step, last + 1 - first) / fps)
  const samples = Array.from({ length: count }, (_, i) => (first + i * step) / fps)
  return { first, columns, rows, step, limit, count, duration, samples, fps: fps / step }
}
export type SheetPlan = ReturnType<typeof sheetPlan>

function acting({ actor, scene, layer }: Take, time: number) {
  return actorFrame(actor, layer, time, scene.fps ?? 30, scene.audioTracks)
}

/** The horizontal path belongs to the new shot. Keep the vertical jump
 * relative to the feet, so the ground stays on the same scanline. */
export function paintPose(c: CanvasRenderingContext2D, take: Take, time: number, x: number, y: number, height: number) {
  const width = height * TILE.width / TILE.height
  const offset = actorOffset(take.layer, time, take.scene.fps ?? 30)
  c.save()
  c.beginPath()
  c.rect(x, y, width, height)
  c.clip()
  c.translate(x + width / 2, y + height * .2)
  c.scale(height / scale, height / scale)
  c.translate(0, offset?.y ?? 0)
  c.lineCap = c.lineJoin = 'round'
  paintActor(c, take.actor, acting(take, time))
  c.restore()
}

export function sheetIndex(take: Take, plan: SheetPlan, image: string) {
  const { columns, rows, count, fps, duration } = plan
  return {
    version: 1, image, cellWidth: TILE.width, cellHeight: TILE.height, columns, rows, count, fps, duration,
    anchor: { x: TILE.width / 2, y: TILE.height * (.2 + 963 / scale) },
    frames: plan.samples.map((time, i) => {
      const { mouth, beat } = acting(take, time)
      return { frame: i, time: i / fps, x: i % columns * TILE.width, y: Math.floor(i / columns) * TILE.height,
        width: TILE.width, height: TILE.height, mouth, view: beat.view, action: beat.action, expression: beat.expression }
    }),
  }
}

/** Build a fresh, silent, single-layer document. Nothing from the source
 * soundtrack, captions or other characters is copied into the archive. */
export function sheetScene(take: Take, plan: SheetPlan, workspace: string, stem: string): Scene {
  const { columns, rows, count, fps, duration } = plan
  const file = (suffix: string) => '/api/v1/file/' + stem + suffix + '?workspace=' + encodeURIComponent(workspace)
  const position = { x: 50, y: 50, scale: 1 }
  return {
    version: 1, name: take.layer.name, width: take.scene.width, height: take.scene.height, duration,
    fps: take.scene.fps ?? 30, generationPolicy: 'provided_only',
    layers: [{
      id: 'actor', type: 'image', source: file('-pose.png'), name: take.layer.name, z: 0, visible: true,
      transform: { ...position, opacity: 1 }, animation: { start: position, end: position, duration, curve: 'linear' },
      sequence: { kind: 'sheet', source: file('-sheet.png'), columns, rows, count, fps, loop: 'once' },
    }],
  }
}
