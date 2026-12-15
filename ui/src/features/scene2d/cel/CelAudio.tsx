import { useEffect, useRef, useState } from 'react'
import { getPlayableFileUrl } from '../../../api/outputs'
import type { Scene } from '../../../types'
import { useCelLabel } from './labels'

type Track = NonNullable<Scene['audioTracks']>[number]

function sync(player: HTMLAudioElement, track: Track, seconds: number, gain: number, blocked: () => void) {
  const offset = seconds - track.startTime
  const active = offset >= 0 && (!Number.isFinite(player.duration) || offset < player.duration)
  if (!active) { player.pause(); return }
  player.volume = Math.min(1, Math.max(0, track.volume * gain))
  if (Math.abs(player.currentTime - offset) > .12) player.currentTime = offset
  if (player.paused && !player.error && !player.dataset.blocked) {
    void player.play().catch(error => {
      if (error?.name === 'AbortError') return
      player.dataset.blocked = '1'
      blocked()
    })
  }
}

function bedGain(scene: Scene, track: Track, gain: number) {
  if (track.kind === 'sfx') return gain
  if (track.kind === 'speech' || !scene.audioMix?.duckDb) return 1
  return Math.max(gain, 10 ** (-scene.audioMix.duckDb / 20))
}

/** Never fetch tracks just by opening a scene. Drop the players on pause, workspace change or unmount. */
export function CelAudio({ scene, seconds, gain, workspace, active }: {
  scene: Scene; seconds: number; gain: number; workspace: string; active: boolean
}) {
  return active ? <Players scene={scene} seconds={seconds} gain={gain} workspace={workspace} /> : null
}
function Players({ scene, seconds, gain, workspace }: { scene: Scene; seconds: number; gain: number; workspace: string }) {
  const t = useCelLabel()
  const [blocked, setBlocked] = useState(false)
  const players = useRef(new Map<string, HTMLAudioElement>())
  useEffect(() => {
    const pool = players.current
    return () => {
      for (const player of pool.values()) {
        player.pause()
        player.removeAttribute('src')
        player.load()
      }
      pool.clear()
    }
  }, [workspace, scene.audioTracks])
  useEffect(() => {
    for (const track of scene.audioTracks ?? []) {
      if (!track.filename || track.volume <= 0) continue
      let player = players.current.get(track.id)
      if (!player) {
        if (seconds < track.startTime - .5) continue
        player = new Audio(getPlayableFileUrl('', track.filename, workspace))
        players.current.set(track.id, player)
      }
      sync(player, track, seconds, bedGain(scene, track, gain), () => setBlocked(true))
    }
  }, [scene, workspace, seconds, gain])
  return blocked ? <p role="alert" className="text-xs text-amber-300">{t('blocked')}</p> : null
}
