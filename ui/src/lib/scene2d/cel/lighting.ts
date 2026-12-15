/** Key light on isolated artwork. Draw from its current silhouette every frame so the
 * rim follows hair, sleeves and fingers, including profile and reverse angles. */
import type { Actor } from './contract'
import type { Acting } from './acting'
import { type Ctx, tint } from './ink'
import { headCenter } from './landmarks'
import { illuminate, type LightSource, type Spill } from './reflections'

export const lighting = {
  dawn: { lamp: '#ffebbd', light: '#ffc58943', shade: '#9b5b883c', bounce: '#7c67a363', tilt: -1 },
  dusk: { lamp: '#ffe2ac', light: '#ffb26847', shade: '#482f6b46', bounce: '#4d317678', tilt: 1 },
  night: { lamp: '#ffd491', light: '#ffb64b4d', shade: '#131b4a63', bounce: '#071a3fa1', tilt: 1 },
}
type Style = keyof typeof lighting

function wash(c: Ctx, style: Style) {
  const { light, shade, bounce, tilt } = lighting[style]
  // The key reaches the cheek and upper body. Keep the eyes clear and let the clothes fall into shadow.
  const key = c.createLinearGradient(-134 * tilt, 113, 140 * tilt, 202)
  key.addColorStop(0, light)
  key.addColorStop(.46, '#ffb67205')
  key.addColorStop(.88, shade)
  key.addColorStop(1, shade)
  c.globalCompositeOperation = 'source-atop'
  c.fillStyle = key
  c.fillRect(-560, 0, 1120, 1000)
  const falloff = c.createLinearGradient(0, 36, 0, 830)
  falloff.addColorStop(0, '#15173700')
  falloff.addColorStop(.18, '#15173700')
  falloff.addColorStop(1, bounce)
  c.fillStyle = falloff
  c.fillRect(-560, 0, 1120, 1000)
}

function silhouette(actor: Ctx, edge: Ctx, style: Style, spill?: Spill) {
  const { tilt, lamp } = lighting[style]
  const matrix = actor.getTransform()
  const w = actor.canvas.width, h = actor.canvas.height
  const strength = spill?.amount ?? 0
  const factor = Math.hypot(matrix.a, matrix.b) * 9 * strength
  const dx = (matrix.a * 4.5 * tilt + matrix.c * 3.5) * (1 - strength) - (spill?.x ?? 0) * factor
  const dy = (matrix.b * 4.5 * tilt + matrix.d * 3.5) * (1 - strength) - (spill?.y ?? 0) * factor
  edge.save()
  edge.resetTransform()
  edge.globalCompositeOperation = 'copy'
  edge.drawImage(actor.canvas, 0, 0)
  edge.globalCompositeOperation = 'destination-out'
  edge.drawImage(actor.canvas, dx, dy)
  edge.globalCompositeOperation = 'source-in'
  edge.fillStyle = spill ? tint(lamp, tint(spill.color, '#fffdf0', .32), strength) : lamp
  // A listener can extend beyond the crop. Only compare pixels sampled inside both silhouettes,
  // otherwise the edge of the canvas itself turns into a vertical band of rim light.
  const padX = Math.ceil(Math.abs(dx)), padY = Math.ceil(Math.abs(dy))
  edge.fillRect(dx > 0 ? padX : 0, dy > 0 ? padY : 0, Math.max(0, w - padX), Math.max(0, h - padY))
  edge.restore()
}

/** Sample the emitter field at the animated head, then shade the near cheek and folds of cloth. */
function bounce(c: Ctx, edge: Ctx, pose: Acting, lights: LightSource[]) {
  const matrix = c.getTransform(), center = headCenter(pose)
  const unit = Math.hypot(matrix.a, matrix.b)
  const x = matrix.a * center.x + matrix.c * center.y + matrix.e
  const y = matrix.b * center.x + matrix.d * center.y + matrix.f
  const spill = illuminate(lights, { x, y }, unit)
  if (!spill) return
  const ax = x + 157 * unit * spill.x, ay = y + 145 * unit * spill.y
  c.save()
  c.resetTransform()
  const wash = c.createRadialGradient(ax, ay, 0, ax, ay, 346 * unit)
  wash.addColorStop(0, tint(spill.color, '#fff7df', .45))
  wash.addColorStop(.38, spill.color + '92')
  wash.addColorStop(1, spill.color + '00')
  // Grade a copy so the ink stays dark. Source-atop on the original also preserves antialiasing.
  edge.save()
  edge.resetTransform()
  edge.globalCompositeOperation = 'copy'
  edge.drawImage(c.canvas, 0, 0)
  edge.globalCompositeOperation = 'overlay'
  edge.fillStyle = wash
  edge.fillRect(ax - 346 * unit, ay - 346 * unit, 692 * unit, 692 * unit)
  edge.restore()
  c.globalAlpha = .6 * spill.amount
  c.drawImage(edge.canvas, 0, 0)
  c.fillStyle = wash
  c.globalAlpha = .055 * spill.amount
  c.fillRect(ax - 346 * unit, ay - 346 * unit, 692 * unit, 692 * unit)
  c.restore()
  return spill
}

/** Called only with a transparent actor plane. The backdrop and adjoining actors stay untouched. */
export function lightActor(c: Ctx, edge: Ctx, actor: Actor, seconds: number, pose: Acting, lights: LightSource[]) {
  const style = actor.lighting
  c.save()
  if (style) wash(c, style)
  c.globalCompositeOperation = 'source-atop'
  const spill = actor.reflectedLight && !actor.reducedMotion && lights.length ? bounce(c, edge, pose, lights) : undefined
  if (style || spill) {
    silhouette(c, edge, style ?? 'night', spill)
    c.resetTransform()
    const base = actor.reducedMotion ? .74 : .74 + Math.sin(seconds * 2.8) * .045
    c.globalAlpha = style ? base : spill?.amount ?? 0
    c.drawImage(edge.canvas, 0, 0)
  }
  c.restore()
}
