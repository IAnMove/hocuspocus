/** Keep a 12 dB margin for dialogue, including when a quiet recording meets a loud hit. */
export const EFFECT_GAIN = 10 ** (-12 / 20)
const BLOCK = 0.02
const ATTACK = 0.12
const RELEASE = 0.4
const SILENCE = 10 ** (-52 / 20)
// Protect the start and tail of a word from nearby hits, as in services/effect_duck.py.
const EDGE = 0.3
const EDGE_LEVEL = 10 ** (-36 / 20)

type Schedule = { when: number; offset: number; rate: number; duration: number }

/** Series imports its timed effects on the soundtrack, alongside the music. */
export function isEffectTrack(track: { key: string }) {
  return track.key.startsWith('soundtrack/scene-sfx-') || track.key === 'soundtrack/scene-ambience'
}

/** Preview uses the player's clip bounds. Only the offline mixer has decoded sample levels. */
export function previewEffectGain(seconds: number, start: number, end: number, speed: number, volume: number, effectGain = EFFECT_GAIN) {
  if (end <= start || volume <= 0) return 1
  const ramp = Math.max(0, ((start - seconds) / speed - EDGE) / ATTACK, ((seconds - end) / speed - EDGE) / RELEASE)
  const floor = effectGain * Math.min(1, volume)
  return floor + (1 - floor) * Math.min(1, ramp)
}

function level(channels: Float32Array[], from: number, to: number, effect: boolean) {
  let power = 0, peak = 0
  for (const samples of channels) {
    let sum = 0
    for (let i = from; i < to; i++) {
      sum += samples[i] * samples[i]
      if (effect) peak = Math.max(peak, Math.abs(samples[i]))
    }
    power = Math.max(power, sum)
  }
  // Also catch short transients that barely register in the block average.
  return Math.max(Math.sqrt(power / Math.max(1, to - from)), peak * 0.35)
}

/** Store only short-window levels. A decoded source may leave the LRU cache during a long shot. */
export class EffectMix {
  readonly input: GainNode
  private readonly voices: Float32Array
  private readonly effects: Float32Array
  private readonly step: number
  private readonly duration: number

  constructor(context: OfflineAudioContext, duration: number) {
    this.duration = duration
    this.input = context.createGain()
    this.input.connect(context.destination)
    const count = Math.ceil(duration / BLOCK)
    this.voices = new Float32Array(count)
    this.effects = new Float32Array(count)
    this.step = duration / count
  }

  measure(buffer: AudioBuffer, schedule: Schedule, gain: number, kind: 'voice' | 'fx') {
    if (gain <= 0) return
    const { when, offset, rate, duration } = schedule
    const end = when + duration / rate
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i))
    const sample = (t: number) => Math.min(buffer.length, Math.round((offset + (t - when) * rate) * buffer.sampleRate))
    for (let i = Math.floor(when / this.step); i < this.voices.length && i * this.step < end; i++) {
      const from = sample(Math.max(when, i * this.step))
      const to = sample(Math.min(end, (i + 1) * this.step))
      const rms = level(channels, from, to, kind === 'fx') * gain
      if (kind === 'fx') this.effects[i] += rms
      else this.voices[i] = Math.max(this.voices[i], rms)
    }
  }

  apply() {
    const curve = new Float32Array(this.voices.length + 1).fill(1)
    const pad = Math.ceil(EDGE / this.step)
    for (let i = 0; i < this.voices.length; i++) {
      let voice = this.voices[i]
      if (voice < SILENCE) {
        const nearby = this.voices.subarray(Math.max(0, i - pad), i + pad + 1)
        if (!nearby.some(value => value >= SILENCE)) continue
        voice = EDGE_LEVEL
      }
      const gain = Math.sqrt(EFFECT_GAIN * Math.min(1, voice / Math.max(SILENCE, this.effects[i])))
      // Linear interpolation must stay below the cap across the entire block.
      curve[i] = Math.min(curve[i], gain)
      curve[i + 1] = gain
    }
    for (let i = curve.length - 2; i >= 0; i--) curve[i] = Math.min(curve[i], curve[i + 1] + this.step / ATTACK)
    for (let i = 1; i < curve.length; i++) curve[i] = Math.min(curve[i], curve[i - 1] + this.step / RELEASE)
    for (let i = 0; i < curve.length; i++) curve[i] *= curve[i]
    this.input.gain.setValueCurveAtTime(curve, 0, this.duration)
  }
}
