import { useEffect, useRef, useState } from 'react'
import { readTake } from './readVoice'
import { VISEMES, type Viseme } from '../../scene3d/speech/types'
import { cueAt } from '../../scene3d/speech/track'
import type { Scene } from '../../../types'
import type { Actor, Voice } from '../../../lib/scene2d/cel/contract'
import { field, button, highlight, useCelLabel } from './labels'

function CueInspector({ line, seconds, onEdit }: { line: Voice; seconds: number; onEdit: (voice: Voice) => void }) {
  const t = useCelLabel()
  const at = line.cues.findIndex(cue => seconds >= cue.start && seconds < cue.end)
  const cue = line.cues[at]
  if (!cue) return <p>{t('scrub')}</p>
  function change(viseme: Viseme) {
    onEdit({ ...line, cues: line.cues.map((item, i) => i === at ? { ...item, viseme, manual: true } : item) })
  }
  return <label className="flex items-center gap-2">
    <span className="shrink-0">{t('mouth')} · {cue.start.toFixed(2)}–{cue.end.toFixed(2)}</span>
    <select aria-label={t('mouth')} value={cue.viseme} className={field} onChange={event => change(event.target.value as Viseme)}>
      {VISEMES.map(sound => <option value={sound} key={sound}>{t('mouths.' + sound)}</option>)}
    </select>
  </label>
}
function voiceSelection(scene: Scene, actor: Actor, picked: string, seconds: number) {
  const choices = scene.audioTracks?.filter(track => track.kind === 'speech' || track.kind === 'audio') ?? []
  const linked = (actor.speech ?? []).flatMap(line => {
    const track = choices.find(t => line.trackId === t.id && line.filename === t.filename)
    return track ? [{ line, track }] : []
  })
  // Match celMouth's ordering on overlapping lines. In pauses, stay on the most recent take.
  const talking = linked.find(({ track, line }) => track.volume > 0 && cueAt(line.cues, seconds - track.startTime) !== 'rest')
  const ordered = linked.map(v => v.track).sort((a, b) => b.startTime - a.startTime)
  const pinned = choices.find(track => track.id === picked)
  const track = pinned ?? talking?.track ?? ordered.find(t => t.startTime <= seconds) ?? ordered.at(-1) ?? choices[0]
  const line = linked.find(v => v.track === track)?.line
  return { choices, track, line, full: !line && linked.length >= 64, canFollow: !!pinned && linked.length > 0 }
}
export function CelVoice({ actor, scene, seconds, workspace, onVoice, onSeek }: {
  actor: Actor; scene: Scene; seconds: number; workspace: string
  onVoice: (trackId: string, voice?: Voice) => void; onSeek: (seconds: number) => void
}) {
  const t = useCelLabel()
  const [picked, setPicked] = useState('')
  const [analysing, setAnalysing] = useState('')
  const busy = !!analysing
  const { choices, track, line, full, canFollow } = voiceSelection(scene, actor, analysing || picked, seconds)
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [workspace, track?.id, track?.filename])
  const link = async (energy: boolean) => {
    const job = new AbortController()
    pending.current = job
    setAnalysing(track.id); setError('')
    try {
      const { voice } = await readTake({ track, role: 'a' }, workspace, energy, job.signal)
      if (!job.signal.aborted) onVoice(track.id, voice)
    } catch (reason) {
      if (!job.signal.aborted) setError(reason instanceof Error ? reason.message : t('failure'))
    } finally {
      if (pending.current === job) { pending.current = null; setAnalysing('') }
    }
  }
  return <div className="space-y-2 text-[11px] text-text-muted">
    <strong className="text-text-primary">{t('voice')}</strong>
    {!track ? <p>{t('attach')}</p> : <>
      <select aria-label={t('track')} value={track.id} className={field} disabled={busy} title={busy ? t('analyzing') : t('track')} onChange={e => { setPicked(e.target.value); setError('') }}>
        {choices.map(a => <option key={a.id} value={a.id}>{a.name} · {a.startTime.toFixed(2)}</option>)}
      </select>
      <div className="flex flex-wrap gap-1">
        {busy ? <button type="button" className={button} onClick={() => pending.current?.abort()}>{t('cancel')}</button> : <>
          {full ? <span>{t('full')}</span> : <>
            <button type="button" className={highlight} onClick={() => void link(false)}>{t('phonemes')}</button>
            <button type="button" className={button} onClick={() => void link(true)}>{t('level')}</button>
          </>}
          {line && <button type="button" className={button} onClick={() => onVoice(track.id)}>{t('unlink')}</button>}
          {canFollow && <button type="button" className={button} onClick={() => setPicked('')}>{t('followVoice')}</button>}
        </>}
      </div>
      {busy && <p role="status">{t('analyzing')}</p>}
      {track.kind === 'audio' && <p>{t('asSpeech')}</p>}
      {error && <p role="alert" className="text-amber-300">{error}</p>}
      {!busy && line && <>
        <button type="button" className="text-cyan-200 underline" onClick={() => onSeek(track.startTime)}>{t('seekLine')} · {line.driver} · {line.cues.length}</button>
        <CueInspector line={line} seconds={seconds - track.startTime} onEdit={next => onVoice(track.id, next)} />
      </>}
      <p>{t('syncHint')}</p>
    </>}
  </div>
}
