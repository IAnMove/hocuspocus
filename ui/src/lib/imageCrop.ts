import { fitFile } from './imageFit'
import { uploadImage } from '../api/generation'
import { getOutputThumbnailUrl, type ApiOutput } from '../api/outputs'
import { randomUuid } from './uuid'

export type CropRect = { x: number; y: number; width: number; height: number }
const bounded = (value: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number.isFinite(value) ? value : min)))

/** All coordinates are original, EXIF-oriented pixels, never preview pixels. */
export function clampCrop(rect: CropRect, width: number, height: number): CropRect {
  const x = bounded(rect.x, 0, width - 1), y = bounded(rect.y, 0, height - 1)
  return { x, y, width: bounded(rect.width, 1, width - x), height: bounded(rect.height, 1, height - y) }
}

export function cropFromPoints(a: { x: number; y: number }, b: { x: number; y: number }, width: number, height: number): CropRect {
  const ax = bounded(a.x, 0, width), ay = bounded(a.y, 0, height)
  const bx = bounded(b.x, 0, width), by = bounded(b.y, 0, height)
  return clampCrop({ x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.abs(ax - bx), height: Math.abs(ay - by) }, width, height)
}

export function cropSize(crop: CropRect, percent = 100) {
  const scale = bounded(percent, 10, 200) / 100
  const factor = scale > 1 ? Math.max(1, Math.min(scale, 4096 / Math.max(crop.width, crop.height))) : scale
  return { width: Math.max(1, Math.round(crop.width * factor)), height: Math.max(1, Math.round(crop.height * factor)) }
}

export async function cropImageFile(image: HTMLImageElement, rect: CropRect, name: string, percent = 100): Promise<File> {
  const crop = clampCrop(rect, image.naturalWidth, image.naturalHeight)
  const canvas = document.createElement('canvas')
  const size = cropSize(crop, percent)
  canvas.width = size.width; canvas.height = size.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas is unavailable')
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, size.width, size.height)
  // Unique name even for repeated identical crops. Never write back to the source.
  const stem = name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}_-]/gu, '-').slice(0, 80) || 'image'
  return fitFile(canvas, `${stem}-crop-${randomUuid()}.png`)
}

export async function saveCroppedImage(file: File): Promise<ApiOutput> {
  const uploaded = await uploadImage(file)
  return { name: uploaded.filename, type: 'image', mode: null, size: file.size,
    created_at: Date.now() / 1000, url: uploaded.url, path: uploaded.path,
    workspace_id: '__uploads__', thumbnail_url: `${getOutputThumbnailUrl(uploaded.filename, '__uploads__')}&size=sm` }
}
