import { useLayoutEffect, useRef } from 'react'
import { paintCel } from '../../../lib/scene2d/cel/paint'
import { whaleWindow } from '../../../lib/scene2d/cel/whale'
import { sceneTimeToLayerTime } from '../../../lib/sceneTimeline'
import type { Scene, SceneLayer } from '../../../types'

/** One local layer, centred inside the same transformed box as an image. Bucket the backing size
 * so a camera push does not reallocate large preview buffers on every display refresh. */
export function CelPreview({ scene, layer, seconds, width, scale = 1, interactive = true }: {
  scene: Scene; layer: SceneLayer; seconds: number; width: number; scale?: number; interactive?: boolean
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const aspect = scene.width / scene.height
  const swimmer = layer.cel?.kind === 'whale' ? layer.cel : undefined
  const box = swimmer ? whaleWindow(swimmer, sceneTimeToLayerTime(layer, seconds), aspect) : { x: 0, y: 0, width: 1, height: 1 }
  const ratio = aspect * box.width / box.height
  const bufferWidth = Math.max(64, Math.min(2560, Math.round(1920 * ratio), Math.ceil(width * scale * box.width * 1.25 / 128) * 128))
  const bufferHeight = Math.max(1, Math.min(1920, Math.round(bufferWidth / ratio)))
  const style = swimmer ? {
    width: box.width * 100 + '%', height: box.height * 100 + '%', maxWidth: 'none',
    transform: `translate(${(box.x + .5) / box.width * 100 - 50}%, ${(box.y + .5) / box.height * 100 - 50}%)`,
  } : undefined
  useLayoutEffect(() => {
    const canvas = ref.current
    const c = canvas?.getContext('2d')
    if (!canvas || !c) return
    c.resetTransform()
    c.clearRect(0, 0, canvas.width, canvas.height)
    const w = canvas.width / box.width, h = canvas.height / box.height
    c.translate(canvas.width / 2 - box.x * w, canvas.height / 2 - box.y * h)
    paintCel(c, scene, layer, seconds, w, h)
  }, [layer, scene, seconds, bufferWidth, bufferHeight, box.x, box.y, box.width, box.height])
  const actor = layer.cel?.kind === 'actor'
  return <>
    <canvas ref={ref} data-layer-id={interactive ? layer.id : undefined} width={bufferWidth} height={bufferHeight} style={style} className="pointer-events-none h-full w-full" />
    {interactive && actor && <span className="pointer-events-auto absolute inset-y-[7%] left-1/2 -translate-x-1/2" style={{ width: Math.min(100, 25 / aspect) + '%' }} />}
  </>
}
