import { useEffect, useRef, useState } from 'react'
import { checkSpeech, type SpeechCheck } from '../../../api/characters'
import { getFileUrl } from '../../../api/outputs'
import { takesFor, type AnimeDraft } from './animeDirector'
import { button, field, highlight, useCelLabel } from './labels'

export type TakesProps = {
  draft: AnimeDraft; workspace: string; previous?: AnimeDraft; index?: number
  retake: (index: number) => void; undo: () => void
}

type Line = ReturnType<typeof takesFor>[number]

function Transcript({ line, workspace }: { line: Line; workspace: string }) {
  const t = useCelLabel()
  const pending = useRef<AbortController | null>(null)
  const [check, setCheck] = useState<SpeechCheck>()
  const [working, setWorking] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => () => pending.current?.abort(), [])
  async function compare() {
    if (pending.current) return
    const request = new AbortController()
    pending.current = request
    setWorking(true)
    setFailed(false)
    try {
      const result = await checkSpeech({ workspace, ...line, signal: request.signal })
      if (!request.signal.aborted) setCheck(result)
    } catch {
      if (!request.signal.aborted) setFailed(true)
    } finally {
      if (!request.signal.aborted) setWorking(false)
      pending.current = null
    }
  }
  return <div aria-live="polite">
    {!check && <button className={button} type="button" disabled={working} title={working ? t('transcribing') : undefined} onClick={() => void compare()}>
      {t(working ? 'transcribing' : 'compareSpeech')}
    </button>}
    {failed && <p role="alert">{t('checkFailed')}</p>}
    {check && <div className="space-y-0.5">
      <p className="break-words">{t('transcribed')} · {check.transcript || t('emptyText')}</p>
      <p>{t('wer')} · {Math.round(check.wer * 100)} % · {check.wordsPerSecond.toFixed(1)} {t('wordsSecond')}</p>
      {check.warnings.length > 0 && <p className="text-amber-300">{t('checkByEar')}</p>}
    </div>}
  </div>
}

export function AnimeTakes({ draft, workspace, index, previous, retake, undo }: TakesProps) {
  const t = useCelLabel()
  const [current, select] = useState(index ?? 0)
  const lines = takesFor(draft)
  const line = lines[current]
  const last = previous && current === index && takesFor(previous)[current]
  if (!line) return null
  return <details open={index !== undefined} className="space-y-1">
    <summary className="cursor-pointer text-cyan-200">{t('listenTakes')} · {lines.length}</summary>
    <select className={field} aria-label={t('pickTake')} value={current} onChange={event => select(Number(event.target.value))}>
      {lines.map(({ speaker, text }, i) => <option key={i} value={i}>{i + 1} · {speaker} · {text.slice(0, 40)}</option>)}
    </select>
    <p className="break-words">{line.text}</p>
    <audio className="h-9 w-full" controls preload="none" aria-label={t('takeNow')} src={getFileUrl(line.file, workspace)} />
    <Transcript key={current + '-' + line.file} line={line} workspace={workspace} />
    {last && <>
      <p>{t('takeBefore')}</p>
      <audio className="h-9 w-full" controls preload="none" aria-label={t('takeBefore')} src={getFileUrl(last.file, workspace)} />
      <button className={button} type="button" onClick={undo}>{t('keepPrevious')}</button>
    </>}
    <button className={highlight} type="button" disabled={line.take >= 1000} title={line.take >= 1000 ? t('takeLimit') : t('repeatOneHint')} onClick={() => retake(current)}>
      {t('repeatOne')} · {current + 1}
    </button>
    <p>{t('repeatOneHint')}</p>
  </details>
}
