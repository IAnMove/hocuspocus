import { parseScene3DDocument } from './document'
import type { Scene3DDocument, Scene3DSlot } from './types'

export type WorkshopSource = 'lowpoly64' | 'skell'
export type WorkshopMode = 'world' | 'actor' | 'prop' | 'draw' | 'puppet'
export type WorkshopProvider = {
  available: boolean
  reason?: string
  presets?: { id: string; style?: string; height?: number }[]
  actions?: string[]
  moods?: string[]
  finishes?: string[]
  subjects?: string[]
  puppets?: { id: string; name: string; what: string }[]
}
export type WorkshopCatalog = {
  providers: Record<WorkshopSource, WorkshopProvider>
  settings: string[]
  lights: string[]
  framings?: string[]
}
export type WorkshopForm = {
  mode: WorkshopMode
  actor: string
  action: string
  mood: string
  guest: string
  gesture: string
  prop: string
  movement: string
  setting: string
  light: string
  framing: string
  finish: string
  subject: string
  idea: string
  drawing: string
  /** A ready puppet, or none to describe a new one. */
  puppet: string
  card: string
}
export type WorkshopReply = { scene?: { document: unknown; sceneId: string }; slot?: Scene3DSlot }

export function starter(catalog: WorkshopCatalog): WorkshopForm {
  const { skell, lowpoly64 } = catalog.providers
  const actors = skell.presets?.map(row => row.id) ?? []
  const props = lowpoly64.presets?.map(row => row.id) ?? []
  return {
    mode: 'world', actor: actors.includes('anime_luz') ? 'anime_luz' : actors[0] ?? '',
    guest: actors.includes('fieltro_pipo') ? 'fieltro_pipo' : '',
    action: skell.actions?.includes('wave') ? 'wave' : 'idle',
    gesture: skell.actions?.includes('dance') ? 'dance' : 'idle',
    mood: skell.moods?.includes('contento') ? 'contento' : 'normal',
    prop: props.includes('windmill') ? 'windmill' : props[0] ?? '', movement: 'motion',
    setting: 'meadow', light: 'day', framing: 'push',
    finish: '', subject: 'object', idea: '', drawing: '', puppet: lowpoly64.puppets?.[0]?.id ?? '', card: '',
  }
}

export function canBuild(form: WorkshopForm): boolean {
  if (form.mode === 'actor') return !!form.actor
  if (form.mode === 'prop') return !!form.prop
  if (form.mode === 'draw') return !!form.drawing.trim()
  if (form.mode === 'puppet') return !!(form.puppet || form.card.trim())
  return !!(form.actor || form.guest || form.prop)
}

/** Which box holds what the text model wrote: strokes, or the card of a puppet. */
export function writtenField(form: WorkshopForm): 'drawing' | 'card' {
  return form.mode === 'puppet' ? 'card' : 'drawing'
}

/** The JSON a text model wrote, without the fence or the sentence some of them put around it. */
export function drawingText(reply: string): string {
  const start = reply.indexOf('{')
  const end = reply.lastIndexOf('}')
  return start < 0 || end < start ? reply.trim() : reply.slice(start, end + 1)
}

export function drawingPrompt(form: WorkshopForm, problem: string): string {
  if (!problem) return form.idea.trim()
  return `${form.idea.trim()}\n\nYour previous ${writtenField(form)}:\n${form[writtenField(form)]}\n\nIt was refused: ${problem}\nReturn the complete corrected JSON.`
}

function walking(action: string) {
  return action === 'walk' || action === 'run'
}

function cast(form: WorkshopForm) {
  const items = []
  const crosses = form.actor && walking(form.action)
  if (form.actor) items.push({
    source: 'skell', id: 'lead', preset: form.actor, action: form.action, mood: form.mood,
    ...(crosses ? { position: [-2.5, 0, 1.65], to: [2.5, 0, 1.65] } : {}),
  })
  if (form.guest) {
    const z = crosses ? -.25 : 1.65
    const path = walking(form.gesture) ? { position: [2.5, 0, z], to: [-2.5, 0, z] } : {}
    items.push({ source: 'skell', id: 'guest', preset: form.guest, action: form.gesture,
      ...(crosses ? { position: [.8, 0, z] } : {}), ...path })
    if (!crosses && form.actor && walking(form.gesture)) Object.assign(items[0], { position: [-.8, 0, -.25] })
  }
  return items
}

export function workshopRequest(form: WorkshopForm, document: Scene3DDocument) {
  if (form.mode === 'draw') return {
    operation: 'world3d.workshop.make',
    input: { source: 'lowpoly64', design: JSON.parse(drawingText(form.drawing)), subject: form.subject, finish: form.finish || 'ps2plus' },
  }
  if (form.mode === 'puppet') return {
    operation: 'world3d.workshop.make',
    input: { source: 'lowpoly64', ...(form.puppet ? { preset: form.puppet } : { design: { puppet: JSON.parse(drawingText(form.card)) } }) },
  }
  const prop = { source: 'lowpoly64', preset: form.prop, action: form.movement, ...(form.finish ? { finish: form.finish } : {}) }
  if (form.mode === 'actor') return {
    operation: 'world3d.workshop.make', input: { source: 'skell', preset: form.actor, action: form.action, mood: form.mood },
  }
  if (form.mode === 'prop') return { operation: 'world3d.workshop.make', input: prop }
  const people = cast(form)
  const offset = people.length && form.prop === 'windmill' ? { position: [2.1, 0, -3.85], yaw: -18 } : {}
  const items = form.prop ? [...people, { ...prop, id: 'object', ...offset }] : people
  return {
    operation: 'world3d.workshop.compose',
    input: { items, setting: form.setting, light: form.light, framing: form.framing,
      width: document.width, height: document.height, duration: Math.min(120, Math.max(.5, document.duration)) },
  }
}

/** Mount as one undoable change. Keep the existing document intact when adding one model. */
export function workshopEdit(current: Scene3DDocument, reply: WorkshopReply, id: string) {
  if (reply.scene) {
    const document = parseScene3DDocument(reply.scene.document)
    if (!document?.slots.length) return null
    return { document, selected: document.slots[0].id }
  }
  const slot = reply.slot
  if (slot?.media !== 'model3d' || !slot.sourceUrl || current.slots.length >= 24) return null
  const next = { ...slot, id, slot: 'prop' as const }
  return { document: { ...current, slots: [...current.slots, next] }, selected: id }
}
