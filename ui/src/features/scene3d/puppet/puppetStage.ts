import { Vector3, type Object3D } from 'three'
import type { Scene3DSlot, Vec3 } from '../types'
import { puppetDetail, puppetOf } from './puppetActor'
import { JAW_LEAD, isTalking, mouthOpening } from './puppetSpeech'

type Stage = { slots: ReadonlyMap<string, { root: Object3D }>; exporting?: boolean }

const MODEL_HEIGHT = 1.7
/** Where the eyes of a slot are, near enough to look at. */
function faceOf(slot: Scene3DSlot): Vector3 {
  const [x, y, z] = slot.position
  return new Vector3(x, y + MODEL_HEIGHT * slot.scale * .8, z)
}

function ahead(slot: Scene3DSlot): Vector3 {
  return faceOf(slot).add(new Vector3(Math.sin(slot.rotationY), 0, Math.cos(slot.rotationY)).multiplyScalar(6))
}

/** Where a puppet looks: what its slot says, else whoever else is talking, else the camera. */
export function gazeOf(slot: Scene3DSlot, slots: readonly Scene3DSlot[], eye: Vec3, seconds: number): Vector3 {
  if (slot.gaze === 'front') return ahead(slot)
  const chosen = slot.gaze && slot.gaze !== 'camera' ? slots.find(other => other.id === slot.gaze) : undefined
  if (chosen) return faceOf(chosen)
  if (slot.gaze !== 'camera' && !isTalking(slot.speech, seconds)) {
    const speaker = slots.find(other => other.id !== slot.id && isTalking(other.speech, seconds))
    if (speaker) return faceOf(speaker)
  }
  return new Vector3(...eye)
}

/** After the camera is placed: puppets can look into it. */
export function paintPuppets(world: Stage, slots: readonly Scene3DSlot[], eye: Vec3, seconds: number) {
  for (const slot of slots) {
    const root = world.slots.get(slot.id)?.root, puppet = puppetOf(root)
    if (!root || !puppet) continue
    root.updateMatrixWorld(true)
    puppet.setDetail(puppetDetail(world.exporting))
    puppet.seek(seconds, time => ({
      opening: mouthOpening(slot.speech, time + JAW_LEAD), talking: isTalking(slot.speech, time), look: gazeOf(slot, slots, eye, time),
    }), [slot.gaze, slot.speech])
  }
}
