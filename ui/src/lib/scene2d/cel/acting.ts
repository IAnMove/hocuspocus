import type { Scene, SceneLayer } from '../../../types'
import { cueAt } from '../../../features/scene3d/speech/track'
import { sceneTimeToLayerTime } from '../../sceneTimeline'
import type { Viseme } from '../../../features/scene3d/speech/types'
import type { Action, Actor, Beat } from './contract'

export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const clamp = (x: number) => Math.min(1, Math.max(0, x))
export function smooth(t: number) { const u = clamp(t); return u * u * (3 - 2 * u) }
export const wrap = (t: number) => t - Math.floor(t)
export const TAU = Math.PI * 2
export const DEG = Math.PI / 180
/** Drop from a standing hip to a seat. The leg solver takes the same distance from the shin target. */
export const SEAT_DROP = 188

// The upper arm and forearm use independent world angles, in degrees from down towards screen right.
// Far sleeve first, then the foreground arm. Limbs rotate at their actual seams.
type Pose = [lean: number, tilt: number, far: number, elbow: number, near: number, wrist: number]
const poses: Record<Action, Pose> = {
  rest: [0, 0, 12, 8, -9, 6],
  nod: [2, 1, 10, 4, -10, 5],
  listen: [4, 6, 12, 10, -38, 156],
  heart: [3, 5, 6, 7, -15, 128],
  point: [6, -4, 11, 0, 78, 99],
  reach: [7, -2, 8, 8, 50, 93],
  wave: [-3, -5, 11, 8, -78, 166],
  brace: [-8, -6, 23, 149, -29, 144],
  walk: [4, -3, 10, 34, -9, 16],
  run: [21, -16, 5, 103, 1, 99],
  jump: [6, -4, 12, 8, -9, 6],
}
export const neutralBeat: Required<Beat> = { time: 0, transition: .32, action: 'rest', view: 'front', expression: 'neutral', lookX: 0, lookY: 0, eyelids: 0 }
export function actingAt(actor: Actor, seconds: number) {
  let prev = neutralBeat
  let next = neutralBeat
  for (const beat of actor.beats ?? []) {
    if (beat.time > seconds + 1e-8) break
    prev = next
    next = { ...prev, transition: neutralBeat.transition, ...beat }
  }
  return { prev, next }
}

/** Squash on the ground, constant horizontal speed in flight, then absorb the landing. */
export function jump(age: number) {
  const u = clamp((age - .25) / .75)
  const arc = 4 * u * (1 - u)
  const load = Math.sin(Math.PI * smooth(age / .25))
  const impact = Math.sin(Math.PI * clamp((age - 1) / .32))
  return { distance: u * 467, lift: arc * 201, arc, load, impact }
}
function jumpPose(age: number): Pose {
  const { arc, load, impact } = jump(age)
  const bend = load + impact
  const reach = smooth((age - .14) / .27) * (1 - smooth((age - .78) / .43))
  return [bend * 25 + arc * 12, -arc * 25 - bend * 12, 12 - 68 * reach - 40 * load, 8 - 19 * reach, -9 + reach * 118 - 36 * load, 6 + reach * 118 + impact * 42]
}
function seatPose(values: Pose, action: Action) {
  // Let the wrists settle on the lap between gestures.
  if (action !== 'brace') { values[2] = 18; values[3] = 67 }
  if (action === 'rest' || action === 'nod') { values[4] = 29; values[5] = 65 }
}
function poseAt({ action, lookY }: Required<Beat>, age: number, still: boolean, seated: boolean): Pose {
  if (seated && ['walk', 'run', 'jump'].includes(action)) action = 'rest'
  const values: Pose = [...poses[action]]
  if (seated) seatPose(values, action)
  // Follow the eye line. Aiming at a reflection and at a shooting star need different silhouettes.
  if (action === 'point' || action === 'reach') {
    values[4] -= lookY * 27
    values[5] -= lookY * 41
  }
  if (still) return values
  if (action === 'jump') return jumpPose(age)
  if (action === 'wave') values[5] += Math.sin(age * 11) * 18
  if (action === 'nod') values[1] += 14 * Math.sin(clamp(age / .68) * Math.PI) ** 2
  if (action === 'run' || action === 'walk') {
    const run = action === 'run'
    const arc = Math.cos(age * TAU / (run ? .60 : 1)) * (run ? 57 : 28)
    values[2] += arc
    values[3] += arc * .84
    values[4] -= arc
    values[5] -= arc * .84
  }
  return values
}

function actingPose(actor: Actor, t: number, still: boolean) {
  const { prev, next } = actingAt(actor, t)
  const age = Math.max(0, t - next.time)
  const strideTime = gaitAge(actor, t)
  const a = poseAt(prev, prev.action === next.action ? strideTime : t - prev.time, still, !!actor.seated)
  const b = poseAt(next, strideTime, still, !!actor.seated)
  const phase = !next.transition || !next.time || still ? 1 : clamp(age / (next.action === 'jump' ? Math.min(next.transition, .15) : next.transition))
  // Eyes lead, the head follows, the wrist settles last. A small counter-move prepares a large arm gesture.
  const aim = smooth(phase * 2.45)
  const turn = smooth(phase * 1.27)
  const release = smooth(phase) - Math.sin(Math.PI * clamp(phase * 4)) * .055 + .043 * Math.sin(Math.PI * clamp((phase - .62) / .38))
  const pose = a.map((n, i) => mix(n, b[i], i < 2 ? turn : release))
  const side = actor.facing === 'left' ? -1 : 1
  const gazeX = mix(prev.lookX, next.lookX, aim) * side
  const gazeY = mix(prev.lookY, next.lookY, aim)
  const yaw = mix(prev.lookX, next.lookX, turn) * side
  pose[1] += mix(prev.lookY, next.lookY, turn) * 10
  const eyelids = mix(prev.eyelids, next.eyelids, aim)
  return { pose, gazeX, gazeY, yaw, side, beat: next, strideTime, age, phase, eyelids }
}

type Tracks = Scene['audioTracks']
/** Dialogue follows the sound clip when the editor moves it. Muted, replaced and removed takes stay silent. */
export function celMouth(actor: Actor, local: number, seconds: number, tracks: Tracks): Viseme {
  if (!actor.speech?.length) return cueAt(actor.cues ?? [], local)
  for (const voice of actor.speech) {
    const track = tracks?.find(item => item.id === voice.trackId && item.filename === voice.filename)
    if (!track || track.volume <= 0 || seconds < track.startTime) continue
    const mouth = cueAt(voice.cues, seconds - track.startTime)
    if (mouth !== 'rest') return mouth
  }
  return 'rest'
}
function blinkAt(t: number, seed: number) {
  const interval = 3.08 + wrap(seed * .618) * 1.99
  const age = wrap(t / interval + seed * .254 + .16) * interval
  const eye = (delay: number) => smooth((age - delay) / .067) * (1 - smooth((age - delay - .071) / .105))
  return Math.max(eye(0), Math.floor((t / interval + seed * .254 + .16)) % 3 === 1 ? eye(.25) : 0)
}
export function actorFrame(actor: Actor, layer: SceneLayer, seconds: number, fps: number, tracks?: Tracks) {
  const local = sceneTimeToLayerTime(layer, seconds)
  const step = (actor.exposure ?? 2) / fps
  const t = Math.floor(local / step + 1e-7) * step
  const seed = actor.seed ?? 1
  const still = actor.reducedMotion === true
  const p = actingPose(actor, t, still)
  const clock = still ? 0 : t
  const breeze = (actor.wind ?? .65) * p.side
  const wind = still ? 0 : breeze * (1 + .26 * Math.sin(clock * 4.12 + seed) + .18 * Math.sin(clock * 7.19))
  const breath = still ? 0 : Math.sin(clock * 2 + seed) * 2.7
  const blink = Math.max(p.eyelids, still ? 0 : blinkAt(t, seed))
  // A cut to a reverse angle follows the scene clock even when the pose holds for two or three frames.
  const view = actingAt(actor, local).next.view
  const mouth = view === 'back' ? 'rest' : celMouth(actor, local, seconds, tracks)
  return { ...p, beat: { ...p.beat, view }, t: clock, wind, breath, blink, mouth, still, sink: actor.seated ? SEAT_DROP : 0 }
}
export type Acting = ReturnType<typeof actorFrame>

/** An arm also needs to keep its oscillation when only the facial expression changes. */
export function gaitAge(actor: Actor, t: number) {
  let start = 0, previous: Action = 'rest'
  for (const beat of actor.beats ?? []) {
    if (beat.time > t) break
    const action: Action = beat.action ?? previous
    if (action !== previous) start = beat.time
    previous = action
  }
  return actor.reducedMotion ? 0 : Math.max(0, t - start)
}
