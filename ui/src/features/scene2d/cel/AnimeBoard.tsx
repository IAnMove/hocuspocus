import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Film, Pause, Play } from 'lucide-react'
import { MOTIONS, PACES, SCENERY, type DirectionNotes, type Motion, type ReviewedBoard, type ReviewedShot } from '../../../lib/scene2d/cel/storyboard'
import { cameraFile, readCameraFile, StaleCamera } from '../../../lib/scene2d/cel/cameraFile'
import type { AnimeDraft } from './animeDirector'
import { cameraSettings, editMotion, lineLabel } from './cameraNotes'
import { Framing } from './CelMonitor'
import { CheckForeground } from './CheckForeground'
import { CompareActions, CompareFraming } from './CompareFraming'
import { button, field, highlight, useCelLabel } from './labels'

type BoardProps = {
  timing: (line: number) => void
  draft: AnimeDraft; direct: (notes?: DirectionNotes) => void; download: (data: object, filename: string) => void
}
type Selection = { board: ReviewedBoard; shot: ReviewedShot }

function Gesture({ shot, jump }: { shot: ReviewedShot; jump: (frame: number) => void }) {
  const t = useCelLabel()
  const cue = shot.gestureCue
  if (!cue) return null
  if (cue.source === 'noPause') return <p className="text-amber-300">{t('board.noPause')}</p>
  const label = t('board.gesture.' + cue.source) + ' · ' + cue.frame
  if (cue.frame < shot.startFrame || cue.frame >= shot.endFrame) return <p>{label}</p>
  return <button type="button" className={button} onClick={() => jump(cue.frame)}>{label}</button>
}

function ShotMonitor({ draft, board, shot, pinned }: Selection & { draft: AnimeDraft; pinned?: AnimeDraft }) {
  const t = useCelLabel()
  const { startFrame: first, endFrame: end, review } = shot
  const [frame, seek] = useState(first)
  const [playing, play] = useState(false)
  const { fps } = board
  useEffect(() => {
    if (!playing) return
    const start = performance.now()
    const timer = window.setInterval(() => {
      seek(first + Math.floor((performance.now() - start) * fps / 1000) % (end - first))
    }, 1000 / fps)
    return () => window.clearInterval(timer)
  }, [playing, first, end, fps])
  function jump(at: number) { play(false); seek(at) }
  return <div>
    <CompareFraming scene={draft.document} seconds={frame / fps} reference={pinned?.document} />
    <div className="flex items-center gap-1 py-1">
      <button type="button" className={button} aria-label={t(playing ? 'pause' : 'board.loop')} title={t(playing ? 'pause' : 'board.loop')} onClick={() => play(!playing)}>
        {playing ? <Pause size={13} /> : <Play size={13} />}
      </button>
      <input type="range" min={first} max={end - 1} className="min-w-0 flex-1 accent-cyan-300"
        value={frame} onChange={e => jump(Number(e.target.value))} aria-label={t('frame')} />
      <span className="tabular-nums">{frame} / {end - 1}</span>
    </div>
    <div className="flex gap-1">{[first, Math.floor((first + end - 1) / 2), end - 1].map((at, i) =>
      <button type="button" key={i} onClick={() => jump(at)} className="min-w-0 flex-1 rounded hover:bg-cyan-400/10">
        <Framing scene={draft.document} seconds={at / fps} small />
        {t('board.sample' + i)}
      </button>)}</div>
    <Gesture shot={shot} jump={jump} />
    <CheckForeground scene={draft.document} shot={shot} seek={jump} />
    {review.issues.map(issue => <button type="button" key={issue.code + issue.frame} className="my-1 block text-left text-amber-300"
      onClick={() => jump(issue.frame)}>{t('board.' + issue.code)} · {issue.frame}–{issue.endFrame - 1}</button>)}
  </div>
}

function Choices({ draft, direct, board, shot }: Selection & Pick<BoardProps, 'draft' | 'direct'>) {
  const t = useCelLabel()
  const settings = cameraSettings(draft)
  const manual = shot.reason === 'note'
  return <>
    <div className="grid grid-cols-2 gap-1">
      <label>{t('board.style')}<select className={field} value={board.style}
        onChange={e => direct({ ...settings, style: e.target.value as ReviewedBoard['style'] })}>
        {PACES.map(k => <option value={k} key={k}>{t('board.styleName.' + k)}</option>)}
      </select></label>
      <label>{t('board.scenery')}<select className={field} value={board.scenery}
        onChange={e => direct({ ...settings, scenery: e.target.value as ReviewedBoard['scenery'] })}>
        {SCENERY.map(k => <option value={k} key={k}>{t((k === 'auto' || k === 'none' ? 'board.' : 'catalog.') + k)}</option>)}
      </select></label>
    </div>
    <label className="block">{t('board.movement')}
      <select className={field} value={manual ? shot.motion : ''} disabled={shot.angle === 'detail'} title={shot.angle === 'detail' ? t('board.reason.insert') : undefined}
        onChange={e => direct(editMotion(draft, shot, e.target.value as Motion || undefined))}>
        <option value="">{t('board.auto')}{manual ? '' : ' · ' + t('board.move.' + shot.motion)}</option>
        {MOTIONS.map(k => <option key={k} value={k}>{t('board.move.' + k)}</option>)}
      </select>
    </label>
    <p>{t('board.reason.' + shot.reason)}</p>
  </>
}

function Readout({ shot }: { shot: ReviewedShot }) {
  const t = useCelLabel()
  const r = shot.review
  return <div className="space-y-0.5 border-l-2 border-cyan-300/50 pl-2">
    <p>{r.checkedFrames} {t('board.checked')} · {r.faceFrames} {t('board.faces')}</p>
    {r.reframed && <p>{t('board.reframed')}</p>}
    {r.linked && <p>{t('board.linked')}</p>}
    {r.shoulder && <p>{t('board.shoulder.' + r.shoulder)}</p>}
    {r.backgroundAdjusted && <p>{t('board.overscan')}</p>}
    {r.scenery && <p>{t('catalog.' + r.scenery)} · {t('board.' + r.side)}</p>}
    {r.omitted && <p>{t('board.omit.' + r.omitted)}</p>}
  </div>
}

function Notes({ board, direct, download }: Pick<BoardProps, 'direct' | 'download'> & { board: ReviewedBoard }) {
  const t = useCelLabel()
  const file = useRef<HTMLInputElement>(null)
  const [problem, warn] = useState('')
  async function load(input: HTMLInputElement) {
    const source = input.files?.[0]
    input.value = ''
    if (!source) return
    try {
      const notes = await readCameraFile(source, board)
      if (file.current !== input || input.matches(':disabled')) return
      warn('')
      direct(notes)
    } catch (error) {
      warn(error instanceof StaleCamera ? 'board.stale' : 'board.invalid')
    }
  }
  return <div>
    <div className="flex flex-wrap gap-1">
      <button type="button" className={button} onClick={() => download(cameraFile(board), 'camera.json')}>{t('board.export')}</button>
      <button type="button" className={button} onClick={() => file.current?.click()}>{t('board.import')}</button>
      <input type="file" aria-label={t('board.import')} accept=".json,application/json" hidden ref={file} onChange={event => void load(event.currentTarget)} />
      <button type="button" className={button} onClick={() => download(board, 'director.json')}>{t('board.save')}</button>
      <button type="button" className={button} onClick={() => direct()}>{t('board.reset')}</button>
    </div>
    {problem && <p role="alert" className="text-amber-300">{t(problem)}</p>}
  </div>
}

function Board({ draft, direct, download, board, timing, focus }: BoardProps & { board: ReviewedBoard; focus?: number }) {
  const t = useCelLabel()
  const [index, select] = useState(() => focus ? Math.max(0, board.shots.findIndex(s => s.line === focus)) : 0)
  const [pinned, pin] = useState<AnimeDraft>()
  const shot = board.shots[index]
  const crossing = shot.lines.filter(n => n !== shot.line)
  return <div className="space-y-2" role="group" aria-label={t('board.title')}>
    <div className="flex items-center gap-1">
      <button type="button" className={button} disabled={!index} title={t(index ? 'board.prev' : 'board.atFirst')} aria-label={t('board.prev')} onClick={() => select(index - 1)}><ChevronLeft size={14} /></button>
      <select aria-label={t('board.shot')} className={field} value={index} onChange={e => select(Number(e.target.value))}>
        {board.shots.map((s, i) => <option key={s.shot} value={i}>
          {s.review.issues.length ? '⚠ ' : ''}{s.shot} · {t('board.angle.' + s.angle)} · {(s.startFrame / board.fps).toFixed(2)} {t('timeUnit')}
        </option>)}
      </select>
      <button type="button" className={button} disabled={index === board.shots.length - 1} title={t(index === board.shots.length - 1 ? 'board.atLast' : 'board.next')} aria-label={t('board.next')} onClick={() => select(index + 1)}><ChevronRight size={14} /></button>
    </div>
    {shot.line && <p className="break-words font-medium text-text-primary">{shot.line} · {lineLabel(draft, shot.line)}</p>}
    {crossing.map(n => <p key={n} className="break-words">{t('board.heard')} · {lineLabel(draft, n)}</p>)}
    <ShotMonitor key={shot.shot} draft={draft} shot={shot} board={board} pinned={pinned} />
    <CompareActions draft={draft} pinned={pinned} pin={pin} direct={direct} />
    {shot.line && <button type="button" className={shot.gestureCue ? highlight : button} aria-pressed={!!shot.gestureCue}
      onClick={() => timing(shot.line!)}>{t('board.afterPause')}</button>}
    <Choices draft={draft} direct={direct} shot={shot} board={board} />
    <Readout shot={shot} />
    {board.shots.some(s => s.reason === 'note' && !s.line) && <p className="text-amber-300">{t('board.pickup')}</p>}
    <Notes board={board} direct={direct} download={download} />
  </div>
}

export function AnimeBoard(props: BoardProps) {
  const t = useCelLabel()
  const board = props.draft.director
  const [focus, select] = useState<number>()
  if (board) return <Board {...props} key={board.revision} board={board} focus={focus}
    timing={line => { select(line); props.timing(line) }} />
  return <div className="space-y-1">
    <button type="button" className={highlight + ' flex items-center gap-2'} onClick={() => props.direct({})}>
      <Film size={14} /> {t('board.title')}
    </button>
    <p>{t('board.hint')}</p>
  </div>
}
