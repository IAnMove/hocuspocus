import { useEffect, useRef, useState } from 'react'

/**
 * One GLB in 3D that the mouse or a finger can turn: `<model-viewer>`, whose script is fetched the first time one is shown.
 * `onError` runs when the file cannot be loaded (deleted, or not a model).
 */
export function GlbViewer({ src, alt, className, autoRotate, loadingLabel, onError, testId }: {
  src: string
  alt?: string
  className?: string
  autoRotate?: boolean
  loadingLabel: string
  onError?: () => void
  testId?: string
}) {
  const [ready, setReady] = useState(false)
  const element = useRef<HTMLElement>(null)
  useEffect(() => {
    let cancelled = false
    void import('@google/model-viewer').then(() => { if (!cancelled) setReady(true) }).catch(() => { /* stays on the loading line */ })
    return () => { cancelled = true }
  }, [])
  useEffect(() => {
    const viewer = element.current
    if (!viewer || !onError) return
    const failed = () => onError()
    viewer.addEventListener('error', failed)
    return () => viewer.removeEventListener('error', failed)
  }, [ready, src, onError])
  if (!ready) return <p className="p-2 text-center text-[10px] text-text-muted">{loadingLabel}</p>
  return <model-viewer ref={element} key={src} src={src} alt={alt} camera-controls auto-rotate={autoRotate || undefined}
    interaction-prompt="none" className={className} data-testid={testId} />
}
