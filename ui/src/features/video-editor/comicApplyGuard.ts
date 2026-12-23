import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import { loadMontageState, persistMontageState, type MontageLayers, type MontageRef } from './montage'

type OpenMontage = { layers: MontageLayers; ref: MontageRef | null }

/** A comic transition renders for minutes: what to tell the user when its result was not loaded. */
const notices = new Map<string, string>()

export function takeComicNotice(workspace: string): string | null {
  const notice = notices.get(workspace) ?? null
  notices.delete(workspace)
  return notice
}

/** The editor keeps its own timeline, so its next save must create a file instead of replacing the result. */
export function detachStoredMontage(workspace: string, file: string): void {
  const stored = loadMontageState(workspace)
  if (stored.ref?.file !== file) return
  persistMontageState(workspace, stored.layers, { ...stored.ref, detached: true })
}

export interface ComicApplyCheck {
  /** True when the editor still shows the workspace and timeline the transition started from. */
  unchanged: () => boolean
  /** The result stays on the server; say where, and never let the old timeline overwrite it. */
  keepAside: (file: string, message: string) => void
}

export function useComicApplyGuard(input: {
  workspace: string
  content: unknown
  setMontage: Dispatch<SetStateAction<OpenMontage>>
  onMessage: (message: string) => void
}): () => ComicApplyCheck {
  const latest = useRef(input)
  useEffect(() => { latest.current = input })
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  useEffect(() => {
    const notice = takeComicNotice(input.workspace)
    if (notice) latest.current.onMessage(notice)
  }, [input.workspace])
  return () => {
    const workspace = latest.current.workspace
    const started = JSON.stringify(latest.current.content)
    const here = () => mounted.current && latest.current.workspace === workspace
    return {
      unchanged: () => here() && JSON.stringify(latest.current.content) === started,
      keepAside: (file, message) => {
        detachStoredMontage(workspace, file)
        if (!here()) {
          notices.set(workspace, message)
          if (mounted.current) latest.current.onMessage(message)
          return
        }
        latest.current.setMontage(current => current.ref?.file === file
          ? { ...current, ref: { ...current.ref, detached: true } }
          : current)
        latest.current.onMessage(message)
      },
    }
  }
}
