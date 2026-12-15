import { useEffect, useState } from 'react'
import { stagePainting } from '../../../lib/scene2d/cel/studio'
import type { AnimatorScene } from '../../../lib/scene2d/types'
import { loadSceneImage } from '../sequenceMedia'

type Pictures = Map<string, HTMLImageElement>
type Loading = { ready: Promise<Pictures>; users: number }
const loading = new Map<string, Loading>()

// Share the backdrop with every thumbnail on the shot planner, then release all references.
function acquire(key: string) {
  const cached = loading.get(key)
  if (cached) { cached.users++; return cached.ready }
  const sources: string[] = JSON.parse(key)
  const ready = Promise.all(sources.map(async src => [src, await loadSceneImage(src)] as const))
    .then(entries => new Map(entries))
  loading.set(key, { ready, users: 1 })
  return ready
}

export function usePaintings(scene: AnimatorScene) {
  const [pictures, set] = useState<{ key: string; images?: Pictures }>()
  const key = JSON.stringify([...new Set(scene.layers.filter(stagePainting).map(l => l.source))])
  useEffect(() => {
    if (key === '[]') return
    let current = true
    acquire(key).then(images => { if (current) set({ key, images }) }, () => { if (current) set({ key }) })
    return () => {
      current = false
      const entry = loading.get(key)
      if (entry && --entry.users === 0) loading.delete(key)
    }
  }, [key])
  return pictures?.key === key ? pictures : undefined
}
