import { useStore } from '../../stores/useStore'
import { DIRECT_GENERATION_MEDIA, revealDirectorWorkspace, visibleWorkspaceSurface } from '../../lib/navigationCategories'
import i18n from '../../i18n'
import type { CommandResult } from '../../lib/commandContract'
import { rememberedCharacterKitLibrary } from '../characters/session'
import type { SeriesAssemblyJob } from '../series/assemblyContract'
import type { SeriesJobStatus } from '../series/types'
import type { MediaFilter } from '../../types'
import type { AgentApply3dRhythmAction, AgentApplySeriesPlanAction, AgentApplyStoryProposalAction, AgentApproveStorySectionAction, AgentApproveStoryVisualsAction, AgentAssembleSeriesEpisodeAction, AgentAttachStudioReferencesAction, AgentCommitSeriesCanonAction, AgentConfigureStudioLorasAction, AgentConfigureStorySongAction, AgentCreateComicAction, AgentCreateSeriesEpisodeAction, AgentCreateStoryAction, AgentCreateWorkspaceAction, AgentCreateWorkspaceCollectionAction, AgentDownloadModelAction, AgentGenerateComicAction, AgentGenerateSeriesPlanAction, AgentGenerateStorySectionAction, AgentGenerateStorySongAction, AgentGenerateStoryVisualsAction, AgentPrepare3dAction, AgentPrepareAudioAction, AgentPrepareImageAction, AgentPrepareVideoAction, AgentQueueSfxPackAction, AgentRemoveBackgroundAction, AgentRenderSeriesShotsAction, AgentReviewSeriesAttemptsAction, AgentStageSeriesComicAction, AgentSelectWorkspaceAction, AgentStartGenerationAction, AgentStageStoryComicAction, AgentStartDirectorProductionAction, AgentStageStoryMusicVideoAction, AgentStageStoryVideoAction, AgentUpdateSeriesEpisodeAction, AgentUpdateStoryAction, AgentUpdateWorkspaceCollectionAction, AgentUpscaleAction } from './agentActions'
import type {
  AgentAttachVideoclipAlternativeSongAction,
  AgentMountVideoclipAlternativeSongAction,
} from './alternativeSongActions'
import {
  executionKey,
  executionReport,
  rememberExecution,
  reuseExecution,
  type AgentExecutionReport,
  type AgentExecutionTarget,
} from './agentContract'
import { openAgentActivityDetails, requestAgentSceneControl, requestAgentSceneRhythm, requestAgentSceneWorkflow, requestAgentStoryVisualGeneration, type AgentSceneControlRequest, type AgentSceneWorkflowRequest } from './agentUiBus'
import type { AgentRhythmGrid } from './agentUiBus'
import { queueMusic } from './audioActions'
import type { AgentTab } from './capabilityRegistry'
import type {
  AgentAddVideoEditorAudioAction,
  AgentAddVideoEditorClipsAction,
  AgentCreateVideoEditorProjectAction,
  AgentExportVideoEditorAction,
  AgentOpenVideoEditorProjectAction,
  AgentOrderVideoEditorClipsAction,
  AgentTrimVideoEditorClipAction,
} from './videoEditorActions'
import type {
  AgentLipsCreatorAction,
  AgentGenerateLipsAction,
  AgentApplyCharacterKitPresetAction,
  AgentAttachCharacterKitReferencesAction,
  AgentBuildCharacterKitAction,
  AgentCreateCharacterKitAction,
  AgentOpenCharacterKitAction,
  AgentOpenCharacterKitRigAction,
  AgentTrackCharacterKitJobAction,
  AgentUpdateCharacterKitAction,
} from './characterKitActions'
import type { GenerationSubmissionContext } from '../studio/generationProvenance'
import { announceWizardNavigation } from '../../lib/navigationCategories'
import { characterReplacementReady, openCharacterReplacement } from '../characterReplacement/openCharacterReplacement'
import { executeProductionWorks } from './productionWorkCapabilities'
import { executeSeriesPreparation } from './seriesPreparationCapabilities'
import { executeSeriesLineVoice, executeSeriesShotEdit } from './seriesShotEditCapabilities'
import { executeApplySeriesShotCard } from './seriesShotCardCapabilities'
import { executeCheckSeriesLocationStage, executeSetSeriesLocationStage } from './seriesStageCapabilities'
import { executeMakeCharacterAnimation, executeMakeCharacterAnimationSet, executeReviewCharacterAnimation } from './characterAnimationCapabilities'
import { executeMakeCharacterFace } from './characterFaceCapabilities'
import { executeSetVoiceBand } from './voiceBandCapabilities'
import type { AgentSetVoiceBandAction } from './voiceBandCapabilities'
import { executeCreateCharacter } from './characterCreateCapabilities'
import { executeSetCharacterModel3d, type AgentSetCharacterModel3dAction } from './characterModel3dCapabilities'
import type { AgentCreateCharacterAction } from './characterCreateCapabilities'
import { executeMediaTool } from './mediaToolCapabilities'
import { executeLipsyncRedo } from './lipsyncRedoCapabilities'
import { executeVideo2DTemplates } from './video2dTemplateCapabilities'
import { shouldMountWorld3DScene, world3dTemplateCommandIntent, world3dTemplateMessage } from './world3dTemplateCapabilities'
import { roomSetMessage } from './roomSetsCapabilities'
import { createToolsAdapter } from './toolsAdapter'
import { createWorkspaceCollectionAdapter } from './workspaceCollectionAdapter'
import { downloadModel as requestModelDownload, fetchModelDownloads } from '../../api/generation'
import { setupSpeechAnalysis } from './speechAnalysisAdapter'
import { executeBlobMake } from './blobBodyAdapter'
import { executeAnimeMake } from './animeCharacterAdapter'
import { executeMakeRealCharacter } from './realCharacterCapability'

export interface AdapterOutcome {
  commandResult?: CommandResult
  message: string
  target: AgentExecutionTarget
  projectTarget?: AgentExecutionTarget
  taskId?: string
  pipelineId?: string
  outputNames?: string[]
  assetIds?: string[]
  sceneId?: string
  layerIds?: string[]
  audioTrackId?: string
  analysisId?: string
  metadata?: Record<string, unknown>
  bpm?: number
  beatCount?: number
  downbeatCount?: number
  rhythmGrid?: AgentRhythmGrid
  report?: AgentExecutionReport
}

export interface StudioAdapter {
  open(tab?: 'studio' | 'images' | 'videos' | 'audio' | '3d'): Promise<AdapterOutcome>
  downloadModel(action: AgentDownloadModelAction): Promise<AdapterOutcome>
  queueMusic(action: AgentPrepareAudioAction): Promise<AdapterOutcome>
  prepareVideo(action: AgentPrepareVideoAction): Promise<AdapterOutcome>
  prepareImage(action: AgentPrepareImageAction): Promise<AdapterOutcome>
  prepareAudio(action: AgentPrepareAudioAction): Promise<AdapterOutcome>
  prepare3d(action: AgentPrepare3dAction): Promise<AdapterOutcome>
  startGeneration(action: AgentStartGenerationAction, context?: GenerationSubmissionContext): Promise<AdapterOutcome>
  attachReferences(action: AgentAttachStudioReferencesAction): Promise<AdapterOutcome>
  configureLoras(action: AgentConfigureStudioLorasAction): Promise<AdapterOutcome>
  queueSfxPack(action: AgentQueueSfxPackAction, context?: GenerationSubmissionContext): Promise<AdapterOutcome>
}

export interface ToolsAdapter {
  removeBackground(action: AgentRemoveBackgroundAction, context?: GenerationSubmissionContext): Promise<AdapterOutcome>
  upscale(action: AgentUpscaleAction, context?: GenerationSubmissionContext): Promise<AdapterOutcome>
}

export interface StoryLabAdapter {
  open(): Promise<AdapterOutcome>
  create(action: AgentCreateStoryAction): Promise<AdapterOutcome>
  update(action: AgentUpdateStoryAction): Promise<AdapterOutcome>
  generateProposal(action: AgentGenerateStorySectionAction, onStep?: (message: string) => void): Promise<AdapterOutcome>
  applyProposal(action: AgentApplyStoryProposalAction): Promise<AdapterOutcome>
  approveSection(action: AgentApproveStorySectionAction): Promise<AdapterOutcome>
  approveVisuals(action: AgentApproveStoryVisualsAction): Promise<AdapterOutcome>
  generateVisuals(action: AgentGenerateStoryVisualsAction): Promise<AdapterOutcome>
  configureSong(action: AgentConfigureStorySongAction): Promise<AdapterOutcome>
  generateSong(action: AgentGenerateStorySongAction): Promise<AdapterOutcome>
  stageComic(action: AgentStageStoryComicAction): Promise<AdapterOutcome>
  stageVideo(action: AgentStageStoryVideoAction): Promise<AdapterOutcome>
  stageMusicVideo(action: AgentStageStoryMusicVideoAction): Promise<AdapterOutcome>
  startDirectorProduction(action: AgentStartDirectorProductionAction, expectedProductionId?: string): Promise<AdapterOutcome>
}
export interface SeriesLabAdapter {
  open(): Promise<AdapterOutcome>
  createEpisode(action: AgentCreateSeriesEpisodeAction): Promise<AdapterOutcome>
  updateEpisode(action: AgentUpdateSeriesEpisodeAction): Promise<AdapterOutcome>
  generatePlan(action: AgentGenerateSeriesPlanAction): Promise<AdapterOutcome>
  applyPlan(action: AgentApplySeriesPlanAction): Promise<AdapterOutcome>
  renderShots(action: AgentRenderSeriesShotsAction): Promise<AdapterOutcome>
  reviewAttempts(action: AgentReviewSeriesAttemptsAction): Promise<AdapterOutcome>
  commitCanon(action: AgentCommitSeriesCanonAction): Promise<AdapterOutcome>
  assembleEpisode(action: AgentAssembleSeriesEpisodeAction): Promise<AdapterOutcome>
  stageComic(action: AgentStageSeriesComicAction): Promise<AdapterOutcome>
}
export interface ComicAdapter {
  open(): Promise<AdapterOutcome>
  create(action: AgentCreateComicAction): Promise<AdapterOutcome>
  generate(action: AgentGenerateComicAction, expectedProjectId?: string, onStep?: (message: string) => void): Promise<AdapterOutcome & { state: 'completed' | 'partial' | 'failed' }>
  generatePanel(pageNumber: number, panelNumber: number, onStep?: (message: string) => void): Promise<AdapterOutcome>
}
export interface VideoEditorAdapter {
  open(): Promise<AdapterOutcome>
  create(action: AgentCreateVideoEditorProjectAction): Promise<AdapterOutcome>
  openProject(action: AgentOpenVideoEditorProjectAction): Promise<AdapterOutcome>
  addClips(action: AgentAddVideoEditorClipsAction): Promise<AdapterOutcome>
  orderClips(action: AgentOrderVideoEditorClipsAction): Promise<AdapterOutcome>
  trimClip(action: AgentTrimVideoEditorClipAction): Promise<AdapterOutcome>
  addAudio(action: AgentAddVideoEditorAudioAction): Promise<AdapterOutcome>
  validateTimeline(): Promise<AdapterOutcome>
  exportProject(action: AgentExportVideoEditorAction): Promise<AdapterOutcome>
  trackExport(): Promise<AdapterOutcome>
}
export interface CharacterKitAdapter {
  open(creator?: boolean): Promise<AdapterOutcome>
  create(action: AgentCreateCharacterKitAction): Promise<AdapterOutcome>
  openKit(action: AgentOpenCharacterKitAction): Promise<AdapterOutcome>
  update(action: AgentUpdateCharacterKitAction): Promise<AdapterOutcome>
  attachReference(action: AgentAttachCharacterKitReferencesAction): Promise<AdapterOutcome>
  build(action: AgentBuildCharacterKitAction): Promise<AdapterOutcome>
  openRig(action: AgentOpenCharacterKitRigAction): Promise<AdapterOutcome>
  applyPreset(action: AgentApplyCharacterKitPresetAction): Promise<AdapterOutcome>
  trackJob(action: AgentTrackCharacterKitJobAction): Promise<AdapterOutcome>
  setVoiceBand(action: AgentSetVoiceBandAction, workspace?: string): Promise<AdapterOutcome>
  setModel3d(action: AgentSetCharacterModel3dAction, workspace?: string): Promise<AdapterOutcome>
  createCharacter(action: AgentCreateCharacterAction, workspace?: string): Promise<AdapterOutcome>
}
export interface QueueAdapter {
  openActivity(): Promise<AdapterOutcome>
  inspect(scope: 'active' | 'all'): Promise<AdapterOutcome>
  cancel(taskId: string, confirm: boolean): Promise<AdapterOutcome>
  resume(taskId: string, confirm: boolean): Promise<AdapterOutcome>
  retry(taskId: string, confirm: boolean): Promise<AdapterOutcome>
}
export interface WorkspaceAdapter {
  select(action: AgentSelectWorkspaceAction): Promise<AdapterOutcome>
  create(action: AgentCreateWorkspaceAction): Promise<AdapterOutcome>
  createCollection(action: AgentCreateWorkspaceCollectionAction, context?: GenerationSubmissionContext): Promise<AdapterOutcome>
  updateCollection(action: AgentUpdateWorkspaceCollectionAction, context?: GenerationSubmissionContext): Promise<AdapterOutcome>
}
export interface VideoclipAdapter {
  attachAlternativeSong(action: AgentAttachVideoclipAlternativeSongAction): Promise<AdapterOutcome>
  mountAlternativeSong(action: AgentMountVideoclipAlternativeSongAction): Promise<AdapterOutcome>
}

export interface Video3DAdapter {
  setupSpeechAnalysis(action: import('./agentActions').AgentSpeechAnalysisEngineAction): Promise<AdapterOutcome>
  open(animate?: boolean): Promise<AdapterOutcome>
  prepareProgrammaticVideo(action: import('./programmaticVideo').AgentPrepareProgrammaticVideoAction): Promise<AdapterOutcome>
  applyRhythm(action: AgentApply3dRhythmAction): Promise<AdapterOutcome>
  run(request: AgentSceneWorkflowRequest): Promise<AdapterOutcome>
  control(request: AgentSceneControlRequest): Promise<AdapterOutcome>
}

export interface WizardApplicationAdapters {
  studio: StudioAdapter
  tools: ToolsAdapter
  storyLab: StoryLabAdapter
  seriesLab: SeriesLabAdapter
  comic: ComicAdapter
  video3d: Video3DAdapter
  videoEditor: VideoEditorAdapter
  characterKit: CharacterKitAdapter
  lipsCreator: { command(action: AgentLipsCreatorAction, workspace?: string): Promise<AdapterOutcome>; generate(action: AgentGenerateLipsAction, workspace?: string, context?: { onStep?: (message: string) => void; generationContext?: GenerationSubmissionContext }): Promise<AdapterOutcome> }
  world3dTemplates: { command(action: import('./world3dTemplateCapabilities').AgentWorld3DTemplatesAction, workspace?: string): Promise<AdapterOutcome> }
  roomSets: { command(action: import('./roomSetsCapabilities').AgentRoomSetsAction, workspace?: string): Promise<AdapterOutcome> }
  video2dTemplates: { command(action: import('./video2dTemplateCapabilities').AgentVideo2DTemplatesAction, workspace?: string): Promise<AdapterOutcome> }
  productionWorks: { command(action: import('./productionWorkCapabilities').AgentProductionWorksAction, workspace?: string): Promise<AdapterOutcome> }
  seriesShots: {
    prepareEpisode(action: Parameters<typeof executeSeriesPreparation>[0], workspace?: string): Promise<AdapterOutcome>
    edit(action: import('./seriesShotEditCapabilities').AgentEditSeriesShotAction, workspace?: string): Promise<AdapterOutcome>
    rerender(action: import('./seriesShotEditCapabilities').AgentRerenderSeriesShotAction, workspace?: string): Promise<AdapterOutcome>
    voice(action: import('./seriesShotEditCapabilities').AgentRecordSeriesLineAction, workspace?: string): Promise<AdapterOutcome>
    applyCard(action: import('./seriesShotCardCapabilities').AgentApplySeriesShotCardAction, workspace?: string): Promise<AdapterOutcome>
    setStage(action: import('./seriesStageCapabilities').AgentSetSeriesLocationStageAction, workspace?: string): Promise<AdapterOutcome>
    checkStage(action: import('./seriesStageCapabilities').AgentCheckSeriesLocationStageAction, workspace?: string): Promise<AdapterOutcome>
  }
  blobBody: { make(action: import('./agentActions').AgentBlobMakeAction, workspace?: string): Promise<AdapterOutcome> }
  animeCharacter: { make(action: import('./agentActions').AgentAnimeMakeAction, workspace?: string): Promise<AdapterOutcome> }
  realCharacter: { make(action: import('./realCharacterCapability').AgentMakeRealCharacterAction, workspace?: string): Promise<AdapterOutcome> }
  characterAnimations: {
    make(action: import('./characterAnimationCapabilities').AgentMakeCharacterAnimationAction, workspace?: string): Promise<AdapterOutcome>
    makeSet(action: import('./characterAnimationCapabilities').AgentMakeCharacterAnimationSetAction, workspace?: string): Promise<AdapterOutcome>
    review(action: import('./characterAnimationCapabilities').AgentReviewCharacterAnimationAction, workspace?: string): Promise<AdapterOutcome>
  }
  characterFaces: { make(action: import('./characterFaceCapabilities').AgentMakeCharacterFaceAction, workspace?: string): Promise<AdapterOutcome> }
  mediaTools: { command(action: import('./mediaToolCapabilities').AgentMediaToolAction, workspace?: string, commandId?: string): Promise<AdapterOutcome> }
  lipsyncRedo: { command(action: import('./lipsyncRedoCapabilities').AgentLipsyncRedoAction, context: import('./capabilityRegistry').CapabilityExecutionContext): Promise<AdapterOutcome> }
  queue: QueueAdapter
  workspace: WorkspaceAdapter
  videoclips: VideoclipAdapter
  openTab(tab: AgentTab): Promise<AdapterOutcome>
}

const TAB_TARGETS: Partial<Record<AgentTab, MediaFilter>> = {
  images: 'images', videos: 'videos', audio: 'audio', '3d': 'model3d',
  story_lab: 'stories', series_lab: 'series', comics: 'comics',
  video_editor: 'videoeditor', video_3d: 'scene3d', animate_3d: 'animate3d',
  character_creator: 'characters', character_kit: 'characters', lips_creator: 'lips', game_assets: 'gameAssets', workspaces: 'workspaces',
}

const TAB_LABELS: Record<AgentTab, string> = {
  studio: 'Studio', director: 'Director', productions: 'Productions', images: 'Images',
  videos: 'Videos', audio: 'Audio', '3d': '3D', story_lab: 'Story Lab',
  series_lab: 'Series Lab', comics: 'Comics', video_editor: 'Video Editor',
  video_3d: '3D Video', animate_3d: 'Animate 3D', character_creator: 'Character Creator',
  character_kit: 'CharacterKit', lips_creator: 'Lips Creator', game_assets: 'Game assets',
  character_replacement: 'Replace character', workspaces: 'Workspaces', settings: 'Settings',
}

function target(tab: AgentTab): AgentExecutionTarget {
  return { kind: 'application_section', id: tab, title: TAB_LABELS[tab] }
}

function settingsTabOpen(state: { settingsOpen: boolean; dashboardOpen: boolean }) {
  return state.settingsOpen && !state.dashboardOpen
}

function productionsTabOpen(state: { settingsOpen: boolean; dashboardOpen: boolean }) {
  return state.dashboardOpen && !state.settingsOpen
}

function workspaceSurfaceOpen(
  state: Parameters<typeof visibleWorkspaceSurface>[0] & { settingsOpen: boolean; dashboardOpen: boolean },
  surface: 'director' | 'generate',
) {
  return visibleWorkspaceSurface(state) === surface && !state.settingsOpen && !state.dashboardOpen
}

function mediaTabOpen(state: { mediaFilter: MediaFilter; settingsOpen: boolean; dashboardOpen: boolean }, tab: AgentTab) {
  const mediaFilter = TAB_TARGETS[tab]
  return Boolean(mediaFilter && state.mediaFilter === mediaFilter && !state.settingsOpen && !state.dashboardOpen)
}

function isTabOpen(tab: AgentTab): boolean {
  const state = useStore.getState()
  if (tab === 'settings') return settingsTabOpen(state)
  if (tab === 'productions') return productionsTabOpen(state)
  if (tab === 'director') return workspaceSurfaceOpen(state, 'director')
  if (tab === 'studio') return workspaceSurfaceOpen(state, 'generate')
  if (tab === 'character_replacement') return characterReplacementReady(state)
  return mediaTabOpen(state, tab)
}

async function navigate(tab: AgentTab): Promise<AdapterOutcome> {
  const state = useStore.getState()
  const alreadyVisible = isTabOpen(tab)
  if (tab === 'settings') {
    state.setDashboardOpen(false)
    state.setSidebarOpen(false)
    state.setSettingsOpen(true)
  } else if (tab === 'productions') {
    state.setSettingsOpen(false)
    state.setSidebarOpen(false)
    state.setDashboardOpen(true)
  } else if (tab === 'director') {
    state.setSettingsOpen(false)
    state.setDashboardOpen(false)
    revealDirectorWorkspace(state)
    window.dispatchEvent(new Event('maestro:director-open'))
  } else if (tab === 'studio') {
    state.setSettingsOpen(false)
    state.setDashboardOpen(false)
    state.setSidebarMode('studio')
    state.setMediaFilter(DIRECT_GENERATION_MEDIA[state.generationMode] || 'videos')
    state.setSidebarOpen(true)
  } else if (tab === 'character_replacement') {
    openCharacterReplacement(state)
  } else {
    const mediaFilter = TAB_TARGETS[tab]
    state.setSettingsOpen(false)
    state.setDashboardOpen(false)
    if (mediaFilter) state.setMediaFilter(mediaFilter)
    state.setSidebarOpen(false)
  }
  if (!isTabOpen(tab)) throw new Error(i18n.t('wizard:actionErrors.navigationNotConfirmed', { tab: TAB_LABELS[tab] }))
  announceWizardNavigation(tab)
  const tabLabel = TAB_LABELS[tab]
  return {
    message: alreadyVisible
      ? i18n.t('wizard:replies.tabAlreadyVisible', { tab: tabLabel })
      : i18n.t('wizard:replies.openedTab', { tab: tabLabel }),
    target: target(tab),
  }
}

const SLICE_TABS: Record<string, AgentTab> = {
  character_kit: 'character_kit',
  character_creator: 'character_creator',
  video_editor: 'video_editor',
}

async function applySliceNavigation(result: CommandResult): Promise<void> {
  const destination = result.navigationTarget?.destination
  const tab = destination ? SLICE_TABS[destination] : undefined
  if (tab) await navigate(tab)
}

function kitNameFromResult(result: CommandResult): string {
  const id = result.entities[0]?.id
  const library = rememberedCharacterKitLibrary()
  return (id && library?.kits[id]?.name) || id || 'Character Kit'
}

function entityTarget(result: CommandResult, title: string, fallbackKind = 'application_section'): AgentExecutionTarget {
  const entity = result.entities[0]
  return {
    kind: entity?.kind || fallbackKind,
    id: entity?.id || title,
    title,
  }
}

async function kitOutcome(result: CommandResult, message: string): Promise<AdapterOutcome> {
  await applySliceNavigation(result)
  return {
    message,
    target: entityTarget(result, kitNameFromResult(result), 'character_kit'),
    taskId: result.taskIds[0],
    pipelineId: result.pipelineIds[0],
  }
}

async function editorOutcome(result: CommandResult, message: string, extra: Partial<AdapterOutcome> = {}): Promise<AdapterOutcome> {
  await applySliceNavigation(result)
  const id = result.entities[0]?.id || 'video_editor'
  return {
    message,
    target: { kind: 'video_editor', id, title: id },
    taskId: result.taskIds[0],
    pipelineId: result.pipelineIds[0],
    outputNames: result.artifacts.map(item => item.id),
    ...extra,
  }
}

export function createDefaultApplicationAdapters(): WizardApplicationAdapters {
  const adapters = {} as WizardApplicationAdapters
  adapters.studio = {
    open: tab => navigate(tab || 'studio'),
    async downloadModel(action) {
      const model = useStore.getState().models.find(item => item.model_type === action.modelType)
      if (!model) throw new Error(i18n.t('wizard:actionErrors.unknownModel', { model: action.modelType }))
      await navigate('settings')
      if (model.is_downloaded === true) {
        return {
          message: i18n.t('wizard:replies.modelAlreadyDownloaded', { name: model.name }),
          target: { kind: 'model', id: model.model_type, title: model.name },
        }
      }
      await requestModelDownload(action.modelType)
      for (let attempt = 0; attempt < 1_800; attempt += 1) {
        const status = (await fetchModelDownloads()).downloads[action.modelType]
        if (status?.status === 'completed') {
          await useStore.getState().loadModels()
          return {
            message: i18n.t('wizard:replies.modelDownloadedReady', { name: model.name }),
            target: { kind: 'model', id: model.model_type, title: model.name },
          }
        }
        if (status?.status === 'failed') {
          throw new Error(status.error || i18n.t('wizard:actionErrors.modelDownloadFailed', { name: model.name }))
        }
        await new Promise(resolve => setTimeout(resolve, 2_000))
      }
      throw new Error(i18n.t('wizard:actionErrors.modelDownloadStillRunning', { name: model.name }))
    },
    async queueMusic(action) {
      const result = await queueMusic(action)
      return { ...result, target: { kind: 'queue_task', id: result.taskId, title: 'Song generation' } }
    },
    async prepareVideo(action) {
      const { prepareVideoForm } = await import('../studio/adapters')
      return presentStudioSliceResult(await prepareVideoForm(action), 'Video')
    },
    async prepareImage(action) {
      const { prepareImageForm } = await import('../studio/adapters')
      return presentStudioSliceResult(await prepareImageForm(action), 'Image')
    },
    async prepareAudio(action) {
      const { prepareAudioForm } = await import('../studio/adapters')
      return presentStudioSliceResult(await prepareAudioForm(action), 'Audio')
    },
    async prepare3d(action) {
      const { prepare3dForm } = await import('../studio/adapters')
      return presentStudioSliceResult(await prepare3dForm(action), '3D')
    },
    async startGeneration(action, context) {
      const { startGeneration } = await import('../studio/adapters')
      const result = await startGeneration(context || {
        actor: 'wizard', capability: action.type,
      })
      const presented = await presentAdmittedStudioResult(result)
      const taskId = result.taskIds[0]
      return {
        ...presented,
        taskId,
        report: executionReport({
          state: 'queued',
          message: presented.message,
          target: presented.target,
          metadata: presented.metadata,
          taskId,
          recoverable: true,
          executionKey: executionKey({
            workspace: result.entities[0]?.workspaceId || useStore.getState().activeWorkspace || 'default',
            type: action.type,
            params: action,
          }),
        }),
      }
    },
    async attachReferences(action) {
      const { attachReferences } = await import('../studio/adapters')
      return presentStudioSliceResult(await attachReferences(action), 'Image / Video')
    },
    async configureLoras(action) {
      const { configureLoras } = await import('../studio/adapters')
      return presentStudioSliceResult(await configureLoras(action), 'Image / Video')
    },
    async queueSfxPack(action, context) {
      const { queueSfx } = await import('../studio/adapters')
      const result = await queueSfx(action, context || { actor: 'wizard', capability: action.type })
      const presented = await presentSfxPackResult(result)
      return { ...presented, commandResult: result, report: executionReport({
        state: result.status === 'queued' ? 'queued' : result.status === 'partial' ? 'partial' : 'failed',
        message: presented.message, target: presented.target, taskId: result.taskIds[0],
        metadata: { ...presented.metadata, error: result.error }, recoverable: true,
      }) }
    },
  }
  adapters.tools = createToolsAdapter(navigate)
  adapters.storyLab = {
    open: () => navigate('story_lab'),
    async create(action) {
      const { create } = await import('../stories/adapters')
      return presentStorySliceResult(await create(action))
    },
    async update(action) {
      const { update } = await import('../stories/adapters')
      return presentStorySliceResult(await update(action))
    },
    async generateProposal(action, onStep) {
      const { generateProposal } = await import('../stories/adapters')
      return presentStorySliceResult(await generateProposal(action, onStep))
    },
    async applyProposal(action) {
      const { applyProposal } = await import('../stories/adapters')
      return presentStorySliceResult(await applyProposal(action))
    },
    async approveSection(action) {
      const { approveSection } = await import('../stories/adapters')
      return presentStorySliceResult(await approveSection(action))
    },
    async approveVisuals(action) {
      const { approveVisuals } = await import('../stories/adapters')
      return presentStorySliceResult(await approveVisuals(action))
    },
    async generateVisuals(action) {
      const { generateVisuals } = await import('../stories/adapters')
      const result = await generateVisuals(action)
      const presented = await presentStorySliceResult(result)
      const request = result.artifacts[0]?.metadata?.visualRequest as {
        projectId?: string
        scope?: 'world' | 'locations' | 'characters' | 'all'
        targetNames?: string[]
      } | undefined
      if (!request?.projectId || !request.scope) return presented
      const visual = await requestAgentStoryVisualGeneration({
        projectId: request.projectId,
        scope: request.scope,
        targetNames: request.targetNames || [],
      })
      return { ...presented, message: visual.message, assetIds: visual.assetIds }
    },
    async configureSong(action) {
      const { configureSong } = await import('../stories/adapters')
      const result = await configureSong(action)
      const presented = await presentStorySliceResult(result)
      const cueId = String(result.artifacts[0]?.metadata?.cueId || presented.target.id)
      const cueTitle = String(result.artifacts[0]?.metadata?.cueTitle || presented.target.title)
      const storyId = String(result.entities[0]?.id || '')
      const storyTitle = String(result.artifacts[0]?.metadata?.title || storyId)
      return {
        ...presented,
        target: { kind: 'story_song', id: cueId, title: cueTitle },
        projectTarget: storyId ? { kind: 'story', id: storyId, title: storyTitle } : undefined,
      }
    },
    async generateSong(action) {
      const { generateSong } = await import('../stories/adapters')
      const result = await generateSong(action)
      const presented = await presentStorySliceResult(result)
      const meta = result.artifacts[0]?.metadata || {}
      const candidateId = String(meta.candidateId || presented.target.id)
      const cueTitle = String(meta.cueTitle || presented.target.title)
      const outputName = typeof meta.outputName === 'string' ? meta.outputName : ''
      return {
        ...presented,
        target: { kind: 'story_song', id: candidateId, title: cueTitle },
        outputNames: outputName ? [outputName] : presented.outputNames,
      }
    },
    async stageComic(action) {
      const { stageComic } = await import('../stories/adapters')
      const result = await stageComic(action)
      const presented = await presentStorySliceResult(result)
      const comicId = String(result.artifacts[0]?.metadata?.comicId || '')
      const comicTitle = String(result.artifacts[0]?.metadata?.comicTitle || '')
      if (!comicId) throw new Error(i18n.t('wizard:actionErrors.comicNotCorrelated'))
      return { ...presented, target: { kind: 'comic', id: comicId, title: comicTitle } }
    },
    async stageVideo(action) {
      const { stageVideo } = await import('../stories/adapters')
      const result = await stageVideo(action)
      const presented = await presentStorySliceResult(result)
      const outcome = await stagedDirectorOutcome(presented.message)
      return { ...outcome, metadata: presented.metadata || outcome.metadata }
    },
    async stageMusicVideo(action) {
      const { stageMusicVideo } = await import('../stories/adapters')
      const result = await stageMusicVideo(action)
      const presented = await presentStorySliceResult(result)
      const outcome = await stagedDirectorOutcome(presented.message)
      return { ...outcome, metadata: presented.metadata || outcome.metadata }
    },
    async startDirectorProduction(action, expectedProductionId) {
      const { bindDirectorProductionTarget } = await import('./agentContract')
      const { useStoryStore } = await import('../stories/store')
      await useStoryStore.getState().loadWorkspace(useStore.getState().activeWorkspace || 'default')
      const handoff = useStore.getState().directorStoryProductionHandoff
      const stories = useStoryStore.getState()
      const project = handoff ? stories.projects[handoff.projectId] || stories.project : stories.project
      const production = project?.productions.find(item => item.id === handoff?.productionId)
      if (!production) throw new Error(i18n.t('wizard:actionErrors.directorDestinationMissing'))
      bindDirectorProductionTarget(expectedProductionId, production.id, production.title)
      const { startProduction } = await import('../stories/adapters')
      const result = await startProduction(action)
      const presented = await presentStorySliceResult(result)
      const productionId = String(result.artifacts[0]?.metadata?.productionId || production.id)
      const productionTitle = String(result.artifacts[0]?.metadata?.productionTitle || production.title)
      return {
        ...presented,
        target: { kind: 'director_production', id: productionId, title: productionTitle },
        taskId: result.taskIds[0],
        pipelineId: result.pipelineIds[0],
        metadata: result.artifacts[0]?.metadata || presented.metadata,
      }
    },
  }
  adapters.seriesLab = {
    open: () => navigate('series_lab'),
    async createEpisode(action) {
      const { createEpisode } = await import('../series/adapters')
      return presentSeriesSliceResult(await createEpisode(action))
    },
    async updateEpisode(action) {
      const { updateEpisode } = await import('../series/adapters')
      return presentSeriesSliceResult(await updateEpisode(action))
    },
    async generatePlan(action) {
      const { generatePlan } = await import('../series/adapters')
      const outcome = await presentSeriesSliceResult(await generatePlan(action))
      if (!outcome.taskId) throw new Error(i18n.t('wizard:actionErrors.seriesPlanJobMissing'))
      return outcome
    },
    async applyPlan(action) {
      const { applyPlan } = await import('../series/adapters')
      return presentSeriesSliceResult(await applyPlan(action))
    },
    async renderShots(action) {
      const { renderShots } = await import('../series/adapters')
      const outcome = await presentSeriesSliceResult(await renderShots(action))
      if (!outcome.taskId) throw new Error(i18n.t('wizard:actionErrors.seriesRenderJobMissing'))
      return outcome
    },
    async reviewAttempts(action) {
      const { reviewAttempts } = await import('../series/adapters')
      return presentSeriesSliceResult(await reviewAttempts(action))
    },
    async commitCanon(action) {
      const { commitCanon } = await import('../series/adapters')
      return presentSeriesSliceResult(await commitCanon(action))
    },
    async assembleEpisode(action) {
      const { assembleEpisode } = await import('../series/adapters')
      const outcome = await presentSeriesSliceResult(await assembleEpisode(action))
      if (!outcome.taskId) throw new Error(i18n.t('wizard:actionErrors.seriesAssembleJobMissing'))
      return outcome
    },
    async stageComic(action) {
      const { resolveSeriesComicCommand, stageSeriesComic } = await import('../series/adapters')
      return presentSeriesComicResult(await stageSeriesComic(resolveSeriesComicCommand(action)))
    },
  }
  adapters.comic = {
    open: () => navigate('comics'),
    async create(action) {
      const { create } = await import('../comics/adapters')
      return presentComicSliceResult(await create(action))
    },
    async generate(action, expectedProjectId, onStep) {
      const { bindGenerateComicTarget } = await import('./agentContract')
      const { useComicStore } = await import('../comics/store')
      const current = useComicStore.getState().project
      bindGenerateComicTarget(expectedProjectId, current.id, current.title)
      const { generate } = await import('../comics/adapters')
      return presentComicSliceResult(await generate(action, onStep))
    },
    async generatePanel(pageNumber, panelNumber, onStep) {
      const { generatePanel } = await import('../comics/adapters')
      return presentComicSliceResult(await generatePanel(pageNumber, panelNumber, onStep))
    },
  }
  adapters.videoEditor = {
    open: () => navigate('video_editor'),
    async create(action) {
      const { createProject } = await import('../video-editor/adapters')
      const result = await createProject({ projectName: action.projectName })
      const name = result.entities[0]?.id || action.projectName.trim() || 'my_video'
      return editorOutcome(result, i18n.t('wizard:replies.createdVideoEditorProject', { name }))
    },
    async openProject(action) {
      const { openProject } = await import('../video-editor/adapters')
      const result = await openProject({ projectName: action.projectName })
      const { loadEditorDraft } = await import('../video-editor/editorDraft')
      const draft = loadEditorDraft(useStore.getState().activeWorkspace || 'default')
      return editorOutcome(result, i18n.t('wizard:replies.openedVideoEditorProject', { name: draft.projectName, clips: draft.clips.length }))
    },
    async addClips(action) {
      const { addClips } = await import('../video-editor/adapters')
      const result = await addClips({ outputNames: action.outputNames })
      const name = result.entities[0]?.id || 'Video Editor'
      return editorOutcome(result, i18n.t('wizard:replies.addedExactClips', { clips: action.outputNames.length, name }))
    },
    async orderClips(action) {
      const { orderClips } = await import('../video-editor/adapters')
      const result = await orderClips({ clipNames: action.clipNames })
      return editorOutcome(result, i18n.t('wizard:replies.reorderedClips', { clips: action.clipNames.length }))
    },
    async trimClip(action) {
      const { trimClip } = await import('../video-editor/adapters')
      const result = await trimClip({
        clipName: action.clipName,
        trimStart: action.trimStart,
        trimEnd: action.trimEnd,
      })
      return editorOutcome(result, i18n.t('wizard:replies.trimmedClip', { name: action.clipName, start: action.trimStart, end: action.trimEnd }))
    },
    async addAudio(action) {
      const { addAudio } = await import('../video-editor/adapters')
      const result = await addAudio({ clipName: action.clipName, outputName: action.outputName })
      const name = result.entities[0]?.id || 'Video Editor'
      return editorOutcome(result, i18n.t('wizard:replies.configuredSoundtrack', { output: action.outputName, name }))
    },
    async validateTimeline() {
      const { validateTimeline } = await import('../video-editor/adapters')
      const result = await validateTimeline()
      const { loadEditorDraft } = await import('../video-editor/editorDraft')
      const { sequenceTotalDuration } = await import('../video-editor/editorTimeline')
      const draft = loadEditorDraft(useStore.getState().activeWorkspace || 'default')
      const duration = sequenceTotalDuration(draft.clips)
      return editorOutcome(result, i18n.t('wizard:replies.timelineValid', { clips: draft.clips.length, duration: duration.toFixed(1) }))
    },
    async exportProject(action) {
      if (!action.confirm) throw new Error(i18n.t('wizard:actionErrors.exportConfirm'))
      const { loadEditorDraft } = await import('../video-editor/editorDraft')
      const { sequenceTotalDuration } = await import('../video-editor/editorTimeline')
      const workspace = useStore.getState().activeWorkspace || 'default'
      const draft = loadEditorDraft(workspace)
      const key = executionKey({
        workspace,
        type: 'export_video_editor',
        targetId: draft.projectName,
        params: {
          clips: draft.clips.map(clip => clip.name),
          duration: sequenceTotalDuration(draft.clips),
          soundtrack: draft.soundtrack ? {
            name: draft.soundtrack.name,
            source: draft.soundtrack.source,
            trimStart: draft.soundtrack.trimStart,
            trimEnd: draft.soundtrack.trimEnd,
            volume: draft.soundtrack.volume,
            loop: draft.soundtrack.loop,
          } : null,
        },
      })
      const reused = reuseExecution(key)
      if (reused) {
        return {
          message: i18n.t('wizard:replies.reusePreviousExecution', { state: reused.state, detail: reused.message }),
          target: reused.target || { kind: 'video_editor', id: draft.projectName, title: draft.projectName },
          taskId: reused.taskId,
          outputNames: reused.outputNames,
          report: reused,
        }
      }
      const { exportProject } = await import('../video-editor/adapters')
      const result = await exportProject({ confirm: true })
      const jobId = result.taskIds[0]
      const message = i18n.t('wizard:replies.exportQueued', { name: draft.projectName, jobId })
      const report = executionReport({
        state: 'queued',
        message,
        recoverable: true,
        target: { kind: 'video_editor', id: draft.projectName, title: draft.projectName },
        taskId: jobId,
        executionKey: key,
      })
      rememberExecution(report)
      return editorOutcome(result, message, { report })
    },
    async trackExport() {
      const { trackExport } = await import('../video-editor/adapters')
      const result = await trackExport()
      const jobId = result.taskIds[0]
      const artifact = result.artifacts[0]
      const jobMessage = typeof artifact?.metadata?.message === 'string' ? artifact.metadata.message : ''
      const jobStatus = typeof artifact?.metadata?.status === 'string' ? artifact.metadata.status : result.status
      const state = jobStatus === 'completed' || result.status === 'completed' ? 'completed'
        : jobStatus === 'failed' || jobStatus === 'cancelled' || result.status === 'failed' ? 'failed'
          : jobStatus === 'queued' || jobStatus === 'waiting_resource' ? 'queued'
            : 'running'
      const message = i18n.t('wizard:replies.exportStatus', { jobId, status: jobStatus, detail: jobMessage }).trim()
      const outputNames = result.artifacts.filter(item => item.kind === 'video').map(item => item.id)
      const report = executionReport({
        state,
        message,
        recoverable: state === 'failed',
        target: { kind: 'video_editor', id: result.entities[0]?.id || 'video_editor', title: result.entities[0]?.id || 'video_editor' },
        taskId: jobId,
        outputNames,
      })
      return editorOutcome(result, message, { report, outputNames })
    },
  }
  adapters.roomSets = {
    async command(action, workspace) {
      const active = workspace || 'default'
      const input = { ...action.input }
      const intent = typeof input.intent_id === 'string' ? input.intent_id : undefined
      delete input.intent_id
      const response = await fetch('/api/v1/scene3d/rooms/commands', {
        method: 'POST', headers: { 'content-type': 'application/json', 'X-Hocus-UI-Surface': 'wizard' },
        body: JSON.stringify({ operation: action.operation, version: 1, input: { workspace: active, ...input }, ...(intent ? { intent_id: intent } : {}) }),
      })
      const body = await response.json() as { result?: { name?: string; file?: string; status?: string; paint?: { status?: string }; warnings?: unknown[] }; detail?: { message?: string } | string }
      if (!response.ok) {
        const detail = body.detail
        const message = typeof detail === 'string' ? detail : detail?.message
        throw new Error(message || 'Room command failed')
      }
      const name = body.result?.name || 'room'
      return { message: roomSetMessage(body, action.operation), metadata: body as Record<string, unknown>, target: { kind: 'video_3d_scene', id: name, title: name } }
    },
  }
  adapters.world3dTemplates = {
    async command(action, workspace) {
      const active = workspace || useStore.getState().activeWorkspace
      const input = { ...action.input }
      const intent = world3dTemplateCommandIntent(action.operation, input)
      delete input.intent_id
      const response = await fetch('/api/v1/world3d/templates/commands', {
        method: 'POST', headers: { 'content-type': 'application/json', 'X-Hocus-UI-Surface': 'wizard' },
        body: JSON.stringify({ operation: action.operation, version: 1, input: { workspace: active, ...input }, ...(intent ? { intent_id: intent } : {}) }),
      })
      const body = await response.json() as { status?: string; result?: Record<string, unknown>; detail?: { message?: string } }
      if (!response.ok) throw new Error(body.detail?.message || 'Video 3D template command failed')
      const scene = body.result?.scene as { document?: unknown; sceneId?: string; templateId?: string } | undefined
      const scenes = Array.isArray(body.result?.scenes) ? body.result.scenes as Array<{ sceneId?: string; templateId?: string }> : []
      if (scene?.document && shouldMountWorld3DScene(action.operation)) {
        const { requestWorld3DDocument } = await import('../scene3d/world3dAgent')
        await navigate('video_3d')
        await requestWorld3DDocument({ document: scene.document, sceneId: scene.sceneId || 'world3d' })
      }
      const message = world3dTemplateMessage(body)
      const opened = scene?.sceneId || scenes[0]?.sceneId
      return { message, metadata: body as Record<string, unknown>, sceneId: opened, target: { kind: 'video_3d_scene', id: opened || 'world3d', title: scene?.templateId || scenes[0]?.templateId || action.operation } }
    },
  }
  adapters.video2dTemplates = {
    async command(action, workspace) { return executeVideo2DTemplates(action, workspace) },
  }
  adapters.productionWorks = {
    async command(action, workspace) {
      return executeProductionWorks(action, workspace)
    },
  }
  adapters.seriesShots = {
    prepareEpisode: executeSeriesPreparation,
    async edit(action, workspace) { return executeSeriesShotEdit(action, workspace) },
    async rerender(action, workspace) { return executeSeriesShotEdit(action, workspace) },
    async voice(action, workspace) { return executeSeriesLineVoice(action, workspace) },
    async applyCard(action, workspace) { return executeApplySeriesShotCard(action, workspace) },
    async setStage(action, workspace) { return executeSetSeriesLocationStage(action, workspace) },
    async checkStage(action, workspace) { return executeCheckSeriesLocationStage(action, workspace) },
  }
  adapters.blobBody = {
    async make(action, workspace) { return executeBlobMake(action, workspace) },
  }
  adapters.animeCharacter = {
    async make(action, workspace) { return executeAnimeMake(action, workspace) },
  }
  adapters.realCharacter = {
    async make(action, workspace) { return executeMakeRealCharacter(action, workspace) },
  }
  adapters.characterAnimations = {
    async make(action, workspace) { return executeMakeCharacterAnimation(action, workspace) },
    async makeSet(action, workspace) { return executeMakeCharacterAnimationSet(action, workspace) },
    async review(action, workspace) { return executeReviewCharacterAnimation(action, workspace) },
  }
  adapters.characterFaces = {
    async make(action, workspace) { return executeMakeCharacterFace(action, workspace) },
  }
  adapters.mediaTools = {
    async command(action, workspace, commandId) { return executeMediaTool(action, workspace, commandId) },
  }
  adapters.lipsyncRedo = {
    async command(action, context) {
      const outcome = await executeLipsyncRedo(action, context)
      return {
        ...outcome,
        target: outcome.target ?? { kind: 'output', id: action.engine, title: 'shot.lipsync.redo' },
      }
    },
  }
  adapters.lipsCreator = {
    async command(action, workspace) {
      const { manageLipsCollection } = await import('../characters/lipsActions')
      const result = await manageLipsCollection(action, workspace || useStore.getState().activeWorkspace)
      await navigate('lips_creator')
      return result
    },
    async generate(action, workspace, context) {
      const { generateLipsCollection } = await import('../characters/lipsActions')
      const result = await generateLipsCollection(action, workspace || useStore.getState().activeWorkspace, context)
      await navigate('lips_creator')
      return result
    },
  }
  adapters.characterKit = {
    open: creator => navigate(creator ? 'character_creator' : 'character_kit'),
    async create(action) {
      const { createKit } = await import('../characters/adapters')
      const result = await createKit({ name: action.name, style: action.style })
      const name = kitNameFromResult(result)
      const message = result.navigationTarget?.section === 'existing'
        ? i18n.t('wizard:replies.openedExistingKit', { name })
        : i18n.t('wizard:replies.createdKitNoPoses', { name })
      return kitOutcome(result, message)
    },
    async openKit(action) {
      const { openKit } = await import('../characters/adapters')
      const result = await openKit({ kitName: action.kitName })
      return kitOutcome(result, i18n.t('wizard:replies.openedKit', { name: kitNameFromResult(result) }))
    },
    async update(action) {
      const { updateKit } = await import('../characters/adapters')
      const result = await updateKit({
        kitName: action.kitName,
        name: action.name,
        lookNotes: action.lookNotes,
        style: action.style,
      })
      return kitOutcome(result, i18n.t('wizard:replies.updatedKitIdentity', { name: kitNameFromResult(result) }))
    },
    async attachReference(action) {
      const { attachReference } = await import('../characters/adapters')
      const result = await attachReference({ kitName: action.kitName, outputNames: action.outputNames })
      return kitOutcome(
        result,
        i18n.t('wizard:replies.attachedIdentityReference', { file: action.outputNames[0], name: kitNameFromResult(result) }),
      )
    },
    async build(action) {
      const { buildKit } = await import('../characters/adapters')
      const result = await buildKit({ kitName: action.kitName })
      return kitOutcome(result, i18n.t('wizard:replies.builtKitBasePose', { name: kitNameFromResult(result) }))
    },
    async openRig(action) {
      const { openRig } = await import('../characters/adapters')
      const result = await openRig({ kitName: action.kitName })
      return kitOutcome(result, i18n.t('wizard:replies.openedFaceRigOf', { name: kitNameFromResult(result) }))
    },
    async applyPreset(action) {
      const { applyPreset } = await import('../characters/adapters')
      const result = await applyPreset({ kitName: action.kitName, presetId: action.presetId })
      return kitOutcome(result, i18n.t('wizard:replies.appliedPresetToRig', { preset: action.presetId, name: kitNameFromResult(result) }))
    },
    async setVoiceBand(action, workspace) { return executeSetVoiceBand(action, workspace) },
    async createCharacter(action, workspace) { return executeCreateCharacter(action, workspace) },
    async setModel3d(action, workspace) { return executeSetCharacterModel3d(action, workspace) },
    async trackJob(action) {
      const { trackJob } = await import('../characters/adapters')
      const result = await trackJob({ kitName: action.kitName })
      const { inspectCanonicalQueue } = await import('./queueActions')
      const inspected: unknown = await inspectCanonicalQueue('active')
      const queue = typeof inspected === 'string'
        ? inspected
        : (inspected && typeof inspected === 'object' && 'artifacts' in inspected
          ? String((inspected as CommandResult).artifacts[0]?.metadata?.summary || '')
          : '')
      openAgentActivityDetails()
      const name = kitNameFromResult(result)
      const message = i18n.t('wizard:replies.followingKitWork', { name, queue })
      const target = entityTarget(result, name, 'character_kit')
      return {
        message,
        target,
        report: executionReport({
          state: 'running',
          message,
          target,
          recoverable: false,
        }),
      }
    },
  }
  adapters.queue = {
    async openActivity() {
      openAgentActivityDetails()
      return {
        message: i18n.t('wizard:replies.openedActivity'),
        target: { kind: 'activity', id: 'activity', title: 'Activity' },
      }
    },
    async inspect(scope) {
      const { inspect } = await import('../studio/adapters')
      return presentQueueSliceResult(await inspect({ scope }))
    },
    async cancel(taskId, confirm) {
      if (!confirm) throw new Error(i18n.t('wizard:actionErrors.cancelConfirm'))
      const { cancel } = await import('../studio/adapters')
      return presentQueueSliceResult(await cancel({ taskId, confirm: true }))
    },
    async resume(taskId, confirm) {
      if (!confirm) throw new Error(i18n.t('wizard:actionErrors.resumeConfirm'))
      const { resume } = await import('../studio/adapters')
      return presentQueueSliceResult(await resume({ taskId, confirm: true }))
    },
    async retry(taskId, confirm) {
      if (!confirm) throw new Error(i18n.t('wizard:actionErrors.retryConfirm'))
      const { retry } = await import('../studio/adapters')
      return presentQueueSliceResult(await retry({ taskId, confirm: true }))
    },
  }
  adapters.workspace = {
    async select(action) {
      const { selectWorkspace } = await import('../workspaces/adapters')
      return presentWorkspaceSliceResult(await selectWorkspace({ workspaceName: action.workspaceName }))
    },
    async create(action) {
      const { createWorkspace } = await import('../workspaces/adapters')
      return presentWorkspaceSliceResult(await createWorkspace({ workspaceName: action.workspaceName }))
    },
    ...createWorkspaceCollectionAdapter(navigate),
  }
  adapters.videoclips = {
    async attachAlternativeSong(action) {
      const { attach } = await import('../videoclips/adapters')
      return presentVideoclipSliceResult(await attach(action), 'prepared')
    },
    async mountAlternativeSong(action) {
      const key = executionKey({
        workspace: useStore.getState().activeWorkspace || 'default',
        type: action.type,
        targetId: action.videoclipName,
        params: { audio: action.audioOutputName, songId: action.songId || '' },
      })
      const reused = reuseExecution(key)
      if (reused) {
        return {
          message: i18n.t('wizard:replies.reusePreviousExecution', { state: reused.state, detail: reused.message }),
          target: reused.target || { kind: 'video', id: action.videoclipName, title: action.videoclipName },
          report: reused,
          taskId: reused.taskId,
          outputNames: reused.outputNames,
        }
      }
      const { mount } = await import('../videoclips/adapters')
      const presented = await presentVideoclipSliceResult(await mount(action), 'running')
      if (presented.report) rememberExecution({ ...presented.report, executionKey: key })
      return presented
    },
  }
  adapters.video3d = {
    setupSpeechAnalysis,
    open: animate => navigate(animate ? 'animate_3d' : 'video_3d'),
    async prepareProgrammaticVideo(action) {
      const workspace = useStore.getState().activeWorkspace || 'default'
      const { requestProgrammaticVideoPreparation } = await import('./programmaticVideoHandoff')
      const navigation = await navigate('video_3d')
      const prepared = await requestProgrammaticVideoPreparation({ ...action, workspace })
      if ((useStore.getState().activeWorkspace || 'default') !== workspace) throw new Error(i18n.t('wizard:actionErrors.video3dWorkspaceChanged'))
      return { ...navigation, message: prepared.message, metadata: { generationPolicy: prepared.policy, stage: 'prepared', generated: false } }
    },
    async applyRhythm(action) {
      const navigation = await navigate('video_3d')
      const message = await requestAgentSceneRhythm(action)
      return { ...navigation, message }
    },
    async run(request) {
      const navigation = await navigate('video_3d')
      const outcome = await requestAgentSceneWorkflow(request)
      return { ...navigation, ...outcome, outputNames: outcome.outputNames }
    },
    async control(request) {
      const navigation = await navigate('video_3d')
      return { ...navigation, message: await requestAgentSceneControl(request) }
    },
  }
  adapters.openTab = tab => {
    if (tab === 'studio' || tab === 'images' || tab === 'videos' || tab === 'audio' || tab === '3d') {
      return adapters.studio.open(tab)
    }
    if (tab === 'story_lab') return adapters.storyLab.open()
    if (tab === 'series_lab') return adapters.seriesLab.open()
    if (tab === 'comics') return adapters.comic.open()
    if (tab === 'video_editor') return adapters.videoEditor.open()
    if (tab === 'video_3d') return adapters.video3d.open()
    if (tab === 'animate_3d') return adapters.video3d.open(true)
    if (tab === 'character_creator') return adapters.characterKit.open(true)
    if (tab === 'character_kit') return adapters.characterKit.open(false)
    return navigate(tab)
  }
  return adapters
}

async function stagedDirectorOutcome(message: string): Promise<AdapterOutcome> {
  const handoff = useStore.getState().directorStoryProductionHandoff
  if (!handoff?.productionId) throw new Error(i18n.t('wizard:actionErrors.storyProductionDestinationMissing'))
  const { useStoryStore } = await import('../stories/store')
  const project = useStoryStore.getState().projects[handoff.projectId] || useStoryStore.getState().project
  const production = project?.productions.find(item => item.id === handoff.productionId)
  if (!production) throw new Error(i18n.t('wizard:actionErrors.productionNotCanonical'))
  const provenance = production.provenance || {}
  return {
    message,
    target: { kind: 'director_production', id: production.id, title: production.title },
    taskId: provenance.taskId,
    pipelineId: provenance.pipelineId,
    metadata: {
      projectId: handoff.projectId,
      productionId: production.id,
      ...provenance,
    },
  }
}

async function storyOutcome(message: string): Promise<AdapterOutcome> {
  const { useStoryStore } = await import('../stories/store')
  const project = useStoryStore.getState().project
  if (!project?.id) throw new Error(i18n.t('wizard:actionErrors.storyNotCanonical'))
  return { message, target: { kind: 'story', id: project.id, title: project.title } }
}

async function presentStorySliceResult(result: CommandResult): Promise<AdapterOutcome> {
  const destination = result.navigationTarget?.destination
  if (destination === 'director') await navigate('director')
  else if (destination === 'comics') await navigate('director')
  else await navigate('story_lab')
  const {
    notifyAgentStoryDraft,
    openAgentStorySection,
  } = await import('./agentUiBus')
  const section = result.navigationTarget?.section
  if (section) {
    const { resolveStoryLabNavigation } = await import('../stories/labNavigation')
    const { useStoryStore } = await import('../stories/store')
    const resolved = resolveStoryLabNavigation(section, useStoryStore.getState().project.projectType)
    if (resolved.ok) openAgentStorySection(resolved.tab)
  }
  const meta = result.artifacts[0]?.metadata || {}
  if (meta.notifyDraft === true && result.entities[0]?.id) notifyAgentStoryDraft(result.entities[0].id)
  const summary = typeof meta.summary === 'string' ? meta.summary : i18n.t('wizard:replies.storyLabReady')
  if (destination === 'director' || destination === 'comics') {
    const title = typeof meta.title === 'string' ? meta.title : (result.entities[0]?.id || 'story')
    return {
      message: summary,
      target: { kind: result.entities[0]?.kind || 'story', id: result.entities[0]?.id || title, title },
      taskId: result.taskIds[0],
      pipelineId: result.pipelineIds[0],
      metadata: meta,
    }
  }
  return {
    ...await storyOutcome(summary),
    taskId: result.taskIds[0],
    pipelineId: result.pipelineIds[0],
    metadata: meta,
  }
}

async function seriesEpisodeOutcome(message: string): Promise<AdapterOutcome> {
  const { useSeriesStore } = await import('../series/store')
  const state = useSeriesStore.getState()
  const series = state.library.seriesById[state.activeSeriesId]
  const episode = series?.episodesById[state.activeEpisodeId]
  if (!series?.id || !episode?.id) throw new Error(i18n.t('wizard:actionErrors.seriesEpisodeNotCanonical'))
  return { message, target: { kind: 'series_episode', id: episode.id, title: `${series.title} · ${episode.title}` } }
}

async function presentSeriesComicResult(result: CommandResult): Promise<AdapterOutcome> {
  await navigate('comics')
  const { useComicStore } = await import('../comics/store')
  const comic = useComicStore.getState().project
  const meta = result.artifacts[0]?.metadata || {}
  const summary = typeof meta.summary === 'string' ? meta.summary : i18n.t('wizard:replies.seriesComicPrepared')
  if (!comic?.id) throw new Error(i18n.t('wizard:actionErrors.seriesComicNotCorrelated'))
  return {
    message: summary,
    target: { kind: 'comic', id: comic.id, title: comic.title },
    metadata: meta,
  }
}

async function presentSeriesSliceResult(result: CommandResult): Promise<AdapterOutcome> {
  await navigate('series_lab')
  const {
    clearAgentSeriesPlanJob,
    notifyAgentSeriesAssemblyJob,
    notifyAgentSeriesPlanJob,
    notifyAgentSeriesRenderJob,
    openAgentSeriesReviewView,
    openAgentSeriesSection,
  } = await import('./agentUiBus')
  const section = result.navigationTarget?.section
  if (section === 'setup' || section === 'canon' || section === 'episode' || section === 'shots' || section === 'review') {
    openAgentSeriesSection(section)
  }
  if (result.navigationTarget?.anchor === 'finish') openAgentSeriesReviewView('finish')
  const meta = result.artifacts[0]?.metadata || {}
  const channel = typeof meta.channel === 'string' ? meta.channel : ''
  const job = meta.job && typeof meta.job === 'object' ? meta.job as Record<string, unknown> : null
  if (channel === 'series_plan' && job) notifyAgentSeriesPlanJob(job as unknown as SeriesJobStatus)
  if (channel === 'series_render' && job) notifyAgentSeriesRenderJob(job as unknown as SeriesJobStatus)
  if (channel === 'series_assembly' && job) notifyAgentSeriesAssemblyJob(job as unknown as SeriesAssemblyJob)
  if (channel === 'series_plan_clear') clearAgentSeriesPlanJob(result.entities[0]?.id || '')
  const summary = typeof meta.summary === 'string' ? meta.summary : i18n.t('wizard:replies.seriesLabReady')
  const outcome = await seriesEpisodeOutcome(summary)
  if (channel === 'series_plan' || channel === 'series_render' || channel === 'series_assembly') {
    const jobEpisodeId = typeof job?.episodeId === 'string' ? job.episodeId : ''
    if (jobEpisodeId && jobEpisodeId !== outcome.target.id) {
      throw new Error(i18n.t('wizard:actionErrors.seriesJobWrongEpisode'))
    }
  }
  return { ...outcome, taskId: result.taskIds[0] }
}

async function presentQueueSliceResult(result: CommandResult): Promise<AdapterOutcome> {
  openAgentActivityDetails()
  const summary = typeof result.artifacts[0]?.metadata?.summary === 'string'
    ? result.artifacts[0].metadata.summary
    : i18n.t('wizard:replies.openedActivity')
  return {
    message: summary,
    target: { kind: 'activity', id: result.entities[0]?.id || 'activity', title: 'Activity' },
    taskId: result.taskIds[0],
  }
}

async function presentAdmittedStudioResult(result: CommandResult): Promise<AdapterOutcome> {
  const receipt = result.artifacts[0]?.metadata?.receipt
  if (result.status !== 'queued' || !receipt) return presentStudioSliceResult(result, 'Studio generation')
  const metadata = { commandId: result.commandId, receipt }
  try {
    return { ...await presentStudioSliceResult(result, 'Studio generation'), metadata }
  } catch {
    const message = i18n.t('studio:commands.admittedNotVisible', { id: result.taskIds[0] })
    return {
      message, taskId: result.taskIds[0],
      target: { kind: 'generation_task', id: result.taskIds[0], title: 'Studio generation' },
      metadata: { ...metadata, presentationWarning: message },
    }
  }
}

async function presentSfxPackResult(result: CommandResult): Promise<AdapterOutcome> {
  const metadata: Record<string, unknown> = { ...result.artifacts[0]?.metadata, taskIds: result.taskIds }
  try {
    return { ...await presentStudioSliceResult(result, 'Audio → SFX'), metadata }
  } catch {
    const warning = i18n.t('studio:sfxCommands.packPresentationFailed')
    return {
      message: `${String(metadata.summary || '')} ${warning}`,
      target: { kind: 'sfx_pack', id: result.entities[0]?.id || result.commandId, title: 'Audio → SFX' },
      taskId: result.taskIds[0], metadata: { ...metadata, presentationWarning: warning },
    }
  }
}

async function presentStudioSliceResult(result: CommandResult, fallbackTitle: string): Promise<AdapterOutcome> {
  await navigate('studio')
  const summary = typeof result.artifacts[0]?.metadata?.summary === 'string'
    ? result.artifacts[0].metadata.summary
    : i18n.t('wizard:replies.studioReady')
  const title = String(result.artifacts[0]?.metadata?.title || fallbackTitle)
  const mode = String(result.artifacts[0]?.metadata?.mode || 'studio')
  return {
    message: summary,
    target: {
      kind: mode === 'generation' ? 'generation_task' : 'studio_form',
      id: result.entities[0]?.id || mode,
      title,
    },
    taskId: result.taskIds[0],
  }
}

async function presentVideoclipSliceResult(
  result: CommandResult,
  fallbackState: 'prepared' | 'running' | 'completed',
): Promise<AdapterOutcome> {
  const summary = typeof result.artifacts[0]?.metadata?.summary === 'string'
    ? result.artifacts[0].metadata.summary
    : i18n.t('wizard:replies.videoclipReady')
  const title = String(result.artifacts[0]?.metadata?.title || result.entities[0]?.id || 'videoclip')
  const outputName = typeof result.artifacts[0]?.metadata?.outputName === 'string'
    ? result.artifacts[0].metadata.outputName
    : undefined
  const state = String(result.artifacts[0]?.metadata?.state || fallbackState)
  const target = { kind: 'video' as const, id: result.entities[0]?.id || title, title }
  return {
    message: summary,
    target,
    taskId: result.taskIds[0],
    outputNames: outputName ? [outputName] : undefined,
    report: executionReport({
      state: state === 'running' ? 'running' : state === 'failed' ? 'failed' : state === 'prepared' ? 'prepared' : 'completed',
      message: summary,
      target,
      taskId: result.taskIds[0],
      outputNames: outputName ? [outputName] : undefined,
    }),
  }
}

async function presentWorkspaceSliceResult(result: CommandResult): Promise<AdapterOutcome> {
  const summary = typeof result.artifacts[0]?.metadata?.summary === 'string'
    ? result.artifacts[0].metadata.summary
    : i18n.t('wizard:replies.workspaceReady')
  const name = String(result.artifacts[0]?.metadata?.title || result.entities[0]?.id || 'workspace')
  return {
    message: summary,
    target: { kind: 'workspace', id: result.entities[0]?.id || name, title: name },
  }
}

async function presentComicSliceResult(result: CommandResult): Promise<AdapterOutcome & { state: 'completed' | 'partial' | 'failed' }> {
  await navigate('comics')
  const meta = result.artifacts[0]?.metadata || {}
  const summary = typeof meta.summary === 'string' ? meta.summary : i18n.t('wizard:replies.comicsReady')
  const title = typeof meta.title === 'string' ? meta.title : (result.entities[0]?.id || 'comic')
  const state = result.status === 'partial' ? 'partial' : result.status === 'failed' ? 'failed' : 'completed'
  return {
    message: summary,
    target: { kind: 'comic', id: result.entities[0]?.id || title, title },
    state,
  }
}

export const defaultApplicationAdapters = createDefaultApplicationAdapters()
