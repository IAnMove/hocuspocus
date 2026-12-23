import { Box3, Group, Mesh, Vector3, type Object3D } from 'three'
import { puppetFromCard } from '../../../vendor/lowpoly-puppets/card.js'
import { CAST } from '../../../vendor/lowpoly-puppets/cast.js'
import { createPuppet, type LivePuppet, type PuppetFigure } from '../../../vendor/lowpoly-puppets/puppet.js'

/** What the scene asks of a puppet at one moment. */
export type PuppetCue = { opening: number; talking: boolean; look: Vector3 }

/** The scene extras the 3D workshop writes in the model (``world_workshop/convert.py``). */
type PuppetMark = { version: 1; cast?: string; card?: object; floor: number }

const KEY = 'hocusPuppet'
const STEP = 1 / 60
/** Springs, arms and gaze forget where they started well within this time. */
const MEMORY = 3
const EDITOR_DETAIL = .6

const puppets = new WeakMap<Object3D, PuppetActor>()
export const puppetOf = (root: Object3D | undefined) => root && puppets.get(root)
export const isPuppetPart = (object: Object3D) => object.userData.puppetPart === true

function markOf(root: Object3D): PuppetMark | undefined {
  const mark = root.userData[KEY] as PuppetMark | undefined
  return mark?.version === 1 && Number.isFinite(mark.floor) && (mark.cast || mark.card) ? mark : undefined
}

function figureOf(mark: PuppetMark): PuppetFigure {
  const figure = mark.card ? puppetFromCard(mark.card) : CAST.find(({ id }) => id === mark.cast)
  if (!figure) throw new Error(`This version has no puppet called ${mark.cast}.`)
  return figure
}

/** Two copies of one puppet must not breathe in step, and each must repeat itself in every render. */
function phaseOf(id: string) {
  let sum = 0
  for (const letter of id) sum = (sum * 31 + letter.charCodeAt(0)) % 997
  return sum / 110
}

/** Fur has no foam under each strip: measure where its roots are, not the one strip the graphics card repeats. */
function measureRoots(mesh: Mesh) {
  const roots = mesh.geometry.attributes.iP
  if (!roots) return
  const box = new Box3(), point = new Vector3()
  for (let i = 0; i < roots.count; i++) box.expandByPoint(point.fromBufferAttribute(roots, i))
  mesh.geometry.boundingBox = box
  mesh.getVertexPosition = (index, target) => target.fromBufferAttribute(roots, index)
}

/** A puppet with a hand inside: the pose at any time comes from the scene alone, so frames render in any order. */
export class PuppetActor {
  private readonly live: LivePuppet
  private frame = -1
  private wanted: readonly unknown[] = []
  private detail = 1

  constructor(mark: PuppetMark, slotId: string) {
    this.live = createPuppet({ ...figureOf(mark), place: [0, 0, 0], phase: phaseOf(slotId) })
    for (const { rod } of this.live.arms) rod.removeFromParent()
    this.live.root.traverse(object => {
      object.userData.puppetPart = true
      if (object instanceof Mesh) measureRoots(object)
    })
  }

  get root() { return this.live.root }
  /** How open the mouth is now. */
  get jaw() { return this.live.mouth.x }

  setDetail(detail: number) {
    if (detail === this.detail) return
    this.detail = detail
    this.root.traverse(object => { (object.userData.detail as ((amount: number) => void) | undefined)?.(detail) })
  }

  private rest() {
    const puppet = this.live
    for (const spring of [puppet.mouth, puppet.gx, puppet.gy, puppet.gz, puppet.bob]) spring.x = spring.v = 0
    for (const arm of puppet.arms) {
      const [x, y, z] = arm.b.rest
      Object.assign(arm.x, { x: x * arm.side, v: 0 }); Object.assign(arm.y, { x: y, v: 0 }); Object.assign(arm.z, { x: z, v: 0 })
    }
    puppet.rise.x = puppet.rise.goal = 1
    puppet.energy = 0
    puppet.wind.value.set(0, 0, 0)
  }

  /** `cueAt` answers for any time up to `seconds`: the past moves the springs. When any of `wants` changes, the past is played again. */
  seek(seconds: number, cueAt: (time: number) => PuppetCue, wants: readonly unknown[] = []) {
    const target = Math.round(seconds / STEP), puppet = this.live
    if (wants.some((want, index) => want !== this.wanted[index])) this.frame = -1
    this.wanted = wants
    if (target === this.frame) return
    if (this.frame < 0 || target < this.frame || target - this.frame > MEMORY / STEP) {
      this.rest()
      this.frame = target - MEMORY / STEP
      puppet.look.copy(cueAt(this.frame * STEP).look)
    }
    while (this.frame < target) {
      this.frame++
      const time = this.frame * STEP, cue = cueAt(time)
      puppet.talking = cue.talking ? 1 : 0
      puppet.syllable(cue.opening)
      puppet.look.lerp(cue.look, STEP * 4)
      puppet.step(STEP, time)
    }
  }
}

/** Swap the plain foam model for the living puppet. The plain one stays, unseen: it is what the camera, the floor and
 * the collision checks measure. A model that is no puppet is left as it is. */
export function mountPuppet(root: Object3D, slotId: string): PuppetActor | undefined {
  const mark = markOf(root)
  if (!mark) return undefined
  const actor = new PuppetActor(mark, slotId)
  for (const child of root.children) child.visible = false
  const stand = new Group()
  stand.userData.puppetPart = true
  stand.position.y = -mark.floor
  stand.add(actor.root)
  root.add(stand)
  puppets.set(root, actor)
  return actor
}

export const puppetDetail = (exporting: boolean | undefined) => exporting ? 1 : EDITOR_DETAIL
