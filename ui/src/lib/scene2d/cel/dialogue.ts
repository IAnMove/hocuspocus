/** Turn recorded dialogue into ordinary acting beats and a shot list. No random calls,
 * NLP, external models or new track types. Manual takes can be recut by moving the audio. */
import { createSceneEvaluator } from '../evaluate'
import type { AnimatorLayer, AnimatorScene } from '../types'
import type { Actor, Beat, Voice } from './contract'
import { coverEntrances, type Shot } from './shots'
import { SEAT_DROP } from './acting'

type Turn = {
  speaker: AnimatorLayer; listener?: AnimatorLayer; start: number; end: number
  accent: number; question: boolean; surprise: boolean; pensive: boolean
}

function emphasis(voice: Voice, length: number) {
  // A held open vowel near the first third makes a useful place for an arm to settle.
  const goal = Math.min(1.1, length / 3)
  let score = -Infinity, time = goal
  for (const cue of voice.cues) {
    if (!['A', 'O', 'E'].includes(cue.viseme)) continue
    const weight = Math.min(.25, cue.end - cue.start) - Math.abs(goal - cue.start) * .32
    if (weight > score) { time = cue.start; score = weight }
  }
  return time
}

function turns(scene: AnimatorScene): Turn[] {
  const e = createSceneEvaluator(scene)
  const actors = scene.layers.filter(l => l.cel?.kind === 'actor' && l.visible && e.effectiveParallax(l) >= .05)
  const result: Turn[] = []
  for (const speaker of actors) {
    if (speaker.cel?.kind !== 'actor') continue
    for (const voice of speaker.cel.speech ?? []) {
      const track = scene.audioTracks?.find(t => t.id === voice.trackId && t.filename === voice.filename)
      if (!track || !track.volume || !voice.cues.length || track.startTime >= scene.duration) continue
      const start = track.startTime, length = voice.cues.at(-1)!.end, text = track.prompt ?? ''
      if (!e.layerState(speaker, start / scene.duration).opacity) continue
      result.push({ speaker, start, end: Math.min(scene.duration, start + length), accent: start + emphasis(voice, length),
        question: /[¿?]/.test(text), surprise: /[¡!]/.test(text), pensive: /…|\.{3}/.test(text) })
    }
  }
  result.sort((a, b) => a.start - b.start)
  result.forEach(({ speaker, start }, i) => {
    const candidates = [result[i + 1]?.speaker, result[i - 1]?.speaker, ...actors]
    result[i].listener = candidates.find(l => l && l !== speaker && e.layerState(l, start / scene.duration).opacity > 0)
  })
  return result
}

function gaze(actor: AnimatorLayer, other?: AnimatorLayer) {
  if (!other) return { lookX: 0, lookY: 0 }
  const face = (l: AnimatorLayer) => l.transform.y - (l.cel?.kind === 'actor' && l.cel.seated ? 31.8 - SEAT_DROP / 10 : 31.8) * l.transform.scale
  const dx = (other.transform.x - actor.transform.x)
  return { lookX: Math.sign(dx) * .72, lookY: Math.max(-.55, Math.min(.55, (face(other) - face(actor)) / 35)) }
}

function speaking(turn: Turn, i: number): Beat {
  const action = turn.question || turn.surprise ? 'reach' : turn.pensive ? 'heart' : i % 2 ? 'nod' : 'rest'
  const expression = turn.surprise ? 'surprised' : turn.pensive ? 'worried' : 'neutral'
  return { time: Math.max(turn.start - .14, turn.accent - .38), action, expression, transition: .38, ...gaze(turn.speaker, turn.listener) }
}

function actingFor(actor: AnimatorLayer, lines: Turn[], fps: number) {
  const beats = new Map<number, Beat>()
  const put = (beat: Beat) => {
    const time = Math.max(0, Math.round(beat.time * fps) / fps)
    beats.set(time, { ...beat, time })
  }
  const other = lines[0].speaker === actor ? lines[0].listener : lines[0].speaker
  put({ time: 0, action: 'rest', expression: 'neutral', ...gaze(actor, other) })
  lines.forEach((turn, i) => {
    if (actor === turn.speaker) {
      put({ time: turn.start - .2, ...gaze(actor, turn.listener), action: 'rest', expression: 'neutral', transition: .23 })
      put(speaking(turn, i))
    } else if (actor === turn.listener) {
      const reaction = Math.min(turn.end, turn.accent + .2)
      put({ time: turn.start - .1, action: 'listen', expression: 'neutral', transition: .35, ...gaze(actor, turn.speaker) })
      put({ time: reaction, action: 'nod', transition: .24, expression: turn.surprise ? 'surprised' : turn.pensive ? 'worried' : 'neutral' })
    }
  })
  return [...beats.values()].sort((a, b) => a.time - b.time)
}

/** A seated pair faces each other in shared shots, then opens towards the camera on a single.
 * The cuts live in the beat list, so an editor can change any one of them after the rehearsal. */
export function seatedViews(actors: Actor[], shots: Shot[], fps: number) {
  const cuts = [...shots].sort((a, b) => a.start - b.start)
  for (const actor of actors) {
    const beats = new Map((actor.beats ?? []).map(b => [b.time, b]))
    let previous: Beat['view'] = 'front'
    for (const cut of cuts) {
      const view = cut.move === 'two' || cut.move === 'wide' ? 'profile' : 'front'
      if (view === previous) continue
      previous = view
      const time = Math.round(cut.start * fps) / fps
      beats.set(time, { ...beats.get(time), time, view })
    }
    actor.beats = [...beats.values()].sort((a, b) => a.time - b.time)
  }
}

/** Called only while compiling fresh drawings. A handwritten beats array, even an empty one, wins. */
export function directDialogue(scene: AnimatorScene) {
  const lines = turns(scene)
  if (!lines.length) return
  for (const actor of scene.layers) {
    const c = actor.cel
    if (c?.kind === 'actor' && !c.beats) c.beats = actingFor(actor, lines, scene.fps ?? 30)
  }
}

function pair(turn: Turn, start: number): Shot {
  return turn.listener ? { start, move: 'two', target: turn.speaker.id, partner: turn.listener.id } : { start, move: 'wide' }
}

/** Establish the pair, alternate anticipation and reaction, then leave room for the last look. */
export function dialogueShots(scene: AnimatorScene): Shot[] {
  const lines = turns(scene)
  if (!lines.length) return []
  const fps = scene.fps ?? 30
  const shots = [pair(lines[0], 0)]
  const add = (shot: Shot) => {
    const start = Math.round(shot.start * fps) / fps
    if (start - shots.at(-1)!.start < 1 || start > scene.duration - .8 || shots.length >= 64) return
    shots.push({ ...shot, start })
  }
  for (const [i, line] of lines.entries()) {
    const start = i === 0 ? Math.max(1.15, line.start + .42) : line.start + (i % 2 ? -.15 : .24)
    if (start >= line.end) continue
    const move = line.pensive ? 'push' : line.surprise || i % 2 ? 'close' : 'medium'
    // Alternate matched reverse angles with clean singles. Pairs pick the visible listener.
    const partner = i % 4 < 2 ? line.listener?.id : undefined
    add({ start, move, target: line.speaker.id, partner })
  }
  const last = lines.at(-1)!
  if (last.listener) add(pair(last, last.end - .08))
  return coverEntrances(scene, shots)
}
