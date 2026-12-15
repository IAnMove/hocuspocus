/** Apply edit decisions to the original shot list, never to the last rendered camera keys. */
import { appliesTo, type CameraFile } from '../../src/lib/scene2d/cel/cameraFile'
import type { Board, Motion, Pace } from '../../src/lib/scene2d/cel/storyboard'

export type Defaults = Record<Pace, Motion[]>

export function changed(board: Board, base: Board, i: number) {
  const shot = board.shots[i], first = base.shots[i]
  return shot.motion !== first.motion || (shot.reason === 'note') !== (first.reason === 'note')
}

export function changeMotion(board: Board, defaults: Defaults, i: number, motion?: Motion): Board {
  const shot = board.shots[i]
  if (shot.angle === 'detail' && motion && motion !== 'hold') throw new Error('Locked insert')
  const shots = board.shots.slice()
  shots[i] = { ...shot, motion: motion ?? defaults[board.style][i], reason: motion ? 'note' : 'auto' }
  return { ...board, shots }
}

export function withNotes(base: Board, defaults: Defaults, notes: CameraFile): Board {
  const { style, scenery, overrides } = notes
  const shots = base.shots.map((shot, i) => {
    const note = overrides.find(n => appliesTo(n, shot))
    return { ...shot, motion: note?.motion ?? defaults[style][i], reason: note ? 'note' : 'auto' }
  })
  return { ...base, style, scenery, shots }
}
