/** A cel is artwork, not a media URL. A complete scene remains a regular Video 2D document. */
import { EXPRESSIONS, VISEMES, type Expression, type MouthCue } from '../../../features/scene3d/speech/types'

export const ACTIONS = ['rest', 'nod', 'listen', 'heart', 'point', 'reach', 'wave', 'brace', 'walk', 'run', 'jump'] as const
export const PLATES = ['sky', 'harbor', 'pier', 'platform', 'train', 'comet', 'petals', 'rain', 'snow', 'fireflies', 'aurora', 'radio', 'whale', 'shadow', 'echo', 'brush', 'speed', 'rays', 'signal', 'light', 'roof', 'terrace', 'carriage', 'lighthouse', 'chime', 'wisteria', 'reeds', 'straps'] as const
export const HAIR = ['bob', 'crop', 'pony', 'tousled'] as const
export const VIEWS = ['front', 'profile', 'back'] as const
export const COSTUMES = ['pilot', 'courier', 'hoodie'] as const
export const PALETTES = ['dawn', 'dusk', 'night'] as const
export const SWATCHES = ['skin', 'hairColor', 'eyes', 'jacket', 'accent'] as const
export const DRIVERS = ['phonetic', 'pocketSphinx', 'wav2vec2-phoneme', 'energy', 'manual'] as const
export type Action = typeof ACTIONS[number]
export type Beat = { time: number; action?: Action; view?: typeof VIEWS[number]; expression?: Expression; lookX?: number; lookY?: number; eyelids?: number; transition?: number }
export type Voice = { trackId: string; filename: string; driver: typeof DRIVERS[number]; cues: MouthCue[] }
type Common = { seed?: number; wind?: number; reducedMotion?: boolean }
export type Actor = Common & Partial<Record<typeof SWATCHES[number], string>> & {
  kind: 'actor'; lighting?: typeof PALETTES[number]; reflectedLight?: boolean; inPlace?: boolean; anchorTime?: number; seated?: boolean
  hair?: typeof HAIR[number]; costume?: typeof COSTUMES[number]; glasses?: boolean
  facing?: 'left' | 'right'; exposure?: 1 | 2 | 3; beats?: Beat[]; cues?: MouthCue[]; speech?: Voice[]
}
export type BrushPoint = { x: number; y: number; pressure?: number }
export type Plate = Common & {
  kind: typeof PLATES[number]; color?: string; palette?: typeof PALETTES[number]
  intensity?: number; period?: number; shift?: number; stroke?: BrushPoint[]
}
export type Cel = Actor | Plate

function record(value: unknown, keys: readonly string[]): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(k => !keys.includes(k))) {
    throw new Error('Invalid cel fields.')
  }
}
function number(value: unknown, min: number, max: number) {
  if (value !== undefined && !(typeof value === 'number' && value >= min && value <= max)) throw new Error('Invalid cel number.')
}
function choose(value: unknown, choices: readonly unknown[]) {
  if (value !== undefined && !choices.includes(value)) throw new Error('Unknown cel option.')
}
function color(value: unknown) {
  if (value !== undefined && (typeof value !== 'string' || !/^#[a-f0-9]{6}$/i.test(value))) throw new Error('Invalid cel color.')
}
function items(value: unknown, max: number): unknown[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > max) throw new Error('Invalid cel list.')
  return value
}
function checkBeats(value: unknown) {
  let prev = -1
  for (const beat of items(value, 512)) {
    record(beat, ['time', 'action', 'view', 'expression', 'lookX', 'lookY', 'eyelids', 'transition'])
    number(beat.time, 0, 3600)
    if (typeof beat.time !== 'number' || beat.time <= prev) throw new Error('Cel beats must be in chronological order.')
    prev = beat.time
    choose(beat.action, ACTIONS)
    choose(beat.view, VIEWS)
    choose(beat.expression, EXPRESSIONS)
    number(beat.transition, 0, 3)
    number(beat.lookX, -1, 1)
    number(beat.lookY, -1, 1)
    number(beat.eyelids, 0, 1)
  }
}
function checkCues(value: unknown) {
  if (!Array.isArray(value)) throw new Error('Missing cel mouth cues.')
  let previous = 0
  for (const cue of items(value, 10000)) {
    record(cue, ['start', 'end', 'viseme', 'manual'])
    number(cue.start, 0, 600)
    number(cue.end, 0, 600)
    choose(cue.manual, [true])
    if (typeof cue.start !== 'number' || typeof cue.end !== 'number' || cue.start < previous - .000001 || cue.end <= cue.start || !cue.viseme) throw new Error('Unordered cel mouth cues.')
    choose(cue.viseme, VISEMES)
    previous = cue.end
  }
}
function checkVoices(value: unknown) {
  const tracks = new Set<string>()
  for (const line of items(value, 64)) {
    record(line, ['trackId', 'filename', 'driver', 'cues'])
    if (typeof line.trackId !== 'string' || !line.trackId || line.trackId.length > 200 || tracks.has(line.trackId)) throw new Error('Invalid cel voice track.')
    tracks.add(line.trackId)
    if (typeof line.filename !== 'string' || !line.filename || line.filename.length > 1200 || !line.driver) throw new Error('Invalid cel voice.')
    choose(line.driver, DRIVERS)
    checkCues(line.cues)
  }
}
const common = ['kind', 'seed', 'wind', 'reducedMotion']
function checkActor(item: Actor) {
  record(item, [...common, ...SWATCHES, 'lighting', 'reflectedLight', 'inPlace', 'anchorTime', 'seated', 'hair', 'costume', 'glasses', 'facing', 'exposure', 'beats', 'cues', 'speech'])
  choose(item.lighting, PALETTES)
  choose(item.reflectedLight, [true, false])
  choose(item.inPlace, [true, false])
  number(item.anchorTime, 0, 600)
  choose(item.seated, [true, false])
  choose(item.hair, HAIR)
  choose(item.costume, COSTUMES)
  choose(item.glasses, [true, false])
  choose(item.facing, ['left', 'right'])
  choose(item.exposure, [1, 2, 3])
  for (const key of SWATCHES) color(item[key])
  checkBeats(item.beats)
  if (item.cues !== undefined) checkCues(item.cues)
  checkVoices(item.speech)
}
function checkStroke(value: unknown) {
  const stroke = items(value, 64)
  if (stroke.length < 2) throw new Error('A brush stroke needs at least two points.')
  for (const point of stroke) {
    record(point, ['x', 'y', 'pressure'])
    if (point.x === undefined || point.y === undefined) throw new Error('A brush point needs coordinates.')
    number(point.x, -1, 1)
    number(point.y, -1, 1)
    number(point.pressure, 0, 1)
  }
}
function checkPlate(item: Plate) {
  record(item, [...common, 'color', 'palette', 'intensity', 'period', 'shift', ...(item.kind === 'brush' ? ['stroke'] : [])])
  if (item.stroke !== undefined) checkStroke(item.stroke)
  choose(item.kind, PLATES)
  color(item.color)
  choose(item.palette, PALETTES)
  number(item.intensity, 0, 2)
  number(item.period, .25, 120)
  number(item.shift, -600, 600)
}
/** The Python validator also checks this at save, preview and export. Never pass scene strings to Path2D. */
export function parseCel(value: unknown): Cel {
  const item = value as Cel
  if (!item || !item.kind) throw new Error('Missing cel artwork.')
  number(item.wind, -2, 2)
  number(item.seed, 0, 2147483647)
  if (item.seed !== undefined && !Number.isInteger(item.seed)) throw new Error('Invalid cel seed.')
  choose(item.reducedMotion, [true, false])
  if (item.kind === 'actor') checkActor(item)
  else checkPlate(item)
  return item
}
export function celFields(layer: { type: string; source?: string; cel?: unknown; sequence?: unknown }): { cel?: Cel } {
  if (layer.type !== 'cel') return {}
  if (layer.source !== '' || layer.sequence !== undefined) throw new Error('A cel cannot load external media.')
  return { cel: parseCel(layer.cel) }
}
