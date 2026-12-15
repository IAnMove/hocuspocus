import { useState } from 'react'
import type { DirectionNotes } from '../../../lib/scene2d/cel/storyboard'
import { AnimeBoard } from './AnimeBoard'
import { Framing } from './CelMonitor'
import { button, highlight, useCelLabel } from './labels'
import { AnimeTakes, type TakesProps } from './AnimeTakes'

type Review = TakesProps & {
  apply: () => void; direct: (notes?: DirectionNotes) => void; timing: (line: number) => void
  generate: (art: boolean, speech: boolean) => void
}

function save(data: object, filename: string) {
  const link = document.createElement('a')
  link.download = filename
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

function Media({ draft, generate }: Pick<Review, 'draft' | 'generate'>) {
  const t = useCelLabel()
  const [images, setImages] = useState(false)
  const [voices, setVoices] = useState(false)
  const art = draft.media.filter(job => job.command.operation === 'generation.image')
  const speech = draft.media.length - art.length
  if (!draft.media.length) return null
  return <details>
    <summary className="cursor-pointer text-cyan-200">{t('qwen')} · {art.length} + {speech}</summary>
    <p className="my-1">{t('qwenHint')}</p>
    {art.length > 0 && <label className="block">
      <input type="checkbox" checked={images} className="mr-1" onChange={event => setImages(event.target.checked)} />
      {t('paintings')} · {t('artModel')} × {art.length}
    </label>}
    {speech > 0 && <label className="block">
      <input type="checkbox" checked={voices} className="mr-1" onChange={event => setVoices(event.target.checked)} />
      {t('recordings')} · {t('ttsModel')} × {speech}
    </label>}
    <details className="max-h-48 overflow-auto rounded bg-bg-primary p-1.5">
      <summary className="cursor-pointer">{t('prompts')}</summary>
      {draft.media.map(job => <p key={job.key} className="mb-1 break-words">
        <strong className="text-text-primary">{job.key}</strong> · {String(job.command.input.params.prompt)}
      </p>)}
    </details>
    <div className="mt-1 flex flex-wrap gap-1">
      <button type="button" className={highlight} disabled={!images && !voices} title={!images && !voices ? t('chooseMedia') : t('produce')} onClick={() => generate(images, voices)}>{t('produce')}</button>
      <button type="button" className={button} onClick={() => save(draft.media, 'media.commands.json')}>{t('savePlan')}</button>
    </div>
  </details>
}

export function AnimeReview(props: Review) {
  const { draft, workspace, apply, generate } = props
  const t = useCelLabel()
  const { document, cuts, source, mode } = draft
  return <div className="space-y-2 rounded border border-cyan-300/30 p-2" role="group" aria-label={t('previewDraft')}>
    <p>{t(mode === 'recorded' ? 'recorded' : 'silent')} · {document.duration.toFixed(2)} {t('timeUnit')} · {cuts.length} {t('cutCount')}</p>
    {draft.energy && <p>{t('energyFallback')}</p>}
    {!draft.director && <div className="flex gap-1 overflow-x-auto">{cuts.map(({ start }, i) =>
      <div key={start} className="w-32 shrink-0">
        <Framing small scene={document} seconds={(start + (cuts[i + 1]?.start ?? document.duration)) / 2} />
        {i + 1} · {start.toFixed(2)} {t('timeUnit')}
      </div>)}</div>}
    <AnimeBoard draft={draft} direct={props.direct} timing={props.timing} download={save} />
    <Media draft={draft} generate={generate} />
    {mode === 'recorded' && <AnimeTakes {...props} />}
    <p className="text-amber-300">{t('applyScriptHint')}</p>
    <div className="flex flex-wrap gap-1">
      <button className={highlight} type="button" onClick={apply}>{t('mount')}</button>
      <button className={button} type="button" onClick={() => save({ ...source, workspace }, 'story.json')}>{t('saveScript')}</button>
    </div>
  </div>
}
