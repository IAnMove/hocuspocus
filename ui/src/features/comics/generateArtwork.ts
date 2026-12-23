import { findCompletedLocalImage, generateImageAsset } from '../../lib/imageGeneration'
import i18n from '../../i18n'
import { useStore } from '../../stores/useStore'
import { comicId, repairMojibake } from './model'
import { useComicStore } from './store'
import type { ComicAsset, ComicImageElement, ComicPanelElement, ComicPlanPanel, ComicProject } from './types'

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
  /** Exact image clicked on a layered panel. */
  imageId?: string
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
  /** Server identity of this re-roll, so a repeated start is not paid twice. */
  intentId?: string
  /** Watch the job an earlier page already submitted instead of starting one. */
  resumeJobId?: string
  onJobSubmitted?: (jobId: string) => void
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

function rememberPanelJob(task: ComicArtworkTask, jobId?: string): void {
  const state = useComicStore.getState()
  const director = state.project.director
  if (!director || !ownsPanel(state.project, task)) return
  const panelId = task.plan.id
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

interface ArtworkOptions {
  force?: boolean
  target?: { pageNumber: number; panelNumber: number }
  scope?: ComicArtworkScope
  pages?: number[]
  onProgress?: (message: string, current: number, total: number) => void
  drawPanel?: (task: ComicArtworkTask) => Promise<ComicAsset>
  /** Only meaningful together with `target`: one panel, with the owner's own prompt/method. */
  override?: ComicArtworkOverride
}

type PanelReference = ReturnType<typeof panelIdentityReference>

function panelReference(project: ComicProject, task: ComicArtworkTask, override?: ComicArtworkOverride): PanelReference {
  const id = override?.referenceCharacterId
  if (id === '') return {}
  return panelIdentityReference(project.director!, id ? { ...task.plan, characters: [id] } : task.plan, project.assets)
}

function referenceSource(
  project: ComicProject, identityReference: PanelReference, provider: string, imageModel: string | undefined,
  override?: ComicArtworkOverride,
) {
  const currentDirector = project.director!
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
  return identityReference.source || (
    localSupportsReferences && worldReferenceId && override?.referenceCharacterId === undefined
      ? project.assets[worldReferenceId]?.source
      : undefined)
}

async function drawArtworkPanel(
  project: ComicProject, task: ComicArtworkTask, options: ArtworkOptions,
  override: ComicArtworkOverride | undefined, identityReference: PanelReference,
  { progress, current, total }: { progress: string; current: number; total: number },
) {
  const currentDirector = project.director!
  const provider = override?.provider || currentDirector.provider
  const imageModel = override?.model || currentDirector.imageModel
  const reference = referenceSource(project, identityReference, provider, imageModel, override)
  const prompt = override?.prompt?.trim() || buildDirectorImagePrompt(
    currentDirector,
    task.plan.imagePrompt,
    project.style.promptSuffix,
    task.plan,
  )
  // A re-roll with the owner's own settings never resumes an older job.
  const existingJobId = override ? override.resumeJobId : currentDirector.panelJobs?.[task.plan.id]
  let asset: ComicAsset | null = null
  if (
    currentDirector.provider === 'maestro'
    && !options.force
    && !options.target
    && !existingJobId
    && currentDirector.completedPanelIds.length > 0
    && currentDirector.imageModel
  ) {
    const assignedNames = new Set(
      Object.values(project.assets).map(item => item.name),
    )
    asset = await findCompletedLocalImage(prompt, currentDirector.imageModel, assignedNames)
    if (asset) {
      options.onProgress?.(
        i18n.t('comics:replies.artworkRecovered', {
          progress,
        }),
        current,
        total,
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
        intentId: override?.intentId,
        // The owner's own re-roll is remembered by its dialog, not in the comic (that would add undo steps).
        onJobSubmitted: override ? override.onJobSubmitted : jobId => rememberPanelJob(task, jobId),
        onPollRetry: attempt => options.onProgress?.(
          i18n.t('comics:replies.artworkConnectionInterrupted', {
            progress,
            attempt,
          }),
          current,
          total,
        ),
        onProviderRetry: attempt => options.onProgress?.(
          i18n.t('comics:replies.artworkProviderFailed', {
            progress,
            attempt,
          }),
          current,
          total,
        ),
        aspectRatio: override?.aspectRatio
          || miniMaxAspectRatio(task.panel.width, task.panel.height),
      },
    )
  }
  return asset
}

// A reload clones the document, even when the new comic reuses all of its IDs.
// Ordinary asset and job updates keep the original panel and planned entry.
function ownsPanel(project: ComicProject, task: ComicArtworkTask): boolean {
  const page = project.pages[task.pageIndex]
  return page?.id === task.pageId && page.elements.includes(task.panel)
    && project.director?.plan.pages[task.pageIndex]?.panels[task.panelIndex] === task.plan
}

function panelImage(project: ComicProject, task: ComicArtworkTask, imageId?: string) {
  const images = project.pages[task.pageIndex].elements.filter((item): item is ComicImageElement =>
    item.type === 'image' && item.parentId === task.panel.id)
  return imageId ? images.find(image => image.id === imageId) : images.sort((a, b) => b.zIndex - a.zIndex)[0]
}

function replacePanelArtwork(
  task: ComicArtworkTask, asset: ComicAsset, previous: ComicImageElement | undefined, override?: ComicArtworkOverride,
) {
  const latest = useComicStore.getState()
  const { project } = latest
  if (!ownsPanel(project, task) || panelImage(project, task, override?.imageId) !== previous) return false
  const image: ComicImageElement = previous && override?.keepFrame
    ? { ...previous, assetId: asset.id }
    : {
      id: previous?.id ?? comicId('image'), type: 'image', assetId: asset.id, parentId: task.panel.id,
      x: 0, y: 0, width: task.panel.width, height: task.panel.height,
      rotation: 0, zIndex: previous?.zIndex ?? 2, objectFit: 'cover', filter: 'none', opacity: 1, visible: true,
    }
  const after = project.director!
  const lineage = project.provenance
  const page = project.pages[task.pageIndex]
  const elements = previous
    ? page.elements.map(element => element === previous ? image : element)
    : [...page.elements, image]
  // One store update keeps the picture, plan and provenance in the same undo step.
  latest.patchProject({
    assets: { ...project.assets, [asset.id]: asset },
    pages: project.pages.map(item => item === page ? { ...page, elements } : item),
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
  return true
}

export async function generateDirectorArtwork(options: ArtworkOptions): Promise<ComicArtworkBatchResult> {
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
      const progress = formatComicArtworkProgress(task, inventory.pages, inventory.panels)
      options.onProgress?.(
        i18n.t('comics:replies.artworkGenerating', {
          progress,
        }),
        index + 1,
        tasks.length,
      )
      const project = useComicStore.getState().project
      if (!ownsPanel(project, task)) return { generated, failed, total: tasks.length, cancelled: true }
      const previous = panelImage(project, task, override?.imageId)
      if (override?.imageId && !previous) return { generated, failed, total: tasks.length, cancelled: true }
      try {
        const identityReference = panelReference(project, task, override)
        const asset = options.drawPanel
          ? await options.drawPanel(task)
          : await drawArtworkPanel(project, task, options, override, identityReference, { progress, current: index + 1, total: tasks.length })
        if (!asset) throw new Error(i18n.t('comics:actionErrors.providerEmpty'))
        if (identityReference.characterId) asset.characterIds = [identityReference.characterId]
        if (!replacePanelArtwork(task, asset, previous, override)) {
          return { generated, failed, total: tasks.length, cancelled: true }
        }
        generated += 1
        if (!options.drawPanel) await useStore.getState().loadOutputs()
      } catch (error) {
        const latest = useComicStore.getState()
        if (!ownsPanel(latest.project, task)) return { generated, failed, total: tasks.length, cancelled: true }
        failed += 1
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
            progress,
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
