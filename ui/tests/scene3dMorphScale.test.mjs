import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, BoxGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { fitGltf } from '../src/features/scene3d/gpu.ts'
import { manualFace } from '../src/features/scene3d/speech/calibration.ts'

function character(morphs) {
  const shape = new BoxGeometry(.8, 2, .5).translate(0, 1, 0)
  if (morphs) {
    shape.morphTargetsRelative = true
    shape.morphAttributes.position = Array.from({ length: 12 }, () => {
      const shifts = new Float32Array(shape.attributes.position.count * 3)
      shifts[1] = .25
      return new Float32BufferAttribute(shifts, 3)
    })
  }
  return new Group().add(new Mesh(shape, new MeshStandardMaterial()))
}

test('the idle pose sets physical height even when the mesh has a whole walk cycle of shape keys', () => {
  const slot = { scale: 1.1, position: [0, 0, 0], rotationY: 0 }
  const moving = character(true)
  const plain = character(false)
  const geometry = moving.children[0].geometry
  geometry.computeBoundingBox()
  const originalBox = geometry.boundingBox.clone()
  assert.ok(originalBox.max.y > 3)
  assert.deepEqual(manualFace(moving), manualFace(plain))
  assert.equal(fitGltf(moving, slot), fitGltf(plain, slot))
  const height = new Box3().setFromObject(moving, true).getSize(new Vector3()).y
  assert.ok(Math.abs(height - 1.7 * slot.scale) < 1e-6)
  assert.deepEqual(geometry.boundingBox, originalBox)
})
