import { sequenceSource, sequenceSources, type FrameSequence } from '../../lib/scene2d/motion'
import type { SceneLayer } from '../../types'

export type SequenceImages = Map<string, HTMLImageElement>

/** The same sources as Video 2D's workspace and example renderer, plus
 * in-memory object URLs while editing. Opening a scene must not fetch a
 * remote host specified in a frame list. */
export function localSequenceSource(url: string) {
  const value = url.trim()
  return /^(?:\/api\/v1\/(?:file|uploads)\/|\/examples\/|data:image\/|blob:)/i.test(value) ? value : undefined
}

export function loadSceneImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`Scene image could not load: ${source.slice(0, 200)}`))
    image.src = source
  })
}

/** Only an export preloads the entire sequence. Decodes are shared across
 * repeated frames, mirrored actors and layers with different offsets. */
export async function loadSequenceImages(layers: SceneLayer[]): Promise<SequenceImages> {
  const sources = new Set(layers.flatMap(layer => layer.visible && layer.sequence ? sequenceSources(layer.sequence) : []))
  const result: SequenceImages = new Map()
  await Promise.all([...sources].map(async source => {
    const local = localSequenceSource(source)
    if (!local) throw new Error('Use workspace images or local examples for a frame sequence.')
    result.set(source, await loadSceneImage(local))
  }))
  return result
}

export function exportedPicture(images: SequenceImages | undefined, sequence: FrameSequence | undefined, seconds: number) {
  return images && sequence ? images.get(sequenceSource(sequence, seconds)) : undefined
}
