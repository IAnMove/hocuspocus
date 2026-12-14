/** Key light on isolated artwork. Draw from its current silhouette every frame so the
 * rim follows hair, sleeves and fingers, including profile and reverse angles. */
import type { Actor } from './contract'
import type { Ctx } from './ink'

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

function silhouette(actor: Ctx, edge: Ctx, style: Style) {
  const { tilt, lamp } = lighting[style]
  const matrix = actor.getTransform()
  const w = actor.canvas.width, h = actor.canvas.height
  const dx = (matrix.a * 4.5 * tilt + matrix.c * 3.5)
  const dy = (matrix.b * 4.5 * tilt + matrix.d * 3.5)
  edge.save()
  edge.resetTransform()
  edge.globalCompositeOperation = 'copy'
  edge.drawImage(actor.canvas, 0, 0)
  edge.globalCompositeOperation = 'destination-out'
  edge.drawImage(actor.canvas, dx, dy)
  edge.globalCompositeOperation = 'source-in'
  edge.fillStyle = lamp
  edge.fillRect(0, 0, w, h)
  edge.restore()
}

/** Called only with a transparent actor plane. The backdrop and adjoining actors stay untouched. */
export function lightActor(c: Ctx, edge: Ctx, actor: Actor, seconds: number) {
  const style = actor.lighting
  if (!style) return
  c.save()
  wash(c, style)
  silhouette(c, edge, style)
  c.resetTransform()
  c.globalAlpha = actor.reducedMotion ? .74 : .74 + Math.sin(seconds * 2.8) * .045
  c.drawImage(edge.canvas, 0, 0)
  c.restore()
}
