/** Head-space anchors shared by the brush and camera. Distances are in cel units. */
import { type Acting, DEG } from './acting'
import { stride } from './stride'
import type { LayerState } from '../types'

type V = { x: number; y: number }
export const spine = 506
export const neck = (f: Acting) => ({ x: 5 + f.yaw * 3, y: 245 + f.breath })
export const eyePosition = (f: Acting, right: boolean) => ({
  x: (right ? 40 : -13.6) + f.yaw * 5, y: right ? -64 : -62.7, radius: right ? 13 : 16,
})
export const lips = (f: Acting) => ({ x: 20 + f.yaw * 6.7, y: -22, radius: 14 })
export const sideEye = { x: 36, y: -63, radius: 16 }
export const profileLip = (f: Acting) => f.mouth === 'O' || f.mouth === 'U' ? 59 : 55

function marks(f: Acting) {
  switch (f.beat.view) {
    case 'back': return [{ x: 0, y: -55, radius: 48 }]
    case 'profile': return [sideEye, { x: profileLip(f) - 6, y: -21, radius: 13 }]
    default: return [eyePosition(f, false), eyePosition(f, true), lips(f)]
  }
}

function rotate(p: V, degrees: number) {
  const c = Math.cos(degrees * DEG), s = Math.sin(degrees * DEG)
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c }
}

function onBody(f: Acting, base: V, mark: V) {
  const head = rotate(mark, f.pose[1])
  return rotate({ x: head.x + base.x, y: head.y + base.y - spine }, f.pose[0])
}

export function headCenter(f: Acting) {
  const body = onBody(f, neck(f), { x: 0, y: -55 })
  return { x: body.x * f.side, y: body.y + stride(f).hip }
}

/** Forward kinematics of paintActor, including its mirror, hip lift and layer rotation.
 * Pass world coordinates to plan a lens or rendered coordinates to check a frame. */
export function headMarks(f: Acting, state: LayerState, aspect: number) {
  const base = neck(f), { hip } = stride(f), unit = state.scale / 10
  return marks(f).map(mark => {
    const body = onBody(f, base, mark)
    const local = rotate({ x: body.x * f.side, y: body.y + hip - 500 }, state.rotation)
    const x = state.x + unit * local.x / aspect, y = state.y + unit * local.y
    const radius = unit * mark.radius
    return { left: x - radius / aspect, right: x + radius / aspect, top: y - radius, bottom: y + radius }
  })
}
