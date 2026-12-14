import { useLayoutEffect, useRef } from 'react'
import { paintCel } from '../../../lib/scene2d/cel/paint'
import type { Scene, SceneLayer } from '../../../types'

/** One local layer, centred inside the same transformed box as an image. Bucket the backing size
 * so a camera push does not reallocate large preview buffers on every display refresh. */
export function CelPreview({ scene, layer, seconds, width, scale = 1, interactive = true }: {
  scene: Scene; layer: SceneLayer; seconds: number; width: number; scale?: number; interactive?: boolean
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const aspect = scene.width / scene.height
  const bufferWidth = Math.max(64, Math.min(2560, Math.round(1920 * aspect), Math.ceil(width * scale * 1.25 / 128) * 128))
  const bufferHeight = Math.max(1, Math.min(1920, Math.round(bufferWidth / aspect)))
  useLayoutEffect(() => {
    const canvas = ref.current
    const c = canvas?.getContext('2d')
    if (!canvas || !c) return
    c.resetTransform()
    c.clearRect(0, 0, canvas.width, canvas.height)
    c.translate(canvas.width / 2, canvas.height / 2)
    paintCel(c, scene, layer, seconds, canvas.width, canvas.height)
  }, [layer, scene, seconds, bufferWidth, bufferHeight])
  const actor = layer.cel?.kind === 'actor'
  return <>
    <canvas ref={ref} data-layer-id={interactive ? layer.id : undefined} width={bufferWidth} height={bufferHeight} className="pointer-events-none h-full w-full" />
    {interactive && actor && <span className="pointer-events-auto absolute inset-y-[7%] left-1/2 -translate-x-1/2" style={{ width: Math.min(100, 25 / aspect) + '%' }} />}
  </>
}
