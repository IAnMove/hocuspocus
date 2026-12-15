/** A cut owns [startFrame, endFrame). Shot and dialogue numbers start at one. */
export const PACES = ['auto', 'calm', 'dramatic', 'still'] as const
export const SCENERY = ['auto', 'none', 'chime', 'wisteria', 'reeds', 'straps'] as const
export const MOTIONS = ['hold', 'left', 'right', 'push', 'pull'] as const
export type Pace = typeof PACES[number]
export type Scenery = typeof SCENERY[number]
export type Motif = Exclude<Scenery, 'auto' | 'none'>
export type Motion = typeof MOTIONS[number]
export type CameraNote = ({ line: number } | { shot: number }) & { motion: Motion }
export type DirectionNotes = { style?: Pace; scenery?: Scenery; revision?: string; overrides?: CameraNote[] }
export type GestureCue = { source: 'voice' | 'estimate'; frame: number } | { source: 'noPause' }
export type StoryShot = {
  shot: number; startFrame: number; endFrame: number; line?: number; lines: number[]
  stage: number; set: 'roof' | 'coast' | 'platform' | 'carriage'; actors: string[]
  beat?: string; view: string; angle: string; motion: Motion; reason: string; gestureCue?: GestureCue
}
export type ShotIssue = { code: 'face_margin' | 'target_hidden' | 'background_edge'; frame: number; endFrame: number }
export type ShotReview = {
  checkedFrames: number; faceFrames: number; backFrames: number; landmarks: number
  reframed: boolean; issues: ShotIssue[]; scenery?: Motif; side?: 'left' | 'right'
  linked?: boolean
  shoulder?: 'moved' | 'hidden'
  omitted?: 'sky' | 'detail' | 'faces' | 'shoulder'; backgroundAdjusted?: boolean
}
export type Board<T = StoryShot> = {
  revision: string; style: Pace; scenery: Scenery; shots: T[]
  fps: number; frames: number; crossingLines: number[]
}
export type ReviewedShot = StoryShot & { review: ShotReview }
export type ReviewedBoard = Board<ReviewedShot>
export const stagePrefix = (stage: number) => stage === 1 ? '' : 's' + stage + '-'
