import { Box3, Mesh, Vector3, type Object3D } from 'three'

/** Pose extents are displacements, not extra height. Do not accumulate the bounds of every frame. */
export function loadedModelBounds(root: Object3D): Box3 {
  let morphs = false
  root.traverse(node => {
    if (node instanceof Mesh && node.geometry.morphAttributes.position?.length) morphs = true
  })
  // Only pay for the per-vertex pass on models with shape keys, once at loading time.
  return new Box3().setFromObject(root, morphs)
}

/** The face's original local coordinates, without changing the box used by frustum culling. */
export function restMeshBounds(mesh: Mesh): Box3 {
  const position = mesh.geometry.attributes.position
  const box = new Box3(), point = new Vector3()
  for (let i = 0; i < position.count; i++) box.expandByPoint(point.fromBufferAttribute(position, i))
  return box
}
