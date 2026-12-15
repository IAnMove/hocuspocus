/** Validate audio scopes and compile speech, cutout mouth keyframes and sound tracks. */
import type { Scene, SceneKeyframe, SceneLayer } from '../../types'
import { applyCutoutDialogue, findCutoutMouthLayers, mapCutoutDialoguePlan, planCutoutDialogue } from '../cutoutDialogue'
import { parseCutoutLipSync, planPhoneticCutoutDialogue } from '../cutoutPhonetic'
import type { SceneRecipe, SceneRecipeShot } from '../sceneRecipe'
import { asString, boundedNumber, resolvedFile } from './inputs'

/** Missing means the exporter's speech-safe effects default. Explicit zero disables ducking. */
export function recipeMix(value: unknown): Pick<Scene, 'audioMix'> {
  if (value === undefined) return {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid scene audio mix.')
  const { duckDb } = value as NonNullable<Scene['audioMix']>
  if (duckDb === undefined) return {}
  if (!Number.isFinite(duckDb) || duckDb < 0 || duckDb > 30) throw new Error('duckDb must be between 0 and 30.')
  return { audioMix: { duckDb } }
}

/** Audio lives outside the visual layer inventory and is mixed on the shot timeline. */
export interface SceneRecipeAudio {
  id: string
  kind: 'speech' | 'music' | 'sfx' | 'audio'
  /** A resolved filename. Without one the id must resolve through `resolved`. */
  source?: string
  /** What the recipe runner generates through the matching HocusPocus audio engine when source is missing. */
  prompt?: string
  name?: string
  startTime?: number
  volume?: number
  /** Generation/voice model, retained for reproducibility in the scene sidecar. */
  model?: string
}

/** A deterministic speaking beat whose actual mouth states live on ordinary
 * layer keyframes. Kept in recipes so exports can explain why those frames
 * exist and a saved scene can be reconstructed faithfully. */
export interface SceneRecipeDialogueBeat {
  id: string
  text: string
  start: number
  end: number
  mouthLayerIds: string[]
  audioTrackId?: string
  confidence: 'known-text' | 'aligned-audio' | 'energy-fallback'
  lipSync?: import('../cutoutPhonetic').CutoutLipSync
}

const AUDIO_KINDS: readonly SceneRecipeAudio['kind'][] = ['speech', 'music', 'sfx', 'audio']

/** Rejects the whole track rather than half of it: a music bed at the wrong
 *  volume is worse than one the user is told is missing. */
export const parseRecipeAudio = (raw: unknown): SceneRecipeAudio[] | undefined => {
  if (!Array.isArray(raw) || !raw.length) return undefined
  const tracks = raw.flatMap((item, index) => {
    if (!item || typeof item !== 'object') return []
    const track = item as Record<string, unknown>
    const id = typeof track.id === 'string' && track.id.trim() ? track.id.trim() : `audio-${index + 1}`
    if (!AUDIO_KINDS.includes(track.kind as SceneRecipeAudio['kind'])) {
      throw new Error(`Audio track "${id}" must be speech, music, sfx or audio.`)
    }
    return [{
      id,
      kind: track.kind as SceneRecipeAudio['kind'],
      source: typeof track.source === 'string' ? track.source : undefined,
      prompt: typeof track.prompt === 'string' ? track.prompt : undefined,
      name: typeof track.name === 'string' ? track.name : undefined,
      startTime: boundedNumber(track.startTime, 0, 0, 60),
      volume: boundedNumber(track.volume, 1, 0, 2),
      model: typeof track.model === 'string' ? track.model.slice(0, 160) : undefined,
    }]
  })
  const ids = tracks.map(track => track.id)
  if (new Set(ids).size !== ids.length) throw new Error('Each audio track needs its own id.')
  return tracks.length ? tracks : undefined
}

export const parseDialogueBeats = (raw: unknown): SceneRecipeDialogueBeat[] | undefined => {
  if (!Array.isArray(raw) || !raw.length) return undefined
  const ids = new Set<string>()
  const beats = raw.map((item, index) => {
    if (!item || typeof item !== 'object') throw new Error(`Dialogue beat ${index + 1} is invalid.`)
    const beat = item as Record<string, unknown>
    const id = asString(beat.id) || `dialogue-${index + 1}`
    const text = asString(beat.text)
    const start = boundedNumber(beat.start, 0, 0, 60)
    const end = boundedNumber(beat.end, start, .01, 60)
    const mouthLayerIds = Array.isArray(beat.mouthLayerIds) ? beat.mouthLayerIds.map(asString).filter(Boolean) : []
    if (!text || !mouthLayerIds.length || end <= start) throw new Error(`Dialogue beat "${id}" needs text, a positive range and mouth layer ids.`)
    if (ids.has(id)) throw new Error('Each dialogue beat needs its own id.')
    ids.add(id)
    const confidence: SceneRecipeDialogueBeat['confidence'] = beat.confidence === 'aligned-audio' || beat.confidence === 'energy-fallback'
      ? beat.confidence
      : 'known-text'
    return { id, text, start, end, mouthLayerIds, audioTrackId: asString(beat.audioTrackId) || undefined, confidence,
      ...(beat.lipSync ? { lipSync: parseCutoutLipSync(beat.lipSync) } : {}) }
  })
  return beats.length ? beats : undefined
}

export function validateAudioScopes(
  shots: SceneRecipeShot[] | undefined,
  audio: SceneRecipeAudio[] | undefined,
  dialogueBeats: SceneRecipeDialogueBeat[] | undefined,
) {
  const audioIds = new Set((audio ?? []).map(track => track.id))
  const dialogueBeatIds = new Set((dialogueBeats ?? []).map(beat => beat.id))
  const dialogueBeatById = new Map((dialogueBeats ?? []).map(beat => [beat.id, beat]))
  dialogueBeats?.forEach(beat => {
    if (beat.audioTrackId && !audioIds.has(beat.audioTrackId)) {
      throw new Error(`Dialogue beat "${beat.id}" references unknown audio track "${beat.audioTrackId}".`)
    }
  })
  shots?.forEach((shot, index) => {
    shot.audioTrackIds?.forEach(id => {
      if (!audioIds.has(id)) throw new Error(`Shot ${index + 1} references unknown audio track "${id}".`)
    })
    shot.dialogueBeatIds?.forEach(id => {
      if (!dialogueBeatIds.has(id)) throw new Error(`Shot ${index + 1} references unknown dialogue beat "${id}".`)
    })
    if (shot.audioTrackIds !== undefined && shot.dialogueBeatIds !== undefined) {
      const scopedAudioIds = new Set(shot.audioTrackIds)
      shot.dialogueBeatIds.forEach(id => {
        const audioTrackId = dialogueBeatById.get(id)?.audioTrackId
        if (audioTrackId && !scopedAudioIds.has(audioTrackId)) {
          throw new Error(`Shot ${index + 1} dialogue beat "${id}" needs audio track "${audioTrackId}" in audioTrackIds.`)
        }
      })
    }
  })
}

export function compileRecipeAudio(recipe: SceneRecipe, resolved: Record<string, string>, duration: number): NonNullable<Scene['audioTracks']> {
  return (recipe.audio ?? []).map(track => {
    const source = track.source || resolvedFile(resolved, track.id) || ''
    if (!source) {
      throw new Error(`Audio track "${track.id}" has no source. Attach or generate ${track.prompt ? `"${track.prompt}"` : `"${track.id}"`} first.`)
    }
    return {
      id: track.id,
      filename: source.split(/[\\/]/).pop() || source,
      name: track.name || track.prompt || track.id,
      kind: track.kind,
      startTime: Math.max(0, Math.min(duration, track.startTime ?? 0)),
      volume: Math.max(0, Math.min(2, track.volume ?? 1)),
      prompt: track.prompt,
      ...(track.model ? { model: track.model } : {}),
    }
  })
}

function appendRecipeMouthFrames(byLayer: Map<string, SceneKeyframe[]>, generated: Record<string, SceneKeyframe[]>, start: number) {
  for (const [id, frames] of Object.entries(generated)) {
    const previous = byLayer.get(id) ?? []
    byLayer.set(id, [...previous, ...(previous.length && start > 0 ? frames.filter(frame => frame.time > 0) : frames)])
  }
}

function speakingTargets(targets: SceneLayer[], beat: SceneRecipeDialogueBeat) {
  if (targets.length !== beat.mouthLayerIds.length) return undefined
  const mouths = findCutoutMouthLayers(targets)
  return (mouths.open ?? mouths.wide ?? mouths.small ?? mouths.round) ? mouths : undefined
}

export function compileRecipeDialogue(
  layers: SceneLayer[],
  beats: SceneRecipeDialogueBeat[] | undefined,
  fps: number,
  duration: number,
): { layers: SceneLayer[]; beats: SceneRecipeDialogueBeat[] } {
  if (!beats?.length) return { layers, beats: [] }
  const layerById = new Map(layers.map(layer => [layer.id, layer]))
  const framesByLayer = new Map<string, SceneKeyframe[]>()
  const appliedBeats: SceneRecipeDialogueBeat[] = []
  for (const beat of beats) {
    const targets = beat.mouthLayerIds.flatMap(id => layerById.get(id) ? [layerById.get(id)!] : [])
    // Top-level beats can target a different shot in a multi-shot recipe.
    if (!targets.length) continue
    const mouthLayers = speakingTargets(targets, beat)
    if (!mouthLayers) {
      // Older scenes used dialogueBeats as provenance before semantic mouth
      // layers existed. Preserve that metadata without rewriting arbitrary
      // hero animation; new valid recipes animate automatically.
      appliedBeats.push({ ...beat, mouthLayerIds: [...beat.mouthLayerIds] })
      continue
    }
    const start = Math.max(0, Math.min(duration, beat.start))
    const end = Math.max(start + 1 / Math.max(1, fps), Math.min(duration, beat.end))
    if (start >= duration) continue
    const mapping = targets.find(layer => layer.faceBinding?.mouthMapping)?.faceBinding?.mouthMapping
    const plan = planPhoneticCutoutDialogue(beat, duration, mapping) ?? mapCutoutDialoguePlan(planCutoutDialogue(beat.text, start, Math.min(duration, end), fps), mapping)
    const generated = applyCutoutDialogue(mouthLayers, plan)
    appendRecipeMouthFrames(framesByLayer, generated, plan.start)
    appliedBeats.push({ ...beat, start: plan.start, end: plan.end, mouthLayerIds: Object.keys(generated) })
  }
  if (!framesByLayer.size) return { layers, beats: appliedBeats }
  return {
    layers: layers.map(layer => {
      const frames = framesByLayer.get(layer.id)
      if (!frames) return layer
      // Adjacent words can share a boundary. The later beat owns that exact
      // instant, which keeps the snap deterministic and IDs unique.
      const atTime = new Map<number, SceneKeyframe>()
      for (const frame of frames) atTime.set(frame.time, frame)
      const keyframes = [...atTime.values()].sort((left, right) => left.time - right.time)
      return { ...layer, animation: { ...layer.animation, keyframes, duration, curve: 'hold' } }
    }),
    beats: appliedBeats,
  }
}
