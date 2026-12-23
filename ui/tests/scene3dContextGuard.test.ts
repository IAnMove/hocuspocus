import assert from 'node:assert/strict'
import test from 'node:test'
import { assertLiveContext, contextIsLost, CONTEXT_LOST_MARKER } from '../src/features/scene3d/contextGuard.ts'
import { checkGeometry, type GeometrySample, type GeometrySlotSample } from '../src/features/scene3d/geometryChecks.ts'

const canvas = (lost: boolean) => ({ getContext: () => ({ isContextLost: () => lost }) })

test('a lost graphics context stops the render with the marker the server looks for', () => {
  assert.equal(contextIsLost(null), false)
  assert.doesNotThrow(() => assertLiveContext(canvas(false), 0))
  assert.throws(() => assertLiveContext(canvas(true), 1.5), new RegExp(`${CONTEXT_LOST_MARKER}.*1\\.500 s`))
})

const box = (min: [number, number, number], max: [number, number, number]) => ({ min, max })
const actor: GeometrySlotSample = { id: 'neighbour', character: true, ground: 0, onFloor: true, visible: true, ...box([-0.3, 0, -0.3], [0.3, 1.7, 0.3]) }
const set = (parts: ReturnType<typeof box>[]): GeometrySlotSample => ({ id: 'set', character: false, ground: 0, onFloor: true, visible: true, ...box([-9, 0, -9], [9, 4, 9]), parts })
const shot = (parts: ReturnType<typeof box>[], times = [0, 0.25, 0.5, 0.75]): GeometrySample[] => times.map(t => ({ t, camera: [0, 1.4, 5], slots: [actor, set(parts)] }))
const hidden = (samples: GeometrySample[]) => checkGeometry(samples).warnings.filter(item => item.code === 'hidden')

test('a character behind a lamp post is hidden, and the warning names what covers it', () => {
  const [warning] = hidden(shot([box([-0.5, 0, 2], [0.5, 3, 2.4])]))
  assert.deepEqual([warning.slot, warning.other, warning.severity], ['neighbour', 'set', 'watch'])
})

test('half covered, briefly covered, or inside the room is not hidden', () => {
  assert.equal(hidden(shot([box([-0.5, 0, 2], [0.5, 1, 2.4])])).length, 0)
  assert.equal(hidden(shot([box([-0.5, 0, 2], [0.5, 3, 2.4])], [0])).length, 0)
  assert.equal(hidden(shot([box([-9, 0, -9], [9, 4, 9])])).length, 0)
})

test('a set made of one mesh around everybody is a place, a wall around the camera alone is not', () => {
  assert.deepEqual(checkGeometry(shot([box([-9, 0, -9], [9, 4, 9])])).warnings, [])
  assert.equal(checkGeometry(shot([box([-1, 0, 4], [1, 3, 6])])).verdict, 'fail')
})
