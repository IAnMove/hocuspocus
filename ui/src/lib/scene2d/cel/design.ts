/** Portable character artwork. A file never carries dialogue, performance or shot placement. */
import { parseCel, SWATCHES, type Actor } from './contract'
import { costume } from './face'

const fields = ['hair', 'costume', 'glasses', ...SWATCHES] as const
export type Design = Required<Pick<Actor, typeof fields[number]>>
export const MAX_DESIGN_BYTES = 4096

export function designFile(actor: Actor) {
  const look = costume(actor)
  const cel: Design = {
    hair: look.hairType, costume: actor.costume ?? 'pilot', glasses: !!look.glasses,
    skin: look.skin, hairColor: look.hair, eyes: look.eyes, jacket: look.jacket, accent: look.accent,
  }
  return JSON.stringify({ version: 1, cel }, null, 2)
}

export function readDesign(text: string): Design {
  if (text.length > MAX_DESIGN_BYTES) throw new Error('Oversized cel design.')
  const file = JSON.parse(text.replace(/^\uFEFF/, ''))
  if (file?.version !== 1 || Object.keys(file).length !== 2 || !file.cel || Object.keys(file.cel).length !== fields.length
    || fields.some(key => !Object.hasOwn(file.cel, key))) throw new Error('Invalid cel design.')
  parseCel({ kind: 'actor', ...file.cel })
  return file.cel
}
