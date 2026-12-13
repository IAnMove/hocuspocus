/** Motion, camera and atmosphere presets shared by the planner, schema and compiler. */
import atmospheres from '../../../../app/shared/atmospheres.json' with { type: 'json' }
import motionPresets from '../../../../app/shared/motion_presets.json' with { type: 'json' }
import type { SceneAtmosphereKind, SceneCurve, SceneLayer } from '../../types'

type MotionPreset = {
  start: { x: number; y: number; scale: number; opacity?: number; rotation?: number }
  end: { x: number; y: number; scale: number; opacity?: number; rotation?: number }
  duration: number
  spin: boolean
  curve: SceneCurve
}

export const CURVES: readonly SceneCurve[] = ['linear', 'ease', 'dramatic', 'bounce', 'hold']
type RawMotion = {
  id: string
  kind: string
  start: MotionPreset['start']
  end: MotionPreset['end']
  duration: number
  spin: boolean
  curve: string
  shake?: { amount: number; frequency: number; seed?: number }
}
type RawAtmosphere = { id: string; density: number; speed: number; size: number; wind: number; color: string }

const motionPreset = (entry: RawMotion): MotionPreset => {
  if (!CURVES.includes(entry.curve as SceneCurve)) throw new Error(`Unknown motion curve: ${entry.id}`)
  return { start: entry.start, end: entry.end, duration: entry.duration, spin: entry.spin, curve: entry.curve as SceneCurve }
}

const motionOf = (kind: string) => (motionPresets.entries as RawMotion[]).filter(entry => entry.kind === kind)

export const RECIPE_MOTION_PRESETS: Record<string, MotionPreset> = Object.fromEntries(
  motionOf('motion').map(entry => [entry.id, motionPreset(entry)]),
)

export const RECIPE_CAMERA_PRESETS: Record<string, MotionPreset & { shake?: { amount: number; frequency: number; seed?: number } }> = Object.fromEntries(
  motionOf('camera').map(entry => [entry.id, { ...motionPreset(entry), ...(entry.shake ? { shake: entry.shake } : {}) }]),
)

const atmosphereEntries = atmospheres.entries as RawAtmosphere[]
export const ATMOSPHERE = atmosphereEntries.map(entry => entry.id) as SceneAtmosphereKind[]
export const ATMOSPHERE_DEFAULTS = Object.fromEntries(atmosphereEntries.map(entry => [entry.id, {
  kind: entry.id as SceneAtmosphereKind,
  density: entry.density,
  speed: entry.speed,
  size: entry.size,
  wind: entry.wind,
  color: entry.color,
}])) as Record<SceneAtmosphereKind, NonNullable<SceneLayer['atmosphere']>>
