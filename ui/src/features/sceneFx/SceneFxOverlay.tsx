import { useEffect, useRef } from 'react'
import { useUiTranslation } from '../../i18n'
import { paintSceneFx, type FxLayerPoint } from './paint'
import { useFxPreview } from './useFxPreview'
import type { SceneFx } from './types'

export function SceneFxOverlay({ cues, seconds, width, height, playing = false, speed = 1, duration, getSource, layerPoint, gain = 1 }: {
  gain?: number
  cues?: SceneFx[]; seconds: number; width: number; height: number; playing?: boolean; speed?: number; duration: number
  getSource?: () => CanvasImageSource | null
  /** Places beams that start on a layer (a rifle on a cutout), as the export does. */
  layerPoint?: FxLayerPoint
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const getSourceRef = useRef(getSource)
  const { blocked, setGain } = useFxPreview(cues, duration, speed, playing, seconds)
  const { t } = useUiTranslation('sceneFx')
  useEffect(() => { setGain(gain) }, [gain, setGain])
  useEffect(() => { getSourceRef.current = getSource }, [getSource])
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, width, height); paintSceneFx(ctx, width, height, seconds, cues, getSourceRef.current?.() ?? null, layerPoint)
  }, [cues, seconds, width, height, layerPoint])
  return <>
    <canvas ref={ref} width={width} height={height} className="pointer-events-none absolute inset-0 z-[899] h-full w-full" aria-hidden="true" data-testid="scene-fx-overlay" />
    {blocked && <p role="alert">{t('audioBlocked')}</p>}
  </>
}
