import { useEffect, useState } from 'react'
import { coverageReader, type FaceCheck } from '../../../lib/scene2d/cel/faceCoverage'
import type { StoryShot } from '../../../lib/scene2d/cel/storyboard'
import type { AnimatorScene } from '../../../lib/scene2d/types'
import { button, useCelLabel } from './labels'

type Props = { scene: AnimatorScene; shot: StoryShot; seek: (frame: number) => void }

export function CheckForeground({ scene, shot, seek }: Props) {
  const t = useCelLabel()
  const [busy, setBusy] = useState(false)
  const [done, finish] = useState<{ scene: AnimatorScene; shot: StoryShot; result?: FaceCheck }>()
  const latest = done?.scene === scene && done.shot === shot ? done : undefined
  useEffect(() => {
    if (!busy) return
    let frame = shot.startFrame, tick: number
    try {
      const { check, result } = coverageReader(scene)(shot)
      function step() {
        try {
          const start = performance.now()
          do { check(frame++) } while (frame < shot.endFrame && performance.now() - start < 8)
          if (frame < shot.endFrame) tick = requestAnimationFrame(step)
          else { finish({ scene, shot, result }); setBusy(false) }
        } catch { finish({ scene, shot }); setBusy(false) }
      }
      tick = requestAnimationFrame(step)
    } catch { finish({ scene, shot }); setBusy(false) }
    return () => cancelAnimationFrame(tick)
  }, [busy, scene, shot])
  return <div className="space-y-1">
    <button className={button} type="button" onClick={() => setBusy(!busy)} title={t('board.alphaHelp')}>
      {t(busy ? 'cancel' : 'board.alphaCheck')}
    </button>
    <div aria-live="polite">
      {busy && t('board.checking')}
      {!busy && latest && <CoverageResult result={latest.result} seek={seek} />}
    </div>
  </div>
}

function CoverageResult({ result, seek }: { result?: FaceCheck; seek: Props['seek'] }) {
  const t = useCelLabel()
  if (!result) return <p className="text-amber-300">{t('board.alphaError')}</p>
  if (!result.landmarks) return <p>{t('board.noFace')}</p>
  if (!result.issues.length) return <p>{result.checkedFrames} · {t('board.noCover')}</p>
  return result.issues.map(i => <button key={i.actor + '-' + i.frame} type="button" onClick={() => seek(i.frame)}
    className="block text-left text-amber-300">{t('board.cover')} · {i.actor} · {i.frame}–{i.endFrame - 1} · {i.peakPercent}%</button>)
}
