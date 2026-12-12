import { findCompletedLocalImage, generateImageAsset } from '../../lib/imageGeneration'
import i18n from '../../i18n'
import { useStore } from '../../stores/useStore'
import { comicId, repairMojibake } from './model'
import { useComicStore } from './store'
import type { ComicImageElement, ComicPanelElement, ComicPlanPanel, ComicProject } from './types'

export function panelIdentityReference(
  director: NonNullable<ComicProject['director']>,
  panel: ComicPlanPanel,
  assets: ComicProject['assets'],
): { source?: string; characterId?: string } {
  const characters = new Map(director.plan.characters.map(character => [character.id, character]))
  for (const characterId of panel.characters) {
    const character = characters.get(characterId)
    if (!character) continue
    const referenceIds = Array.from(new Set([
      character.referenceAssetId,
      ...(character.referenceAssetIds || []),
    ].filter((value): value is string => Boolean(value))))
    const asset = referenceIds
      .map(id => assets[id])
      .find(candidate => Boolean(candidate?.source) && !candidate?.missing)
    if (asset) return { source: asset.source, characterId }
  }
  return {}
}

export type MiniMaxAspectRatio = NonNullable<Parameters<typeof generateImageAsset>[5]>['aspectRatio']

const MINIMAX_RATIOS = [
  ['1:1', 1], ['16:9', 16 / 9], ['4:3', 4 / 3], ['3:2', 3 / 2],
  ['2:3', 2 / 3], ['3:4', 3 / 4], ['9:16', 9 / 16], ['21:9', 21 / 9],
] as const
export const MINIMAX_ASPECT_RATIOS = MINIMAX_RATIOS.map(([name]) => name) as MiniMaxAspectRatio[]

/** Changes the owner picked in the «regenerate this picture» dialog. */
export interface ComicArtworkOverride {
  /** Sent to the provider exactly as written (no Director locks, no re-composition). */
  prompt?: string
  provider?: 'maestro' | 'minimax'
  model?: string
  /** Character whose reference picture is sent; '' = no face reference; undefined = automatic. */
  referenceCharacterId?: string
  aspectRatio?: MiniMaxAspectRatio
  /** Reuse the crop/zoom/filters of the picture being replaced. */
  keepFrame?: boolean
  /** Also store `prompt` as the plan's prompt for this panel. */
  writeBackPrompt?: boolean
}

export function miniMaxAspectRatio(
  width: number,
  height: number,
): MiniMaxAspectRatio {
  const target = Math.max(0.01, width / Math.max(1, height))
  const ratios = MINIMAX_RATIOS
  return ratios.reduce((best, candidate) =>
    Math.abs(Math.log(candidate[1] / target)) < Math.abs(Math.log(best[1] / target))
      ? candidate : best)[0]
}

export function buildDirectorImagePrompt(
  director: ComicProject['director'],
  panelPrompt: string,
  promptSuffix: string,
  plannedPanel?: ComicPlanPanel,
): string {
  const input = director?.input
  const removePageLayoutInstructions = (value: string) => repairMojibake(value)
    .replace(/\b(?:estructura|structure|layout)\s*:\s*[^.!?]*(?:p[aá]ginas?|pages?|paneles?|panels?|viñetas?)[^.!?]*[.!?]*/gi, ' ')
    .replace(/[^.!?]*(?:\d+\s+)?(?:p[aá]ginas?|pages?)[^.!?]*(?:paneles?|panels?|viñetas?)[^.!?]*[.!?]*/gi, ' ')
    .replace(/\bprofessional sequential comic art\b/gi, 'single comic-panel illustration')
    .replace(/\s+/g, ' ')
    .trim()
  const visualBible = removePageLayoutInstructions(director?.plan.styleBible || '')
  let repairedPanelPrompt = removePageLayoutInstructions(panelPrompt)
  if (visualBible) {
    const bibleTextIndex = repairedPanelPrompt.indexOf(visualBible)
    const bibleLabelIndex = repairedPanelPrompt
      .slice(0, Math.max(0, bibleTextIndex))
      .toLocaleLowerCase()
      .lastIndexOf('visual continuity bible:')
    if (bibleTextIndex >= 0 && bibleLabelIndex >= 0) {
      repairedPanelPrompt = `${repairedPanelPrompt.slice(0, bibleLabelIndex)} ${
        repairedPanelPrompt.slice(bibleTextIndex + visualBible.length).replace(/^[.\s]+/, '')
      }`.replace(/\s+/g, ' ').trim()
    }
  }
  const characterLocks = plannedPanel?.characters.map(characterId => {
    const character = director?.plan.characters.find(item => item.id === characterId)
    if (!character) return ''
    return [
      `${character.name}: ${character.description}`,
      character.visualNotes,
      character.wardrobe,
      character.negativePrompt ? `Never alter or add: ${character.negativePrompt}` : '',
    ].filter(Boolean).join('. ')
  }).filter(Boolean).join(' | ')
  const storyboard = input?.productionMode === 'storyboard'
  const singleImageLock = storyboard
    ? 'STORYBOARD FRAME LOCK: Create exactly one full-bleed cinematic first frame in the requested video aspect ratio. No storyboard sheet, comic page, panel grid, collage, split screen, inset frame, border, speech bubble, caption, sound effect, subtitle, logo, watermark or lettering.'
    : 'SINGLE IMAGE LOCK: Create exactly one full-bleed illustration for one comic panel. No comic page, panel grid, collage, split screen, inset panels, frames, borders, speech bubbles, captions, sound effects, text, logos, watermarks or lettering.'
  const fullPrompt = [
    singleImageLock,
    input?.artStyle ? `VISUAL STYLE LOCK: ${removePageLayoutInstructions(input.artStyle)}.` : '',
    input?.worldContext ? `WORLD AND PERIOD LOCK: ${removePageLayoutInstructions(input.worldContext)}.` : '',
    visualBible && !repairedPanelPrompt.includes(visualBible)
      ? `VISUAL CONTINUITY BIBLE: ${visualBible}.`
      : '',
    input?.forbiddenElements
      ? `STRICTLY FORBIDDEN: ${repairMojibake(input.forbiddenElements)}. No anachronisms.`
      : '',
    characterLocks ? `CHARACTER IDENTITY LOCKS: ${characterLocks}. Keep face, body, scale, palette, wardrobe and invariant accessories identical to every prior appearance.` : '',
    plannedPanel?.continuityNotes ? `SHOT CONTINUITY: ${plannedPanel.continuityNotes}.` : '',
    repairedPanelPrompt,
    removePageLayoutInstructions(promptSuffix),
  ].filter(Boolean).join(' ')
  if (director?.provider !== 'minimax' || fullPrompt.length < 1500) return fullPrompt

  const trimSection = (value: string, limit: number) => {
    if (value.length <= limit) return value
    const prefix = value.slice(0, limit)
    const lastSpace = prefix.lastIndexOf(' ')
    const clipped = (lastSpace > limit * 0.6 ? prefix.slice(0, lastSpace) : prefix)
      .replace(/[\s,;:-]+$/, '')
    return `${clipped}.`
  }
  const compactSections = [
    storyboard
      ? 'One full-bleed cinematic first frame only. No storyboard sheet, grid, collage, border, bubbles, captions, subtitles, text, logo or watermark.'
      : 'One full-bleed comic-panel illustration only. No grid, collage, border, bubbles, captions, text, logo or watermark.',
    trimSection(repairedPanelPrompt, 780),
    characterLocks ? `Character locks: ${trimSection(characterLocks, 260)}.` : '',
    input?.artStyle ? `Style: ${trimSection(removePageLayoutInstructions(input.artStyle), 140)}.` : '',
    input?.worldContext ? `World: ${trimSection(removePageLayoutInstructions(input.worldContext), 140)}.` : '',
    input?.forbiddenElements ? `Avoid: ${trimSection(repairMojibake(input.forbiddenElements), 120)}.` : '',
    plannedPanel?.continuityNotes ? `Continuity: ${trimSection(plannedPanel.continuityNotes, 120)}.` : '',
    visualBible ? `Visual continuity: ${trimSection(visualBible, 220)}.` : '',
    trimSection(removePageLayoutInstructions(promptSuffix), 100),
  ].filter(Boolean)
  let compactPrompt = ''
  for (const section of compactSections) {
    const available = 1450 - compactPrompt.length - (compactPrompt ? 1 : 0)
    if (available < 24) break
    compactPrompt += `${compactPrompt ? ' ' : ''}${trimSection(section, available)}`
  }
  return compactPrompt
}

function rememberPanelJob(panelId: string, jobId?: string): void {
  const state = useComicStore.getState()
  const director = state.project.director
  if (!director) return
  const panelJobs = { ...(director.panelJobs || {}) }
  if (jobId) panelJobs[panelId] = jobId
  else delete panelJobs[panelId]
  state.patchProject({ director: { ...director, panelJobs } })
}

export type ComicArtworkScope = 'all' | 'missing' | 'failed'

export interface ComicArtworkInventory {
  projectId: string
  title: string
  pages: number
  panels: number
  completed: number
  failed: number
  pending: number
  provider: 'maestro' | 'minimax' | ''
  activePage: number
}

export interface ComicArtworkTask {
  pageIndex: number
  panelIndex: number
  pageNumber: number
  panelNumber: number
  globalIndex: number
  pageId: string
  panel: ComicPanelElement
  plan: ComicPlanPanel
}

export interface ComicArtworkBatchResult {
  generated: number
  failed: number
  total: number
  cancelled: boolean
}

let comicBatchDepth = 0
let comicBatchCancel = false

export function requestComicArtworkCancel(): boolean {
  if (comicBatchDepth < 1) return false
  comicBatchCancel = true
  return true
}

export function comicArtworkInventory(project = useComicStore.getState().project): ComicArtworkInventory {
  const director = project.director
  if (!director) {
    return {
      projectId: project.id,
      title: project.title,
      pages: project.pages.length,
      panels: 0,
      completed: 0,
      failed: 0,
      pending: 0,
      provider: '',
      activePage: 1,
    }
  }
  const pages = director.plan.pages.length
  const panels = director.plan.pages.reduce((sum, page) => sum + page.panels.length, 0)
  const completed = director.completedPanelIds.length
  const failed = director.failedPanelIds?.length || 0
  const firstPendingPage = director.plan.pages.findIndex((page, pageIndex) =>
    page.panels.some(panel => !director.completedPanelIds.includes(panel.id)
      && (project.pages[pageIndex]?.elements.some(element => element.type === 'panel') ?? false)))
  return {
    projectId: project.id,
    title: project.title,
    pages,
    panels,
    completed,
    failed,
    pending: Math.max(0, panels - completed),
    provider: director.provider || '',
    activePage: (firstPendingPage ?? 0) + 1,
  }
}

export function formatComicArtworkProgress(task: ComicArtworkTask, pages: number, panels: number): string {
  return i18n.t('comics:replies.artworkProgress', {
    page: task.pageNumber,
    pages,
    panel: task.globalIndex,
    panels,
  })
}

export function selectComicArtworkTasks(
  project: ComicProject,
  options: {
    force?: boolean
    target?: { pageNumber: number; panelNumber: number }
    scope?: ComicArtworkScope
    pages?: number[]
  } = {},
): ComicArtworkTask[] {
  const director = project.director
  if (!director) return []
  const completed = new Set(director.completedPanelIds)
  const failed = new Set(director.failedPanelIds || [])
  const pageFilter = options.pages?.length ? new Set(options.pages) : null
  const scope: ComicArtworkScope = options.scope
    || (options.force || options.target ? 'all' : 'missing')
  const tasks: ComicArtworkTask[] = []
  let globalIndex = 0
  director.plan.pages.forEach((planPage, pageIndex) => {
    const page = project.pages[pageIndex]
    const panels = page?.elements.filter((element): element is ComicPanelElement => element.type === 'panel' && !element.parentId)
      .sort((left, right) => left.zIndex - right.zIndex) || []
    planPage.panels.forEach((planned, index) => {
      globalIndex += 1
      const pageNumber = pageIndex + 1
      const panelNumber = index + 1
      if (pageFilter && !pageFilter.has(pageNumber)) return
      if (options.target && (options.target.pageNumber !== pageNumber || options.target.panelNumber !== panelNumber)) return
      const include = options.target
        || scope === 'all'
        || (scope === 'failed' ? failed.has(planned.id) : !completed.has(planned.id))
      if (include && panels[index]) {
        tasks.push({
          pageIndex,
          panelIndex: index,
          pageNumber,
          panelNumber,
          globalIndex,
          pageId: page.id,
          panel: panels[index],
          plan: planned,
        })
      }
    })
  })
  return tasks
}

export async function generateDirectorArtwork(options: {
  force?: boolean
  target?: { pageNumber: number; panelNumber: number }
  scope?: ComicArtworkScope
  pages?: number[]
  onProgress?: (message: string, current: number, total: number) => void
  drawPanel?: (task: ComicArtworkTask) => Promise<import('./types').ComicAsset>
  /** Only meaningful together with `target`: one panel, with the owner's own prompt/method. */
  override?: ComicArtworkOverride
}): Promise<ComicArtworkBatchResult> {
  const override = options.target ? options.override : undefined
  const state = useComicStore.getState()
  const director = state.project.director
  if (!director) throw new Error(i18n.t('comics:actionErrors.noPlanToDraw'))
  const inventory = comicArtworkInventory(state.project)
  const tasks = selectComicArtworkTasks(state.project, options)
  if (options.target && !tasks.length) {
    throw new Error(i18n.t('comics:actionErrors.panelMissing', {
      panel: options.target.panelNumber,
      page: options.target.pageNumber,
    }))
  }
  if (!tasks.length) return { generated: 0, failed: 0, total: 0, cancelled: false }

  comicBatchDepth += 1
  comicBatchCancel = false
  let generated = 0
  let failed = 0
  try {
    for (let index = 0; index < tasks.length; index += 1) {
      if (comicBatchCancel) {
        return { generated, failed, total: tasks.length, cancelled: true }
      }
      const task = tasks[index]
      options.onProgress?.(
        i18n.t('comics:replies.artworkGenerating', {
          progress: formatComicArtworkProgress(task, inventory.pages, inventory.panels),
        }),
        index + 1,
        tasks.length,
      )
      try {
        const currentDirector = useComicStore.getState().project.director!
        const projectAssets = useComicStore.getState().project.assets
        const identityReference = override?.referenceCharacterId === undefined
          ? panelIdentityReference(currentDirector, task.plan, projectAssets)
          : override.referenceCharacterId
            ? panelIdentityReference(
              currentDirector,
              { ...task.plan, characters: [override.referenceCharacterId] },
              projectAssets,
            )
            : {}
        const provider = override?.provider || currentDirector.provider
        const imageModel = override?.model || currentDirector.imageModel
        let asset = options.drawPanel ? await options.drawPanel(task) : null
        if (!asset && !options.drawPanel) {
          const maestroState = useStore.getState()
          const selectedImageModel = maestroState.models.find(model =>
            model.model_type === imageModel)
          const localSupportsReferences = provider === 'maestro'
            && Boolean(
              selectedImageModel?.supports_ref_images
              || (imageModel === maestroState.params.model_type
                && maestroState.modelOptions?.image_ref_choices),
            )
          const worldReferenceId = currentDirector.input.worldReferenceAssetIds?.[0]
          const reference = identityReference.source || (
            localSupportsReferences && worldReferenceId && override?.referenceCharacterId === undefined
              ? useComicStore.getState().project.assets[worldReferenceId]?.source
              : undefined)
          const prompt = override?.prompt?.trim() || buildDirectorImagePrompt(
            currentDirector,
            task.plan.imagePrompt,
            state.project.style.promptSuffix,
            task.plan,
          )
          // A re-roll with the owner's own settings never resumes an older job.
          const existingJobId = override ? undefined : currentDirector.panelJobs?.[task.plan.id]
          if (
            currentDirector.provider === 'maestro'
            && !options.force
            && !options.target
            && !existingJobId
            && currentDirector.completedPanelIds.length > 0
            && currentDirector.imageModel
            && !override
          ) {
            const assignedNames = new Set(
              Object.values(useComicStore.getState().project.assets).map(item => item.name),
            )
            asset = await findCompletedLocalImage(prompt, currentDirector.imageModel, assignedNames)
            if (asset) {
              options.onProgress?.(
                i18n.t('comics:replies.artworkRecovered', {
                  progress: formatComicArtworkProgress(task, inventory.pages, inventory.panels),
                }),
                index + 1,
                tasks.length,
              )
            }
          }
          if (!asset) {
            asset = await generateImageAsset(
              provider,
              prompt,
              imageModel,
              reference,
              '',
              {
                panelId: task.plan.id,
                existingJobId,
                // The owner's own re-roll is not resumable, and remembering the job would add undo steps.
                onJobSubmitted: override ? undefined : jobId => rememberPanelJob(task.plan.id, jobId),
                onPollRetry: attempt => options.onProgress?.(
                  i18n.t('comics:replies.artworkConnectionInterrupted', {
                    progress: formatComicArtworkProgress(task, inventory.pages, inventory.panels),
                    attempt,
                  }),
                  index + 1,
                  tasks.length,
                ),
                onProviderRetry: attempt => options.onProgress?.(
                  i18n.t('comics:replies.artworkProviderFailed', {
                    progress: formatComicArtworkProgress(task, inventory.pages, inventory.panels),
                    attempt,
                  }),
                  index + 1,
                  tasks.length,
                ),
                aspectRatio: override?.aspectRatio
                  || miniMaxAspectRatio(task.panel.width, task.panel.height),
              },
            )
          }
        }
        if (!asset) throw new Error(i18n.t('comics:actionErrors.providerEmpty'))
        if (identityReference.characterId) asset.characterIds = [identityReference.characterId]
        const latest = useComicStore.getState()
        // The whole swap is one undo step when the owner picked the settings themselves.
        const undoBase = override
          ? { snapshot: structuredClone(latest.project), past: latest.history.past }
          : null
        const latestPage = latest.project.pages.find(page => page.id === task.pageId)
        const replaced = latestPage?.elements
          .filter((element): element is ComicImageElement =>
            element.parentId === task.panel.id && element.type === 'image') ?? []
        replaced.forEach(element => latest.removeElement(task.pageId, element.id))
        latest.addAsset(asset)
        const previous = override?.keepFrame ? replaced[0] : undefined
        latest.addElement(task.pageId, previous
          ? { ...previous, id: comicId('image'), assetId: asset.id }
          : {
            id: comicId('image'), type: 'image', assetId: asset.id, parentId: task.panel.id,
            x: 0, y: 0, width: task.panel.width, height: task.panel.height,
            rotation: 0, zIndex: 2, objectFit: 'cover', filter: 'none', opacity: 1, visible: true,
          })
        const after = useComicStore.getState().project.director!
        const lineage = useComicStore.getState().project.provenance
        latest.patchProject({
          ...(lineage ? {
            provenance: {
              ...lineage,
              destination: {
                ...lineage.destination,
                outputAssetIds: Array.from(new Set([
                  ...(lineage.destination.outputAssetIds || []), asset.id,
                ])),
              },
            },
          } : {}),
          director: {
            ...after,
            ...(override?.writeBackPrompt && override.prompt?.trim() ? {
              plan: {
                ...after.plan,
                pages: after.plan.pages.map(planPage => ({
                  ...planPage,
                  panels: planPage.panels.map(planned => planned.id === task.plan.id
                    ? { ...planned, imagePrompt: override.prompt!.trim() }
                    : planned),
                })),
              },
            } : {}),
            completedPanelIds: Array.from(new Set([...after.completedPanelIds, task.plan.id])),
            failedPanelIds: (after.failedPanelIds || []).filter(id => id !== task.plan.id),
            panelJobs: Object.fromEntries(
              Object.entries(after.panelJobs || {}).filter(([panelId]) => panelId !== task.plan.id),
            ),
          },
        })
        if (undoBase) {
          useComicStore.setState({
            history: { past: [...undoBase.past.slice(-39), undoBase.snapshot], future: [] },
          })
        }
        generated += 1
        if (!options.drawPanel) await useStore.getState().loadOutputs()
      } catch (error) {
        failed += 1
        const latest = useComicStore.getState()
        const after = latest.project.director
        // A failed re-roll leaves the existing picture valid; only batch runs mark panels as failed.
        if (after && !override) {
          latest.patchProject({
            director: {
              ...after,
              failedPanelIds: Array.from(new Set([...(after.failedPanelIds || []), task.plan.id])),
            },
          })
        }
        options.onProgress?.(
          i18n.t('comics:replies.artworkFailed', {
            progress: formatComicArtworkProgress(task, inventory.pages, inventory.panels),
            message: error instanceof Error ? error.message : String(error),
          }),
          index + 1,
          tasks.length,
        )
      }
    }
    return { generated, failed, total: tasks.length, cancelled: false }
  } finally {
    comicBatchDepth = Math.max(0, comicBatchDepth - 1)
    comicBatchCancel = false
  }
}
