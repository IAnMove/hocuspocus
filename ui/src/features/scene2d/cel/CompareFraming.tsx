import { useState } from 'react'
import type { AnimatorScene } from '../../../lib/scene2d/types'
import type { AnimeDraft } from './animeDirector'
import { cameraSettings } from './cameraNotes'
import { Framing } from './CelMonitor'
import { button, useCelLabel } from './labels'
import type { DirectionNotes } from '../../../lib/scene2d/cel/storyboard'

type Reference = {
  draft: AnimeDraft; pinned?: AnimeDraft; pin: (draft?: AnimeDraft) => void; direct: (notes: DirectionNotes) => void
}

export function CompareActions({ draft, pinned, pin, direct }: Reference) {
  const t = useCelLabel()
  if (!pinned) return <button type="button" className={button} onClick={() => pin(draft)}>{t('board.pin')}</button>
  return <div className="space-y-1">
    <p>{t('board.compareHint')}</p>
    <div className="flex flex-wrap gap-1">
      <button type="button" className={button} onClick={() => direct(cameraSettings(pinned))}>{t('board.restoreA')}</button>
      <button type="button" className={button} onClick={() => pin()}>{t('board.release')}</button>
    </div>
  </div>
}

type Pair = { scene: AnimatorScene; reference?: AnimatorScene; seconds: number }

/** Both views share one frame clock. The divider spans the picture, excluding pillarboxes. */
export function CompareFraming({ scene, reference, seconds }: Pair) {
  const t = useCelLabel()
  const [split, set] = useState(50)
  const width = 10 * scene.width / scene.height
  return <>
    <div className="flex h-40 items-center justify-center overflow-hidden rounded bg-black">
      <div className="relative h-full max-w-full" style={{ width: width + 'rem' }}>
        <Framing scene={scene} seconds={seconds} />
        {reference && <>
          <div className="absolute inset-0 bg-black" style={{ clipPath: 'inset(0 ' + (100 - split) + '% 0 0)' }}>
            <Framing scene={reference} seconds={seconds} />
          </div>
          <div aria-hidden="true" className="absolute inset-y-0 border-l border-white/90" style={{ left: split + '%' }} />
        </>}
      </div>
    </div>
    {reference && <label className="mt-1 flex items-center gap-1 text-[11px]">
      {t('board.reference')}
      <input type="range" min={0} max={100} value={split} aria-label={t('board.divide')}
        className="min-w-0 flex-1 accent-cyan-300" onChange={e => set(e.target.valueAsNumber)} />
      {t('board.current')}
    </label>}
  </>
}
