import assert from 'node:assert/strict'
import test from 'node:test'
import { composeCels } from '../src/lib/scene2d/cel/compose.ts'
import { parseCel, type Plate } from '../src/lib/scene2d/cel/contract.ts'
import { flight } from '../src/lib/scene2d/cel/fireflies.ts'
import { cometHead, illuminate, reflectedSources } from '../src/lib/scene2d/cel/reflections.ts'
import { createSceneEvaluator } from '../src/lib/scene2d/evaluate.ts'
import { parseSceneFile, serializeSceneFile } from '../src/lib/sceneFile.ts'
import type { LayerState } from '../src/lib/scene2d/types.ts'

function stage(kind: string, light = true) {
  const shot = composeCels({ duration: 7, fps: 24, width: 1200, height: 800, layers: [
    { preset: 'cel-pilot', id: 'hero', cel: { lighting: 'night', reflectedLight: light } },
    { preset: 'cel-' + kind, id: 'lamp', x: 50, y: 50, scale: 1, showFrom: 1, hideAt: 6,
      cel: { intensity: 1, color: '#81bcff', wind: .5, period: 6, seed: 33 } },
  ] })
  const scene = parseSceneFile(serializeSceneFile(shot)), evaluator = createSceneEvaluator(scene)
  return (time: number, patch: Partial<LayerState> = {}, size = 1) => {
    const stack = scene.layers.map(layer => {
      const [state] = evaluator.renderedLayerStates(layer, time / scene.duration)
      return { layer, state: layer.id === 'lamp' ? { ...state, ...patch } : state }
    })
    return reflectedSources({ width: scene.width * size, height: scene.height * size }, stack, time)
  }
}

test('light is opt-in per actor and never emitted by hidden or expired plates', () => {
  assert.deepEqual(stage('fireflies', false)(4), [])
  assert.throws(() => parseCel({ kind: 'actor', reflectedLight: 1 }))
  assert.throws(() => parseCel({ kind: 'sky', reflectedLight: true }))
  for (const kind of ['aurora', 'comet', 'fireflies', 'signal']) {
    const at = stage(kind)
    assert.deepEqual(at(.95), [])
    assert.deepEqual(at(1), [])
    const visible = at(4)
    assert.ok(visible.length > 0)
    assert.ok(visible.every(s => s.color === '#81bcff' && s.power > 0))
    assert.deepEqual(at(4, { opacity: 0 }), [])
    assert.deepEqual(at(6), [])
    assert.deepEqual(at(4), visible)
    const dim = at(4, { opacity: .5 })
    assert.deepEqual(dim, visible.map(s => ({ ...s, power: s.power / 2 })))
  }
})

test('the projected light follows the same plate drawing, zoom, flip and rotated canvas', () => {
  const at = stage('comet')
  const plate: Plate = { kind: 'comet', period: 6, wind: .5 }
  const pos = cometHead(plate, 1, 1500)
  const [original] = at(2)
  assert.ok(Math.abs(original.x - 600 - .8 * pos.x) < 1e-6)
  assert.ok(Math.abs(original.y - .8 * pos.y) < 1e-6)
  const [rotated] = at(2, { x: 30, y: 20, scale: 1.5, rotation: 90, flip: 'x' })
  assert.ok(Math.abs(rotated.x - 360 + 1.2 * (pos.y - 500)) < 1e-6)
  assert.ok(Math.abs(rotated.y - 160 + 1.2 * pos.x) < 1e-6)
  const [larger] = at(2, {}, 2)
  assert.deepEqual(larger, { ...original, x: original.x * 2, y: original.y * 2, radius: original.radius * 2 })
  assert.equal(pos.strength, original.power / 2.45)
})

test('nearby fireflies light the approaching cheek. Equal sources balance and distant light fades', () => {
  const first = stage('fireflies')(1.5)[0]
  const point = flight(33, 0, .5, 6, 1500, .5)
  assert.ok(Math.abs(first.x - 600 - .8 * point.x) < 1e-6)
  assert.ok(Math.abs(first.y - .8 * point.y) < 1e-6)
  const actor = { x: 500, y: 250 }
  const left = { ...first, x: 460, y: 250, power: 1 }
  const right = { ...left, x: 540 }
  const lit = illuminate([left], actor, .8)!
  assert.ok(lit.x < 0 && lit.y === 0 && lit.amount > .3 && lit.amount < 1)
  assert.equal(illuminate([left, right], actor, .8)!.x, 0)
  assert.equal(illuminate([{ ...left, x: -4200 }], actor, .8), undefined)
  assert.deepEqual(illuminate([], actor, .8), undefined)
})
