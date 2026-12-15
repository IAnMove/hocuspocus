/** A portable direction block for one cut. Files never supply a scene, code, paths or keyframes. */
import { MOTIONS, PACES, SCENERY, type Board, type CameraNote, type DirectionNotes, type StoryShot } from './storyboard'

export type CameraFile = Required<DirectionNotes>
export class StaleCamera extends Error {}

export function cameraFile(board: Board): CameraFile {
  const { revision, style, scenery } = board
  const overrides = board.shots.filter(s => s.reason === 'note').map(({ line, shot, motion }) =>
    line ? { line, motion } : { shot, motion })
  return { revision, style, scenery, overrides }
}

function keysOf(obj: unknown) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('Expected camera notes')
  return Object.keys(obj).sort().join(',')
}

export function appliesTo(note: CameraNote, shot: StoryShot) {
  return 'line' in note ? note.line === shot.line : note.shot === shot.shot
}

function validateNotes(notes: CameraNote[], board: Board) {
  const used = new Set<number>()
  for (const note of notes) {
    const keys = keysOf(note)
    if ((keys !== 'line,motion' && keys !== 'motion,shot') || !MOTIONS.includes(note.motion)) {
      throw new Error('Invalid camera instruction')
    }
    const shot = board.shots.find(s => appliesTo(note, s))
    if (!shot || used.has(shot.shot) || (shot.angle === 'detail' && note.motion !== 'hold')) {
      throw new Error('Invalid or duplicate shot')
    }
    used.add(shot.shot)
  }
}

export function parseCameraFile(text: string, board: Board): CameraFile {
  const obj = JSON.parse(text.replace(/^\uFEFF/, '')) as CameraFile
  if (keysOf(obj) !== 'overrides,revision,scenery,style' || !PACES.includes(obj.style) ||
      !SCENERY.includes(obj.scenery) || !Array.isArray(obj.overrides) || obj.overrides.length > 32) {
    throw new Error('Invalid camera file')
  }
  if (obj.revision !== board.revision) throw new StaleCamera('The edit changed')
  validateNotes(obj.overrides, board)
  return obj
}

export async function readCameraFile(file: File, board: Board) {
  if (file.size > 16384) throw new Error('Camera notes exceed 16 KiB')
  return parseCameraFile(await file.text(), board)
}
