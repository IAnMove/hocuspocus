import { MOTIONS, PACES, SCENERY, type CameraNote, type DirectionNotes, type Motion, type ReviewedBoard, type ReviewedShot } from '../../../lib/scene2d/cel/storyboard'
import { appliesTo } from '../../../lib/scene2d/cel/cameraFile'
import type { AnimeDraft } from './animeDirector'

function validGesture(shot: ReviewedShot, total: number) {
  const cue = shot.gestureCue
  if (cue === undefined) return true
  if (!cue || !shot.line) return false
  if (cue.source === 'noPause') return !('frame' in cue)
  return (cue.source === 'voice' || cue.source === 'estimate') &&
    Number.isInteger(cue.frame) && cue.frame >= 0 && cue.frame < total
}

/** One framing review per actual cut, never a look-up by rounded seconds or dialogue index. */
export function readBoard(board: ReviewedBoard | undefined, cuts: { start: number }[], duration: number) {
  if (!board) return
  const { fps, frames, shots, revision } = board
  if (fps !== 24 || !Array.isArray(shots) || !shots.length || shots.length > 32 ||
      cuts.length !== shots.length || !/^[0-9a-f]{64}$/.test(revision) ||
      !PACES.includes(board.style) || !SCENERY.includes(board.scenery) ||
      frames !== Math.round(duration * fps)) throw new Error('Invalid camera edit')
  shots.forEach((s, i) => {
    const end = Math.round((cuts[i + 1]?.start ?? duration) * fps)
    if (s.shot !== i + 1 || s.startFrame !== Math.round(cuts[i].start * fps) || s.endFrame !== end ||
        s.startFrame >= end || !MOTIONS.includes(s.motion) || !Array.isArray(s.lines) ||
        !validGesture(s, frames) || !Array.isArray(s.review?.issues) || s.review.checkedFrames !== end - s.startFrame) {
      throw new Error('Invalid camera review')
    }
  })
  return board
}
export function cameraSettings(draft: AnimeDraft): DirectionNotes {
  return (draft.source.director as DirectionNotes | undefined) ?? {}
}

function notesFor(notes: DirectionNotes, overrides: CameraNote[], revision?: string): DirectionNotes {
  const update: DirectionNotes = { ...notes, overrides }
  if (revision && overrides.some(n => 'shot' in n)) update.revision = revision
  else delete update.revision
  return update
}
export function editMotion(draft: AnimeDraft, shot: ReviewedShot, move?: Motion) {
  const notes = cameraSettings(draft)
  const keep = (notes.overrides ?? []).filter(n => !appliesTo(n, shot))
  if (move) keep.push(shot.line ? { line: shot.line, motion: move } : { shot: shot.shot, motion: move })
  return notesFor(notes, keep, draft.director?.revision)
}

/** A retake owns a different clock. Only carry directions that still have a dialogue anchor. */
export function forRetake(draft: AnimeDraft) {
  if (!draft.director) return draft.source
  const notes = cameraSettings(draft)
  if (!notes.revision) return draft.source
  const portable = (notes.overrides ?? []).flatMap(note => {
    const line = 'line' in note ? note.line : draft.director?.shots[note.shot - 1]?.line
    return line ? [{ line, motion: note.motion }] : []
  })
  return { ...draft.source, director: notesFor(notes, portable) }
}

export function lineLabel(draft: AnimeDraft, index: number) {
  const source = draft.source as { story: { lines: { who: string; text: string }[] }; cast?: Record<string, { name?: string }> }
  const row = source.story.lines[index - 1]
  return row ? (source.cast?.[row.who]?.name ?? row.who) + ' · ' + row.text : ''
}
