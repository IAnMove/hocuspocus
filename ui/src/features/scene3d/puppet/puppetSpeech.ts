import { mouthAt } from '../speech/track'
import { VISEMES, type Scene3DSpeech, type Viseme } from '../speech/types'

/** How far a foam mouth opens for each sound. A hand inside only opens and closes: lips and teeth do not exist. */
const OPENING: Record<Viseme, number> = { rest: 0, M: 0, A: 1, E: .72, I: .42, O: .8, U: .45, F: .16, L: .5 }
/** Closed sounds inside a phrase are shorter than this, so the arms do not drop between words. */
const PHRASE = .3
/** The foam jaw hangs from a spring that follows this many seconds behind. Asked this early, it opens with the sound. */
export const JAW_LEAD = .13

export function mouthOpening(speech: Scene3DSpeech | undefined, seconds: number): number {
  if (!speech?.enabled) return 0
  const { a, b, mix } = mouthAt(speech, seconds)
  return (OPENING[VISEMES[a]] * (1 - mix) + OPENING[VISEMES[b]] * mix) * Math.min(1, speech.strength)
}

export function isTalking(speech: Scene3DSpeech | undefined, seconds: number): boolean {
  if (!speech?.enabled) return false
  for (let near = -PHRASE; near <= PHRASE; near += PHRASE / 3) if (mouthOpening(speech, seconds + near) > 0) return true
  return false
}
