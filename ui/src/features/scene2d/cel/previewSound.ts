import type { Scene } from '../../../types'
import { previewEffectGain } from '../../scene3d/speech/effectMix'

function effectFloor(scene: Scene) {
  const depth = scene.audioMix?.duckDb ?? 12
  if (!Number.isFinite(depth) || depth <= 0 || depth > 30) return 1
  return 10 ** (-depth / 20)
}

/** Use the same attack and release as the other actor preview. Export measures the actual audio. */
export function dialogueGain(scene: Scene, seconds: number) {
  const floor = effectFloor(scene)
  if (floor === 1) return 1
  let gain = 1
  for (const layer of scene.layers) {
    if (layer.type !== 'cel' || layer.cel?.kind !== 'actor') continue
    for (const voice of layer.cel.speech ?? []) {
      const track = scene.audioTracks?.find(t => t.id === voice.trackId && t.filename === voice.filename)
      if (!track) continue
      const end = track.startTime + (voice.cues.at(-1)?.end ?? 0)
      gain = Math.min(gain, previewEffectGain(seconds, track.startTime, end, 1, track.volume, floor))
    }
  }
  return gain
}

export function audioPreview(scene: Scene, seconds: number, playing: boolean) {
  const active = playing && !!scene.audioTracks?.length && scene.layers.some(l => l.type === 'cel')
  const gain = active ? dialogueGain(scene, seconds) : 1
  return { active, gain, fx: gain }
}
