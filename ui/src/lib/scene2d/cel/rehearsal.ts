/** Stage existing voice takes as an editable dialogue without changing the source scene. */
import { carrySceneSidecars } from '../../sceneNarrative'
import type { AnimatorLayer, AnimatorScene } from '../types'
import { composeCels, type Direction } from './compose'
import { designFile, readDesign } from './design'
import { cels } from './studio'
import type { Actor, Voice } from './contract'

export type Track = NonNullable<AnimatorScene['audioTracks']>[number]
export type Role = 'a' | 'b' | 'keep'
export type Take = { track: Track; role: Role; voice?: Voice }
export type Reading = Take & { voice: Voice; duration: number }
export type Stage = { a: AnimatorLayer; b: AnimatorLayer; set: 'station' | 'roof' | 'carriage'; palette: 'dawn' | 'dusk' | 'night'; reverse: boolean }

export function rehearsalCast(scene: AnimatorScene) {
  const actors = scene.layers.filter(l => l.cel?.kind === 'actor' && l.visible && (l.parallax ?? 1) > 0)
    .sort((a, b) => a.transform.x - b.transform.x)
  return [...actors, ...cels.filter(l => l.cel?.kind === 'actor')]
}
function speaker(track: Track, actors: AnimatorLayer[]) {
  for (const [index, layer] of actors.entries()) {
    if (layer.cel?.kind !== 'actor') continue
    const voice = layer.cel.speech?.find(v => v.trackId === track.id && v.filename === track.filename && v.cues.length)
    if (voice) return { index, voice }
  }
}

export function rehearsalTakes(scene: AnimatorScene): Take[] {
  const actors = rehearsalCast(scene)
  const tracks = (scene.audioTracks ?? []).filter(t => t.volume > 0 && (t.kind === 'speech' || t.kind === 'audio'))
  const hasSpeech = tracks.some(t => t.kind === 'speech')
  let turn = 0
  return tracks.sort((a, b) => a.startTime - b.startTime).map(track => {
    const source = speaker(track, actors)
    if (!source && track.kind === 'audio' && hasSpeech) return { track, role: 'keep' }
    const index = source?.index ?? turn
    turn = index % 2 + 1
    return { track, role: index % 2 ? 'b' : 'a', voice: source?.voice }
  })
}

function player(layer: AnimatorLayer, id: 'a' | 'b', seated: boolean) {
  const actor = layer.cel as Actor
  // Use the two standing marks for any costume. Keep previous takes and poses out of the new performance.
  const cel: Partial<Actor> = { ...readDesign(designFile(actor)), seed: actor.seed, wind: seated ? .06 : actor.wind, seated,
    reducedMotion: actor.reducedMotion, exposure: actor.exposure }
  return { preset: id === 'a' ? 'cel-pilot' : 'cel-courier', id: 'cast-' + id, name: layer.name, cel }
}
function picture(scene: AnimatorScene, readings: Reading[], stage: Stage) {
  const { name, width, height, fps } = scene, { palette, set, reverse, a, b } = stage
  const lines = readings.map(({ track, voice, duration, role }) => ({
    actor: 'cast-' + role, filename: track.filename, id: track.id, text: track.prompt, duration,
    volume: track.volume, cues: voice.cues, driver: voice.driver,
  }))
  const layers: Direction['layers'] = [
    { preset: 'cel-sky', cel: { palette } }, { preset: 'cel-harbor', cel: { palette } },
    { preset: 'cel-' + set, cel: { palette, wind: set === 'carriage' ? 1 : 0 } },
    player(a, 'a', set === 'carriage'), player(b, 'b', set === 'carriage'),
  ]
  if (set === 'carriage') layers.splice(2, 0, { preset: 'cel-lighthouse', y: 40, scale: .68, cel: { palette } })
  const direction: Direction = { name, width, height, fps, direction: 'dialogue', overShoulder: reverse, layers, lines }
  const draft = composeCels(direction)
  const keepTiming = scene.sfx?.length || scene.texts?.length || scene.lyrics || scene.audioTracks?.length !== readings.length
  if (keepTiming && draft.duration < scene.duration) return composeCels({ ...direction, duration: scene.duration })
  return draft
}

export function assembleDialogue(scene: AnimatorScene, readings: Reading[], stage: Stage): AnimatorScene {
  if (scene.layers.some(l => l.locked) || !readings.length || readings.length > 64) throw new Error('Cannot replace this scene.')
  const previous = new Map(scene.audioTracks?.map(track => [track.id, track]))
  for (const { track, voice, role } of readings) {
    if (role === 'keep' || track.filename !== previous.get(track.id)?.filename ||
      track.id !== voice.trackId || track.filename !== voice.filename) throw new Error('Stale voice take.')
  }
  const draft = picture(scene, readings, stage)
  const starts = new Map(draft.audioTracks!.map(t => [t.id, t.startTime]))
  const audioTracks = scene.audioTracks!.map(t => starts.has(t.id)
    ? { ...t, startTime: starts.get(t.id)!, kind: 'speech' as const } : t)
  return { ...carrySceneSidecars(scene, draft), audioTracks, audioMix: scene.audioMix,
    lyrics: scene.lyrics, finish: scene.finish, rhythm: scene.rhythm }
}
