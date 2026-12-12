import {
  buildDirectorImagePrompt,
  MINIMAX_ASPECT_RATIOS,
  miniMaxAspectRatio,
  panelIdentityReference,
  type MiniMaxAspectRatio,
} from './generateArtwork'
import type {
  ComicAsset,
  ComicImageElement,
  ComicPanelElement,
  ComicPlanPanel,
  ComicProject,
} from './types'

/** Longest prompt MiniMax accepts before `compactProviderPrompt` cuts it. */
export const MINIMAX_PROMPT_LIMIT = 1450

/** The picture a click points at, tied to the plan panel that produced it. */
export interface RegenerationTarget {
  pageId: string
  pageIndex: number
  panelIndex: number
  panel: ComicPanelElement
  /** Picture currently shown in the panel (the clicked one when several). */
  image?: ComicImageElement
  asset?: ComicAsset
  plan: ComicPlanPanel
}

export interface RegenerationDefaults {
  prompt: string
  provider: 'maestro' | 'minimax'
  model: string
  aspectRatio: MiniMaxAspectRatio
  /** '' = no face reference, 'auto' = the app's usual choice, else a character id. */
  reference: string
  /** The plan keeps the very same text, so an edit can be stored back there. */
  promptIsPlanPrompt: boolean
}

/**
 * Finds the plan panel behind a clicked panel/picture. Mapping is by position
 * (top-level panels ordered by zIndex), exactly like `selectComicArtworkTasks`,
 * because comics made by scripts do not always reuse the plan's panel ids.
 */
export function resolveRegenerationTarget(
  project: ComicProject,
  pageId: string,
  elementId: string,
): RegenerationTarget | null {
  const director = project.director
  const pageIndex = project.pages.findIndex(page => page.id === pageId)
  if (!director || pageIndex < 0) return null
  const page = project.pages[pageIndex]
  const clicked = page.elements.find(element => element.id === elementId)
  if (!clicked) return null
  const panelId = clicked.type === 'panel' ? clicked.id : clicked.parentId
  const panels = page.elements
    .filter((element): element is ComicPanelElement => element.type === 'panel' && !element.parentId)
    .sort((left, right) => left.zIndex - right.zIndex)
  const panelIndex = panels.findIndex(panel => panel.id === panelId)
  const plan = director.plan.pages[pageIndex]?.panels[panelIndex]
  if (panelIndex < 0 || !plan) return null
  const panel = panels[panelIndex]
  const images = page.elements
    .filter((element): element is ComicImageElement =>
      element.type === 'image' && element.parentId === panel.id)
    .sort((left, right) => right.zIndex - left.zIndex)
  const image = clicked.type === 'image' ? clicked : images[0]
  return {
    pageId, pageIndex, panelIndex, panel, plan, image,
    asset: image ? project.assets[image.assetId] : undefined,
  }
}

const isRatio = (value: unknown): value is MiniMaxAspectRatio =>
  typeof value === 'string' && (MINIMAX_ASPECT_RATIOS as string[]).includes(value)

/** Starting values for the dialog: what the current picture was made with. */
export function regenerationDefaults(
  project: ComicProject,
  target: RegenerationTarget,
): RegenerationDefaults {
  const director = project.director!
  const asset = target.asset
  const viaMiniMax = asset ? (asset.provider === 'minimax' || asset.kind === 'minimax') : null
  const provider: 'maestro' | 'minimax' = viaMiniMax === null
    ? (director.provider === 'minimax' ? 'minimax' : 'maestro')
    : viaMiniMax ? 'minimax' : 'maestro'
  const model = provider === 'minimax'
    ? 'image-01'
    : (asset?.model || (director.provider === 'maestro' ? director.imageModel : '') || '')
  const metadata = asset?.metadata || {}
  const prompt = asset?.prompt?.trim()
    || buildDirectorImagePrompt(director, target.plan.imagePrompt, project.style.promptSuffix, target.plan)
  return {
    prompt,
    provider,
    model,
    aspectRatio: isRatio(metadata.aspectRatio)
      ? metadata.aspectRatio
      : miniMaxAspectRatio(target.panel.width, target.panel.height),
    // The route records whether a subject reference went out with the original.
    reference: metadata.subjectReference === false ? '' : 'auto',
    promptIsPlanPrompt: Boolean(asset?.prompt) && asset!.prompt!.trim() === target.plan.imagePrompt.trim(),
  }
}

export interface ReferenceChoice {
  characterId: string
  name: string
  source: string
}

/** Characters of the plan that have a usable reference picture. */
export function referenceChoices(project: ComicProject): ReferenceChoice[] {
  const director = project.director
  if (!director) return []
  return director.plan.characters.flatMap(character => {
    const found = panelIdentityReference(
      director,
      { characters: [character.id] } as ComicPlanPanel,
      project.assets,
    )
    return found.source ? [{ characterId: character.id, name: character.name, source: found.source }] : []
  })
}

/** Who 'auto' resolves to for this panel (shown to the owner, so the default is not a mystery). */
export function automaticReference(project: ComicProject, plan: ComicPlanPanel): ReferenceChoice | null {
  const director = project.director
  if (!director) return null
  const found = panelIdentityReference(director, plan, project.assets)
  if (!found.characterId || !found.source) return null
  const name = director.plan.characters.find(character => character.id === found.characterId)?.name
  return { characterId: found.characterId, name: name || found.characterId, source: found.source }
}
