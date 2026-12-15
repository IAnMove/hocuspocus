import { Box3, Mesh, type Object3D } from 'three'
import type { GeometryPart } from './geometryChecks'
import type { Vec3 } from './types'

/** A set can enclose a street between buildings. Preserve that space in the geometry report.
 * Keep the original box for a single mesh, very dense assemblies or moving geometry. */
export function staticGeometry(root: Object3D, full: Box3): GeometryPart[] | undefined {
  const parts: GeometryPart[] = []
  let unsupported = false
  root.traverseVisible(node => {
    if (unsupported || !(node instanceof Mesh)) return
    const geometry = node.geometry
    if (parts.length >= 96 || 'isSkinnedMesh' in node || 'isInstancedMesh' in node || geometry.morphAttributes.position?.length) {
      unsupported = true
      return
    }
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    if (!geometry.boundingBox || geometry.boundingBox.isEmpty()) return
    const box = geometry.boundingBox.clone().applyMatrix4(node.matrixWorld)
    parts.push({ min: box.min.toArray() as Vec3, max: box.max.toArray() as Vec3 })
  })
  if (unsupported || parts.length < 2) return undefined
  // Same low, thin ground rule as the server's world3d_scene_collisions._ground_like.
  const ceiling = full.min.y + .25 * (full.max.y - full.min.y)
  const solids = parts.filter(({ min, max }) => max[1] > ceiling || max[1] - min[1] > .1 * Math.max(max[0] - min[0], max[2] - min[2]))
  return solids.length ? solids : undefined
}
