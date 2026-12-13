import { useCallback, useEffect, useRef, useState } from 'react'
import { scheduleFx } from './audio'
import type { SceneFx } from './types'

/** Transport ticks and changes in dialogue level must not restart a playing sound. */
export function useFxPreview(cues: readonly SceneFx[] | undefined, duration: number, speed: number, playing: boolean, seconds: number) {
  const [blocked, setBlocked] = useState(false)
  const offset = useRef(seconds)
  const level = useRef(1)
  const input = useRef<GainNode | null>(null)
  const setGain = useCallback((gain: number) => {
    if (level.current === gain) return
    level.current = gain
    const node = input.current
    if (node) node.gain.setTargetAtTime(gain, node.context.currentTime, .008)
  }, [])
  useEffect(() => { offset.current = seconds }, [seconds])
  useEffect(() => {
    if (!playing || !cues?.some(cue => cue.sound && cue.volume)) return
    const context = new AudioContext()
    let stopped = false, sources: AudioBufferSourceNode[] = []
    void context.resume().then(() => {
      if (stopped) return
      const gain = context.createGain()
      input.current = gain
      gain.gain.value = level.current
      gain.connect(context.destination)
      sources = scheduleFx(context, cues, duration, speed, offset.current, gain)
    }).catch(() => { if (!stopped) setBlocked(true) })
    return () => {
      stopped = true
      input.current = null
      sources.forEach(source => source.stop())
      void context.close()
    }
  }, [cues, duration, playing, speed])
  return { blocked, setGain }
}
