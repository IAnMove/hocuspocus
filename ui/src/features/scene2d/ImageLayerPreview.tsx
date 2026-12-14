import { useLayoutEffect, useRef } from 'react'
import { sequenceSource, sheetCrop, type FrameSequence } from '../../lib/scene2d/motion'
import type { SceneLayer } from '../../types'
import { localSequenceSource } from './sequenceMedia'

type Picture = { layer: SceneLayer; seconds: number }
type Sheet = Extract<FrameSequence, { kind: 'sheet' }>

function drawTile(canvas: HTMLCanvasElement | null, image: HTMLImageElement | null, sequence: Sheet, seconds: number) {
  if (!canvas || !image) return
  const crop = sheetCrop(sequence, seconds, image.naturalWidth, image.naturalHeight)
  if (!crop) return
  const scale = Math.min(1, 2048 / Math.max(crop.width, crop.height))
  const width = Math.max(1, Math.round(crop.width * scale))
  const height = Math.max(1, Math.round(crop.height * scale))
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return
  context.clearRect(0, 0, width, height)
  context.save()
  if (sequence.mirror) context.setTransform(-1, 0, 0, 1, width, 0)
  context.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height)
  context.restore()
}

/** Keep the full sheet as the painter's media. Showing the cropped canvas
 * as the source would crop it a second time in screenshots and effects. */
function SheetPreview({ layer, seconds, sheet }: Picture & { sheet: Sheet }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const image = useRef<HTMLImageElement>(null)
  useLayoutEffect(() => drawTile(canvas.current, image.current, sheet, seconds), [sheet, seconds])
  return <>
    <img hidden ref={image} data-layer-id={layer.id} src={localSequenceSource(sheet.source)} alt="" crossOrigin="anonymous"
      onLoad={event => drawTile(canvas.current, event.currentTarget, sheet, seconds)} />
    <canvas ref={canvas} data-sheet-id={layer.id} aria-label={layer.name}
      className={`h-full w-full select-none ${layer.fill ? 'object-cover' : 'object-contain'}`} />
  </>
}

export function ImageLayerPreview({ layer, seconds }: Picture) {
  const { sequence } = layer
  if (sequence?.kind === 'sheet') return <SheetPreview key={sequence.source} layer={layer} sheet={sequence} seconds={seconds} />
  const source = sequence ? localSequenceSource(sequenceSource(sequence, seconds)) : layer.source
  return <img data-layer-id={layer.id} src={source} alt={layer.name} draggable={false}
    className={`h-full w-full select-none ${layer.fill ? 'object-cover' : 'object-contain'}`} />
}
