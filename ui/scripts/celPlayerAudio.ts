import { parseSceneFx } from '../src/features/sceneFx/types'
import { mixFxAudio } from '../src/features/sceneFx/mix'
import { sceneAudioWavDataUrl } from '../src/features/sceneFx/audioExport'

export async function synthesize({ sfx, duration }: { sfx: unknown; duration: number }) {
  const audio = await mixFxAudio(parseSceneFx(sfx), duration)
  return audio && sceneAudioWavDataUrl(audio)
}
