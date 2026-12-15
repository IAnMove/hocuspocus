/** Offline camera notes. Always plan against the same unframed drawing, even when comparing A and B. */
import { directAnimation } from './animation/directAnimation'
import { changed, changeMotion, withNotes, type Defaults } from './animation/offlineBoard'
import { cameraFile, readCameraFile, StaleCamera } from '../src/lib/scene2d/cel/cameraFile'
import type { Board, Motion, Pace, Scenery, ShotReview } from '../src/lib/scene2d/cel/storyboard'
import type { AnimatorScene } from '../src/lib/scene2d/types'

type Say = (es: string, en: string) => string
const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

type Source = { scene: AnimatorScene; board: Board; defaults: Defaults }
const button = (id: string) => byId<HTMLButtonElement>(id)
const choice = (id: string) => byId<HTMLSelectElement>(id)

function download(board: Board) {
  const blob = new Blob([JSON.stringify(cameraFile(board), null, 2) + '\n'], { type: 'application/json' })
  const link = document.createElement('a')
  link.download = 'camera.json'
  link.href = URL.createObjectURL(blob)
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 5000)
}

function summary(say: Say, detail: boolean, review: ShotReview) {
  if (review.issues.length) {
    return say('Revisar el encuadre en el fotograma ', 'Check framing on frame ') + (review.issues[0].frame + 1)
  }
  if (detail) return say('El plano de detalle tiene cámara fija.', 'Inserts have their own fixed framing.')
  const parts: string[] = []
  if (review.linked) parts.push(say('Continuidad de cámara', 'Continuous camera'))
  if (review.reframed) parts.push(say('Reencuadre de protección', 'Framing adjusted'))
  if (review.shoulder === 'moved') parts.push(say('Hombro desplazado', 'Shoulder moved'))
  if (review.shoulder === 'hidden') parts.push(say('Hombro retirado', 'Shoulder hidden'))
  if (review.omitted) parts.push(say('Primer término despejado', 'Foreground cleared'))
  if (!parts.length) return review.checkedFrames + say(' fotogramas revisados', ' frames checked')
  return parts.join(' · ')
}

function openNotes(base: Board, defaults: Defaults, say: Say, apply: (next: Board) => void) {
  const input = byId<HTMLInputElement>('cameraInput')
  button('openNotes').onclick = () => input.click()
  input.onchange = async () => {
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    try {
      apply(withNotes(base, defaults, await readCameraFile(file, base)))
    } catch (error) {
      byId('fileError').textContent = error instanceof StaleCamera
        ? say('Estas notas son de otro montaje.', 'These notes belong to a different edit.')
        : say('Elige un camera.json válido de hasta 16 KiB.', 'Choose a valid camera.json up to 16 KiB.')
    }
  }
}

function changes(board: Board, base: Board, say: Say) {
  const shots = board.shots.filter((_, i) => changed(board, base, i)).map(s => s.shot)
  const list = shots.length ? [say('Planos ', 'Shots ') + shots.join(', ')] : []
  if (board.style !== base.style) list.push(say('Ritmo', 'Style'))
  if (board.scenery !== base.scenery) list.push(say('Primer término', 'Foreground'))
  return list.join(' · ')
}

function markChanges(board: Board, base: Board) {
  const buttons = byId('cuts').children
  board.shots.forEach((_, i) => buttons[i]?.toggleAttribute('data-changed', changed(board, base, i)))
}

function selection(active: Board, defaults: Defaults, i: number, comparing: boolean, say: Say) {
  const take = active.shots[i]
  const motion = choice('motion')
  const auto = defaults[active.style][i]
  const label = [...motion.options].find(option => option.value === auto)?.text
  motion.options[0].text = 'Auto · ' + label
  motion.value = take.reason === 'note' ? take.motion : ''
  motion.disabled = comparing || take.angle === 'detail'
  choice('pace').value = active.style
  choice('pace').disabled = comparing
  choice('scenery').value = active.scenery
  choice('scenery').disabled = comparing
  byId('take').textContent = say('Plano ', 'Shot ') + take.shot + ' / ' + active.shots.length
}

function gestureMark(board: Board, index: number, say: Say, jump: (n: number) => void) {
  const cue = board.shots[index].gestureCue
  const mark = button('gesture')
  mark.hidden = !cue
  if (!cue) return
  mark.disabled = cue.source === 'noPause'
  if (cue.source === 'noPause') {
    mark.textContent = say('Sin pausa interna clara', 'No clear internal pause')
    mark.onclick = null
    return
  }
  const label = cue.source === 'voice' ? say('Gesto tras la pausa', 'Gesture after pause')
    : say('Gesto estimado', 'Estimated gesture')
  mark.textContent = label + ' · ' + (cue.frame + 1)
  mark.onclick = () => jump(cue.frame)
}

export function cameraDesk(source: Source, say: Say, show: (drawing: AnimatorScene) => void,
                           replay: () => void, jump: (n: number) => void) {
  const { board: base, scene, defaults } = source
  const original = directAnimation({ document: scene, board: base })
  let board = base, edited = original
  let index = 0, comparing = false, loop = false

  function update(i: number) {
    index = i
    const active = comparing ? base : board
    const take = active.shots[i]
    const review = (comparing ? original : edited).reviews[i]
    const text = changes(board, base, say)
    selection(active, defaults, i, comparing, say)
    gestureMark(active, i, say, jump)
    byId('takeReview').textContent = summary(say, take.angle === 'detail', review)
    const initial = base.shots[i]
    button('undoShot').disabled = comparing || (take.reason !== 'note' && initial.reason !== 'note') || !changed(board, base, i)
    button('resetNotes').disabled = !text
    button('saveNotes').disabled = comparing
    const compare = button('original')
    compare.disabled = !text
    compare.setAttribute('aria-pressed', String(comparing))
    compare.textContent = comparing ? say('Ver mi versión', 'Show my edit') : say('Ver original', 'View original')
    byId('changes').textContent = comparing ? say('Viendo el original', 'Viewing original') : text || say('Sin cambios', 'No changes')
    markChanges(board, base)
  }

  function display() {
    show((comparing ? original : edited).document)
    update(index)
  }

  function apply(next: Board) {
    byId('fileError').textContent = ''
    const modified = next !== base && changes(next, base, say)
    edited = modified ? directAnimation({ document: scene, board: next }) : original
    board = modified ? next : base
    comparing = false
    display()
  }

  openNotes(base, defaults, say, apply)
  choice('motion').onchange = () => apply(changeMotion(board, defaults, index, choice('motion').value as Motion || undefined))
  choice('scenery').onchange = () => apply({ ...board, scenery: choice('scenery').value as Scenery })
  choice('pace').onchange = () => apply(withNotes(base, defaults, { ...cameraFile(board), style: choice('pace').value as Pace }))
  button('undoShot').onclick = () => {
    const initial = base.shots[index]
    apply(changeMotion(board, defaults, index, initial.reason === 'note' ? initial.motion : undefined))
  }
  button('original').onclick = () => { comparing = !comparing; display() }
  button('resetNotes').onclick = () => apply(base)
  button('saveNotes').onclick = () => download(board)
  button('repeat').onclick = () => {
    loop = !loop
    button('repeat').setAttribute('aria-pressed', String(loop))
    if (loop) replay()
  }
  byId('workbench').classList.add('editing')
  byId('cameraDesk').hidden = false
  return { update, looping: () => loop, initial: original.document }
}
