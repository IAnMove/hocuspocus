import { useEffect, useRef, useState } from 'react'
import { getPlayableFileUrl } from '../../../api/client'
import { analyzeSceneSpeechDetailed } from '../../../api/scene3dSpeech'
import { decodeVoice, voiceWav } from '../../scene3d/speech/audio'
import { amplitudeCues, parseMouthCues } from '../../scene3d/speech/track'
import { VISEMES, type Viseme } from '../../scene3d/speech/types'
import type { Scene } from '../../../types'
import type { Actor, Voice } from '../../../lib/scene2d/cel/contract'
import { field, button, highlight, useCelLabel } from './labels'

type Track = NonNullable<Scene['audioTracks']>[number]
async function analyze(track: Track, workspace: string, energy: boolean, signal: AbortSignal): Promise<Voice> {
  const buffer = await decodeVoice(getPlayableFileUrl('', track.filename, workspace), signal)
  const source = { trackId: track.id, filename: track.filename }
  if (energy) return { ...source, driver: 'energy', cues: amplitudeCues(buffer) }
  const wav = await voiceWav(buffer)
  const result = await analyzeSceneSpeechDetailed(wav, { signal, dialogue: track.prompt, engine: 'auto' })
  return { ...source, driver: result.recognizer, cues: parseMouthCues(result) }
}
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
function voiceSelection(scene: Scene, actor: Actor, picked: string) {
  const choices = scene.audioTracks?.filter(track => track.kind === 'speech' || track.kind === 'audio') ?? []
  const track = choices.find(track => track.id === picked) ?? choices[0]
  const line = actor.speech?.find(voice => voice.trackId === track?.id && voice.filename === track?.filename)
  const full = !line && (actor.speech ?? []).filter(v => choices.some(t => v.trackId === t.id && v.filename === t.filename)).length >= 64
  return { choices, track, line, full }
}
export function CelVoice({ actor, scene, seconds, workspace, onVoice, onSeek }: {
  actor: Actor; scene: Scene; seconds: number; workspace: string
  onVoice: (trackId: string, voice?: Voice) => void; onSeek: (seconds: number) => void
}) {
  const t = useCelLabel()
  const [picked, setPicked] = useState('')
  const { choices, track, line, full } = voiceSelection(scene, actor, picked)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [workspace, track?.id, track?.filename])
  const link = async (energy: boolean) => {
    const job = new AbortController()
    pending.current = job
    setBusy(true); setError('')
    try {
      const result = await analyze(track, workspace, energy, job.signal)
      if (!job.signal.aborted) onVoice(track.id, result)
    } catch (reason) {
      if (!job.signal.aborted) setError(reason instanceof Error ? reason.message : t('failure'))
    } finally {
      if (pending.current === job) { pending.current = null; setBusy(false) }
    }
  }
  return <div className="space-y-2 text-[11px] text-text-muted">
    <strong className="text-text-primary">{t('voice')}</strong>
    {!track ? <p>{t('attach')}</p> : <>
      <select aria-label={t('track')} value={track.id} className={field} disabled={busy} title={busy ? t('analyzing') : t('track')} onChange={e => { setPicked(e.target.value); setError('') }}>
        {choices.map(a => <option key={a.id} value={a.id}>{a.name} · {a.startTime.toFixed(2)}</option>)}
      </select>
      <div className="flex flex-wrap gap-1">
        {busy ? <button type="button" className={button} onClick={() => pending.current?.abort()}>{t('cancel')}</button> : full ? <span>{t('full')}</span> : <>
          <button type="button" className={highlight} onClick={() => void link(false)}>{t('phonemes')}</button>
          <button type="button" className={button} onClick={() => void link(true)}>{t('level')}</button>
        </>}
        {line && <button type="button" className={button} onClick={() => onVoice(track.id)}>{t('unlink')}</button>}
      </div>
      {busy && <p role="status">{t('analyzing')}</p>}
      {track.kind === 'audio' && <p>{t('asSpeech')}</p>}
      {error && <p role="alert" className="text-amber-300">{error}</p>}
      {line && <>
        <button type="button" className="text-cyan-200 underline" onClick={() => onSeek(track.startTime)}>{t('seekLine')} · {line.driver} · {line.cues.length}</button>
        <CueInspector line={line} seconds={seconds - track.startTime} onEdit={next => onVoice(track.id, next)} />
      </>}
      <p>{t('syncHint')}</p>
    </>}
  </div>
}
