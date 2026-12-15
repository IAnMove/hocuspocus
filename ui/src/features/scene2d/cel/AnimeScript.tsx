import { useEffect, useRef, useState } from 'react'
import type { AnimatorScene } from '../../../lib/scene2d/types'
import { PALETTES } from '../../../lib/scene2d/cel/contract'
import { actorScript } from './lastScript'
import { animeExamples, readScript, recordDraft, rehearse, retakeDraft, timeGesture, type AnimeDraft } from './animeDirector'
import { button, field, highlight, useCelLabel } from './labels'
import { AnimeReview } from './AnimeReview'

type Props = {
  scene: AnimatorScene; workspace: string; onSeek: (seconds: number) => void; onSelect: (id: string) => void
  onUpdate: (change: (scene: AnimatorScene) => AnimatorScene) => void
}

function setup(values: FormData, scene: AnimatorScene) {
  const role = (who: string) => ({ look: values.get('look' + who), voice: values.get('voice' + who) })
  const place = String(values.get('place') ?? '').trim(), detail = String(values.get('detail') ?? '').trim()
  return {
    story: { title: String(values.get('title')).trim(), light: values.get('light'), weather: values.get('weather'),
      ...(values.get('moment') && { moment: { kind: values.get('moment'), line: Number(values.get('momentLine')) } }),
      ...(place && { place }), ...(detail && { detail }) },
    language: values.get('language'), cast: { A: role('A'), B: role('B') }, set: values.get('set'),
    format: scene.width === scene.height ? 'square' : scene.width > scene.height ? 'landscape' : 'portrait',
    seed: Number(values.get('seed')),
    ...(values.has('reflectedLight') && { reflectedLight: true }),
  }
}

function Casting({ who }: { who: 'A' | 'B' }) {
  const t = useCelLabel()
  return <div className="grid min-w-0 grid-cols-2 gap-1">
    <label>{t('actorLabel')} {who}
      <select className={field} name={'look' + who} defaultValue={who === 'A' ? 'pilot' : 'courier'}>
        {['pilot', 'courier', 'runner', 'scholar'].map(k => <option value={k} key={k}>{t('catalog.' + k)}</option>)}
      </select>
    </label>
    <label>{t('voiceLabel')} {who}
      <select className={field} name={'voice' + who} defaultValue={who === 'A' ? 'vivian' : 'ryan'}>
        {['vivian', 'ryan', 'serena', 'aiden', 'ono_anna', 'sohee', 'uncle_fu', 'dylan', 'eric'].map(k => <option value={k} key={k}>{k}</option>)}
      </select>
    </label>
  </div>
}

function Moment({ script }: { script: string }) {
  const t = useCelLabel()
  const [kind, select] = useState('')
  const lines = script.split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, 20)
  return <>
    <label>{t('moment')}<select className={field} name="moment" onChange={event => select(event.target.value)} value={kind}>
      <option value="">{t('noMoment')}</option>
      {['aurora', 'comet', 'whale', 'fireflies', 'signal', 'radio'].map(k => <option value={k} key={k}>{t('catalog.' + k)}</option>)}
    </select></label>
    {kind && lines.length > 0 && <>
      <label>{t('momentLine')}<select className={field} name="momentLine" key={lines.length} defaultValue={Math.ceil(lines.length / 2)}>
        {lines.map((line, i) => <option key={i} value={i + 1}>{i + 1} · {line.slice(0, 50)}</option>)}
      </select></label>
      <p>{t('momentHint')}</p>
      {['comet', 'aurora', 'signal', 'fireflies'].includes(kind) && <label className="flex items-start gap-1">
        <input type="checkbox" name="reflectedLight" />{t('reflectedLight')}
      </label>}
    </>}
  </>
}

function Details({ script }: { script: string }) {
  const t = useCelLabel()
  return <>
    <label>{t('scriptTitle')}<input className={field} maxLength={72} name="title" defaultValue={t('demoTitle')} /></label>
    <details>
      <summary className="cursor-pointer text-text-primary">{t('castStage')}</summary>
      <Casting who="A" /><Casting who="B" />
      <div className="grid grid-cols-2 gap-1">
        <label>{t('scriptSet')}<select className={field} name="set">
          {['platform', 'coast', 'roof', 'carriage'].map(k => <option value={k} key={k}>{t('stage.' + k)}</option>)}
        </select></label>
        <label>{t('palette')}<select className={field} name="light" defaultValue="dusk">
          {PALETTES.map(k => <option value={k} key={k}>{t('option.' + k)}</option>)}
        </select></label>
        <label>{t('weather')}<select className={field} name="weather">
          {['still', 'rain', 'snow', 'petals'].map(k => <option value={k} key={k}>{t('weatherOptions.' + k)}</option>)}
        </select></label>
        <label>{t('spoken')}<select className={field} name="language" defaultValue={t('defaultLanguage')}>
          <option value="es">{t('languageEs')}</option><option value="en">{t('languageEn')}</option>
        </select></label>
      </div>
      <Moment script={script} />
      <label>{t('scriptPlace')}<textarea className={field} rows={2} name="place" maxLength={480} /></label>
      <label>{t('detail')}<input className={field} name="detail" maxLength={360} /></label>
      <label>{t('scriptSeed')}<input type="number" className={field} name="seed" defaultValue={41} min={0} max={2147483647} /></label>
    </details>
  </>
}

function fieldsOf(box: HTMLElement) {
  const values = new FormData()
  for (const element of box.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('[name]')) {
    values.set(element.name, element.value)
  }
  return values
}

function ScriptEditor({ workspace, scene, onUpdate, onSelect, onSeek }: Props) {
  const t = useCelLabel()
  const [script, setScript] = useState(t('demoLines'))
  const [error, fail] = useState(''), [progress, show] = useState('')
  const [review, setReview] = useState<{ source: AnimatorScene; draft: AnimeDraft; previous?: AnimeDraft; index?: number }>()
  const pending = useRef<AbortController | null>(null)
  const fields = useRef<HTMLFieldSetElement>(null)
  useEffect(() => () => pending.current?.abort(), [workspace, scene])
  const preview = review?.source === scene ? review.draft : undefined
  const suggested = actorScript(workspace)
  function edit() { setReview(undefined); fail('') }
  function run(art = false, speech = false) {
    return prepare(signal => preview && (art || speech)
      ? recordDraft(preview, workspace, art, speech, signal, show)
      : rehearse(readScript(script, setup(fieldsOf(fields.current!), scene), t('badScript')), workspace, signal))
  }
  async function prepare(make: (signal: AbortSignal) => Promise<AnimeDraft>, index?: number) {
    if (pending.current) return
    const job = new AbortController()
    pending.current = job
    show(t(index === undefined ? 'reading' : 'retaking'))
    fail('')
    try {
      const draft = await make(job.signal)
      job.signal.throwIfAborted()
      setReview({ source: scene, draft, index, previous: index === undefined ? undefined : preview })
    } catch (reason) {
      if (!job.signal.aborted) fail(reason instanceof Error ? reason.message : String(reason))
    } finally {
      pending.current = null
      show('')
    }
  }
  function apply(draft: AnimeDraft) {
    onUpdate(current => current === scene ? draft.document : current)
    onSelect(draft.document.layers.find(l => l.cel?.kind === 'actor')?.id ?? '')
    onSeek(0)
    setReview(undefined)
  }
  return <div className="mt-1 space-y-2">
    <fieldset disabled={!!progress} title={progress || undefined} ref={fields} onChange={edit} className="min-w-0 space-y-1">
      <label>{t('linesHint')}
        <textarea value={script} aria-label={t('scriptLines')} rows={6} maxLength={98304} className={field} onChange={e => setScript(e.target.value)} />
      </label>
      {suggested && <button type="button" className={button} onClick={() => { edit(); setScript(JSON.stringify(suggested, null, 2)) }}>{t('lastWizard')}</button>}
      <details>
        <summary className="cursor-pointer text-cyan-200">{t('scriptExamples')}</summary>
        <p>{t('examplesHint')}</p>
        <div className="flex flex-wrap gap-1">
          {animeExamples.map(row => <button key={row.id} type="button" className={button}
            onClick={() => { edit(); setScript(JSON.stringify(row.script, null, 2)) }}>{row.name}</button>)}
        </div>
      </details>
      {script.trimStart().startsWith('{') ? <p>{t('jsonScript')}</p> : <Details script={script} />}
      <button type="button" className={highlight} onClick={() => void run()}>{t('rehearse')}</button>
    </fieldset>
    {progress && <p role="status">{progress} <button type="button" className={button} onClick={() => pending.current?.abort()}>{t('cancel')}</button></p>}
    {error && <p role="alert" className="break-words text-amber-300">{error}</p>}
    {preview && <fieldset className="min-w-0" disabled={!!progress} title={progress || undefined}><AnimeReview workspace={workspace} draft={preview} apply={() => apply(preview)} generate={run}
      timing={line => void prepare(signal => timeGesture(preview, line, workspace, signal))}
      direct={notes => void prepare(signal => {
        const source = { ...preview.source }
        if (notes) source.director = notes
        else delete source.director
        return rehearse(source, workspace, signal)
      })}
      index={review?.index} previous={review?.previous}
      undo={() => review?.previous && setReview({ source: scene, draft: review.previous, index: review.index })}
      retake={index => void prepare(signal => retakeDraft(preview, workspace, index, signal), index)} /></fieldset>}
  </div>
}

export function AnimeScript(props: Props) {
  const t = useCelLabel()
  const [open, setOpen] = useState(false)
  return <details onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold text-cyan-200">{t('scriptStudio')}</summary>
    {open && (props.scene.layers.some(l => l.locked) ? <p>{t('locked')}</p> : <ScriptEditor key={props.workspace} {...props} />)}
  </details>
}
