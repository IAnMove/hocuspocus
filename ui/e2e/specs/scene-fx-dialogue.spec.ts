import { expect, test } from '@playwright/test'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import type { Scene3DDocument } from '../../src/features/scene3d/types'

test('real Web Audio keeps stacked effects below quiet speech at double speed', async ({ page }) => {
  const entry = fileURLToPath(new URL('../../src/features/scene3d/speech/audio.ts', import.meta.url))
  const bundle = await build({ entryPoints: [entry], bundle: true, globalName: 'sceneAudio', format: 'iife', target: 'es2022', write: false })
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  const readings = await page.evaluate(async () => {
    const { mixSceneSpeech, voiceWav } = (window as unknown as {
      sceneAudio: typeof import('../../src/features/scene3d/speech/audio')
    }).sceneAudio
    async function tone(frequency: number, amplitude: number) {
      const buffer = new AudioBuffer({ length: 4 * 16000, sampleRate: 16000 })
      const samples = buffer.getChannelData(0)
      for (let i = 0; i < samples.length; i++) samples[i] = Math.sin(i * 2 * Math.PI * frequency / 16000) * amplitude
      return voiceWav(buffer)
    }
    const speech = await tone(330, .04), hit = await tone(550, .45)
    window.fetch = async url => new Response(String(url).includes('voice') ? speech.slice(0) : hit.slice(0))
    const line = { id: 'talk-actor-0', audio: { url: '/voice.wav' }, start: 1, offset: .3, end: 1.8, gain: .5 }
    const file = { id: 'scene-sfx-0', audio: { url: '/effect.wav' }, start: 0, offset: 0, gain: 1 }
    const rain = { id: 'rain', kind: 'rain', seed: 123, start: 0, end: 4, sound: true, volume: 1, intensity: 1 }
    async function mix(voice: number, effects: boolean) {
      const scene = { duration: 4, playbackSpeed: 2, slots: [],
        soundtrack: [{ ...line, gain: voice }, ...(effects ? [file] : [])],
        sfx: effects ? [rain] : [], worldSfx: effects ? [{ ...rain, id: 'weather', seed: 234 }] : [] }
      const rendered = await mixSceneSpeech(scene as unknown as Scene3DDocument)
      return rendered!.getChannelData(0)
    }
    const voice = await mix(line.gain, false), fx = await mix(0, true), total = await mix(line.gain, true)
    const residual = total.map((value, i) => value - voice[i])
    function power(samples: Float32Array, start: number, length: number) {
      let sum = 0
      for (let i = start; i < start + length; i++) sum += samples[i] ** 2
      return sum
    }
    const margins = []
    // The spoken interval is 0.5–0.9 output seconds. Include the first and last 40 ms.
    for (let i = 24000; i <= 43200 - 1920; i += 480) margins.push(10 * Math.log10(power(voice, i, 1920) / power(residual, i, 1920)))
    return { minimum: Math.min(...margins), input: power(fx, 24000, 1920) / power(voice, 24000, 1920),
      lead: power(total, 16800, 4800) / power(fx, 16800, 4800),
      before: power(total, 960, 1920) / power(fx, 960, 1920), after: power(total, 79200, 4800) / power(fx, 79200, 4800) }
  })
  expect(readings.input).toBeGreaterThan(100)
  expect(readings.minimum).toBeGreaterThanOrEqual(11.9)
  expect(readings.minimum).toBeLessThan(30)
  expect(readings.lead).toBeLessThan(.065)
  expect(readings.before).toBeCloseTo(1, 4)
  expect(readings.after).toBeCloseTo(1, 4)
})
