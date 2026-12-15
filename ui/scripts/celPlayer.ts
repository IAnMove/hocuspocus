/** Offline transport. With a soundtrack the media clock owns the picture, even on a slow device. */
import { groups, picture, type Clip, type Group } from './celPlayerPicture'
import { playbackFrame } from '../src/lib/scene2d/cel/shots'
import { cameraDesk } from './celPlayerDirector'
import type { Defaults } from './animation/offlineBoard'
import type { Board } from '../src/lib/scene2d/cel/storyboard'

declare const WITH_DIRECTOR: boolean

declare const CEL_TERMS: Record<'es' | 'en', { option: Record<string, string>; mouths: Record<string, string> }>
const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const clips = JSON.parse(byId('clips').textContent!) as (Clip & { board?: Board; defaults?: Defaults })[]
const canvas = byId<HTMLCanvasElement>('canvas')
const pick = byId<HTMLSelectElement>('pick')
const speed = byId<HTMLSelectElement>('speed')
const quality = byId<HTMLSelectElement>('quality')
const seek = byId<HTMLInputElement>('seek')
const study = byId<HTMLDetailsElement>('study')
const hidden = new Set<Group>()
let images = new Map<string, HTMLImageElement>()
const compose = (source: Clip) => picture(canvas, source, hidden, Number(quality.value), images)
const audio = new Audio()
let spanish = location.hash === '#es' || navigator.language.startsWith('es')
let clip = clips[0]
let desk: ReturnType<typeof cameraDesk> | undefined
let film: ReturnType<typeof picture>
let frame = -1, shot = -1, captions = false
let playing = false, generation = 0, origin = 0
const say = (es: string, en: string) => spanish ? es : en
const pad = (n: number) => String(Math.floor(n)).padStart(2, '0')
const time = (t: number) => pad(t / 60) + ':' + pad(t % 60)

function labels() {
  byId('play').textContent = playing ? say('Ⅱ Pausar', 'Ⅱ Pause') : say('▶ Ver', '▶ Play')
  byId('sound').textContent = audio.muted ? say('Sin sonido', 'Muted') : say('Sonido', 'Sound')
  byId('sound').setAttribute('aria-pressed', String(!audio.muted))
  byId('cc').setAttribute('aria-pressed', String(captions))
}

function explain() {
  if (!study.open) return
  const { zoom, cast } = film.performanceAt(frame)
  const { option, mouths } = spanish ? CEL_TERMS.es : CEL_TERMS.en
  const size = canvas.width + ' × ' + canvas.height
  const lines = [say('Cámara', 'Camera') + ' ×' + zoom.toFixed(2) + '   ·   ' + film.fps + ' fps   ·   ' + size]
  for (const { name, beat, mouth } of cast) {
    const pose = [beat.view, beat.action, beat.expression].map(key => option[key]).join(' / ')
    lines.push(name + '   ·   ' + pose + say('   ·   Boca ', '   ·   Mouth ') + mouths[mouth])
  }
  byId('facts').textContent = lines.join('\n')
}

function markCut() {
  let idx = film.starts.length - 1
  while (idx > 0 && film.starts[idx] > frame) idx--
  if (shot === idx) return
  const buttons = byId('cuts').children
  buttons[shot]?.removeAttribute('aria-current')
  buttons[idx]?.setAttribute('aria-current', 'true')
  shot = idx
  desk?.update(shot)
  const active = buttons[idx] as HTMLElement | undefined
  const rail = byId('cuts')
  if (active) rail.scrollLeft = Math.max(0, active.offsetLeft - rail.offsetLeft - (rail.clientWidth - active.clientWidth) / 2)
}

function render(value: number, force = false) {
  const target = Math.max(0, Math.min(film.last, value))
  if (!force && target === frame) return
  frame = target
  film.draw(frame)
  seek.value = String(frame)
  byId('clock').textContent = time(frame === film.last ? film.duration : frame / film.fps) + ' / ' + time(film.duration)
  byId('frame').textContent = ' · ' + (frame + 1) + ' / ' + (film.last + 1)
  byId('caption').textContent = captions ? film.caption(frame) : ''
  markCut()
  explain()
}

function pause() {
  playing = false
  generation++
  audio.pause()
  labels()
}

function jump(value: number) {
  pause()
  render(value)
}

function tick(id: number) {
  if (id !== generation) return
  const t = clip.audio ? audio.currentTime : (performance.now() - origin) / 1000 * Number(speed.value)
  const target = playbackFrame(frame, t, film.fps)
  if (desk?.looping() && (target >= (film.starts[shot + 1] ?? film.last + 1) || (clip.audio && audio.ended))) {
    replay()
    return
  }
  render(target)
  if (t >= film.duration || (clip.audio && audio.ended)) { render(film.last); pause(); return }
  requestAnimationFrame(() => tick(id))
}

function replay() {
  jump(film.starts[shot])
  void toggle()
}

async function toggle() {
  if (byId<HTMLButtonElement>('play').disabled) return
  if (playing) { pause(); return }
  if (frame === film.last) render(desk?.looping() ? film.starts[shot] : 0)
  const id = ++generation
  playing = true
  labels()
  if (clip.audio) {
    audio.currentTime = frame / film.fps
    audio.playbackRate = Number(speed.value)
    try { await audio.play() } catch {
      if (id !== generation) return
      pause()
      byId('error').textContent = say('Este navegador no ha podido reproducir el audio AAC.', 'This browser could not play AAC audio.')
      return
    }
  } else origin = performance.now() - frame * 1000 / film.fps / Number(speed.value)
  byId('error').textContent = ''
  tick(id)
}

function redraw() {
  film = compose(clip)
  render(frame, true)
}

function switches() {
  byId('layers').replaceChildren()
  for (const key of Object.keys(groups) as Group[]) {
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.checked = !hidden.has(key)
    input.value = key
    input.onchange = () => {
      if (input.checked) hidden.delete(key)
      else hidden.add(key)
      redraw()
    }
    const label = document.createElement('label')
    label.append(input, say(groups[key][0], groups[key][1]))
    byId('layers').append(label)
  }
}

function chapters() {
  shot = -1
  byId('cuts').replaceChildren()
  if (film.starts.length < 2) return
  film.starts.forEach((start, index) => {
    const button = document.createElement('button')
    button.textContent = say('Plano ', 'Shot ') + (index + 1) + ' · ' + (start / film.fps).toFixed(1) + ' s'
    button.onclick = () => jump(start)
    byId('cuts').append(button)
  })
}

function translate() {
  document.documentElement.lang = say('es', 'en')
  byId('language').textContent = say('EN', 'ES')
  for (const item of document.querySelectorAll<HTMLElement>('[data-en]')) {
    item.dataset.es ??= item.textContent ?? ''
    item.textContent = say(item.dataset.es, item.dataset.en!)
  }
  const names = {
    seek: say('Fotograma', 'Frame'), prev: say('Fotograma anterior', 'Previous frame'), next: say('Siguiente fotograma', 'Next frame'),
    full: say('Pantalla completa', 'Fullscreen'), pick: say('Capítulo', 'Episode'), speed: say('Velocidad', 'Speed'),
    cc: say('Subtítulos', 'Subtitles'), cuts: say('Planos de cámara', 'Camera shots'),
  }
  for (const [id, label] of Object.entries(names)) {
    byId(id).title = label
    byId(id).setAttribute('aria-label', label)
  }
  labels()
  switches()
  chapters()
  render(frame, true)
}

function loadArt(source: Clip) {
  const active = new Map<string, HTMLImageElement>()
  images = active
  const play = byId<HTMLButtonElement>('play')
  const entries = Object.entries(source.art ?? {})
  play.disabled = entries.length > 0
  if (!play.disabled) return
  void Promise.all(entries.map(async ([key, contents]) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + contents
    await img.decode()
    active.set(key, img)
  })).then(() => {
    if (images !== active) return
    play.disabled = false
    render(frame, true)
  }).catch(() => {
    if (images === active) byId('error').textContent = say('No se pudo abrir la ilustración.', 'Could not load a painting.')
  })
}

function select(index: number) {
  pause()
  clip = clips[index]
  if (WITH_DIRECTOR && clip.board && clip.defaults) {
    const { scene, board, defaults } = clip
    desk = cameraDesk({ scene, board, defaults }, say, drawing => { clip = { ...clip, scene: drawing }; redraw() }, replay, jump)
    clip = { ...clip, scene: desk.initial }
  }
  loadArt(clip)
  hidden.clear()
  film = compose(clip)
  if (clip.audio) audio.src = 'data:audio/mp4;base64,' + clip.audio
  else { audio.removeAttribute('src'); audio.load() }
  seek.max = String(film.last)
  byId('error').textContent = ''
  byId('sound').hidden = !clip.audio
  byId('cc').hidden = !film.hasCaptions
  byId('title').textContent = canvas.textContent = film.name
  document.title = film.name + ' · HocusPocus'
  frame = 0
  translate()
}

clips.forEach((item, i) => pick.add(new Option(pad(i + 1) + '   ' + item.scene.name, String(i))))
pick.hidden = clips.length < 2
byId('title').hidden = !pick.hidden
pick.onchange = () => select(pick.selectedIndex)
quality.onchange = redraw
byId('language').onclick = () => { spanish = !spanish; translate() }
canvas.onclick = byId('play').onclick = toggle
byId('prev').onclick = () => jump(frame - 1)
byId('next').onclick = () => jump(frame + 1)
seek.oninput = () => jump(seek.valueAsNumber)
byId('sound').onclick = () => { audio.muted = !audio.muted; labels() }
byId('cc').onclick = () => { captions = !captions; labels(); render(frame, true) }
byId('full').hidden = !document.fullscreenEnabled
byId('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : byId('stage').requestFullscreen()
study.ontoggle = explain
speed.onchange = () => {
  audio.playbackRate = Number(speed.value)
  origin = performance.now() - frame * 1000 / film.fps / Number(speed.value)
}
document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.target instanceof HTMLSelectElement) return
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') jump(frame + (event.key === 'ArrowLeft' ? -1 : 1))
  else if (event.key === ' ' && event.target === document.body) void toggle()
  else return
  event.preventDefault()
})
select(pick.selectedIndex)
// Redraw the current frame when a vendored font arrives, without resetting playback or a seek.
if (document.fonts.size) {
  void Promise.allSettled(Array.from(document.fonts, face => face.load())).then(() => render(frame, true))
}
