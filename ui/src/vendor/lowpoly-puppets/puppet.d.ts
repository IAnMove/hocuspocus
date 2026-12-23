import type { Group, Mesh, Vector3 } from 'three'

export type PuppetSpring = { x: number; v: number; goal: number }
export type PuppetFigure = { id: string; place: [number, number, number]; phase?: number; [key: string]: unknown }
export type LivePuppet = {
  root: Group
  arms: { rod: Mesh; x: PuppetSpring; y: PuppetSpring; z: PuppetSpring; b: { rest: [number, number, number] }; side: number }[]
  look: Vector3
  wind: { value: Vector3 }
  talking: number
  energy: number
  rise: PuppetSpring
  mouth: PuppetSpring
  gx: PuppetSpring
  gy: PuppetSpring
  gz: PuppetSpring
  bob: PuppetSpring
  syllable(opening: number): void
  step(dt: number, time: number): void
}
export function createPuppet(figure: PuppetFigure): LivePuppet
