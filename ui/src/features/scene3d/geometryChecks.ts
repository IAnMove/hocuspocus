/** Geometry warnings before a render: characters under the floor or floating, bodies through props or
 * each other, the camera inside a model, characters out of frame. They only warn; nothing is blocked.

Samples come from the stage (`geometrySample`): world boxes of every loaded model at one scene time.
This module only reads them, so it runs anywhere and is the same in the browser and the server render.
*/
import type { Scene3DSlot, Vec3 } from './types'

export type GeometryPart = { min: Vec3; max: Vec3 }
export type GeometrySlotSample = {
  id: string
  /** Animated models; static models are props. */
  character: boolean
  /** The ground under the slot, and whether the scene means it to stand there. */
  ground: number
  onFloor: boolean
  min: Vec3
  max: Vec3
  /** Solid parts of a static model, excluding ground. A single box can include large empty spaces. */
  parts?: GeometryPart[]
  /** Any part of the box is inside the camera frustum. */
  visible: boolean
}
export type GeometrySample = { t: number; camera: Vec3; slots: GeometrySlotSample[] }
export type GeometryCode = 'below_floor' | 'floating' | 'intersects' | 'camera_inside' | 'out_of_frame' | 'hidden'
export type GeometryWarning = {
  code: GeometryCode
  severity: 'watch' | 'fail'
  slot: string
  other?: string
  start: number
  end: number
  detail: string
}
export type GeometryReport = { verdict: 'ok' | 'watch' | 'fail'; samples: number; warnings: GeometryWarning[] }

const BELOW = 0.02          // of the character's height under its ground
const FLOAT = 0.04          // of the character's height over its ground
const FLOAT_HOLD = 0.6      // seconds in the air before it is floating rather than a jump
const OVERLAP = 0.25        // of the smaller box's volume shared with another body
const OUT_HOLD = 0.5        // seconds out of frame before it is worth a warning
const HIDDEN_HOLD = 0.5     // seconds behind something before it is worth a warning
const SIGHT_HEIGHTS = [0.9, 0.7, 0.5]   // of the character's height: the head, the chest and the waist
const SEVERITY: Record<GeometryCode, 'watch' | 'fail'> = {
  below_floor: 'fail', camera_inside: 'fail', floating: 'watch', intersects: 'watch', out_of_frame: 'watch', hidden: 'watch',
}

/** Sample times: every quarter second, at most 240 samples, always including the last moment. */
export function geometrySampleTimes(duration: number): number[] {
  const step = Math.max(0.25, duration / 240)
  const times: number[] = []
  for (let t = 0; t < duration; t += step) times.push(Math.round(t * 1000) / 1000)
  times.push(duration)
  return times
}

/** Bodies seated with `rest` (`world3d.scene.patch`): the seat and the table they rest on or at, by id. Their boxes overlap
 * by design; the server's joint-based contact check (`layout.contacts`) judges those pairs instead. */
export function restContacts(slots: readonly Pick<Scene3DSlot, 'id' | 'rest'>[] | undefined): Record<string, string[]> {
  const found: Record<string, string[]> = {}
  for (const slot of slots ?? []) {
    if (slot.rest?.on) found[slot.id] = [slot.rest.on, ...(slot.rest.at ? [slot.rest.at] : [])]
  }
  return found
}

export function checkGeometry(samples: readonly GeometrySample[], rests: Record<string, string[]> = {}): GeometryReport {
  const flags = new Map<string, { code: GeometryCode; slot: string; other?: string; times: number[]; detail: string }>()
  const flag = (code: GeometryCode, slot: string, t: number, detail: string, other?: string) => {
    const key = `${code}\0${slot}\0${other ?? ''}`
    const entry = flags.get(key) ?? { code, slot, other, times: [], detail }
    entry.times.push(t)
    flags.set(key, entry)
  }
  for (const raw of samples) {
    const sample = withoutPlaces(raw)
    for (const slot of sample.slots) {
      checkGround(slot, sample.t, flag)
      if (slot.character && !slot.visible) flag('out_of_frame', slot.id, sample.t, 'the character is outside the camera view')
      if (containsCamera(sample.camera, slot)) flag('camera_inside', slot.id, sample.t, 'the camera is inside this model')
    }
    checkOverlaps(sample, flag, rests)
    checkHidden(sample, flag)
  }
  const step = stepOf(samples)
  const warnings = [...flags.values()].flatMap(entry => intervals(entry.times, step)
    .filter(([start, end]) => long(entry.code, end - start + step))
    .map(([start, end]) => ({ code: entry.code, severity: SEVERITY[entry.code], slot: entry.slot, ...(entry.other ? { other: entry.other } : {}), start, end, detail: entry.detail })))
  warnings.sort((a, b) => a.start - b.start || a.code.localeCompare(b.code))
  const verdict = warnings.some(item => item.severity === 'fail') ? 'fail' : warnings.length ? 'watch' : 'ok'
  return { verdict, samples: samples.length, warnings }
}

/** A part around both the camera and a character is the place they are in (a room or a street in one mesh), not an obstacle. */
function withoutPlaces(sample: GeometrySample): GeometrySample {
  const middles = sample.slots.filter(slot => slot.character)
    .map(({ min, max }): Vec3 => [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2])
  const place = (part: GeometryPart) => inside(sample.camera, part, 0) && middles.some(middle => inside(middle, part, 0))
  return { ...sample, slots: sample.slots.map(slot => slot.parts?.some(place) ? { ...slot, parts: slot.parts.filter(part => !place(part)) } : slot) }
}

type Flag = (code: GeometryCode, slot: string, t: number, detail: string, other?: string) => void

function checkGround(slot: GeometrySlotSample, t: number, flag: Flag) {
  if (!slot.character || !slot.onFloor) return
  const height = Math.max(1e-6, slot.max[1] - slot.min[1])
  const gap = slot.min[1] - slot.ground
  if (gap < -BELOW * height) flag('below_floor', slot.id, t, 'part of the character is under the floor')
  else if (gap > FLOAT * height) flag('floating', slot.id, t, 'the character does not touch the floor')
}

function checkOverlaps(sample: GeometrySample, flag: Flag, rests: Record<string, string[]>) {
  const { slots } = sample
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      const a = slots[i], b = slots[j]
      if (!a.character && !b.character) continue
      if (rests[a.id]?.includes(b.id) || rests[b.id]?.includes(a.id)) continue
      if (bodiesOverlap(a, b)) {
        const [body, other] = a.character ? [a, b] : [b, a]
        flag('intersects', body.id, sample.t, 'this body goes through another model', other.id)
      }
    }
  }
}

/** A visible character whose head, chest and waist are all behind other models. */
function checkHidden({ camera, slots, t }: GeometrySample, flag: Flag) {
  for (const slot of slots) {
    if (!slot.character || !slot.visible) continue
    const middle = (axis: number) => (slot.min[axis] + slot.max[axis]) / 2
    const targets = SIGHT_HEIGHTS.map((share): Vec3 => [middle(0), slot.min[1] + (slot.max[1] - slot.min[1]) * share, middle(2)])
    const others = slots.filter(other => other.id !== slot.id)
    const blockers = targets.map(target => others.find(other => blocksSight(camera, target, other)))
    if (blockers.every(Boolean)) flag('hidden', slot.id, t, 'something stands between the camera and this character', blockers[0]!.id)
  }
}

/** Only solid parts block. A model without parts is one loose box, and a box around either end (a room, a street) is not in between. */
function blocksSight(camera: Vec3, target: Vec3, other: GeometrySlotSample): boolean {
  return (other.parts ?? []).some(part => !inside(camera, part, 0) && !inside(target, part, 0) && crosses(camera, target, part))
}

function crosses(from: Vec3, to: Vec3, box: GeometryPart): boolean {
  let enter = 0, leave = 1
  for (let axis = 0; axis < 3; axis++) {
    const step = to[axis] - from[axis]
    if (Math.abs(step) < 1e-9) {
      if (from[axis] < box.min[axis] || from[axis] > box.max[axis]) return false
      continue
    }
    const a = (box.min[axis] - from[axis]) / step, b = (box.max[axis] - from[axis]) / step
    enter = Math.max(enter, Math.min(a, b))
    leave = Math.min(leave, Math.max(a, b))
  }
  return enter < leave
}

function containsCamera(camera: Vec3, slot: GeometrySlotSample) {
  return slot.parts?.some(part => inside(camera, part, .05)) ?? inside(camera, slot, .05)
}

function bodiesOverlap(a: GeometrySlotSample, b: GeometrySlotSample) {
  // At least one of the two is an animated body, so only one has static parts.
  if (a.parts) return a.parts.some(part => sharedShare(part, b) > OVERLAP)
  if (b.parts) return b.parts.some(part => sharedShare(a, part) > OVERLAP)
  return sharedShare(a, b) > OVERLAP
}

function sharedShare(a: GeometryPart, b: GeometryPart): number {
  let shared = 1
  for (let axis = 0; axis < 3; axis++) shared *= Math.max(0, Math.min(a.max[axis], b.max[axis]) - Math.max(a.min[axis], b.min[axis]))
  return shared / Math.max(1e-9, Math.min(volume(a), volume(b)))
}

function volume(box: GeometryPart): number {
  return Math.max(0, box.max[0] - box.min[0]) * Math.max(0, box.max[1] - box.min[1]) * Math.max(0, box.max[2] - box.min[2])
}

function inside(point: Vec3, box: GeometryPart, shrink: number): boolean {
  for (let axis = 0; axis < 3; axis++) {
    const margin = (box.max[axis] - box.min[axis]) * shrink
    if (point[axis] < box.min[axis] + margin || point[axis] > box.max[axis] - margin) return false
  }
  return true
}

function stepOf(samples: readonly GeometrySample[]): number {
  return samples.length > 1 ? Math.max(1e-3, samples[1].t - samples[0].t) : 0.25
}

/** Consecutive flagged sample times merged into [start, end] runs. */
function intervals(times: readonly number[], step: number): [number, number][] {
  const runs: [number, number][] = []
  for (const t of times) {
    const last = runs[runs.length - 1]
    if (last && t - last[1] <= step * 1.5) last[1] = t
    else runs.push([t, t])
  }
  return runs
}

function long(code: GeometryCode, length: number): boolean {
  if (code === 'floating') return length >= FLOAT_HOLD
  if (code === 'out_of_frame') return length >= OUT_HOLD
  if (code === 'hidden') return length >= HIDDEN_HOLD
  return true
}
