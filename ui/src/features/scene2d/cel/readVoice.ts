import { getPlayableFileUrl } from '../../../api/client'
import { analyzeSceneSpeechDetailed } from '../../../api/scene3dSpeech'
import type { Voice } from '../../../lib/scene2d/cel/contract'
import type { Take, Reading } from '../../../lib/scene2d/cel/rehearsal'
import { decodeVoice, voiceWav } from '../../scene3d/speech/audio'
import { amplitudeCues, parseMouthCues } from '../../scene3d/speech/track'

async function measure(take: Take, buffer: AudioBuffer, energy: boolean, signal: AbortSignal): Promise<Voice> {
  const { track, voice } = take
  if (voice) return voice
  const source = { trackId: track.id, filename: track.filename }
  if (energy) return { ...source, driver: 'energy', cues: amplitudeCues(buffer) }
  const wav = await voiceWav(buffer)
  signal.throwIfAborted()
  const result = await analyzeSceneSpeechDetailed(wav, { signal, dialogue: track.prompt, engine: 'auto' })
  return { ...source, driver: result.recognizer, cues: parseMouthCues(result) }
}
export async function readTake(take: Take, workspace: string, energy: boolean, signal: AbortSignal): Promise<Reading> {
  signal.throwIfAborted()
  const buffer = await decodeVoice(getPlayableFileUrl('', take.track.filename, workspace), signal)
  signal.throwIfAborted()
  const voice = await measure(take, buffer, energy, signal)
  signal.throwIfAborted()
  return { ...take, voice, duration: buffer.duration }
}
