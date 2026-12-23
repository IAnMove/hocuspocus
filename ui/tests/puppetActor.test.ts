import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Group, Mesh, Vector3 } from 'three'
import { mountPuppet, puppetOf, type PuppetCue } from '../src/features/scene3d/puppet/puppetActor.ts'
import { JAW_LEAD, isTalking, mouthOpening } from '../src/features/scene3d/puppet/puppetSpeech.ts'
import { gazeOf } from '../src/features/scene3d/puppet/puppetStage.ts'
import { defaultSpeech } from '../src/features/scene3d/speech/types.ts'
import type { Scene3DSlot } from '../src/features/scene3d/types.ts'

function model(mark: object) {
  const root = new Group()
  root.add(new Mesh())
  root.userData.hocusPuppet = mark
  return root
}

const cue = (time: number): PuppetCue => ({ opening: time > 1 && time < 2 ? .8 : 0, talking: time > 1 && time < 2, look: new Vector3(time, 1, 3) })

function pose(root: Group) {
  const numbers: number[] = []
  root.updateMatrixWorld(true)
  root.traverse(object => numbers.push(...object.matrixWorld.elements))
  return numbers.map(value => Math.round(value * 1e6) / 1e6)
}

test('a puppet has the same pose at a moment whether the frames run forwards or are asked for one by one', () => {
  const played = model({ version: 1, cast: 'borrasca', floor: 0 }), jumped = model({ version: 1, cast: 'borrasca', floor: 0 })
  const a = mountPuppet(played, 'one')!, b = mountPuppet(jumped, 'one')!
  a.seek(0, cue)
  for (let frame = 1; frame <= 60; frame++) a.seek(frame / 24, cue)
  b.seek(9, cue)
  b.seek(60 / 24, cue)
  const want = pose(played), got = pose(jumped)
  assert.equal(got.length, want.length)
  const drift = Math.max(...got.map((value, index) => Math.abs(value - want[index])))
  assert.ok(drift < .01, `the pose differs by ${drift}`)
})

test('the plain model hides behind the puppet, and other models are left alone', () => {
  const root = model({ version: 1, cast: 'aurelia', floor: .2 })
  assert.ok(mountPuppet(root, 'x'))
  assert.ok(puppetOf(root))
  assert.equal(root.children[0].visible, false)
  const plain = new Group()
  assert.equal(mountPuppet(plain, 'x'), undefined)
  assert.equal(mountPuppet(model({ version: 2, cast: 'aurelia', floor: 0 }), 'x'), undefined)
})

test('a new card makes a puppet', () => {
  const card = JSON.parse(readFileSync(new URL('./fixtures/puppet-card.json', import.meta.url), 'utf8'))
  assert.ok(mountPuppet(model({ version: 1, card, floor: 0 }), 'fox'))
})

const says = { ...defaultSpeech(), enabled: true, cues: [
  { start: 1, end: 1.4, viseme: 'A' as const }, { start: 1.4, end: 1.5, viseme: 'M' as const }, { start: 1.5, end: 2, viseme: 'O' as const },
] }

test('the mouth opens with the vowels, closes on lips and rests in silence', () => {
  assert.ok(mouthOpening(says, 1.2) > .8)
  assert.equal(mouthOpening(says, 5), 0)
  assert.equal(mouthOpening({ ...says, enabled: false }, 1.2), 0)
  assert.equal(isTalking(says, 1.45), true)
  assert.equal(isTalking(says, 4), false)
})

test('the foam jaw is widest with the vowel, not after it', () => {
  const syllables = { ...says, cues: [1, 1.4, 1.8, 2.2].flatMap(start => [
    { start, end: start + .2, viseme: 'A' as const }, { start: start + .2, end: start + .4, viseme: 'M' as const }]) }
  const root = model({ version: 1, cast: 'borrasca', floor: 0 }), actor = mountPuppet(root, 'one')!
  const look = new Vector3(0, 1, 3), jaw: number[] = [], sound: number[] = []
  for (let frame = 54; frame <= 160; frame++) {
    const time = frame / 60
    actor.seek(time, at => ({ opening: mouthOpening(syllables, at + JAW_LEAD), talking: true, look }))
    jaw.push(actor.jaw)
    sound.push(mouthOpening(syllables, time))
  }
  const match = (late: number) => sound.slice(0, 95).reduce((sum, value, index) => sum + value * jaw[index + late], 0)
  const late = [...Array(12).keys()].reduce((best, frames) => match(frames) > match(best) ? frames : best, 0)
  assert.ok(late <= 2, `the jaw is ${late} sixtieths of a second late`)
})

test('a puppet looks where it is told, else at whoever talks, else at the camera', () => {
  const slot = (id: string, more: Partial<Scene3DSlot>) => ({ id, position: [0, 0, 0], rotationY: 0, scale: 1, ...more }) as Scene3DSlot
  const eye: [number, number, number] = [0, 2, 9]
  const listener = slot('listener', {}), speaker = slot('speaker', { position: [4, 0, 0], speech: says })
  assert.deepEqual(gazeOf(listener, [listener, speaker], eye, 1.2).x, 4)
  assert.deepEqual(gazeOf(listener, [listener, speaker], eye, 5).toArray(), eye)
  assert.deepEqual(gazeOf(speaker, [listener, speaker], eye, 1.2).toArray(), eye)
  assert.equal(gazeOf({ ...listener, gaze: 'speaker' }, [listener, speaker], eye, 5).x, 4)
  assert.deepEqual(gazeOf({ ...listener, gaze: 'camera' }, [listener, speaker], eye, 1.2).toArray(), eye)
  assert.equal(gazeOf({ ...listener, gaze: 'front' }, [listener, speaker], eye, 1.2).z, 6)
})

test('the puppet code is the copy of LowPoly64 the README names', () => {
  const folder = new URL('../src/vendor/lowpoly-puppets/', import.meta.url), readme = readFileSync(new URL('README.md', folder), 'utf8')
  for (const name of ['mesh', 'fabric', 'puppet', 'card', 'cast']) {
    const sum = createHash('sha256').update(readFileSync(new URL(`${name}.js`, folder))).digest('hex')
    assert.ok(readme.includes(sum.slice(0, 16)), `${name}.js is ${sum.slice(0, 16)}`)
  }
})
