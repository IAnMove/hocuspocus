/** Vector drawing primitives. Coordinates are in thousandths of the layer height. */
import { clamp } from './acting'
export type Ctx = CanvasRenderingContext2D
export type Paint = string | CanvasGradient
export const ink = '#17172f'
export function tint(a: string, b: string, mix: number) {
  const k = clamp(mix)
  const component = (i: number) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k)
  return '#' + [1, 3, 5].map(i => component(i).toString(16).padStart(2, '0')).join('')
}
export function ramp(c: Ctx, a: number, b: number, ...colors: string[]) {
  const g = c.createLinearGradient(0, a, 0, b)
  colors.forEach((s, i) => g.addColorStop(i / (colors.length - 1), s))
  return g
}
export function path(c: Ctx, data: string, fill: Paint | null, stroke?: Paint, lineWidth = 2) {
  const p = new Path2D(data)
  if (fill) { c.fillStyle = fill; c.fill(p) }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lineWidth; c.stroke(p) }
}
export function line(c: Ctx, data: string, stroke: Paint, lineWidth = 1.6) {
  path(c, data, null, stroke, lineWidth)
}
export function oval(c: Ctx, x: number, y: number, rx: number, ry: number, color: Paint, angle = 0) {
  c.beginPath()
  c.ellipse(x, y, Math.abs(rx), Math.abs(ry), angle, 0, Math.PI * 2)
  c.fillStyle = color; c.fill()
}
export function glow(c: Ctx, x: number, y: number, radius: number, color: string, strength: number) {
  c.save()
  c.globalAlpha *= clamp(strength)
  const g = c.createRadialGradient(x, y, 0, x, y, radius)
  g.addColorStop(0, color)
  g.addColorStop(.28, color + '83')
  g.addColorStop(1, color + '00')
  oval(c, x, y, radius, radius, g)
  c.restore()
}
export function rect(c: Ctx, x: number, y: number, w: number, h: number, fill: Paint) {
  c.fillStyle = fill
  c.fillRect(x, y, w, h)
}
