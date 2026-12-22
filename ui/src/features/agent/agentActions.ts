import { rejectedWizardAction, type WizardActionRejection } from './wizardTurnReport'
import { withLicenceNotice } from '../../lib/licenceNotice'
import { getModelsForFamily, getFamiliesForMode, useStore } from '../../stores/useStore'
import { comicArtworkInventory } from '../comics/generateArtwork'
import { buildWizardContextSnapshot, buildWizardLabSnapshots, comicLabSnapshot, type BuildWizardContextOptions, type WizardContextSnapshot } from './wizardContext'
import type { AspectRatio, ResolutionPreset } from '../../types'
import type { AgentExecutionReport, AgentExecutionTarget } from './agentContract'
import type { AgentRemoveBackgroundAction, AgentUpscaleAction } from './toolCapabilities'
import type { CommandEnvelope, CommandResult } from './commandContract'
import {
  bindDirectorProductionTarget,
  bindGenerateComicTarget,
  executionKey,
  executionReport,
  inferExecutionState,
  isExpensiveAction,
  orderCompoundActions,
  requiredPredecessor,
  rememberExecution,
  reuseExecution,
} from './agentContract'
import {
  bindGeneratedSongCandidate,
  bindStoryWorkflowAction,
  type ConfiguredStorySongIdentity,
} from './storyWorkflowIdentity'
import type { AgentProductionWorksAction } from './productionWorkCapabilities'
import type { AgentPrepareSeriesEpisode, AgentStageSeriesEpisode } from './seriesPreparationCapabilities'
import type { AgentEditSeriesShotAction, AgentRecordSeriesLineAction, AgentRerenderSeriesShotAction } from './seriesShotEditCapabilities'
import type { AgentApplySeriesShotCardAction } from './seriesShotCardCapabilities'
import type { AgentCheckSeriesLocationStageAction, AgentSetSeriesLocationStageAction } from './seriesStageCapabilities'
import type { AgentMediaToolAction } from './mediaToolCapabilities'
import type { AgentLipsyncRedoAction } from './lipsyncRedoCapabilities'
import type { AgentMakeCharacterAnimationAction, AgentMakeCharacterAnimationSetAction, AgentReviewCharacterAnimationAction } from './characterAnimationCapabilities'
import type { AgentMakeCharacterFaceAction } from './characterFaceCapabilities'
import type { AgentMakeRealCharacterAction } from './realCharacterCapability'
import type { AgentSetVoiceBandAction } from './voiceBandCapabilities'
import type { AgentCreateCharacterAction } from './characterCreateCapabilities'
import type { AgentSetCharacterModel3dAction } from './characterModel3dCapabilities'
import type { AgentWorld3DTemplatesAction } from './world3dTemplateCapabilities'
import type { AgentPlan3DTemplatesAction } from './world3dTemplatePlanCapability'
import type { AgentRoomSetsAction } from './roomSetsCapabilities'
import type { AgentVideo2DTemplatesAction } from './video2dTemplateCapabilities'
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
import type {
  AgentAddVideoEditorAudioAction,
  AgentAddVideoEditorClipsAction,
  AgentCreateVideoEditorProjectAction,
  AgentExportVideoEditorAction,
  AgentOpenVideoEditorProjectAction,
  AgentOrderVideoEditorClipsAction,
  AgentTrackVideoEditorExportAction,
  AgentTrimVideoEditorClipAction,
  AgentValidateVideoEditorTimelineAction,
} from './videoEditorActions'
import type {
  AgentAttachVideoclipAlternativeSongAction,
  AgentMountVideoclipAlternativeSongAction,
} from './alternativeSongActions'
import type { ExampleConversation } from './agentExamples'
import { parseWizardIntent, WIZARD_INTENT_SCHEMA, type WizardIntent } from './wizardIntent'
import type { AgentSeriesSection, AgentStorySection } from './agentUiBus'
import { ARCADE_HORDE_SFX_PACK, type AgentSfxClip } from './sfxPack'
import {
  AGENT_TABS,
  currentAgentInterfaceLanguage,
  extractVerbatimSegments,
  getCapability,
  isLanguageAwareCapability,
  LANGUAGE_INTENT_SCHEMA,
  listCapabilities,
  normalizeConversationLanguageTag,
  parseRegisteredCapability,
  registeredCapabilitySchemas,
  reconcileProgrammaticVideoRequest,
  restoreAuthoredMusicFields,
  authoredSfxPackInput,
  type AgentPrepareProgrammaticVideoAction,
  type AgentTab,
  type LanguageIntent,
} from './capabilityRegistry'
import { defaultApplicationAdapters } from './applicationAdapters'
import { runRegisteredCapability } from './capabilityRunner'
import { contentLanguageForUi } from '../../lib/contentLanguage'
import type { ParseKeys } from 'i18next'
import i18n from '../../i18n'
import {
  applySongLanguageIntent,
  extractRequestedSongLanguage,
  inferStoryProjectTypeFromText,
  isNewMusicVideoSongRequest,
  newMusicVideoStoryAction,
} from '../stories/musicVideoLook'

export { isNewMusicVideoSongRequest } from '../stories/musicVideoLook'
export type { ExampleConversation }
export type { AgentRemoveBackgroundAction, AgentUpscaleAction } from './toolCapabilities'
export { AGENT_TABS }
export type { AgentTab }

export interface AgentLanguageAwareAction {
  languageIntent?: LanguageIntent
}

export interface AgentOpenTabAction {
  type: 'open_tab'
  tab: AgentTab
}

export interface AgentPrepareVideoAction extends AgentLanguageAwareAction {
  type: 'prepare_video'
  prompt: string
  modelType?: string
  durationSeconds?: number
  resolutionPreset?: ResolutionPreset
  resolution?: string
  aspectRatio?: AspectRatio
  negativePrompt?: string
  seed?: number
  inferenceSteps?: number
  guidanceScale?: number
  outputCount?: number
  audioDirection?: string
  turbo?: boolean
}

export interface AgentPrepareImageAction extends AgentLanguageAwareAction {
  type: 'prepare_image'
  prompt: string
  modelType?: string
  resolutionPreset?: ResolutionPreset
  resolution?: string
  aspectRatio?: AspectRatio
  negativePrompt?: string
  seed?: number
  inferenceSteps?: number
  guidanceScale?: number
  outputCount?: number
  outpaintMargins?: string
}

export interface AgentPrepareAudioAction extends AgentLanguageAwareAction {
  type: 'prepare_audio'
  subMode: 'speech' | 'music' | 'sfx'
  prompt: string
  modelType?: string
  durationSeconds?: number
  negativePrompt?: string
  /** ACE-Step Music Caption (style/genre/instruments), kept verbatim. */
  altPrompt?: string
  /** Visible Music description, persisted separately from lyrics. */
  musicDescription?: string
  /** Whether the Music form is explicitly instrumental. */
  musicInstrumental?: boolean
  seed?: number
  inferenceSteps?: number
  guidanceScale?: number
  /** Music native generation currently admits one output per command. */
  outputCount?: number
  /** Native MMAudio SFX text-conditioning weight (0..5). */
  sfxTextWeight?: number
  /** Canonical SFX video reference; omitted preserves the selected guide, null removes it. */
  videoGuide?: string | null
  /** Speech: `cpu` makes a VoxCPM2 voice on the processor; omitted keeps the form's choice. */
  speechDevice?: 'cpu' | 'gpu'
}

export interface AgentDownloadModelAction {
  type: 'download_model'
  /** Exact model_type from the Wizard inventory, never a display label. */
  modelType: string
  confirm: true
}

export interface AgentQueueSfxPackAction extends AgentLanguageAwareAction {
  type: 'queue_sfx_pack'
  style: string
  clips: AgentSfxClip[]
  modelType?: string
  negativePrompt?: string
  confirm: true
}

export interface AgentPrepare3dAction extends AgentLanguageAwareAction {
  type: 'prepare_3d'
  prompt: string
  modelType?: string
  preset?: string
  seed?: number
}

export interface AgentStartGenerationAction {
  type: 'start_generation'
  confirm: true
}

export interface AgentOpenStorySectionAction {
  type: 'open_story_section'
  section: AgentStorySection
}

export interface AgentOpenSeriesSectionAction {
  type: 'open_series_section'
  section: AgentSeriesSection
}

export interface AgentCreativeCharacter {
  name: string
  role: string
  personality: string
  desire: string
  flaw: string
  appearance: string
  voice: string
}

export interface AgentCreativeLocation {
  name: string
  purpose: string
  description: string
}

export interface AgentCreateStoryAction extends AgentLanguageAwareAction {
  type: 'create_story'
  title: string
  projectType: 'full_story' | 'music_video' | 'trailer' | 'quick_video'
  creativeBrief: string
  premise: string
  logline: string
  synopsis: string
  theme: string
  ending: string
  genre: string
  tone: string
  visualStyle: string
  worldSummary: string
  language: string
  characters: AgentCreativeCharacter[]
  locations: AgentCreativeLocation[]
  outlineBeats: string[]
  durationSeconds?: number
}

export interface AgentUpdateStoryAction extends AgentLanguageAwareAction {
  type: 'update_story'
  targetStoryTitle: string
  title: string
  creativeBrief: string
  premise: string
  logline: string
  synopsis: string
  theme: string
  ending: string
  genre: string
  tone: string
  visualStyle: string
  worldSummary: string
  language: string
  characters: AgentCreativeCharacter[]
  locations: AgentCreativeLocation[]
  outlineBeats: string[]
  durationSeconds?: number
}

export interface AgentGenerateStorySectionAction extends AgentLanguageAwareAction {
  type: 'generate_story_section'
  targetStoryTitle: string
  scope: 'all' | 'overview' | 'world' | 'characters' | 'relationships' | 'structure'
  instruction: string
  confirm: true
}

export interface AgentApplyStoryProposalAction {
  type: 'apply_story_proposal'
  targetStoryTitle: string
  confirm: true
}

export interface AgentApproveStorySectionAction {
  type: 'approve_story_section'
  targetStoryTitle: string
  section: 'overview' | 'world' | 'characters' | 'relationships' | 'structure'
  confirm: true
}

export interface AgentStoryVisualSelection {
  targetKind: 'world' | 'location' | 'character'
  targetName: string
  assetName: string
  primary: boolean
}

export interface AgentApproveStoryVisualsAction {
  type: 'approve_story_visuals'
  targetStoryTitle: string
  selections: AgentStoryVisualSelection[]
  confirm: true
}

export interface AgentGenerateStoryVisualsAction {
  type: 'generate_story_visuals'
  targetStoryTitle: string
  scope: 'world' | 'locations' | 'characters' | 'all'
  targetNames: string[]
  confirm: true
}

export interface AgentStageStoryComicAction extends AgentLanguageAwareAction {
  type: 'stage_story_comic'
  targetStoryTitle: string
  direction: string
  pageCount: number
  panelsPerPage: number
  confirm: true
}

export interface AgentStageSeriesComicAction extends AgentLanguageAwareAction {
  type: 'stage_series_comic'
  seriesTitle: string
  targetEpisodeTitle: string
  seriesId: string
  episodeId: string
  title: string
  pageCount: number
  panelsPerPage: number
  confirm: true
}

export interface AgentStageStoryVideoAction extends AgentLanguageAwareAction {
  type: 'stage_story_video'
  targetStoryTitle: string
  kind: 'film' | 'trailer'
  direction: string
  durationSeconds?: number
  confirm: true
}

export interface AgentStartDirectorProductionAction {
  type: 'start_director_production'
  targetStoryId?: string
  targetStoryTitle: string
  productionId?: string
  kind?: 'film' | 'trailer' | 'music_video'
  confirm: true
}

export interface AgentStageStoryMusicVideoAction extends AgentLanguageAwareAction {
  type: 'stage_story_music_video'
  targetStoryId?: string
  targetStoryTitle: string
  songName: string
  cueTitle: string
  cueId?: string
  candidateId?: string
  pacing: 'cinematic' | 'balanced' | 'rhythmic'
  confirm: true
}

export interface AgentConfigureStorySongAction extends AgentLanguageAwareAction {
  type: 'configure_story_song'
  targetStoryId?: string
  targetStoryTitle: string
  songTitle: string
  brief: string
  style: string
  lyrics: string
  writeLyrics: boolean
  lyricsLanguage: string
  instrumental: boolean
  model?: 'ace_music_v1_flash' | 'minimax_music3' | 'ace_step_v1_5_xl_sft_lm_4b'
  /** A paid MiniMax API id the agent asked for; the capability refuses it before anything runs. */
  refusedPaidModel?: string
  durationSeconds?: number
}

export interface AgentGenerateStorySongAction {
  type: 'generate_story_song'
  targetStoryId?: string
  targetStoryTitle: string
  cueTitle: string
  cueId?: string
  confirm: true
}

export interface AgentCreateSeriesEpisodeAction extends AgentLanguageAwareAction {
  type: 'create_series_episode'
  seriesTitle: string
  seriesPremise: string
  seriesLogline: string
  episodeTitle: string
  episodePremise: string
  episodeLogline: string
  genre: string
  tone: string
  visualStyle: string
  worldSummary: string
  theme: string
  ending: string
  language: string
  characters: AgentCreativeCharacter[]
  locations: AgentCreativeLocation[]
  outlineBeats: string[]
  targetDurationSeconds?: number
  createIfMissing: boolean
  knownUniverse: boolean
}

export interface AgentUpdateSeriesEpisodeAction extends AgentLanguageAwareAction {
  type: 'update_series_episode'
  seriesTitle: string
  targetEpisodeTitle: string
  episodeTitle: string
  episodePremise: string
  episodeLogline: string
  outlineBeats: string[]
  targetDurationSeconds?: number
}

export interface AgentGenerateSeriesPlanAction extends AgentLanguageAwareAction {
  type: 'generate_series_plan'
  seriesTitle: string
  targetEpisodeTitle: string
  scope: 'outline' | 'script' | 'shots' | 'complete'
  instruction: string
  confirm: true
}

export interface AgentApplySeriesPlanAction {
  type: 'apply_series_plan'
  seriesTitle: string
  targetEpisodeTitle: string
  jobId: string
  confirm: true
}

export interface AgentRenderSeriesShotsAction {
  type: 'render_series_shots'
  seriesTitle: string
  targetEpisodeTitle: string
  mode: 'selected' | 'missing' | 'failed' | 'all'
  shotIds: string[]
  seed?: number
  confirm: true
}

export interface AgentReviewSeriesAttemptsAction {
  type: 'review_series_attempts'
  seriesTitle: string
  targetEpisodeTitle: string
  decision: 'approve' | 'reject'
  scope: 'selected_latest' | 'all_latest' | 'replace_latest'
  shotNumbers: number[]
  attemptId: string
  confirm: true
}

export interface AgentAssembleSeriesEpisodeAction {
  type: 'assemble_series_episode'
  seriesTitle: string
  targetEpisodeTitle: string
  confirm: true
}

export interface AgentCommitSeriesCanonAction {
  type: 'commit_series_canon'
  seriesTitle: string
  targetEpisodeTitle: string
  decision: 'accept_all' | 'reject_all' | 'accept_selected' | 'reject_selected'
  itemIds: string[]
  confirm: true
}

export interface AgentApply3dRhythmAction {
  type: 'apply_3d_rhythm'
  sceneName: string
  layerName: string
  audioOutputName: string
  cueSource: 'beats' | 'downbeats'
  profile: 'pulse' | 'bounce' | 'peek' | 'camera-punch'
  intensity: number
  confirm: true
}

export interface AgentCreateRhythmic3dVideoAction extends AgentLanguageAwareAction {
  type: 'create_rhythmic_3d_video'
  sceneName: string
  musicPrompt: string
  audioOutputName: string
  visualOutputName: string
  layerName: string
  durationSeconds: number
  cueSource: 'beats' | 'downbeats'
  profile: 'pulse' | 'bounce' | 'peek' | 'camera-punch'
  intensity: number
  confirm: true
}

export type AgentSceneWorkflowAction =
  | { type: 'create_3d_scene'; sceneName: string; durationSeconds: number; width: number; height: number; fps: 24 | 30 | 60; confirm: true }
  | { type: 'set_3d_scene_properties'; sceneName: string; durationSeconds?: number; width?: number; height?: number; fps?: 24 | 30 | 60; confirm: true }
  | { type: 'add_3d_scene_layer'; sceneName: string; layerName: string; layerType: 'model3d' | 'image' | 'video' | 'overlay' | 'camera'; outputName: string; confirm: true }
  | { type: 'update_3d_scene_layer'; sceneName: string; layerName: string; visible?: boolean; locked?: boolean; confirm: true }
  | { type: 'remove_3d_scene_layer'; sceneName: string; layerName: string; confirm: true }
  | { type: 'attach_3d_scene_audio'; sceneName: string; audioOutputName: string; confirm: true }
  | { type: 'analyze_3d_scene_audio'; sceneName: string; audioOutputName: string; confirm: true }
  | { type: 'apply_3d_choreography'; sceneName: string; layerName: string; audioOutputName: string; cueSource: 'beats' | 'downbeats'; profile: 'pulse' | 'bounce' | 'peek' | 'camera-punch'; intensity: number; confirm: true }

export interface AgentOpen3dSceneAction {
  type: 'open_3d_scene'
  sceneName: string
  layerName: string
  confirm: true
}

export interface AgentSave3dSceneAction {
  type: 'save_3d_scene'
  sceneName: string
  confirm: true
}

export interface AgentExport3dSceneAction {
  type: 'export_3d_scene'
  sceneName: string
  confirm: true
}

export interface AgentComicPanel {
  caption: string
  dialogue: string
  sfx: string
  scene?: string
}
export interface AgentComicPage { title: string; stage: string; panels: AgentComicPanel[] }

export interface AgentCreateComicAction extends AgentLanguageAwareAction {
  type: 'create_comic'
  title: string
  synopsis: string
  language: string
  styleName: string
  characters: AgentCreativeCharacter[]
  panels: AgentComicPanel[]
  pages: AgentComicPage[]
  imageProvider: 'profile' | 'maestro' | 'minimax'
  imageModel: string
  factualBiography: boolean
}

export interface AgentGenerateComicAction {
  type: 'generate_comic'
  imageProvider: 'keep' | 'maestro' | 'minimax'
  imageModel: string
  scope: 'all' | 'missing' | 'failed'
  pages: number[]
  pilot: boolean
  biographyReview: boolean
  confirm: true
}

export interface AgentGenerateComicPanelAction {
  type: 'generate_comic_panel'
  pageNumber: number
  panelNumber: number
  confirm: true
}

export interface AgentAttachStudioReferencesAction {
  type: 'attach_studio_references'
  outputNames: string[]
  role: 'start_frame' | 'subject' | 'style' | 'edit_source' | 'edit_mask'
  replaceExisting: boolean
  removeBackground: boolean
}

export interface AgentStudioLoraSelection {
  name: string
  weight: number
}

export interface AgentConfigureStudioLorasAction {
  type: 'configure_studio_loras'
  loras: AgentStudioLoraSelection[]
  replaceExisting: boolean
}

export interface AgentInspectQueueAction {
  type: 'inspect_queue'
  scope: 'active' | 'all'
}

export interface AgentCancelTaskAction {
  type: 'cancel_task'
  taskId: string
  confirm: true
}

export interface AgentResumeTaskAction {
  type: 'resume_task'
  taskId: string
  confirm: true
}

export interface AgentRetryTaskAction {
  type: 'retry_task'
  taskId: string
  confirm: true
}

export interface AgentSelectWorkspaceAction {
  type: 'select_workspace'
  workspaceName: string
}

export interface AgentCreateWorkspaceAction {
  type: 'create_workspace'
  workspaceName: string
}

export interface AgentCreateWorkspaceCollectionAction {
  type: 'create_workspace_collection'
  name: string
  description: string
  projectIds: string[]
  assetIds: string[]
  productionIds: string[]
}

export interface AgentUpdateWorkspaceCollectionAction {
  type: 'update_workspace_collection'
  workspaceId: string
  expectedRevision?: number
  name?: string
  description?: string
  projectIds?: string[]
  assetIds?: string[]
  productionIds?: string[]
}

export interface AgentSpeechAnalysisEngineAction { type: 'speech_analysis_engine'; install: boolean }

export interface AgentBlobMakeAction {
  type: 'blob_make'
  name: string
  preset: string
  height?: number
  build?: string
  headWidth?: number
  hands?: string
  feet?: string
  family?: string
  hairStyle?: string
}

export interface AgentAnimeMakeAction {
  type: 'anime_make'
  name: string
  gender?: string
  body?: string
  height?: number
  skin?: string
  eyeColor?: string
  hairStyle?: string
  hairColor?: string
  outfit?: string
  faceSource?: string
  faceImage?: string
  faceStyle?: string
  faceShape?: string
}

export type AgentAction = AgentOpenTabAction
  | AgentSpeechAnalysisEngineAction
  | AgentBlobMakeAction
  | AgentAnimeMakeAction
  | AgentMakeRealCharacterAction
  | AgentLipsCreatorAction
  | AgentGenerateLipsAction
  | AgentWorld3DTemplatesAction
  | AgentPlan3DTemplatesAction
  | AgentRoomSetsAction
  | AgentVideo2DTemplatesAction
  | AgentProductionWorksAction
  | AgentPrepareSeriesEpisode
  | AgentStageSeriesEpisode
  | AgentEditSeriesShotAction
  | AgentRerenderSeriesShotAction
  | AgentRecordSeriesLineAction
  | AgentApplySeriesShotCardAction
  | AgentSetSeriesLocationStageAction
  | AgentCheckSeriesLocationStageAction
  | AgentMakeCharacterAnimationAction
  | AgentMakeCharacterAnimationSetAction
  | AgentMakeCharacterFaceAction
  | AgentReviewCharacterAnimationAction
  | AgentSetVoiceBandAction
  | AgentCreateCharacterAction
  | AgentSetCharacterModel3dAction
  | AgentMediaToolAction
  | AgentLipsyncRedoAction
  | AgentPrepareProgrammaticVideoAction
  | AgentOpenStorySectionAction
  | AgentOpenSeriesSectionAction
  | AgentPrepareVideoAction
  | AgentPrepareImageAction
  | AgentPrepareAudioAction
  | AgentDownloadModelAction
  | AgentQueueSfxPackAction
  | AgentPrepare3dAction
  | AgentStartGenerationAction
  | AgentCreateStoryAction
  | AgentUpdateStoryAction
  | AgentGenerateStorySectionAction
  | AgentApplyStoryProposalAction
  | AgentApproveStorySectionAction
  | AgentApproveStoryVisualsAction
  | AgentGenerateStoryVisualsAction
  | AgentStageStoryComicAction
  | AgentStageStoryVideoAction
  | AgentConfigureStorySongAction
  | AgentGenerateStorySongAction
  | AgentStageStoryMusicVideoAction
  | AgentStartDirectorProductionAction
  | AgentCreateSeriesEpisodeAction
  | AgentUpdateSeriesEpisodeAction
  | AgentGenerateSeriesPlanAction
  | AgentApplySeriesPlanAction
  | AgentRenderSeriesShotsAction
  | AgentReviewSeriesAttemptsAction
  | AgentAssembleSeriesEpisodeAction
  | AgentCommitSeriesCanonAction
  | AgentStageSeriesComicAction
  | AgentOpen3dSceneAction
  | AgentSave3dSceneAction
  | AgentExport3dSceneAction
  | AgentApply3dRhythmAction
  | AgentCreateRhythmic3dVideoAction
  | AgentSceneWorkflowAction
  | AgentCreateComicAction
  | AgentGenerateComicAction
  | AgentGenerateComicPanelAction
  | AgentAttachStudioReferencesAction
  | AgentConfigureStudioLorasAction
  | AgentRemoveBackgroundAction
  | AgentUpscaleAction
  | AgentInspectQueueAction
  | AgentCancelTaskAction
  | AgentResumeTaskAction
  | AgentRetryTaskAction
  | AgentSelectWorkspaceAction
  | AgentCreateWorkspaceAction
  | AgentCreateWorkspaceCollectionAction
  | AgentUpdateWorkspaceCollectionAction
  | AgentCreateCharacterKitAction
  | AgentOpenCharacterKitAction
  | AgentUpdateCharacterKitAction
  | AgentAttachCharacterKitReferencesAction
  | AgentBuildCharacterKitAction
  | AgentOpenCharacterKitRigAction
  | AgentApplyCharacterKitPresetAction
  | AgentTrackCharacterKitJobAction
  | AgentCreateVideoEditorProjectAction
  | AgentOpenVideoEditorProjectAction
  | AgentAddVideoEditorClipsAction
  | AgentOrderVideoEditorClipsAction
  | AgentTrimVideoEditorClipAction
  | AgentAddVideoEditorAudioAction
  | AgentValidateVideoEditorTimelineAction
  | AgentExportVideoEditorAction
  | AgentTrackVideoEditorExportAction
  | AgentAttachVideoclipAlternativeSongAction
  | AgentMountVideoclipAlternativeSongAction

export interface AgentTurn {
  reply: string
  actions: AgentAction[]
  /** Semantic interpretation proposed by the planner, never proof of execution. */
  intent?: WizardIntent
  /** Locally derived validation/policy diagnostics, never trusted from the model. */
  rejections?: WizardActionRejection[]
  /** Original proposal positions when parser exclusions shifted action indices. */
  proposalIndices?: number[]
  /** ISO language tag inferred from the user's final message, not the UI. */
  conversationLanguage?: string
}

export interface AgentActionResult {
  action: AgentAction
  ok: boolean
  message: string
  report?: AgentExecutionReport
  command?: CommandEnvelope<AgentAction>
  commandResult?: CommandResult
}

export interface AgentAppSnapshot {
  /** Versioned, canonical read model. Labels are display-only; actions target IDs. */
  context: WizardContextSnapshot
  /** Presentation preference only. It never selects an authored language. */
  interface_language: string
  current: {
    media_filter: string
    sidebar_mode: string
    sidebar_open: boolean
    generation_mode: string
    selected_model: string
    prompt_preview: string
    duration_seconds: number
    resolution: string
    aspect_ratio: string
  }
  available_video_models: Array<{
    model_type: string
    name: string
    family: string
    installed: boolean
    enabled: boolean
    text_to_video: boolean
    /** English sentence plus the licence URL, when that family's licence excludes territories. */
    licence_notice?: string
  }>
  available_image_models: Array<{
    model_type: string
    name: string
    family: string
    installed: boolean
    enabled: boolean
    unified_edit?: boolean
    max_image_refs?: number
    native_2k?: boolean
    licence_notice?: string
  }>
  available_audio_models: Array<{
    model_type: string
    name: string
    family: string
    installed: boolean
    enabled: boolean
    music: boolean
    speech: boolean
    sfx: boolean
    licence_notice?: string
  }>
  recent_image_outputs: Array<{ name: string }>
  recent_scene_outputs: Array<{ name: string; title: string }>
  current_studio_loras: {
    available: string[]
    active: string[]
  }
  workspaces: {
    active: string
    available: Array<{ name: string; file_count: number }>
  }
  comic?: {
    project_id: string
    title: string
    pages: number
    panels: number
    completed: number
    failed: number
    provider: string
    active_page: number
  }
  director?: {
    pipeline_id: string
    state: string
  }
  story?: {
    project_id: string
    title: string
    project_type: string
    characters: number
    productions: number
    visual_jobs: number
    active_cue_title: string
    selected_song_name: string
    selected_song_id: string
    state: string
  }
  series?: {
    series_id: string
    title: string
    episode_id: string
    episode_title: string
    shots: number
    approved: number
    failed: number
    state: string
  }
  video_3d?: {
    scene_id: string
    title: string
    layers: number
    state: string
  }
  character_kit?: {
    kit_id: string
    title: string
    poses: number
    mouth: number
    eyes: number
    state: string
  }
  video_editor?: {
    project_id: string
    title: string
    clips: number
    duration: number
    export_job: string
    state: string
  }
}

const RESOLUTION_PRESETS = new Set<ResolutionPreset>(['auto', '480p', '540p', '720p', '768p', '1080p'])
const ASPECT_RATIOS = new Set<AspectRatio>(['auto', '21:9', '16:9', '9:16', '1:1', '4:3', '3:4'])
const STORY_PROJECT_TYPES = new Set<AgentCreateStoryAction['projectType']>([
  'full_story', 'music_video', 'trailer', 'quick_video',
])
const STORY_GENERATION_SCOPES = new Set<AgentGenerateStorySectionAction['scope']>([
  'all', 'overview', 'world', 'characters', 'relationships', 'structure',
])
const STORY_APPROVAL_SECTIONS = new Set<AgentApproveStorySectionAction['section']>([
  'overview', 'world', 'characters', 'relationships', 'structure',
])
const STORY_VISUAL_TARGETS = new Set<AgentStoryVisualSelection['targetKind']>(['world', 'location', 'character'])
const STORY_VISUAL_SCOPES = new Set<AgentGenerateStoryVisualsAction['scope']>(['world', 'locations', 'characters', 'all'])
const SERIES_PLAN_SCOPES = new Set<AgentGenerateSeriesPlanAction['scope']>([
  'outline', 'script', 'shots', 'complete',
])
const SERIES_RENDER_MODES = new Set<AgentRenderSeriesShotsAction['mode']>([
  'selected', 'missing', 'failed', 'all',
])
const SERIES_REVIEW_DECISIONS = new Set<AgentReviewSeriesAttemptsAction['decision']>(['approve', 'reject'])
const SERIES_REVIEW_SCOPES = new Set<AgentReviewSeriesAttemptsAction['scope']>(['selected_latest', 'all_latest', 'replace_latest'])
const SERIES_CANON_DECISIONS = new Set<AgentCommitSeriesCanonAction['decision']>([
  'accept_all', 'reject_all', 'accept_selected', 'reject_selected',
])
const STORY_SECTIONS = new Set<AgentStorySection>([
  'overview', 'assets', 'world', 'characters', 'relationships', 'structure',
  'music', 'trailer', 'productions', 'assembly',
])
const SERIES_SECTIONS = new Set<AgentSeriesSection>([
  'setup', 'canon', 'episode', 'shots', 'review',
])
const MAX_ACTIONS = 6
const ACTION_TYPE_ALIASES: Record<string, AgentAction['type']> = {
  opentab: 'open_tab',
  openstorysection: 'open_story_section',
  openseriessection: 'open_series_section',
  preparevideo: 'prepare_video',
  prepareimage: 'prepare_image',
  prepareaudio: 'prepare_audio',
  downloadmodel: 'download_model',
  prepare3d: 'prepare_3d',
  queuesfxpack: 'queue_sfx_pack',
  startgeneration: 'start_generation',
  createstory: 'create_story',
  updatestory: 'update_story',
  generatestorysection: 'generate_story_section',
  applystoryproposal: 'apply_story_proposal',
  approvestorysection: 'approve_story_section',
  approvestoryvisuals: 'approve_story_visuals',
  generatestoryvisuals: 'generate_story_visuals',
  stagestorycomic: 'stage_story_comic',
  stagestoryvideo: 'stage_story_video',
  stagestorymusicvideo: 'stage_story_music_video',
  startdirectorproduction: 'start_director_production',
  createseriesepisode: 'create_series_episode',
  updateseriesepisode: 'update_series_episode',
  generateseriesplan: 'generate_series_plan',
  applyseriesplan: 'apply_series_plan',
  renderseriesshots: 'render_series_shots',
  reviewseriesattempts: 'review_series_attempts',
  assembleseriesepisode: 'assemble_series_episode',
  commitseriescanon: 'commit_series_canon',
  open3dscene: 'open_3d_scene',
  save3dscene: 'save_3d_scene',
  export3dscene: 'export_3d_scene',
  apply3drhythm: 'apply_3d_rhythm',
  createcomic: 'create_comic',
  generatecomic: 'generate_comic',
  generatecomicpanel: 'generate_comic_panel',
  createcharacterkit: 'create_character_kit',
  opencharacterkit: 'open_character_kit',
  updatecharacterkit: 'update_character_kit',
  attachcharacterkitreferences: 'attach_character_kit_references',
  buildcharacterkit: 'build_character_kit',
  opencharacterkitrig: 'open_character_kit_rig',
  applycharacterkitpreset: 'apply_character_kit_preset',
  trackcharacterkitjob: 'track_character_kit_job',
  createvideoeditorproject: 'create_video_editor_project',
  openvideoeditorproject: 'open_video_editor_project',
  addvideoeditorclips: 'add_video_editor_clips',
  ordervideoeditorclips: 'order_video_editor_clips',
  trimvideoeditorclip: 'trim_video_editor_clip',
  addvideoeditoraudio: 'add_video_editor_audio',
  validatevideoeditortimeline: 'validate_video_editor_timeline',
  exportvideoeditor: 'export_video_editor',
  trackvideoeditorexport: 'track_video_editor_export',
  attachvideoclipalternativesong: 'attach_videoclip_alternative_song',
  mountvideoclipalternativesong: 'mount_videoclip_alternative_song',
  attachstudioreferences: 'attach_studio_references',
  configurestudioloras: 'configure_studio_loras',
  removebackground: 'remove_background',
  inspectqueue: 'inspect_queue',
  canceltask: 'cancel_task',
  resumetask: 'resume_task',
  retrytask: 'retry_task',
  selectworkspace: 'select_workspace',
  createworkspace: 'create_workspace',
  createworkspacecollection: 'create_workspace_collection',
  updateworkspacecollection: 'update_workspace_collection',
}

const cleanString = (value: unknown, maxLength: number): string => (
  typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
)

function canonicalActionType(value: unknown): string {
  const raw = cleanString(value, 40)
  const collapsed = raw.toLowerCase().replace(/[^a-z0-9]/g, '')
  return ACTION_TYPE_ALIASES[collapsed] || raw
}

const optionalNumber = (
  value: unknown,
  minimum: number,
  maximum: number,
  integer = false,
): number | undefined => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  const bounded = Math.max(minimum, Math.min(maximum, value))
  return integer ? Math.round(bounded) : bounded
}

const optionalPositiveNumber = (
  value: unknown,
  minimum: number,
  maximum: number,
  integer = false,
): number | undefined => (
  typeof value === 'number' && value > 0
    ? optionalNumber(value, minimum, maximum, integer)
    : undefined
)

const stringArray = (value: unknown, maxItems: number, maxLength: number): string[] => (
  Array.isArray(value)
    ? value.slice(0, maxItems).flatMap(item => {
      const text = cleanString(item, maxLength)
      return text ? [text] : []
    })
    : []
)

const positiveIntegerArray = (value: unknown, maxItems: number): number[] => (
  Array.isArray(value)
    ? [...new Set(value.slice(0, maxItems).filter(item => (
      typeof item === 'number' && Number.isInteger(item) && item > 0 && item <= 10_000
    )))]
    : []
)

const creativeCharacters = (value: unknown): AgentCreativeCharacter[] => (
  Array.isArray(value) ? value.slice(0, 16).flatMap(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return []
    const raw = item as Record<string, unknown>
    const name = cleanString(raw.name, 160)
    if (!name) return []
    return [{
      name,
      role: cleanString(raw.role, 300),
      personality: cleanString(raw.personality, 1_000),
      desire: cleanString(raw.desire, 1_000),
      flaw: cleanString(raw.flaw, 1_000),
      appearance: cleanString(raw.appearance, 1_000),
      voice: cleanString(raw.voice, 1_000),
    }]
  }) : []
)

const creativeLocations = (value: unknown): AgentCreativeLocation[] => (
  Array.isArray(value) ? value.slice(0, 16).flatMap(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return []
    const raw = item as Record<string, unknown>
    const name = cleanString(raw.name, 160)
    if (!name) return []
    return [{
      name,
      purpose: cleanString(raw.purpose, 1_000),
      description: cleanString(raw.description, 1_500),
    }]
  }) : []
)

const extractJsonObject = (raw: string): Record<string, unknown> | null => {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  const start = trimmed.indexOf('{')
  if (start < 0) return null
  for (let end = trimmed.lastIndexOf('}'); end > start; end = trimmed.lastIndexOf('}', end - 1)) {
    try {
      const parsed = JSON.parse(trimmed.slice(start, end + 1))
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>
      }
    } catch {
      continue
    }
  }
  return null
}

const CANONICAL_FIELD_NAMES = [
  'type', 'tab', 'story_section', 'series_section', 'prompt', 'model_type',
  'duration_seconds', 'resolution_preset', 'resolution', 'aspect_ratio',
  'negative_prompt', 'seed', 'inference_steps', 'guidance_scale', 'output_count',
  'audio_direction', 'turbo', 'title', 'target_story_title', 'story_generation_scope', 'series_plan_scope', 'instruction', 'direction', 'page_count', 'panels_per_page', 'project_type', 'creative_brief',
  'premise', 'logline', 'synopsis', 'theme', 'ending', 'genre', 'tone',
  'visual_style', 'world_summary', 'language', 'series_title', 'series_premise',
  'series_logline', 'target_episode_title', 'episode_title', 'episode_premise', 'episode_logline',
  'target_duration_seconds', 'create_if_missing', 'known_universe',
  'queue_scope', 'task_id', 'job_id', 'shot_ids', 'shot_numbers', 'attempt_id', 'render_mode',
  'review_decision', 'review_scope', 'canon_decision', 'canon_item_ids', 'production_kind',
  'song_name', 'cue_title', 'pacing',
  'scene_name', 'layer_name', 'audio_output_name', 'videoclip_name', 'cue_source', 'rhythm_profile', 'intensity',
  'confirm', 'characters', 'locations', 'outline_beats', 'story_visual_selections', 'story_visual_scope', 'target_names',
  'target_kind', 'target_name', 'asset_name', 'primary',
  'audio_sub_mode', 'alt_prompt', 'music_description', 'music_instrumental', 'sfx_text_weight', 'video_guide', 'speech_device', 'sfx_clips', 'name', 'preset', 'comic_panels', 'comic_pages', 'caption', 'stage', 'image_provider',
  'page_number', 'panel_number', 'page_numbers', 'pilot',
  'factual_biography', 'biography_review',
  'kit_name', 'look_notes', 'preset_id',
  'clip_names', 'clip_name', 'trim_start', 'trim_end', 'project_name',
  'reference_output_names', 'reference_role', 'replace_existing', 'remove_background',
  'outpaint_margins',
  'asset_id', 'source', 'source_workspace',
  'loras', 'weight',
  'workspace_name', 'workspace_id', 'expected_revision', 'description',
  'project_ids', 'asset_ids', 'production_ids',
  'dialogue', 'sfx', 'scene', 'actions', 'reply',
] as const

function collapsedKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '')
}

export function humanReply(raw: string): string {
  const object = extractJsonObject(raw)
  if (typeof object?.reply === 'string' && object.reply.trim()) return object.reply.trim()
  const quoted = raw.match(/"reply"\s*:\s*"((?:\\.|[^"\\])*)"/)
  if (quoted) {
    try {
      return JSON.parse(`"${quoted[1]}"`)
    } catch {
      return quoted[1].replace(/\\n/g, '\n')
    }
  }
  return raw.trim()
}

function canonicalRecord(raw: Record<string, unknown>): Record<string, unknown> {
  const collapsed = new Map<string, unknown>()
  for (const [key, value] of Object.entries(raw)) collapsed.set(collapsedKey(key), value)
  const next: Record<string, unknown> = { ...raw }
  for (const name of CANONICAL_FIELD_NAMES) {
    if (next[name] === undefined) {
      const hit = collapsed.get(collapsedKey(name))
      if (hit !== undefined) next[name] = hit
    }
  }
  if (Array.isArray(next.sfx_clips)) {
    next.sfx_clips = next.sfx_clips.map(item => (
      item && typeof item === 'object' && !Array.isArray(item)
        ? canonicalRecord(item as Record<string, unknown>)
        : item
    ))
  }
  if (Array.isArray(next.comic_panels)) {
    next.comic_panels = next.comic_panels.map(item => (
      item && typeof item === 'object' && !Array.isArray(item)
        ? canonicalRecord(item as Record<string, unknown>)
        : item
    ))
  }
  if (Array.isArray(next.comic_pages)) next.comic_pages = next.comic_pages.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item
    const page = canonicalRecord(item as Record<string, unknown>)
    if (Array.isArray(page.comic_panels)) page.comic_panels = page.comic_panels.map(panel => panel && typeof panel === 'object' && !Array.isArray(panel) ? canonicalRecord(panel as Record<string, unknown>) : panel)
    return page
  })
  if (Array.isArray(next.loras)) {
    next.loras = next.loras.map(item => (
      item && typeof item === 'object' && !Array.isArray(item)
        ? canonicalRecord(item as Record<string, unknown>)
        : item
    ))
  }
  if (Array.isArray(next.story_visual_selections)) {
    next.story_visual_selections = next.story_visual_selections.map(item => (
      item && typeof item === 'object' && !Array.isArray(item)
        ? canonicalRecord(item as Record<string, unknown>)
        : item
    ))
  }
  return next
}

function parseStoryVisualSelections(value: unknown): AgentStoryVisualSelection[] {
  return Array.isArray(value) ? value.slice(0, 40).flatMap(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return []
    const raw = canonicalRecord(item as Record<string, unknown>)
    const targetKind = cleanString(raw.target_kind, 30) as AgentStoryVisualSelection['targetKind']
    const assetName = cleanString(raw.asset_name, 300)
    if (!STORY_VISUAL_TARGETS.has(targetKind) || !assetName) return []
    const targetName = cleanString(raw.target_name, 300)
    if (targetKind !== 'world' && !targetName) return []
    return [{ targetKind, targetName, assetName, primary: raw.primary === true }]
  }) : []
}

function parseComicPanels(value: unknown): AgentComicPanel[] {
  return Array.isArray(value) ? value.slice(0, 12).flatMap(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return []
    const raw = canonicalRecord(item as Record<string, unknown>)
    const caption = cleanString(raw.caption, 400)
    const dialogue = cleanString(raw.dialogue, 400)
    const sfx = cleanString(raw.sfx, 80)
    const scene = cleanString(raw.scene, 800)
    if (!caption && !dialogue && !sfx && !scene) return []
    return [{ caption, dialogue, sfx, scene: scene || undefined }]
  }) : []
}
function parseComicPages(value: unknown): AgentComicPage[] {
  return Array.isArray(value) ? value.slice(0, 30).flatMap((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return []
    const raw = canonicalRecord(item as Record<string, unknown>)
    const panels = parseComicPanels(raw.comic_panels)
    return panels.length ? [{ title: cleanString(raw.title, 300) || `Página ${index + 1}`, stage: cleanString(raw.stage, 600), panels }] : []
  }) : []
}

function parseAction(value: unknown): AgentAction | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const raw = canonicalRecord(value as Record<string, unknown>)
  const type = canonicalActionType(raw.type)
  const registered = parseRegisteredCapability(type, raw)
  if (registered !== undefined) return registered
  if (type === 'open_story_section') {
    const section = cleanString(raw.story_section, 40) as AgentStorySection
    return STORY_SECTIONS.has(section) ? { type: 'open_story_section', section } : null
  }
  if (type === 'open_series_section') {
    const section = cleanString(raw.series_section, 40) as AgentSeriesSection
    return SERIES_SECTIONS.has(section) ? { type: 'open_series_section', section } : null
  }
  if (type === 'prepare_video') {
    const prompt = cleanString(raw.prompt, 8_000)
    if (!prompt) return null
    const resolutionPreset = cleanString(raw.resolution_preset, 12) as ResolutionPreset
    const aspectRatio = cleanString(raw.aspect_ratio, 12) as AspectRatio
    const resolution = cleanString(raw.resolution, 20)
    const turbo = raw.turbo === 'on' ? true : raw.turbo === 'off' ? false : undefined
    return {
      type: 'prepare_video',
      prompt,
      modelType: cleanString(raw.model_type, 160) || undefined,
      durationSeconds: optionalPositiveNumber(raw.duration_seconds, 1, 300),
      resolutionPreset: RESOLUTION_PRESETS.has(resolutionPreset) ? resolutionPreset : undefined,
      resolution: /^\d{2,4}x\d{2,4}$/.test(resolution) ? resolution : undefined,
      aspectRatio: ASPECT_RATIOS.has(aspectRatio) ? aspectRatio : undefined,
      negativePrompt: cleanString(raw.negative_prompt, 2_000) || undefined,
      seed: optionalNumber(raw.seed, -1, 2_147_483_647, true),
      inferenceSteps: optionalPositiveNumber(raw.inference_steps, 1, 100, true),
      guidanceScale: typeof raw.guidance_scale === 'number' && raw.guidance_scale >= 0
        ? optionalNumber(raw.guidance_scale, 0, 30)
        : undefined,
      outputCount: optionalPositiveNumber(raw.output_count, 1, 8, true),
      audioDirection: cleanString(raw.audio_direction, 1_000) || undefined,
      turbo,
    }
  }
  if (type === 'prepare_image') {
    const prompt = cleanString(raw.prompt, 8_000)
    if (!prompt) return null
    const resolutionPreset = cleanString(raw.resolution_preset, 12) as ResolutionPreset
    const aspectRatio = cleanString(raw.aspect_ratio, 12) as AspectRatio
    const resolution = cleanString(raw.resolution, 20)
    return {
      type: 'prepare_image',
      prompt,
      modelType: cleanString(raw.model_type, 160) || undefined,
      resolutionPreset: RESOLUTION_PRESETS.has(resolutionPreset) ? resolutionPreset : undefined,
      resolution: /^\d{2,4}x\d{2,4}$/.test(resolution) ? resolution : undefined,
      aspectRatio: ASPECT_RATIOS.has(aspectRatio) ? aspectRatio : undefined,
      negativePrompt: cleanString(raw.negative_prompt, 2_000) || undefined,
      seed: optionalNumber(raw.seed, -1, 2_147_483_647, true),
      inferenceSteps: optionalPositiveNumber(raw.inference_steps, 1, 100, true),
      guidanceScale: typeof raw.guidance_scale === 'number' && raw.guidance_scale >= 0
        ? optionalNumber(raw.guidance_scale, 0, 30)
        : undefined,
      outputCount: optionalPositiveNumber(raw.output_count, 1, 8, true),
      outpaintMargins: /^\d{1,3}(?:\s+\d{1,3}){3}$/.test(cleanString(raw.outpaint_margins, 32))
        ? cleanString(raw.outpaint_margins, 32)
        : undefined,
    }
  }
  if (type === 'prepare_3d') {
    const prompt = cleanString(raw.prompt, 8_000)
    if (!prompt) return null
    return {
      type: 'prepare_3d',
      prompt,
      modelType: cleanString(raw.model_type, 160) || undefined,
      preset: cleanString(raw.preset, 40) || undefined,
      seed: optionalNumber(raw.seed, -1, 2_147_483_647, true),
    }
  }
  if (type === 'start_generation') return raw.confirm === true ? { type: 'start_generation', confirm: true } : null
  if (type === 'create_story') {
    const title = cleanString(raw.title, 300)
    const premise = cleanString(raw.premise, 2_000)
    if (!title || !premise) return null
    const projectType = cleanString(raw.project_type, 30) as AgentCreateStoryAction['projectType']
    const inferred = inferStoryProjectTypeFromText(
      title, premise, cleanString(raw.creative_brief, 4_000), cleanString(raw.visual_style, 2_000),
    )
    return {
      type: 'create_story',
      title,
      projectType: STORY_PROJECT_TYPES.has(projectType) ? projectType : inferred || 'full_story',
      creativeBrief: cleanString(raw.creative_brief, 4_000),
      premise,
      logline: cleanString(raw.logline, 2_000),
      synopsis: cleanString(raw.synopsis, 6_000),
      theme: cleanString(raw.theme, 1_000),
      ending: cleanString(raw.ending, 2_000),
      genre: cleanString(raw.genre, 300),
      tone: cleanString(raw.tone, 500),
      visualStyle: cleanString(raw.visual_style, 2_000),
      worldSummary: cleanString(raw.world_summary, 3_000),
      language: cleanString(raw.language, 120),
      characters: creativeCharacters(raw.characters),
      locations: creativeLocations(raw.locations),
      outlineBeats: stringArray(raw.outline_beats, 24, 1_500),
      durationSeconds: optionalPositiveNumber(raw.target_duration_seconds, 15, 3_600, true),
    }
  }
  if (type === 'update_story') {
    const action: AgentUpdateStoryAction = {
      type: 'update_story',
      targetStoryTitle: cleanString(raw.target_story_title, 300),
      title: cleanString(raw.title, 300),
      creativeBrief: cleanString(raw.creative_brief, 4_000),
      premise: cleanString(raw.premise, 2_000),
      logline: cleanString(raw.logline, 2_000),
      synopsis: cleanString(raw.synopsis, 6_000),
      theme: cleanString(raw.theme, 1_000),
      ending: cleanString(raw.ending, 2_000),
      genre: cleanString(raw.genre, 300),
      tone: cleanString(raw.tone, 500),
      visualStyle: cleanString(raw.visual_style, 2_000),
      worldSummary: cleanString(raw.world_summary, 3_000),
      language: cleanString(raw.language, 120),
      characters: creativeCharacters(raw.characters),
      locations: creativeLocations(raw.locations),
      outlineBeats: stringArray(raw.outline_beats, 24, 1_500),
      durationSeconds: optionalPositiveNumber(raw.target_duration_seconds, 15, 3_600, true),
    }
    const hasPatch = action.title || action.creativeBrief || action.premise || action.logline
      || action.synopsis || action.theme || action.ending || action.genre || action.tone
      || action.visualStyle || action.worldSummary || action.language
      || action.characters.length || action.locations.length || action.outlineBeats.length
      || action.durationSeconds !== undefined
    return hasPatch ? action : null
  }
  if (type === 'generate_story_section') {
    if (raw.confirm !== true) return null
    const scope = cleanString(raw.story_generation_scope, 40) as AgentGenerateStorySectionAction['scope']
    if (!STORY_GENERATION_SCOPES.has(scope)) return null
    return {
      type: 'generate_story_section',
      targetStoryTitle: cleanString(raw.target_story_title, 300),
      scope,
      instruction: cleanString(raw.instruction, 4_000),
      confirm: true,
    }
  }
  if (type === 'apply_story_proposal') {
    if (raw.confirm !== true) return null
    return {
      type: 'apply_story_proposal',
      targetStoryTitle: cleanString(raw.target_story_title, 300),
      confirm: true,
    }
  }
  if (type === 'approve_story_section') {
    if (raw.confirm !== true) return null
    const section = cleanString(raw.story_section, 40) as AgentApproveStorySectionAction['section']
    if (!STORY_APPROVAL_SECTIONS.has(section)) return null
    return {
      type: 'approve_story_section',
      targetStoryTitle: cleanString(raw.target_story_title, 300),
      section,
      confirm: true,
    }
  }
  if (type === 'approve_story_visuals') {
    if (raw.confirm !== true) return null
    const selections = parseStoryVisualSelections(raw.story_visual_selections)
    if (!selections.length) return null
    return {
      type: 'approve_story_visuals',
      targetStoryTitle: cleanString(raw.target_story_title, 300),
      selections,
      confirm: true,
    }
  }
  if (type === 'generate_story_visuals') {
    if (raw.confirm !== true) return null
    const scope = cleanString(raw.story_visual_scope, 30) as AgentGenerateStoryVisualsAction['scope']
    if (!STORY_VISUAL_SCOPES.has(scope)) return null
    return {
      type: 'generate_story_visuals',
      targetStoryTitle: cleanString(raw.target_story_title, 300),
      scope,
      targetNames: stringArray(raw.target_names, 40, 300),
      confirm: true,
    }
  }
  if (type === 'stage_story_comic') {
    if (raw.confirm !== true) return null
    return {
      type: 'stage_story_comic',
      targetStoryTitle: cleanString(raw.target_story_title, 300),
      direction: cleanString(raw.direction, 4_000),
      pageCount: optionalPositiveNumber(raw.page_count, 1, 100, true) ?? 4,
      panelsPerPage: optionalPositiveNumber(raw.panels_per_page, 1, 12, true) ?? 4,
      confirm: true,
    }
  }
  if (type === 'stage_story_video') {
    if (raw.confirm !== true) return null
    const kind = cleanString(raw.production_kind, 30) as AgentStageStoryVideoAction['kind']
    if (kind !== 'film' && kind !== 'trailer') return null
    return { type: 'stage_story_video', targetStoryTitle: cleanString(raw.target_story_title, 300), kind, direction: cleanString(raw.direction, 4_000), durationSeconds: optionalPositiveNumber(raw.duration_seconds, 15, 3_600, true), confirm: true }
  }
  if (type === 'stage_story_music_video') {
    if (raw.confirm !== true) return null
    const pacing = cleanString(raw.pacing, 20) as AgentStageStoryMusicVideoAction['pacing']
    return {
      type: 'stage_story_music_video',
      ...(cleanString(raw.target_story_id, 240) ? { targetStoryId: cleanString(raw.target_story_id, 240) } : {}),
      targetStoryTitle: cleanString(raw.target_story_title, 300),
      songName: cleanString(raw.song_name, 300),
      cueTitle: cleanString(raw.cue_title, 300),
      ...(cleanString(raw.candidate_id, 240) ? { candidateId: cleanString(raw.candidate_id, 240) } : {}),
      pacing: pacing === 'cinematic' || pacing === 'rhythmic' ? pacing : 'balanced',
      confirm: true,
    }
  }
  if (type === 'start_director_production') {
    if (raw.confirm !== true) return null
    const rawKind = cleanString(raw.production_kind, 30)
    if (rawKind && rawKind !== 'film' && rawKind !== 'trailer' && rawKind !== 'music_video') return null
    return {
      type: 'start_director_production',
      targetStoryTitle: cleanString(raw.target_story_title, 300),
      kind: rawKind ? rawKind as AgentStartDirectorProductionAction['kind'] : undefined,
      confirm: true,
    }
  }
  if (type === 'create_series_episode') {
    const seriesTitle = cleanString(raw.series_title, 300)
    const episodePremise = cleanString(raw.episode_premise, 3_000)
    if (!seriesTitle || !episodePremise) return null
    return {
      type: 'create_series_episode',
      seriesTitle,
      seriesPremise: cleanString(raw.series_premise, 3_000),
      seriesLogline: cleanString(raw.series_logline, 2_000),
      episodeTitle: cleanString(raw.episode_title, 300),
      episodePremise,
      episodeLogline: cleanString(raw.episode_logline, 2_000),
      genre: cleanString(raw.genre, 300),
      tone: cleanString(raw.tone, 500),
      visualStyle: cleanString(raw.visual_style, 2_000),
      worldSummary: cleanString(raw.world_summary, 3_000),
      theme: cleanString(raw.theme, 1_000),
      ending: cleanString(raw.ending, 2_000),
      language: cleanString(raw.language, 120),
      characters: creativeCharacters(raw.characters),
      locations: creativeLocations(raw.locations),
      outlineBeats: stringArray(raw.outline_beats, 24, 1_500),
      targetDurationSeconds: optionalPositiveNumber(raw.target_duration_seconds, 15, 3_600, true),
      createIfMissing: raw.create_if_missing === true,
      knownUniverse: raw.known_universe === true,
    }
  }
  if (type === 'update_series_episode') {
    const action: AgentUpdateSeriesEpisodeAction = {
      type: 'update_series_episode',
      seriesTitle: cleanString(raw.series_title, 300),
      targetEpisodeTitle: cleanString(raw.target_episode_title, 300),
      episodeTitle: cleanString(raw.episode_title, 300),
      episodePremise: cleanString(raw.episode_premise, 3_000),
      episodeLogline: cleanString(raw.episode_logline, 2_000),
      outlineBeats: stringArray(raw.outline_beats, 24, 1_500),
      targetDurationSeconds: optionalPositiveNumber(raw.target_duration_seconds, 15, 3_600, true),
    }
    return action.episodeTitle || action.episodePremise || action.episodeLogline
      || action.outlineBeats.length || action.targetDurationSeconds !== undefined
      ? action : null
  }
  if (type === 'generate_series_plan') {
    if (raw.confirm !== true) return null
    const scope = cleanString(raw.series_plan_scope, 40) as AgentGenerateSeriesPlanAction['scope']
    if (!SERIES_PLAN_SCOPES.has(scope)) return null
    return {
      type: 'generate_series_plan',
      seriesTitle: cleanString(raw.series_title, 300),
      targetEpisodeTitle: cleanString(raw.target_episode_title, 300),
      scope,
      instruction: cleanString(raw.instruction, 4_000),
      confirm: true,
    }
  }
  if (type === 'apply_series_plan') {
    if (raw.confirm !== true) return null
    return {
      type: 'apply_series_plan',
      seriesTitle: cleanString(raw.series_title, 300),
      targetEpisodeTitle: cleanString(raw.target_episode_title, 300),
      jobId: cleanString(raw.job_id, 160),
      confirm: true,
    }
  }
  if (type === 'render_series_shots') {
    if (raw.confirm !== true) return null
    const mode = cleanString(raw.render_mode, 30) as AgentRenderSeriesShotsAction['mode']
    if (!SERIES_RENDER_MODES.has(mode)) return null
    const shotIds = stringArray(raw.shot_ids, 200, 160)
    if (mode === 'selected' && !shotIds.length) return null
    return {
      type: 'render_series_shots',
      seriesTitle: cleanString(raw.series_title, 300),
      targetEpisodeTitle: cleanString(raw.target_episode_title, 300),
      mode,
      shotIds,
      seed: optionalNumber(raw.seed, -1, 2_147_483_647, true),
      confirm: true,
    }
  }
  if (type === 'review_series_attempts') {
    if (raw.confirm !== true) return null
    const decision = cleanString(raw.review_decision, 30) as AgentReviewSeriesAttemptsAction['decision']
    const scope = cleanString(raw.review_scope, 30) as AgentReviewSeriesAttemptsAction['scope']
    if (!SERIES_REVIEW_DECISIONS.has(decision) || !SERIES_REVIEW_SCOPES.has(scope)) return null
    const shotNumbers = positiveIntegerArray(raw.shot_numbers, 200)
    const attemptId = cleanString(raw.attempt_id, 160)
    if (scope === 'selected_latest' && !shotNumbers.length) return null
    if ((scope === 'all_latest' || scope === 'replace_latest') && (decision !== 'approve' || shotNumbers.length || attemptId)) return null
    if (decision === 'reject' && (shotNumbers.length !== 1 || scope !== 'selected_latest')) return null
    if (attemptId && shotNumbers.length !== 1) return null
    return {
      type: 'review_series_attempts',
      seriesTitle: cleanString(raw.series_title, 300),
      targetEpisodeTitle: cleanString(raw.target_episode_title, 300),
      decision,
      scope,
      shotNumbers,
      attemptId,
      confirm: true,
    }
  }
  if (type === 'assemble_series_episode') {
    if (raw.confirm !== true) return null
    return {
      type: 'assemble_series_episode',
      seriesTitle: cleanString(raw.series_title, 300),
      targetEpisodeTitle: cleanString(raw.target_episode_title, 300),
      confirm: true,
    }
  }
  if (type === 'commit_series_canon') {
    if (raw.confirm !== true) return null
    const decision = cleanString(raw.canon_decision, 40) as AgentCommitSeriesCanonAction['decision']
    if (!SERIES_CANON_DECISIONS.has(decision)) return null
    const itemIds = stringArray(raw.canon_item_ids, 200, 160)
    const selected = decision === 'accept_selected' || decision === 'reject_selected'
    if (selected !== Boolean(itemIds.length)) return null
    return { type: 'commit_series_canon', seriesTitle: cleanString(raw.series_title, 300), targetEpisodeTitle: cleanString(raw.target_episode_title, 300), decision, itemIds, confirm: true }
  }
  if (type === 'open_3d_scene') {
    if (raw.confirm !== true) return null
    const sceneName = cleanString(raw.scene_name, 300)
    if (!sceneName) return null
    return { type: 'open_3d_scene', sceneName, layerName: cleanString(raw.layer_name, 300), confirm: true }
  }
  if (type === 'save_3d_scene') {
    if (raw.confirm !== true) return null
    return { type: 'save_3d_scene', sceneName: cleanString(raw.scene_name, 300), confirm: true }
  }
  if (type === 'export_3d_scene') {
    if (raw.confirm !== true) return null
    return { type: 'export_3d_scene', sceneName: cleanString(raw.scene_name, 300), confirm: true }
  }
  if (type === 'create_comic') {
    const title = cleanString(raw.title, 300)
    if (!title) return null
    const panels = parseComicPanels(raw.comic_panels)
    const pages = parseComicPages(raw.comic_pages)
    const beats = stringArray(raw.outline_beats, 12, 400)
    const requestedProvider = cleanString(raw.image_provider, 30)
    return {
      type: 'create_comic',
      title,
      synopsis: cleanString(raw.synopsis, 6_000) || cleanString(raw.premise, 2_000),
      language: cleanString(raw.language, 120),
      styleName: cleanString(raw.visual_style, 2_000),
      characters: creativeCharacters(raw.characters),
      pages,
      imageProvider: requestedProvider === 'minimax' || requestedProvider === 'maestro' ? requestedProvider : 'profile',
      imageModel: cleanString(raw.model_type, 160),
      factualBiography: raw.factual_biography === true,
      panels: panels.length
        ? panels
        : beats.map(beat => ({ caption: beat, dialogue: '', sfx: '' })),
    }
  }
  if (type === 'generate_comic') {
    if (raw.confirm !== true) return null
    const requestedProvider = cleanString(raw.image_provider, 30)
    const renderMode = cleanString(raw.render_mode, 20)
    const scope = renderMode === 'all' || renderMode === 'failed' ? renderMode : 'missing'
    const pages = positiveIntegerArray(raw.page_numbers, 30)
    return {
      type: 'generate_comic',
      imageProvider: requestedProvider === 'minimax' || requestedProvider === 'maestro' ? requestedProvider : 'keep',
      imageModel: cleanString(raw.model_type, 160),
      scope,
      pages,
      pilot: raw.pilot === true,
      biographyReview: raw.biography_review === true,
      confirm: true,
    }
  }
  if (type === 'generate_comic_panel') {
    if (raw.confirm !== true) return null
    const pageNumber = optionalPositiveNumber(raw.page_number, 1, 100, true)
    const panelNumber = optionalPositiveNumber(raw.panel_number, 1, 100, true)
    if (!pageNumber || !panelNumber) return null
    return { type: 'generate_comic_panel', pageNumber, panelNumber, confirm: true }
  }
  if (type === 'attach_studio_references') {
    const outputNames = stringArray(raw.reference_output_names, 12, 300)
    if (!outputNames.length) return null
    const requestedRole = cleanString(raw.reference_role, 30)
    const role: AgentAttachStudioReferencesAction['role'] = requestedRole === 'start_frame'
      ? 'start_frame'
      : requestedRole === 'style'
        ? 'style'
        : requestedRole === 'edit_source'
          ? 'edit_source'
          : requestedRole === 'edit_mask'
            ? 'edit_mask'
            : 'subject'
    return {
      type: 'attach_studio_references',
      outputNames,
      role,
      replaceExisting: raw.replace_existing !== false,
      removeBackground: raw.remove_background === true,
    }
  }
  if (type === 'configure_studio_loras') {
    const loras: AgentStudioLoraSelection[] = Array.isArray(raw.loras)
      ? raw.loras.slice(0, 12).flatMap(item => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return []
        const entry = item as Record<string, unknown>
        const name = cleanString(entry.name, 300)
        if (!name) return []
        return [{ name, weight: optionalNumber(entry.weight, 0, 2) ?? 1 }]
      })
      : []
    if (!loras.length && raw.replace_existing !== true) return null
    return {
      type: 'configure_studio_loras',
      loras,
      replaceExisting: raw.replace_existing === true,
    }
  }
  if (type === 'inspect_queue') {
    const scope = cleanString(raw.queue_scope, 12)
    return { type: 'inspect_queue', scope: scope === 'all' ? 'all' : 'active' }
  }
  if (type === 'cancel_task') {
    if (raw.confirm !== true) return null
    return { type: 'cancel_task', taskId: cleanString(raw.task_id, 160), confirm: true }
  }
  if (type === 'resume_task') {
    if (raw.confirm !== true) return null
    return { type: 'resume_task', taskId: cleanString(raw.task_id, 160), confirm: true }
  }
  if (type === 'retry_task') {
    if (raw.confirm !== true) return null
    return { type: 'retry_task', taskId: cleanString(raw.task_id, 160), confirm: true }
  }
  if (type === 'select_workspace' || type === 'create_workspace') {
    const workspaceName = cleanString(raw.workspace_name, 120)
    if (!workspaceName) return null
    return type === 'select_workspace'
      ? { type: 'select_workspace', workspaceName }
      : { type: 'create_workspace', workspaceName }
  }
  if (type === 'create_workspace_collection' || type === 'update_workspace_collection') {
    const ids = (value: unknown): string[] | undefined => {
      if (!Array.isArray(value)) return undefined
      return [...new Set(value.map(item => cleanString(item, 200)).filter(Boolean))].slice(0, 500)
    }
    const name = cleanString(raw.name, 160)
    const description = cleanString(raw.description, 2000)
    const projectIds = ids(raw.project_ids)
    const assetIds = ids(raw.asset_ids)
    const productionIds = ids(raw.production_ids)
    if (type === 'create_workspace_collection') {
      if (!name) return null
      return { type, name, description, projectIds: projectIds || [], assetIds: assetIds || [], productionIds: productionIds || [] }
    }
    const workspaceId = cleanString(raw.workspace_id, 200)
    if (!workspaceId) return null
    const expectedRevision = optionalNumber(raw.expected_revision, 1, Number.MAX_SAFE_INTEGER, true)
    if (raw.expected_revision !== undefined && expectedRevision === undefined) return null
    if (!name && raw.description === undefined && projectIds === undefined && assetIds === undefined && productionIds === undefined) return null
    return { type, workspaceId, expectedRevision, name: name || undefined, description: raw.description === undefined ? undefined : description, projectIds, assetIds, productionIds }
  }
  if (type === 'create_character_kit') {
    const name = cleanString(raw.title, 160) || cleanString(raw.kit_name, 160)
    if (!name) return null
    const style = cleanString(raw.visual_style, 40)
    return {
      type: 'create_character_kit',
      name,
      style: style === 'children-illustration' || style === 'anime-2d' ? style : 'cutout',
    }
  }
  if (type === 'open_character_kit') {
    const kitName = cleanString(raw.kit_name, 160) || cleanString(raw.title, 160)
    if (!kitName) return null
    return { type: 'open_character_kit', kitName }
  }
  if (type === 'update_character_kit') {
    const style = cleanString(raw.visual_style, 40)
    return {
      type: 'update_character_kit',
      kitName: cleanString(raw.kit_name, 160),
      name: cleanString(raw.title, 160),
      lookNotes: cleanString(raw.look_notes, 4_000),
      style: style === 'children-illustration' || style === 'anime-2d' || style === 'cutout' ? style : '',
    }
  }
  if (type === 'attach_character_kit_references') {
    const outputNames = stringArray(raw.reference_output_names, 8, 300)
    if (!outputNames.length) return null
    return { type: 'attach_character_kit_references', kitName: cleanString(raw.kit_name, 160), outputNames }
  }
  if (type === 'build_character_kit') {
    return { type: 'build_character_kit', kitName: cleanString(raw.kit_name, 160) }
  }
  if (type === 'open_character_kit_rig') {
    return { type: 'open_character_kit_rig', kitName: cleanString(raw.kit_name, 160) }
  }
  if (type === 'apply_character_kit_preset') {
    const presetId = cleanString(raw.preset_id, 160)
    if (!presetId) return null
    return { type: 'apply_character_kit_preset', kitName: cleanString(raw.kit_name, 160), presetId }
  }
  if (type === 'track_character_kit_job') {
    return { type: 'track_character_kit_job', kitName: cleanString(raw.kit_name, 160) }
  }
  if (type === 'create_video_editor_project') {
    const projectName = cleanString(raw.project_name, 160) || cleanString(raw.title, 160)
    if (!projectName) return null
    return { type: 'create_video_editor_project', projectName }
  }
  if (type === 'open_video_editor_project') {
    return { type: 'open_video_editor_project', projectName: cleanString(raw.project_name, 160) || cleanString(raw.title, 160) }
  }
  if (type === 'add_video_editor_clips') {
    const outputNames = stringArray(raw.reference_output_names, 24, 300)
    if (!outputNames.length) return null
    return { type: 'add_video_editor_clips', outputNames }
  }
  if (type === 'order_video_editor_clips') {
    const clipNames = stringArray(raw.clip_names, 40, 300)
    if (!clipNames.length) return null
    return { type: 'order_video_editor_clips', clipNames }
  }
  if (type === 'trim_video_editor_clip') {
    const clipName = cleanString(raw.clip_name, 300)
    const trimStart = optionalNumber(raw.trim_start, 0, 86_400) ?? 0
    const trimEnd = optionalNumber(raw.trim_end, 0, 86_400)
    if (!clipName || trimEnd == null) return null
    return { type: 'trim_video_editor_clip', clipName, trimStart, trimEnd }
  }
  if (type === 'add_video_editor_audio') {
    const outputName = cleanString(raw.audio_output_name, 300)
    if (!outputName) return null
    return { type: 'add_video_editor_audio', clipName: cleanString(raw.clip_name, 300), outputName }
  }
  if (type === 'validate_video_editor_timeline') {
    return { type: 'validate_video_editor_timeline' }
  }
  if (type === 'export_video_editor') {
    if (raw.confirm !== true) return null
    return { type: 'export_video_editor', confirm: true }
  }
  if (type === 'track_video_editor_export') {
    return { type: 'track_video_editor_export' }
  }
  return null
}

/**
 * Treat model output as an untrusted proposal. Only known actions and bounded
 * fields survive, and generation can start only after this same turn prepared
 * a Studio form. That prevents stale chat context from firing the current form.
 */
export function parseAgentTurn(raw: string): AgentTurn {
  const object = extractJsonObject(raw)
  if (!object) return { reply: humanReply(raw.trim()), actions: [] }
  let reply = cleanString(object.reply, 8_000)
  if (reply.startsWith('{')) {
    const nested = extractJsonObject(reply)
    if (typeof nested?.reply === 'string') reply = cleanString(nested.reply, 8_000)
  }
  const proposed = Array.isArray(object.actions) ? object.actions.slice(0, MAX_ACTIONS) : []
  const rejections: WizardActionRejection[] = []
  if (Object.hasOwn(object, 'actions') && !Array.isArray(object.actions)) {
    rejections.push(rejectedWizardAction(null, 0, 'invalid_action_list'))
  }
  if (Array.isArray(object.actions) && object.actions.length > MAX_ACTIONS) {
    rejections.push(rejectedWizardAction(null, MAX_ACTIONS, 'action_limit'))
  }
  const actions: AgentAction[] = []
  const proposalIndices: number[] = []
  let preparedStudio = false
  let startedGeneration = false
  for (const [index, value] of proposed.entries()) {
    const action = parseAction(value)
    if (!action) {
      rejections.push(rejectedWizardAction(value, index))
      continue
    }
    if (isPreparedStudioAction(action)) preparedStudio = true
    if (!generationStartAllowed(action, preparedStudio, startedGeneration)) {
      rejections.push(rejectedWizardAction(value, index, startedGeneration ? 'duplicate_generation' : 'preparation_required'))
      continue
    }
    if (action.type === 'start_generation') startedGeneration = true
    actions.push(action)
    proposalIndices.push(index)
  }
  const conversationLanguage = normalizeConversationLanguageTag(object.conversation_language)
  const intent = parseWizardIntent(object.intent)
  return {
    reply: reply || (actions.length ? i18n.t('wizard:replies.spellTraced') : humanReply(raw.trim())),
    actions,
    ...(intent ? { intent } : {}),
    ...(proposalIndices.some((index, position) => index !== position) ? { proposalIndices } : {}),
    ...(rejections.length ? { rejections } : {}),
    ...(conversationLanguage ? { conversationLanguage } : {}),
  }
}

function isPreparedStudioAction(action: AgentAction): boolean {
  return ['prepare_video', 'prepare_image', 'prepare_audio', 'prepare_3d'].includes(action.type)
}

const generationStartAllowed = (action: AgentAction, prepared: boolean, started: boolean) => action.type !== 'start_generation' || (prepared && !started)

export function protectUserVerbatimSegments(request: string, turn: AgentTurn): AgentTurn {
  const verbatimSegments = extractVerbatimSegments(request)
  const requestedSongLanguage = extractRequestedSongLanguage(request)
  if (!verbatimSegments.length && !requestedSongLanguage) return turn
  return {
    ...turn,
    actions: turn.actions.map(action => {
      if (!isLanguageAwareCapability(action.type)) return action
      const current = 'languageIntent' in action ? action.languageIntent : undefined
      const contentLanguage = 'language' in action && typeof action.language === 'string' ? action.language : ''
      const lyricsLanguage = 'lyricsLanguage' in action && typeof action.lyricsLanguage === 'string'
        ? action.lyricsLanguage : ''
      return applySongLanguageIntent(action, {
        current,
        conversationLanguage: turn.conversationLanguage,
        contentLanguage,
        lyricsLanguage,
        verbatimSegments,
        requestedSongLanguage,
        request,
      })
    }),
  }
}

const EXPLICIT_VIDEO_REQUESTS = [
  /\b(?:hazme|hacedme|generame|genérame|creame|créame)\b[^.!?\n]*\b(?:video|vídeo|clip)\b/i,
  /\b(?:haz|haced|genera|generad|crea|cread|lanza|lanzad|renderiza|renderizad|encola|encolad)\b[^.!?\n]*\b(?:video|vídeo|clip)\b/i,
  /\b(?:quiero|quisiera)\s+que\s+(?:me\s+)?(?:hagas|generes|crees|lances|pongas\s+en\s+marcha|env[ií]es)\b[^.!?\n]*\b(?:video|vídeo|clip)\b/i,
  /\b(?:puedes|podr[ií]as)\s+(?:hacerme|generarme|crearme|lanzar|poner\s+en\s+marcha|enviar)\b[^.!?\n]*\b(?:video|vídeo|clip)\b/i,
  /\b(?:ponme|pones|pon|poned)\b[^.!?\n]*\ben\s+marcha\b[^.!?\n]*\b(?:video|vídeo|clip)\b/i,
  /\b(?:pon|poned)\b[^.!?\n]*\b(?:video|vídeo|clip)\b[^.!?\n]*\b(?:en\s+marcha|a\s+generar|en\s+cola)\b/i,
  /\b(?:manda|mandad|env[ií]a|enviad)\b[^.!?\n]*\b(?:video|vídeo|clip)\b[^.!?\n]*\b(?:cola|generaci[oó]n)\b/i,
  /\b(?:make|create|generate|render|launch|start|queue)\b[^.!?\n]*\b(?:video|clip)\b/i,
  /\b(?:video|v[ií]deo|clip)\b[^.!?\n]*\b(?:gen[eé]ralo|l[aá]nzalo|enc[oó]lalo|ejec[uú]talo|render[ií]zalo|generate\s+it|launch\s+it|start\s+it|queue\s+it)\b/i,
]

const NEGATED_VIDEO_REQUEST = /\b(?:no|sin|don['’]?t|do\s+not)\b[^.!?\n]{0,32}\b(?:hagas|generes|crees|lances|encoles|hacer|generar|crear|lanzar|encolar|make|create|generate|render|launch|start|queue)\b/i

const EXPLICIT_CANCEL_REQUESTS = [
  /\b(?:cancela|cancelad|cancelar|parad|det[eé]n|detened)\b[^.!?\n]*\b(?:tarea|trabajo|job|cola|generaci[oó]n|v[ií]deo|video|clip)\b/i,
  // "para" is also the Spanish preposition ("pasos para generar un vídeo").
  // Treat it as the imperative of parar only at a sentence start and only
  // when the object is a job, never media or an infinitive.
  /(?:^|[.!?;]\s*)(?:por favor[, ]+)?para\b(?:\s+(?:ya|ahora))?\s+(?:el|la|este|esta|esa)?\s*(?:tarea|trabajo|job|cola|generaci[oó]n)\b/i,
  /\b(?:parad|det[eé]n)\b[^.!?\n]*\b(?:lo que est[aá] (?:generando|renderizando|en cola|corriendo))\b/i,
  /(?:^|[.!?;]\s*)(?:por favor[, ]+)?para\b[^.!?\n]{0,24}\blo que est[aá] (?:generando|renderizando|en cola|corriendo)\b/i,
  /\b(?:cancel|stop|abort)\b[^.!?\n]*\b(?:task|job|queue|generation|video|clip|active)\b/i,
]
const NEGATED_CANCEL_REQUEST = /\b(?:no|sin|don['’]?t|do\s+not)\b[^.!?\n]{0,24}\b(?:cancel|cancela|canceles|pares|detengas|stop|abort)\b/i

function requestLooksLikeStudioGeneration(text: string): boolean {
  // Quoted cancel/retry language inside a generate command is scene text,
  // not permission to kill or relaunch the active GPU job.
  return isExplicitVideoGenerationRequest(text)
    || isExplicitImageGenerationRequest(text)
    || isExplicitAudioGenerationRequest(text)
    || isExplicit3dGenerationRequest(text)
    || isExplicitSfxGenerationRequest(text)
}

function hasTaskControlOutsideSceneText(text: string, patterns: RegExp[]): boolean {
  // Only the derived classifier input is masked. Never edit the submitted prompt.
  const unquoted = text.replace(/"(?:\\.|[^"\\])*"|“[^”]*”|«[^»]*»|(?<!\w)'[^']*'(?!\w)|‘[^’]*’/gu, ' ')
  const controlText = requestLooksLikeStudioGeneration(unquoted) ? unquoted : text
  return controlText.split(/[.!?;\n]+/).some(part => {
    const clause = part.trim()
    return patterns.some(pattern => {
      const match = pattern.exec(clause)
      // A leading task command, or one in a later sentence, keeps authority.
      // Within a generation clause, later task words describe the scene.
      return match !== null && !requestLooksLikeStudioGeneration(clause.slice(0, match.index))
    })
  })
}

export function isExplicitCancelRequest(request: string): boolean {
  const text = request.trim()
  if (!text || NEGATED_CANCEL_REQUEST.test(text) || isHowToGenerateQuestion(text)) return false
  return hasTaskControlOutsideSceneText(text, EXPLICIT_CANCEL_REQUESTS)
}

const EXPLICIT_RETRY_REQUESTS = [
  /\b(?:reintenta|reintentad|reintentar|repite|repetid)\b[^.!?\n]*\b(?:tarea|trabajo|job|generaci[oó]n|fallo|fallida|cancelada|interrumpida)\b/i,
  /\b(?:retry|try\s+again)\b[^.!?\n]*\b(?:task|job|generation|failed|cancelled|interrupted)\b/i,
]
const NEGATED_RETRY_REQUEST = /\b(?:no|sin|don['’]?t|do\s+not)\b[^.!?\n]{0,24}\b(?:reintent|repet|retry|try\s+again)\b/i

export function isExplicitRetryRequest(request: string): boolean {
  const text = request.trim()
  if (!text || NEGATED_RETRY_REQUEST.test(text) || isHowToGenerateQuestion(text)) return false
  return hasTaskControlOutsideSceneText(text, EXPLICIT_RETRY_REQUESTS)
}

export function isExplicitVideoGenerationRequest(request: string): boolean {
  const text = request.trim()
  if (!text || NEGATED_VIDEO_REQUEST.test(text) || isHowToGenerateQuestion(text)) return false
  return EXPLICIT_VIDEO_REQUESTS.some(pattern => pattern.test(text))
}

export function isResumePreparedStudioVideoRequest(request: string): boolean {
  const text = request.trim()
  if (!text || NEGATED_VIDEO_REQUEST.test(text) || isHowToGenerateQuestion(text)) return false
  const match = text.match(
    /\b(?:genera|generad|lanza|lanzad|encola|encolad|env[ií]a|enviad|start|queue|launch)\b[^.!?\n]{0,24}\b(?:el|la|este|esta|the)\s+(?:video|v[ií]deo|clip)\b(.*)$/i,
  )
  if (!match) return false
  const leftover = match[1]
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[¿?¡!.,:;]/g, ' ')
    .replace(/\b(?:por favor|please|ya|ahora|now)\b/g, ' ')
    .replace(/\s+/g, '')
  return leftover.length === 0
}

const EXPLICIT_IMAGE_REQUESTS = [
  /\b(?:hazme|hacedme|generame|genérame|creame|créame)\b[^.!?\n]*\b(?:imagen|im[aá]genes|foto|fotos|retrato|ilustraci[oó]n)\b/i,
  /\b(?:haz|haced|genera|generad|crea|cread|lanza|lanzad|encola|encolad)\b[^.!?\n]*\b(?:imagen|im[aá]genes|foto|fotos|retrato|ilustraci[oó]n)\b/i,
  /\b(?:quiero|quisiera)\s+que\s+(?:me\s+)?(?:hagas|generes|crees|lances)\b[^.!?\n]*\b(?:imagen|foto|retrato)\b/i,
  /\b(?:make|create|generate|render|queue)\b[^.!?\n]*\b(?:image|picture|photo|portrait|illustration)\b/i,
]

export function isExplicitImageGenerationRequest(request: string): boolean {
  const text = request.trim()
  if (!text || NEGATED_VIDEO_REQUEST.test(text) || isHowToGenerateQuestion(text)) return false
  if (isExplicitVideoGenerationRequest(text)) return false
  return EXPLICIT_IMAGE_REQUESTS.some(pattern => pattern.test(text))
}

const EXPLICIT_AUDIO_GENERATION_REQUESTS = [
  /\b(?:gen[eé]ra(?:la|lo|r|d|me)?|crea(?:la|lo|r|d|me)?|lanza(?:la|lo|r|d)?|encola(?:la|lo|r|d)?|ejec[uú]ta(?:la|lo|r|d|me)?)\b[^.!?\n]{0,120}\b(?:audio|canci[oó]n|m[uú]sica|voz|speech)\b/i,
  /\b(?:make|create|generate|render|queue|start|launch|run|execute)\b[^.!?\n]{0,120}\b(?:audio|song|music|voice|speech|track)\b/i,
  /\b(?:audio|canci[oó]n|m[uú]sica|voz|speech)\b[^.!?\n]{0,160}\b(?:gen[eé]ra(?:la|lo|r|d|me)?|l[aá]nza(?:la|lo|r|d)?|enc[oó]la(?:la|lo|r|d)?)\b/i,
  /\b(?:audio|song|music|voice|speech|track)\b[^.!?\n]{0,160}\b(?:make|create|generate|render|queue|start|launch|run|execute)\b/i,
]
const STUDIO_AUDIO_CONTEXT = [
  /\bstudio\s*(?:(?:→|->|›|\/|-)\s*)?(?:audio|music|m[uú]sica)\b/i,
  /\b(?:audio|song|music|voice|speech|canci[oó]n|m[uú]sica|voz)\b[^.!?\n]{0,80}\b(?:in|from|through|en|del|de)\s+(?:the\s+|el\s+|la\s+)?studio\b/i,
  /\baudio\s+(?:de|del|en)\s+studio\b/i,
  /\b(?:pestaña|tab|secci[oó]n|modo|panel|formulario)\s+(?:de\s+)?audio\b/i,
]

export function isExplicitAudioGenerationRequest(request: string): boolean {
  const text = request.trim()
  if (!text || NEGATED_VIDEO_REQUEST.test(text) || MUSIC_VIDEO_CONTEXT.test(text)) return false
  if (isHowToGenerateQuestion(text) || isExplicitSfxGenerationRequest(text)) return false
  if (!STUDIO_AUDIO_CONTEXT.some(pattern => pattern.test(text))) return false
  return EXPLICIT_AUDIO_GENERATION_REQUESTS.some(pattern => pattern.test(text))
}

const EXPLICIT_SFX_REQUESTS = [
  /\b(?:efectos?(?:\s+de\s+sonido)?|sfx|sound effects?|sonidos?)\b/i,
]
const EXPLICIT_SFX_GENERATE = [
  /\b(?:genera(?:r|d|me)?|crea(?:r|d|me|ndo)?|hazme|hacedme|lanza(?:r|d)?|encola(?:r|d)?|make|creat(?:e|ing)|generat(?:e|ing)|queue)\b/i,
]
const GAME_SFX_HINT = /\b(?:vampire\s*survivors|oleadas?|horde|twin[\s-]?stick|arcade|juego|game)\b/i

const EXPLICIT_3D_REQUESTS = [
  /\b(?:hazme|hacedme|generame|genérame|creame|créame|haz|haced|genera|generad|crea|cread|lanza|lanzad)\b[^.!?\n]*\b(?:modelo|objeto|asset|malla)?\s*3d\b/i,
  /\b(?:make|create|generate|queue)\b[^.!?\n]*\b3d\s*(?:model|object|asset|mesh)\b/i,
  /\bhunyuan\s*3d\b/i,
]

export function isExplicit3dGenerationRequest(request: string): boolean {
  const text = request.trim()
  if (!text || NEGATED_VIDEO_REQUEST.test(text) || isHowToGenerateQuestion(text)) return false
  if (isExplicitVideoGenerationRequest(text) || isExplicitImageGenerationRequest(text) || isExplicitSfxGenerationRequest(text)) return false
  return EXPLICIT_3D_REQUESTS.some(pattern => pattern.test(text))
}

const MUSIC_VIDEO_CONTEXT = /\b(?:videoclip|videoclips|music\s*videos?|clip\s+musical|canci[oó]n\s+visual)\b/i
const MUSIC_VIDEO_STAGE_REQUESTS = [
  /\b(?:prepara|preparad|preparar|abre|abrid|carga|cargad|monta|montad|montar)\b[^.!?\n]*\b(?:videoclip|videoclips|music\s*videos?|clip\s+musical)\b/i,
  /\b(?:hazme|hacedme|crea|cread|creame|créame)\b[^.!?\n]*\b(?:videoclip|music\s*video|clip\s+musical)\b/i,
]
const MUSIC_VIDEO_START_REQUESTS = [
  /\b(?:l[aá]nzalo|lanzarlo|in[ií]cialo|iniciarlo|arr[aá]ncalo|arrancarlo|ejec[uú]talo|ejecutarlo|enc[oó]lalo|encolarlo)\b/i,
  /\b(?:l[aá]nza|inicia|arranca|ejecuta|genera|encola)\b[^.!?\n]*\b(?:videoclip|music\s*video|clip\s+musical|producci[oó]n\s+musical)\b/i,
  /\b(?:hazme|hacedme|crea|cread|creame|créame)\b[^.!?\n]*\b(?:videoclip|music\s*video|clip\s+musical)\b/i,
]
const NEGATED_MUSIC_VIDEO_PRODUCTION = /\b(?:(?:todav[ií]a|a[uú]n)\s+no|no)\s+(?:(?:quiero|queremos)\s+que\s+)?(?:(?:lo|la|el)\s+)?(?:prepares?|preparar|montes?|montar|inicies?|iniciar|arranques?|arrancar|ejecutes?|ejecutar|generes?|generar|encoles?|encolar)\b[^.!?\n]{0,48}\b(?:el\s+)?(?:videoclip|music\s*video|clip\s+musical)\b/i

function inferMusicVideoContext(text: string, history: ExampleConversation[]): boolean {
  if (MUSIC_VIDEO_CONTEXT.test(text)) return true
  return [...history].reverse().some(entry => MUSIC_VIDEO_CONTEXT.test(entry.text))
}

export function isExplicitMusicVideoStageRequest(request: string): boolean {
  const text = request.trim()
  if (!text || NEGATED_VIDEO_REQUEST.test(text) || NEGATED_MUSIC_VIDEO_PRODUCTION.test(text) || COMIC_LAUNCH_HOW.test(text)) return false
  return MUSIC_VIDEO_STAGE_REQUESTS.some(pattern => pattern.test(text))
}

export function isExplicitMusicVideoStartRequest(request: string, history: ExampleConversation[] = []): boolean {
  const text = request.trim()
  if (!text || NEGATED_VIDEO_REQUEST.test(text) || NEGATED_MUSIC_VIDEO_PRODUCTION.test(text) || COMIC_LAUNCH_HOW.test(text)) return false
  if (!MUSIC_VIDEO_START_REQUESTS.some(pattern => pattern.test(text))) return false
  return inferMusicVideoContext(text, history)
}

export function isExplicitSfxGenerationRequest(request: string): boolean {
  const text = request.trim()
  if (!text || NEGATED_VIDEO_REQUEST.test(text)) return false
  return EXPLICIT_SFX_REQUESTS.some(pattern => pattern.test(text))
    && EXPLICIT_SFX_GENERATE.some(pattern => pattern.test(text))
}

const COMIC_LAUNCH_HOW = /\b(?:c[oó]mo\s+(?:lo|la|las|los|puedo|se|lanz\w*|gener\w*|dibuj\w*|render\w*)\b|how(?:\s+do(?:\s+i)?)?)\b/i
const COMIC_LAUNCH_COMMAND = [
  /\b(?:l[aá]nzalo|dib[uú]jalo|p[ií]ntalo|generalo|regeneralo|render[ií]zalo)\b/i,
  /\b(?:l[aá]nza|dibuja|pinta|genera|regenera|render(?:iza)?)\b[^.!?\n]*\b(?:c[oó]mic|im[aá]genes?|vi[nñ]etas?|paneles?|p[aá]gina|artwork|dibujos?)\b/i,
  /\b(?:reintenta|reanuda|contin[uú]a)\b[^.!?\n]*\b(?:c[oó]mic|vi[nñ]etas?|fallid|pendientes|lote)\b/i,
  /\b(?:generate|regenerate|draw|render|launch|retry|resume)\b[^.!?\n]*\b(?:comic|panels?|page|artwork|failed)\b/i,
]

function comicPanelTarget(
  request: string,
  history: ExampleConversation[],
): { pageNumber: number; panelNumber: number } | null {
  if (NEGATED_VIDEO_REQUEST.test(request) || COMIC_LAUNCH_HOW.test(request)) return null
  if (!/\b(?:genera|regenera|dibuja|pinta|render(?:iza)?|generate|regenerate|draw|render)\b/i.test(request)) return null
  const panel = request.match(/\b(?:vi[nñ]eta|panel)\s*(?:n(?:[úu]mero|[º°])?\s*)?#?\s*(\d{1,2})\b/i)
  if (!panel || !inferComicContext(request, history)) return null
  const page = request.match(/\bp[aá]gina\s*(?:n(?:[úu]mero|[º°])?\s*)?#?\s*(\d{1,2})\b/i)
  return {
    pageNumber: Math.max(1, Number(page?.[1] || 1)),
    panelNumber: Math.max(1, Number(panel[1])),
  }
}

const HOW_TO_GENERATE = [
  /\b(?:c[oó]mo(?:\s+(?:lo|la|las|los|puedo|se))?\s+(?:genero|generar|lanzo|lanzar|creo|crear|hago|hacer)|how\s+(?:can|do)\s+(?:i|we|you)\s+(?:generate|create|launch|start|make)|how\s+do\s+i\s+(?:generate|create|launch|start|make))\b/i,
  /\bhow\s+to\s+(?:generate|create|launch|start|make)\b/i,
  /\b(?:explain|describe|tell\s+me|show(?:\s+me)?|can\s+you\s+(?:explain|describe|tell\s+me|show\s+me))\b[^.!?\n]{0,96}\b(?:how\s+(?:to|do(?:\s+i)?)|steps?(?:\s+to)?|(?:what|which)\s+happens)\b/i,
  /\b(?:what|which)\s+(?:model|provider|steps?)\b[^.!?\n]{0,160}\b(?:generate|create|launch|start|make)\b/i,
  /\b(?:before\s+i\s+(?:generate|create|launch|start|make)|what\s+(?:should|do)\s+i\s+(?:configure|set|know|check|prepare))\b/i,
  /\b(?:dime|expl[ií]came|descr[ií]beme|mu[eé]strame)\b[^.!?\n]{0,96}\b(?:c[oó]mo|pasos?(?:\s+para)?)\b/i,
  /\b(?:qu[eé])\s+pasos?\b[^.!?\n]{0,160}\b(?:gener|cre|lanz)/i,
  /\b(?:antes\s+de\s+(?:generar|crear|lanzar)|qu[eé]\s+(?:debo|deber[ií]a)\s+(?:configurar|saber|preparar))\b/i,
  // Educational stop/cancel questions must not kill the active GPU job.
  /\bhow\s+(?:can|do|would|should)\s+(?:i|we|you)\s+(?:stop|cancel|abort)\b/i,
  /\bhow\s+to\s+(?:stop|cancel|abort)\b/i,
  /\bwhen\s+(?:should|do|can|would)\s+(?:i|we|you)\s+(?:stop|cancel|abort)\b/i,
  /\bshould\s+(?:i|we)\s+(?:stop|cancel|abort)\b/i,
  // Capability questions cover cancel and retry. "Can you cancel" stays a command.
  // Anchor these additions to the request opening, not a caption inside a prompt.
  /^(?:can|could|may)\s+(?:i|we)\s+(?:please\s+)?(?:stop|cancel|abort|retry|try\s+again)\b/i,
  /^where\s+(?:do|can|should|would)\s+(?:i|we|you)\s+(?:stop|cancel|abort|retry|try\s+again)\b/i,
  /^is\s+there\s+a\s+(?:way|button|option|control)\s+to\s+(?:stop|cancel|abort|retry|try\s+again)\b/i,
  /\b(?:what|why)\b[^.!?\n]{0,80}\b(?:stop|cancel|abort)\b/i,
  /\b(?:explain|describe|tell\s+me)\b[^.!?\n]{0,96}\b(?:stop|cancel|abort)\b/i,
  /\b(?:c[oó]mo(?:\s+(?:lo|la|las|los|puedo|se))?\s+(?:paro|parar|cancelo|cancelar|detengo|detener))\b/i,
  /\b(?:cu[aá]ndo|por\s+qu[eé]|qu[eé]\s+pasa)\b[^.!?\n]{0,80}\b(?:paro|parar|cancelo|cancelar|detengo|detener|stop|cancel)\b/i,
  /\b(?:puedo|podemos|podr[ií]a)\s+(?:cancelar|parar|detener)\b/i,
  /\b(?:debo|deber[ií]a)\s+(?:cancelar|parar|detener)\b/i,
  /^(?:¿\s*)?d[oó]nde\b[^.!?\n]{0,80}\b(?:paro|parar|cancelo|cancelar|detengo|detener|reintento|reintentar|repite|repetir|stop|cancel|retry)\b/i,
  /^(?:¿\s*)?(?:hay|existe)\s+(?:(?:alguna?|un|una)\s+)?(?:forma|manera|modo|bot[oó]n|opci[oó]n)\s+(?:de|para)\s+(?:cancelar|parar|detener|reintentar|repetir)\b/i,
  // Educational retry questions must not relaunch a failed GPU job.
  /\bhow\s+(?:can|do|would|should)\s+(?:i|we|you)\s+(?:retry|try\s+again)\b/i,
  /\bhow\s+to\s+(?:retry|try\s+again)\b/i,
  /\bwhen\s+(?:should|do|can|would)\s+(?:i|we|you)\s+(?:retry|try\s+again)\b/i,
  /\bshould\s+(?:i|we)\s+(?:retry|try\s+again)\b/i,
  /\b(?:what|why)\b[^.!?\n]{0,80}\b(?:retry|try\s+again)\b/i,
  /\b(?:explain|describe|tell\s+me)\b[^.!?\n]{0,96}\b(?:retry|try\s+again)\b/i,
  /\b(?:c[oó]mo(?:\s+(?:lo|la|las|los|puedo|se))?\s+(?:reintento|reintentar|repite|repetir))\b/i,
  /\b(?:cu[aá]ndo|por\s+qu[eé]|qu[eé]\s+pasa)\b[^.!?\n]{0,80}\b(?:reintento|reintentar|repite|repetir|retry)\b/i,
  /\b(?:puedo|podemos|podr[ií]a)\s+(?:reintentar|repetir)\b/i,
  /\b(?:debo|deber[ií]a)\s+(?:reintentar|repetir)\b/i,
  // UI-label questions mention "generate video" without being a launch command.
  /\bwhat\s+does\b[^.!?\n]{0,80}\b(?:the\s+)?(?:generate|genera|launch|start)\b/i,
  /^how\s+does\b[^.!?\n]{0,80}\b(?:the\s+)?(?:generate|genera|launch|start)\b/i,
  /^what\s+is\b[^.!?\n]{0,80}\b(?:the\s+)?(?:generate\s+video|generate\s+button|video\s+generation|generation\s+workflow)\b/i,
  /\btell\s+me\s+about\b[^.!?\n]{0,64}\b(?:the\s+)?(?:generate\s+video|video\s+generation|generation\s+workflow)\b/i,
  /\bexpli(?:ca|came)\b[^.!?\n]{0,80}\b(?:qu[eé]\s+)?(?:significa|hace)\b[^.!?\n]{0,48}\b(?:genera|generate)\b/i,
  /\bqu[eé]\s+hace\b[^.!?\n]{0,80}\b(?:el\s+)?(?:bot[oó]n\s+)?(?:genera|generate)\b/i,
  /^(?:¿\s*)?qu[eé]\s+(?:es|significa)\b[^.!?\n]{0,80}\b(?:el\s+)?(?:bot[oó]n\s+)?(?:genera|generate)\b/i,
  /^(?:¿\s*)?c[oó]mo\s+funciona\b[^.!?\n]{0,80}\b(?:el\s+)?(?:bot[oó]n\s+)?(?:genera|generate)\b/i,
]

// A real launch clause: verb plus a Studio medium in the same sentence.
// Bare start/create/make must not disable how-to for a later question
// ("Start over. How do I generate a video?").
const OPENS_WITH_GENERATION_COMMAND = /^(?:¿\s*)?(?:(?:por favor|please)[, ]+)?(?:haz(?:me)?|haced(?:me)?|genera(?:me|d)?|gen[eé]rame|crea(?:me|d)?|cr[eé]ame|lanza(?:d)?|encola(?:d)?|renderiza(?:d)?|make|create|generate|render|launch|start|queue)\b[^.!?\n]{0,200}\b(?:v[ií]deos?|clips?|imagen(?:es)?|fotos?|retratos?|ilustraci[oó]n(?:es)?|images?|pictures?|photos?|portraits?|illustrations?|audio|canciones?|canci[oó]n|m[uú]sica|songs?|music|voices?|speech|tracks?|voz(?:es)?|3d)\b/i

// Spoken filler before a real how-to. Do not unanchor the ^ patterns:
// a caption inside the same generate sentence must stay a launch command.
const HOW_TO_SPOKEN_PREFIX = /^(?:¿\s*)?(?:(?:hey|hi|hello|wait|ok|okay|so|um+|please|por\s+favor|oye|bueno|mira)[,.]?\s+)+/i

function howToQuestionClauses(text: string): string[] {
  const window = text.slice(0, 240)
  // Only clause windows: the raw 240-character span would let unanchored
  // "how to make" inside a later generate sentence classify the whole turn
  // as educational ("Start over. Generate a video about how to make pasta").
  // Do not split on newlines: a caption can wrap without becoming a new request.
  return window.split(/[.!?]+/).map(clause => clause.replace(HOW_TO_SPOKEN_PREFIX, '').trim()).filter(Boolean)
}

export function isHowToGenerateQuestion(request: string): boolean {
  const text = request.trim()
  if (!text) return false
  // Classify from the opening window so a long explanation after
  // "how do I generate a video?" stays educational. A later command
  // after 240 characters is treated as a separate request.
  const clauses = howToQuestionClauses(text)
  // The first clause is the user intent. If it is already a generate
  // command, later !/? fragments are scene text, not a product question.
  if (clauses[0] && OPENS_WITH_GENERATION_COMMAND.test(clauses[0])) return false
  return clauses.some(part => {
    if (OPENS_WITH_GENERATION_COMMAND.test(part)) return false
    return HOW_TO_GENERATE.some(pattern => pattern.test(part))
  })
}

const LABS_INVENTORY = /(?:¿\s*)?(?:qu[eé]\s+puedes\s+hacer|what\s+can\s+you\s+do)(?:\s+(?:en|in|con|with))?\s+(?:el\s+)?(?:series\s+lab|story\s+lab)/i

export function isLabsInventoryQuestion(request: string): boolean {
  const text = request.trim()
  if (!text || text.length > 240) return false
  return LABS_INVENTORY.test(text)
}

const EDITORIAL_COMMIT_TYPES = new Set([
  'apply_story_proposal',
  'approve_story_section',
  'approve_story_visuals',
  'commit_series_canon',
])
const EXPLICIT_EDITORIAL_COMMIT = /\b(?:aplica(?:r|d|me)?|acepta(?:r|d|me)?|aprueba(?:r|d|me)?|sella(?:r|d)?|marca(?:r)?\s+revisado|usa(?:r)?\s+esta\s+toma|apply|accept|approve|commit)\b/i

export function requestAuthorizesEditorialCommit(request: string): boolean {
  return EXPLICIT_EDITORIAL_COMMIT.test(request.trim())
}

export function isComicLaunchHowQuestion(request: string, history: ExampleConversation[] = []): boolean {
  const text = request.trim()
  if (!text || !COMIC_LAUNCH_HOW.test(text)) return false
  if (!/\b(?:l[aá]nz|dibuj|pint|genera|render|launch|draw)/i.test(text)) return false
  return inferComicContext(text, history)
}

function comicGenerateIntent(request: string): Pick<AgentGenerateComicAction, 'scope' | 'pages' | 'pilot' | 'biographyReview'> {
  const text = request.trim()
  const pilot = /\b(?:piloto|p[aá]gina\s+piloto|s[oó]lo\s+la\s+primera\s+p[aá]gina)\b/i.test(text)
  const failed = /\b(?:fallidas?|reintenta(?:r)?\s+las\s+fallidas?|errores\s+del\s+c[oó]mic)\b/i.test(text)
  const all = /\b(?:regenera|desde\s+cero|de\s+nuevo)\b[^.!?\n]{0,40}\b(?:todas|im[aá]genes|vi[nñ]etas)\b/i.test(text)
  const pageMatch = text.match(/\bp[aá]ginas?\s+(\d+(?:\s*(?:,|y|and)\s*\d+)*)/i)
  const pages = pageMatch
    ? [...pageMatch[1].matchAll(/\d+/g)].map(match => Number(match[0])).filter(value => value >= 1)
    : (pilot ? [1] : [])
  return {
    scope: all ? 'all' : failed ? 'failed' : 'missing',
    pages,
    pilot,
    biographyReview: /\b(?:revisi[oó]n\s+factual|hechos\s+confirmados|biography_review)\b/i.test(text),
  }
}

export function isExplicitComicArtworkRequest(request: string, history: ExampleConversation[] = []): boolean {
  const text = request.trim()
  if (!text || NEGATED_VIDEO_REQUEST.test(text) || COMIC_LAUNCH_HOW.test(text)) return false
  if (!COMIC_LAUNCH_COMMAND.some(pattern => pattern.test(text))) return false
  return inferComicContext(text, history)
}

function inferComicContext(text: string, history: ExampleConversation[]): boolean {
  if (/\b(?:c[oó]mics?|vi[nñ]etas?|tebeo)\b/i.test(text)) return true
  // An assistant's general app inventory is not a user-selected comic context.
  // An explicit Studio request also takes precedence over an older comic turn.
  const studioContext = /\b(?:studio|flux|hunyuan(?:3d)?|(?:image|video)\s+(?:task|model|generation))\b/i
  if (studioContext.test(text)) return false
  const latestStudio = [...history].reverse().findIndex(entry => entry.role === 'user' && studioContext.test(entry.text))
  const recent = latestStudio < 0 ? history : history.slice(history.length - latestStudio)
  return [...recent].reverse().some(entry => (
    entry.role === 'user' && /\b(?:c[oó]mics?|vi[nñ]etas?|tebeo)\b/i.test(entry.text)
  ))
}

function comicCreateFallback(request: string): AgentCreateComicAction | undefined {
  if (!/\b(?:hazme|hacedme|crea(?:me)?|cread|crear|make|create)\b[^.!?\n]{0,120}\b(?:c[oó]mic|tebeo)\b/i.test(request)) return undefined
  const spanishRequest = /\b(?:espa[nñ]ol|castellano)\b/i.test(request)
  const lng = spanishRequest ? 'es' as const : contentLanguageForUi().code
  const exactTitle = request.match(/\b(?:c[oó]mic|tebeo)\b[^.!?\n]{0,80}\btitulad[oa]\s+(?:exactamente\s+)?["“]([^"”]+)["”]/i)?.[1]?.trim()
  const topic = request.match(/\b(?:sobre|acerca\s+de)\s+([^.!?\n]+)/i)?.[1]?.trim()
    || request.match(/\b(?:c[oó]mic|tebeo)\s+de\s+([^.!?\n]+)/i)?.[1]?.trim()
    || i18n.t('comics:scaffold.topic', { lng })
  const pageCount = Math.min(24, Math.max(1, Number(request.match(/\b(\d{1,2})\s+p[aá]ginas?\b/i)?.[1] || 1)))
  const panelsPerPage = Math.min(12, Math.max(1, Number(request.match(/\b(\d{1,2})\s+vi[nñ]etas?[^.!?\n]{0,40}\bpor\s+p[aá]gina\b/i)?.[1] || 4)))
  const title = exactTitle || topic.slice(0, 100) || i18n.t('comics:scaffold.newComic', { lng })
  const pages: AgentComicPage[] = Array.from({ length: pageCount }, (_, pageIndex) => ({
    title: i18n.t('comics:scaffold.page', { lng, number: pageIndex + 1 }),
    stage: i18n.t('comics:scaffold.stage', { lng, number: pageIndex + 1, total: pageCount }),
    panels: Array.from({ length: panelsPerPage }, (_, panelIndex) => ({
      caption: i18n.t('comics:scaffold.caption', { lng, page: pageIndex + 1, panel: panelIndex + 1 }),
      dialogue: '',
      sfx: '',
      scene: i18n.t('comics:scaffold.scene', {
        lng,
        topic,
        panel: panelIndex + 1,
        page: pageIndex + 1,
      }),
    })),
  }))
  return {
    type: 'create_comic',
    title,
    synopsis: topic,
    language: spanishRequest ? 'Español' : contentLanguageForUi().language,
    styleName: i18n.t('comics:scaffold.styleName', { lng }),
    characters: [],
    panels: [],
    pages,
    imageProvider: 'profile',
    imageModel: '',
    factualBiography: /\b(?:biograf[ií]a|biogr[aá]fico|vida\s+de)\b/i.test(request),
  }
}

/**
 * The LLM remains the planner, but an unmistakable user command must not turn
 * into a clarification loop. Repair that one high-value intent locally with
 * conservative defaults. This is deliberately narrow: questions such as
 * “how do I generate a video?” and negated requests remain read-only.
 */
export async function reconcileAgentTurnWithRequest(
  request: string,
  turn: AgentTurn,
  history: ExampleConversation[] = [],
): Promise<AgentTurn> {
  const { reconcileStoryVisualRequest, isComicVisualContext } = await import('./storyVisualRequest')
  if (isComicVisualContext(request)) turn = { ...turn, actions: turn.actions.filter(action => action.type !== 'generate_story_visuals') }
  const storyVisualTurn = reconcileStoryVisualRequest(request, turn)
  if (storyVisualTurn) return storyVisualTurn
  const programmaticTurn = reconcileProgrammaticVideoRequest(request, turn)
  if (programmaticTurn) return programmaticTurn
  const { maybeExampleTurn } = await import('./agentExamples')
  const exactEpisodeTitle = request.match(/\bepisodio\s+titulad[oa]\s+(?:exactamente\s+)?["“]([^"”]+)["”]/i)?.[1]?.trim()
  const preserveExactEpisodeTitle = (candidate: AgentTurn): AgentTurn => exactEpisodeTitle
    ? {
        ...candidate,
        actions: candidate.actions.map(action => action.type === 'create_series_episode'
          ? { ...action, episodeTitle: exactEpisodeTitle }
          : action),
      }
    : candidate
  turn = preserveExactEpisodeTitle(turn)
  if (isComicLaunchHowQuestion(request, history)) {
    return {
      reply: [
        i18n.t('wizard:replies.comicLaunchNoButton'),
        i18n.t('wizard:replies.comicDrawIsGenerateAll'),
        i18n.t('wizard:replies.comicLaunchGpu'),
      ].join('\n\n'),
      actions: [{ type: 'open_tab', tab: 'comics' }],
    }
  }
  if (isHowToGenerateQuestion(request)) {
    return {
      ...turn,
      actions: turn.actions.filter(action => (
        action.type === 'open_tab'
        || action.type === 'open_story_section'
        || action.type === 'open_series_section'
      )),
    }
  }
  if (isResumePreparedStudioVideoRequest(request)) {
    const existing = turn.actions.find(
      (action): action is AgentPrepareVideoAction => action.type === 'prepare_video',
    )
    const state = useStore.getState()
    const studioPrompt = state.generationMode === 'video'
      ? String(state.params.prompt || '').trim()
      : String(state.savedPromptPerMode?.video || '').trim()
    const prompt = existing?.prompt.trim() || studioPrompt
    if (!prompt) {
      return {
        reply: i18n.t('wizard:replies.studioNoPreparedPrompt'),
        actions: [{ type: 'open_tab', tab: 'studio' }],
      }
    }
    const prepare: AgentPrepareVideoAction = existing || {
      type: 'prepare_video',
      prompt,
      durationSeconds: state.generationMode === 'video' ? state.durationSeconds : undefined,
      resolutionPreset: state.generationMode === 'video' ? state.resolutionPreset : undefined,
      aspectRatio: state.generationMode === 'video' ? state.aspectRatio : undefined,
    }
    return {
      reply: i18n.t('wizard:replies.queuePreparedStudioVideo'),
      actions: [prepare, { type: 'start_generation', confirm: true }],
    }
  }
  const exampleTurn = maybeExampleTurn(request, turn, history)
  if (exampleTurn) return preserveExactEpisodeTitle(exampleTurn)
  const rhythmic3dWorkflow = turn.actions.find(
    (action): action is AgentCreateRhythmic3dVideoAction => action.type === 'create_rhythmic_3d_video',
  )
  if (rhythmic3dWorkflow) {
    return {
      reply: i18n.t('wizard:replies.rhythmic3dPlan'),
      actions: [rhythmic3dWorkflow],
    }
  }
  if (isLabsInventoryQuestion(request)) {
    return { ...turn, actions: [] }
  }
  if (!requestAuthorizesEditorialCommit(request)) {
    const actions = turn.actions.filter(action => !EDITORIAL_COMMIT_TYPES.has(action.type))
    if (actions.length !== turn.actions.length) turn = { ...turn, actions }
  }
  const targetedComicPanel = comicPanelTarget(request, history)
  if (targetedComicPanel) {
    return {
      reply: i18n.t('wizard:replies.regenerateOnePanel', {
        panel: targetedComicPanel.panelNumber,
        page: targetedComicPanel.pageNumber,
      }),
      actions: [{
        type: 'generate_comic_panel',
        pageNumber: targetedComicPanel.pageNumber,
        panelNumber: targetedComicPanel.panelNumber,
        confirm: true,
      }],
    }
  }
  const plannedComic = turn.actions.find((action): action is AgentCreateComicAction => action.type === 'create_comic')
    || comicCreateFallback(request)
  const compoundComicRender = Boolean(plannedComic) && /\b(?:genera|dibuja|pinta|render(?:iza)?|generate|draw|render)\b[^.!?\n]*\b(?:im[aá]genes|artwork|vi[nñ]etas?|paneles?)\b/i.test(request)
  if (isExplicitComicArtworkRequest(request, history) || compoundComicRender) {
    const create = plannedComic
    const requestedMiniMax = /\bminimax\b/i.test(request)
    const requestedLocal = /\b(?:proveedor|modelo|generador)\s+local\b|\b(?:local|hocuspocus|maestro)\s+(?:provider|model|image\s+provider)\b/i.test(request)
    const requestedProvider = requestedMiniMax ? 'minimax' as const : requestedLocal ? 'maestro' as const : 'keep' as const
    const intent = comicGenerateIntent(request)
    const generate: AgentGenerateComicAction = {
      type: 'generate_comic',
      imageProvider: requestedProvider,
      imageModel: requestedMiniMax ? 'image-01' : '',
      scope: intent.scope,
      pages: intent.pages,
      pilot: intent.pilot,
      biographyReview: intent.biographyReview,
      confirm: true,
    }
    const comicDrawScope = intent.pilot
      ? i18n.t('wizard:replies.comicPilotPage')
      : intent.scope === 'failed'
        ? i18n.t('wizard:replies.comicFailedPanels')
        : i18n.t('wizard:replies.comicPendingPanels')
    const comicProvider = requestedMiniMax
      ? 'MiniMax image-01'
      : requestedLocal
        ? i18n.t('wizard:replies.localProvider')
        : i18n.t(create ? 'wizard:replies.chosenProvider' : 'wizard:replies.configuredProvider')
    const minimaxCalls = requestedMiniMax ? ' MiniMax' : ''
    if (create) {
      const prepared = requestedProvider === 'minimax'
        ? { ...create, imageProvider: 'minimax' as const, imageModel: 'image-01' }
        : requestedProvider === 'maestro'
          ? { ...create, imageProvider: 'maestro' as const, imageModel: '' }
          : create
      const panels = (prepared.pages.length ? prepared.pages : [{ panels: prepared.panels }])
        .reduce((sum, page) => sum + page.panels.length, 0)
      const estimate = intent.pilot ? (prepared.pages[0]?.panels.length || prepared.panels.length) : panels
      return {
        reply: i18n.t('wizard:replies.createThenDraw', {
          title: prepared.title,
          pages: prepared.pages.length || 1,
          scope: comicDrawScope,
          provider: comicProvider,
          estimate,
          minimax: minimaxCalls,
        }),
        actions: [prepared, generate],
      }
    }
    const inventory = comicArtworkInventory()
    const estimate = intent.pilot
      ? Math.max(1, Math.ceil(inventory.panels / Math.max(1, inventory.pages)))
      : intent.scope === 'failed' ? inventory.failed : inventory.pending
    return {
      reply: i18n.t('wizard:replies.drawOpenComic', {
        scope: comicDrawScope,
        provider: comicProvider,
        estimate,
        minimax: minimaxCalls,
        completed: inventory.completed,
        panels: inventory.panels,
      }),
      actions: [generate],
    }
  }
  if (NEGATED_MUSIC_VIDEO_PRODUCTION.test(request)) {
    let safeActions = turn.actions.filter(action => (
      action.type !== 'stage_story_music_video'
      && action.type !== 'start_director_production'
    ))
    let songDraft = safeActions.find(
      (action): action is AgentConfigureStorySongAction => action.type === 'configure_story_song',
    )
    const createdMusicVideo = safeActions.find(
      (action): action is AgentCreateStoryAction => action.type === 'create_story' && action.projectType === 'music_video',
    )
    const explicitlyConfigureSong = /\b(?:rellena|rellenar|escribe|escribir|comp[oó]n|componer|prepara|preparar|crea|crear|genera|generar)\b[^.!?\n]{0,160}\bcanci[oó]n\b/i.test(request)
    if (!songDraft && createdMusicVideo && explicitlyConfigureSong) {
      songDraft = {
        type: 'configure_story_song',
        targetStoryTitle: createdMusicVideo.title,
        songTitle: createdMusicVideo.title,
        brief: createdMusicVideo.creativeBrief || createdMusicVideo.premise,
        style: request.trim().slice(0, 4_000),
        lyrics: '',
        writeLyrics: true,
        // Keep the story's legacy ISO value when no explicit song language
        // was requested; an explicit request is canonicalised by the song
        // language resolver and takes precedence over the story language.
        lyricsLanguage: extractRequestedSongLanguage(request) || createdMusicVideo.language || contentLanguageForUi().language,
        instrumental: false,
        durationSeconds: createdMusicVideo.durationSeconds || 90,
      }
      safeActions = [...safeActions, songDraft]
    }
    const explicitlyGenerateSong = /\bgenera(?:r|d|me)?\b[^.!?\n]{0,96}\b(?:primera\s+versi[oó]n\s+de\s+la\s+)?canci[oó]n\b/i.test(request)
    const correlatedActions = songDraft
      ? safeActions.map(action => action.type === 'generate_story_song'
        ? { ...action, targetStoryTitle: songDraft.targetStoryTitle, cueTitle: songDraft.songTitle }
        : action)
      : safeActions
    const actions = songDraft && explicitlyGenerateSong
      && !correlatedActions.some(action => action.type === 'generate_story_song')
      ? [...correlatedActions, {
          type: 'generate_story_song' as const,
          targetStoryTitle: songDraft.targetStoryTitle,
          cueTitle: songDraft.songTitle,
          confirm: true as const,
        }]
      : correlatedActions
    return {
      ...turn,
      actions,
    }
  }
  const musicVideoStage = isExplicitMusicVideoStageRequest(request)
  const musicVideoStart = isExplicitMusicVideoStartRequest(request, history)
  if (musicVideoStage || musicVideoStart) {
    const proposedActions = turn.actions.map(action => (
      action.type === 'create_story' && action.projectType !== 'music_video'
        ? { ...action, projectType: 'music_video' as const }
        : action
    ))
    const newSongRequest = isNewMusicVideoSongRequest(request)
    const omittedNewSongStory = newSongRequest
      && !proposedActions.some(action => action.type === 'create_story')
    // A request for "a song about..." describes a new authored object. Empty
    // stage fields must never reinterpret that request as "use the currently
    // selected song", because UI selection is mutable and may belong to an
    // unrelated project. Recover the omitted plan before resolving any target.
    const actions: AgentAction[] = omittedNewSongStory
      ? [newMusicVideoStoryAction(request, turn.conversationLanguage), ...proposedActions]
      : proposedActions
    const storySongSetup = actions.filter(action => (
      action.type === 'create_story'
      || action.type === 'configure_story_song'
      || action.type === 'generate_story_song'
    ))
    const existingStage = actions.find(
      (action): action is AgentStageStoryMusicVideoAction => action.type === 'stage_story_music_video',
    )
    const songDraft = actions.find(
      (action): action is AgentConfigureStorySongAction => action.type === 'configure_story_song',
    )
    const createdMusicVideo = actions.find(
      (action): action is AgentCreateStoryAction => action.type === 'create_story' && action.projectType === 'music_video',
    )
    const automaticDraft: AgentConfigureStorySongAction | undefined = !songDraft && createdMusicVideo
      ? {
          type: 'configure_story_song',
          targetStoryTitle: createdMusicVideo.title,
          songTitle: createdMusicVideo.title,
          brief: createdMusicVideo.creativeBrief || createdMusicVideo.premise,
          style: request.trim().slice(0, 4_000),
          lyrics: '',
          writeLyrics: true,
          lyricsLanguage: extractRequestedSongLanguage(request) || createdMusicVideo.language || contentLanguageForUi().language,
          instrumental: false,
          durationSeconds: createdMusicVideo.durationSeconds || 90,
        }
      : undefined
    const effectiveSongDraft = songDraft || automaticDraft
    const songTarget = createdMusicVideo?.title && (
      newSongRequest || !effectiveSongDraft?.targetStoryTitle?.trim()
    )
      ? createdMusicVideo.title
      : effectiveSongDraft?.targetStoryTitle || ''
    const songTitle = effectiveSongDraft?.songTitle || createdMusicVideo?.title || ''
    const completeSongSetup = automaticDraft ? [...storySongSetup, automaticDraft] : storySongSetup
    // A rendered candidate label ("Title · Español · v1") does not exist yet
    // while the song is only a cue. Correlate every later step with the exact
    // cue that this same plan configures instead of trusting independently
    // guessed names from the LLM.
    const correlatedSongSetup = effectiveSongDraft
      ? completeSongSetup.map(action => {
          if (action.type === 'configure_story_song') return { ...effectiveSongDraft, targetStoryId: newSongRequest && createdMusicVideo ? undefined : effectiveSongDraft.targetStoryId, targetStoryTitle: songTarget, songTitle }
          if (action.type === 'generate_story_song') {
            return {
              ...action,
              targetStoryId: newSongRequest && createdMusicVideo ? undefined : action.targetStoryId,
              targetStoryTitle: songTarget, cueId: newSongRequest && createdMusicVideo ? undefined : action.cueId, cueTitle: songTitle,
            }
          }
          return action
        })
      : completeSongSetup
    const stageSeed: AgentStageStoryMusicVideoAction = existingStage || {
      type: 'stage_story_music_video',
      targetStoryTitle: songTarget || createdMusicVideo?.title || '',
      songName: '',
      cueTitle: songTitle,
      pacing: 'balanced',
      confirm: true,
    }
    const stage: AgentStageStoryMusicVideoAction = {
      ...stageSeed,
      targetStoryId: newSongRequest && createdMusicVideo ? undefined : stageSeed.targetStoryId,
      targetStoryTitle: songTarget || createdMusicVideo?.title || stageSeed.targetStoryTitle || '', cueId: newSongRequest && createdMusicVideo ? undefined : stageSeed.cueId, cueTitle: songTitle || stageSeed.cueTitle || '',
      songName: effectiveSongDraft ? '' : stageSeed.songName,
    }
    if (musicVideoStage && musicVideoStart) {
      const configuredSong = correlatedSongSetup.some(action => action.type === 'configure_story_song')
      const songActions = configuredSong && !correlatedSongSetup.some(action => action.type === 'generate_story_song')
        ? [...correlatedSongSetup, { type: 'generate_story_song' as const, targetStoryTitle: stage.targetStoryTitle, cueTitle: stage.cueTitle, confirm: true as const }]
        : correlatedSongSetup
      return {
        reply: configuredSong
          ? i18n.t('wizard:replies.saveSongThenVideo')
          : i18n.t('wizard:replies.prepareAndStartMusicVideo'),
        actions: [...songActions, stage, { type: 'start_director_production', targetStoryTitle: stage.targetStoryTitle, kind: 'music_video', confirm: true }],
      }
    }
    if (musicVideoStart) {
      return {
        reply: i18n.t('wizard:replies.startPreparedMusicVideo'),
        actions: [{ type: 'start_director_production', targetStoryTitle: '', kind: 'music_video', confirm: true }],
      }
    }
    return {
      reply: i18n.t('wizard:replies.prepareMusicVideoOnly'),
      actions: [stage],
    }
  }
  if (isExplicitSfxGenerationRequest(request)) {
    const authored = authoredSfxPackInput(request)
    const proposed = turn.actions.find(
      (action): action is AgentQueueSfxPackAction => action.type === 'queue_sfx_pack',
    )
    const existing = authored ? parseRegisteredCapability('queue_sfx_pack', authored) as AgentQueueSfxPackAction | null : proposed
    const clips = existing?.clips.length
      ? existing.clips
      : !authored && GAME_SFX_HINT.test(request) ? ARCADE_HORDE_SFX_PACK : []
    if (clips.length) {
      return {
        reply: i18n.t('wizard:replies.prepareSfxPack'),
        actions: [{
          ...existing,
          type: 'queue_sfx_pack',
          style: existing?.style || 'retro fantasy arcade',
          clips,
          confirm: true,
        }],
      }
    }
    if (authored || /\b(?:pack|paquete|lote|queue_sfx_pack|sfx_clips)\b/i.test(request)) {
      // Missing pack data is not permission to invent a Video generation.
      return { ...turn, reply: '', actions: [], rejections: [
        ...(turn.rejections || []), rejectedWizardAction({ type: 'queue_sfx_pack' }, 0),
      ] }
    }
  }
  if (isExplicitCancelRequest(request)) {
    const existing = turn.actions.find(
      (action): action is AgentCancelTaskAction => action.type === 'cancel_task',
    )
    return {
      reply: i18n.t('wizard:replies.cancelActiveTask'),
      actions: [{ type: 'cancel_task', taskId: existing?.taskId || '', confirm: true }],
    }
  }
  if (isExplicitRetryRequest(request)) {
    const existing = turn.actions.find(
      (action): action is AgentRetryTaskAction => action.type === 'retry_task',
    )
    const latest = /(?:[uú]ltim[oa]|latest|last)/i.test(request)
    return {
      reply: i18n.t('wizard:replies.retryCanonicalTask'),
      actions: [{
        type: 'retry_task',
        taskId: existing?.taskId || (latest ? 'latest' : ''),
        confirm: true,
      }],
    }
  }
  if (isExplicitAudioGenerationRequest(request)) {
    const navigation = turn.actions
      .filter((action): action is AgentOpenTabAction => action.type === 'open_tab')
      .slice(0, MAX_ACTIONS - 2)
    const prepare = turn.actions.find(
      (action): action is AgentPrepareAudioAction => action.type === 'prepare_audio',
    ) || {
        type: 'prepare_audio',
        subMode: /\b(?:voz|voice|speech|tts)\b/i.test(request) ? 'speech' : 'music',
        prompt: request.trim().slice(0, 8_000),
        durationSeconds: 15,
      } satisfies AgentPrepareAudioAction
    return {
      reply: i18n.t('wizard:replies.prepareStudioAudio'),
      actions: [...navigation, restoreAuthoredMusicFields(request, prepare), { type: 'start_generation', confirm: true }],
    }
  }
  if (isExplicitVideoGenerationRequest(request)) {
    const navigation = turn.actions
      .filter((action): action is AgentOpenTabAction => action.type === 'open_tab')
      .slice(0, MAX_ACTIONS - 2)
    const prepare = turn.actions.find(
      (action): action is AgentPrepareVideoAction => action.type === 'prepare_video',
    ) || {
        type: 'prepare_video',
        prompt: request.trim().slice(0, 8_000),
        durationSeconds: 5,
        resolutionPreset: '720p',
        aspectRatio: '16:9',
        seed: -1,
        outputCount: 1,
      } satisfies AgentPrepareVideoAction

    return {
      reply: i18n.t('wizard:replies.clearVideoRequest'),
      actions: [...navigation, prepare, { type: 'start_generation', confirm: true }],
    }
  }
  if (isExplicit3dGenerationRequest(request)) {
    const navigation = turn.actions
      .filter((action): action is AgentOpenTabAction => action.type === 'open_tab')
      .slice(0, MAX_ACTIONS - 2)
    const prepare = turn.actions.find(
      (action): action is AgentPrepare3dAction => action.type === 'prepare_3d',
    ) || {
        type: 'prepare_3d',
        prompt: request.trim().slice(0, 8_000),
        preset: 'balanced',
        seed: -1,
      } satisfies AgentPrepare3dAction
    return {
      reply: i18n.t('wizard:replies.prepare3d'),
      actions: [...navigation, prepare, { type: 'start_generation', confirm: true }],
    }
  }
  if (NEGATED_VIDEO_REQUEST.test(request)) {
    const blocked = new Set([
      'start_generation', 'generate_comic', 'generate_comic_panel', 'queue_sfx_pack',
      'start_director_production', 'generate_story_visuals', 'generate_story_section',
      'render_series_shots', 'assemble_series_episode', 'export_3d_scene',
    ])
    return { ...turn, actions: turn.actions.filter(action => !blocked.has(action.type)) }
  }
  if (!isExplicitImageGenerationRequest(request)) return turn

  const navigation = turn.actions
    .filter((action): action is AgentOpenTabAction => action.type === 'open_tab')
    .slice(0, MAX_ACTIONS - 2)
  const prepare = turn.actions.find(
    (action): action is AgentPrepareImageAction => action.type === 'prepare_image',
  ) || {
      type: 'prepare_image',
      prompt: request.trim().slice(0, 8_000),
      resolutionPreset: 'auto',
      aspectRatio: 'auto',
      seed: -1,
      outputCount: 1,
    } satisfies AgentPrepareImageAction

  return {
    reply: i18n.t('wizard:replies.clearImageRequest'),
    actions: [...navigation, prepare, { type: 'start_generation', confirm: true }],
  }
}

export const HOCUSPOCUS_REGISTERED_ACTION_SCHEMAS = registeredCapabilitySchemas()

function mergeRegisteredActionProperties(schema: Record<string, unknown>): Record<string, unknown> {
  const items = (schema as {
    properties?: { actions?: { items?: { properties?: Record<string, unknown> } } }
  }).properties?.actions?.items
  if (!items?.properties) return schema
  const properties = { ...items.properties }
  for (const capabilitySchema of HOCUSPOCUS_REGISTERED_ACTION_SCHEMAS) {
    const declared = capabilitySchema && typeof capabilitySchema === 'object'
      ? (capabilitySchema as { properties?: Record<string, unknown> }).properties
      : undefined
    if (!declared) continue
    for (const [key, spec] of Object.entries(declared)) {
      if (key === 'type' || key in properties) continue
      properties[key] = spec
    }
  }
  items.properties = properties
  items.properties.type = { type: 'string', enum: listCapabilities().map(item => item.name) }
  return schema
}

export const HOCUSPOCUS_AGENT_RESPONSE_SCHEMA: Record<string, unknown> = mergeRegisteredActionProperties({
  type: 'object',
  additionalProperties: false,
  properties: {
    reply: { type: 'string', maxLength: 8_000 },
    intent: WIZARD_INTENT_SCHEMA,
    conversation_language: { type: 'string', maxLength: 120 },
    actions: {
      type: 'array',
      maxItems: MAX_ACTIONS,
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          type: { type: 'string', enum: listCapabilities().map(item => item.name) },
          language_intent: LANGUAGE_INTENT_SCHEMA,
          tab: { type: 'string', enum: ['', ...AGENT_TABS] },
          story_section: { type: 'string', enum: ['', ...STORY_SECTIONS] },
          series_section: { type: 'string', enum: ['', ...SERIES_SECTIONS] },
          prompt: { type: 'string', maxLength: 8_000 },
          model_type: { type: 'string', maxLength: 160 },
          duration_seconds: { type: 'number', minimum: 0, maximum: 300 },
          resolution_preset: { type: 'string', enum: ['', 'auto', '480p', '540p', '720p', '768p', '1080p'] },
          resolution: { type: 'string', maxLength: 20 },
          aspect_ratio: { type: 'string', enum: ['', 'auto', '21:9', '16:9', '9:16', '1:1', '4:3', '3:4'] },
          negative_prompt: { type: 'string', maxLength: 2_000 },
          seed: { type: 'integer', minimum: -1, maximum: 2_147_483_647 },
          inference_steps: { type: 'integer', minimum: 0, maximum: 100 },
          guidance_scale: { type: 'number', minimum: -1, maximum: 30 },
          output_count: { type: 'integer', minimum: 0, maximum: 8 },
          audio_direction: { type: 'string', maxLength: 1_000 },
          turbo: { type: 'string', enum: ['keep', 'on', 'off'] },
          title: { type: 'string', maxLength: 300 },
          target_story_title: { type: 'string', maxLength: 300 },
          story_generation_scope: { type: 'string', enum: ['', 'all', 'overview', 'world', 'characters', 'relationships', 'structure'] },
          story_visual_scope: { type: 'string', enum: ['', 'world', 'locations', 'characters', 'all'] },
          series_plan_scope: { type: 'string', enum: ['', 'outline', 'script', 'shots', 'complete'] },
          instruction: { type: 'string', maxLength: 4_000 },
          direction: { type: 'string', maxLength: 4_000 },
          page_count: { type: 'integer', minimum: 0, maximum: 100 },
          panels_per_page: { type: 'integer', minimum: 0, maximum: 12 },
          project_type: { type: 'string', enum: ['', 'full_story', 'music_video', 'trailer', 'quick_video'] },
          production_kind: { type: 'string', enum: ['', 'film', 'trailer', 'music_video'] },
          song_name: { type: 'string', maxLength: 300 },
          song_title: { type: 'string', maxLength: 300 },
          cue_title: { type: 'string', maxLength: 300 },
          song_brief: { type: 'string', maxLength: 4_000 },
          music_style: { type: 'string', maxLength: 4_000 },
          lyrics: { type: 'string', maxLength: 12_000 },
          write_lyrics: { type: 'boolean' },
          lyrics_language: { type: 'string', maxLength: 120 },
          instrumental: { type: 'boolean' },
          pacing: { type: 'string', enum: ['', 'cinematic', 'balanced', 'rhythmic'] },
          creative_brief: { type: 'string', maxLength: 4_000 },
          premise: { type: 'string', maxLength: 2_000 },
          logline: { type: 'string', maxLength: 2_000 },
          synopsis: { type: 'string', maxLength: 6_000 },
          theme: { type: 'string', maxLength: 1_000 },
          ending: { type: 'string', maxLength: 2_000 },
          genre: { type: 'string', maxLength: 300 },
          tone: { type: 'string', maxLength: 500 },
          visual_style: { type: 'string', maxLength: 2_000 },
          world_summary: { type: 'string', maxLength: 3_000 },
          language: { type: 'string', maxLength: 120 },
          series_title: { type: 'string', maxLength: 300 },
          series_id: { type: 'string', maxLength: 160 },
          episode_id: { type: 'string', maxLength: 160 },
          series_premise: { type: 'string', maxLength: 3_000 },
          series_logline: { type: 'string', maxLength: 2_000 },
          episode_title: { type: 'string', maxLength: 300 },
          target_episode_title: { type: 'string', maxLength: 300 },
          episode_premise: { type: 'string', maxLength: 3_000 },
          episode_logline: { type: 'string', maxLength: 2_000 },
          target_duration_seconds: { type: 'number', minimum: 0, maximum: 3_600 },
          create_if_missing: { type: 'boolean' },
          known_universe: { type: 'boolean' },
          queue_scope: { type: 'string', enum: ['', 'active', 'all'] },
          task_id: { type: 'string', maxLength: 160 },
          job_id: { type: 'string', maxLength: 160 },
          render_mode: { type: 'string', enum: ['', 'selected', 'missing', 'failed', 'all'] },
          shot_ids: { type: 'array', maxItems: 200, items: { type: 'string', maxLength: 160 } },
          shot_numbers: { type: 'array', maxItems: 200, items: { type: 'integer', minimum: 1, maximum: 10_000 } },
          attempt_id: { type: 'string', maxLength: 160 },
          review_decision: { type: 'string', enum: ['', 'approve', 'reject'] },
          review_scope: { type: 'string', enum: ['', 'selected_latest', 'all_latest', 'replace_latest'] },
          canon_decision: { type: 'string', enum: ['', 'accept_all', 'reject_all', 'accept_selected', 'reject_selected'] },
          canon_item_ids: { type: 'array', maxItems: 200, items: { type: 'string', maxLength: 160 } },
          target_names: { type: 'array', maxItems: 40, items: { type: 'string', maxLength: 300 } },
          scene_name: { type: 'string', maxLength: 300 },
          layer_name: { type: 'string', maxLength: 300 },
          audio_output_name: { type: 'string', maxLength: 300 },
          visual_output_name: { type: 'string', maxLength: 300 },
          cue_source: { type: 'string', enum: ['', 'beats', 'downbeats'] },
          rhythm_profile: { type: 'string', enum: ['', 'pulse', 'bounce', 'peek', 'camera-punch'] },
          intensity: { type: 'number', minimum: 0, maximum: 1 },
          layer_type: { type: 'string', enum: ['', 'model3d', 'image', 'video', 'overlay', 'camera'] },
          output_name: { type: 'string', maxLength: 300 },
          width: { type: 'integer', minimum: 320, maximum: 7680 },
          height: { type: 'integer', minimum: 240, maximum: 4320 },
          fps: { type: 'integer', enum: [24, 30, 60] },
          visible: { type: 'boolean' },
          locked: { type: 'boolean' },
          confirm: { type: 'boolean' },
          page_number: { type: 'integer', minimum: 0, maximum: 100 },
          panel_number: { type: 'integer', minimum: 0, maximum: 100 },
          reference_output_names: { type: 'array', maxItems: 12, items: { type: 'string', maxLength: 300 } },
          reference_role: { type: 'string', enum: ['', 'start_frame', 'subject', 'style', 'edit_source', 'edit_mask'] },
          outpaint_margins: { type: 'string', maxLength: 32 },
          replace_existing: { type: 'boolean' },
          remove_background: { type: 'boolean' },
          asset_id: { type: 'string', maxLength: 180 },
          source: { type: 'string', maxLength: 1_200 },
          source_workspace: { type: 'string', maxLength: 160 },
          workspace_name: { type: 'string', maxLength: 120 },
          workspace_id: { type: 'string', maxLength: 200 },
          expected_revision: { type: 'integer', minimum: 1 },
          description: { type: 'string', maxLength: 2_000 },
          project_ids: { type: 'array', maxItems: 500, items: { type: 'string', maxLength: 200 } },
          asset_ids: { type: 'array', maxItems: 500, items: { type: 'string', maxLength: 200 } },
          production_ids: { type: 'array', maxItems: 500, items: { type: 'string', maxLength: 200 } },
          loras: {
            type: 'array', maxItems: 12,
            items: {
              type: 'object', additionalProperties: false,
              properties: {
                name: { type: 'string', maxLength: 300 },
                weight: { type: 'number', minimum: 0, maximum: 2 },
              },
              required: ['name', 'weight'],
            },
          },
          audio_sub_mode: { type: 'string', enum: ['', 'speech', 'music', 'sfx'] },
          sfx_text_weight: { type: 'number', minimum: 0, maximum: 5 },
          preset: { type: 'string', maxLength: 40 },
          story_visual_selections: {
            type: 'array', maxItems: 40,
            items: {
              type: 'object', additionalProperties: false,
              properties: {
                target_kind: { type: 'string', enum: ['world', 'location', 'character'] },
                target_name: { type: 'string', maxLength: 300 },
                asset_name: { type: 'string', maxLength: 300 },
                primary: { type: 'boolean' },
              },
              required: ['target_kind', 'target_name', 'asset_name', 'primary'],
            },
          },
          characters: {
            type: 'array', maxItems: 16,
            items: {
              type: 'object', additionalProperties: false,
              properties: {
                name: { type: 'string', maxLength: 160 },
                role: { type: 'string', maxLength: 300 },
                personality: { type: 'string', maxLength: 1_000 },
                desire: { type: 'string', maxLength: 1_000 },
                flaw: { type: 'string', maxLength: 1_000 },
                appearance: { type: 'string', maxLength: 1_000 },
                voice: { type: 'string', maxLength: 1_000 },
              },
              required: ['name', 'role', 'personality', 'desire', 'flaw', 'appearance', 'voice'],
            },
          },
          locations: {
            type: 'array', maxItems: 16,
            items: {
              type: 'object', additionalProperties: false,
              properties: {
                name: { type: 'string', maxLength: 160 },
                purpose: { type: 'string', maxLength: 1_000 },
                description: { type: 'string', maxLength: 1_500 },
              },
              required: ['name', 'purpose', 'description'],
            },
          },
          outline_beats: { type: 'array', maxItems: 24, items: { type: 'string', maxLength: 1_500 } },
          comic_panels: {
            type: 'array', maxItems: 12,
            items: {
              type: 'object', additionalProperties: false,
              properties: {
                caption: { type: 'string', maxLength: 400 },
                dialogue: { type: 'string', maxLength: 400 },
                sfx: { type: 'string', maxLength: 80 },
                scene: { type: 'string', maxLength: 800 },
              },
              required: ['caption', 'dialogue', 'sfx'],
            },
          },
          comic_pages: {
            type: 'array', maxItems: 30,
            items: {
              type: 'object', additionalProperties: false,
              properties: {
                title: { type: 'string', maxLength: 300 }, stage: { type: 'string', maxLength: 600 },
                comic_panels: {
                  type: 'array', maxItems: 12,
                  items: {
                    type: 'object', additionalProperties: false,
                    properties: { caption: { type: 'string', maxLength: 400 }, dialogue: { type: 'string', maxLength: 400 }, sfx: { type: 'string', maxLength: 80 }, scene: { type: 'string', maxLength: 800 } },
                    required: ['caption', 'dialogue', 'sfx'],
                  },
                },
              },
              required: ['title', 'stage', 'comic_panels'],
            },
          },
          image_provider: { type: 'string', enum: ['', 'profile', 'keep', 'maestro', 'minimax'] },
          page_numbers: { type: 'array', maxItems: 30, items: { type: 'integer', minimum: 1, maximum: 100 } },
          pilot: { type: 'boolean' },
          factual_biography: { type: 'boolean' },
          biography_review: { type: 'boolean' },
          kit_name: { type: 'string', maxLength: 160 },
          look_notes: { type: 'string', maxLength: 4_000 },
          preset_id: { type: 'string', maxLength: 160 },
          project_name: { type: 'string', maxLength: 160 },
          clip_names: { type: 'array', maxItems: 40, items: { type: 'string', maxLength: 300 } },
          clip_name: { type: 'string', maxLength: 300 },
          videoclip_name: { type: 'string', maxLength: 300 },
          trim_start: { type: 'number', minimum: 0, maximum: 86_400 },
          trim_end: { type: 'number', minimum: 0, maximum: 86_400 },
        },
        required: ['type'],
      },
    },
  },
  required: ['reply', 'intent', 'actions'],
})

export function wizardLlmRequestSchema(): Record<string, unknown> {
  return HOCUSPOCUS_AGENT_RESPONSE_SCHEMA
}

export function buildAgentAppSnapshot(contextOptions: BuildWizardContextOptions = {}): AgentAppSnapshot {
  const state = useStore.getState()
  return {
    context: buildWizardContextSnapshot(contextOptions),
    interface_language: currentAgentInterfaceLanguage(),
    current: {
      media_filter: state.mediaFilter,
      sidebar_mode: state.sidebarMode,
      sidebar_open: state.sidebarOpen,
      generation_mode: state.generationMode,
      selected_model: state.params.model_type,
      prompt_preview: String(state.params.prompt || '').slice(0, 500),
      duration_seconds: state.durationSeconds,
      resolution: state.params.resolution,
      aspect_ratio: state.aspectRatio,
    },
    available_video_models: state.models
      .filter(model => model.is_t2v && !model.tool_only)
      .slice(0, 80)
      .map(model => withLicenceNotice({
        model_type: model.model_type,
        name: model.name,
        family: model.family,
        installed: model.is_downloaded === true,
        enabled: state.enabledModels.has(model.model_type),
        text_to_video: model.is_t2v,
      }, state.families)),
    available_image_models: getFamiliesForMode('image', state.families)
      .flatMap(family => getModelsForFamily(family.id, state.models, 'image'))
      .filter(model => !model.tool_only)
      .slice(0, 80)
      .map(model => {
        const qwen21 = model.model_type.startsWith('qwen_image_21')
          || (model.architecture || '').startsWith('qwen_image_21')
        return withLicenceNotice({
          model_type: model.model_type,
          name: model.name,
          family: model.family,
          installed: model.is_downloaded === true,
          enabled: state.enabledModels.has(model.model_type),
          unified_edit: qwen21 || /edit/i.test(model.model_type),
          ...(qwen21 ? { max_image_refs: 10, native_2k: true } : {}),
        }, state.families)
      }),
    available_audio_models: state.models
      .filter(model => model.family === 'tts' && !model.tool_only)
      .slice(0, 80)
      .map(model => withLicenceNotice({
        model_type: model.model_type,
        name: model.name,
        family: model.family,
        installed: model.is_downloaded === true,
        enabled: state.enabledModels.has(model.model_type),
        music: /ace_step|minimax_music3|music[-_]/i.test(model.model_type),
        speech: /qwen|voxcpm|chatterbox|kugelaudio|heartmula|yue|index_tts/i.test(model.model_type),
        sfx: /^mmaudio/i.test(model.model_type),
      }, state.families)),
    recent_image_outputs: state.outputs
      .filter(output => output.type === 'image')
      .slice(0, 40)
      .map(output => ({ name: output.name })),
    recent_scene_outputs: state.outputs
      .filter(output => output.type === 'scene')
      .slice(0, 40)
      .map(output => ({
        name: output.name,
        title: output.name
          .replace(/\.scene\.json$/i, '')
          .replace(/^\d{4}-\d{2}-\d{2}-\d{2}h\d{2}m\d{2}s_/, '')
          .replace(/_[a-f0-9]{6}$/i, '')
          .replace(/[-_]+/g, ' ')
          .trim(),
      })),
    current_studio_loras: {
      available: state.availableLoras.slice(0, 120),
      active: [...(state.params.activated_loras || [])],
    },
    workspaces: {
      active: state.activeWorkspace,
      available: state.workspaces.map(workspace => ({
        name: workspace.name,
        file_count: workspace.file_count || 0,
      })),
    },
    comic: comicLabSnapshot(),
    director: {
      pipeline_id: state.pipelineId || '',
      state: state.pipelineStatus?.status || (state.pipelineId ? 'running' : ''),
    },
    ...buildWizardLabSnapshots(),
  }
}

const TAB_LABELS: Record<AgentTab, string> = {
  studio: 'Studio',
  director: 'Director',
  productions: 'Productions',
  images: 'Images',
  videos: 'Videos',
  audio: 'Audio',
  '3d': '3D',
  story_lab: 'Story Lab',
  series_lab: 'Series Lab',
  comics: 'Comics',
  video_editor: 'Video Editor',
  video_3d: '3D Video',
  animate_3d: 'Animate 3D',
  character_creator: 'Character Creator',
  character_kit: 'CharacterKit',
  lips_creator: 'Lips Creator',
  game_assets: 'Game assets',
  character_replacement: 'Replace character',
  workspaces: 'Workspaces',
  settings: 'Settings',
}

function translateWizardProgress(raw = ''): string {
  return raw.startsWith('wizard:') ? String(i18n.t(raw as ParseKeys)) : raw
}

export async function executeAgentActions(
  actions: AgentAction[],
  onStep?: (message: string) => void,
  context?: { workspace: string },
): Promise<AgentActionResult[]> {
  const results: AgentActionResult[] = []
  let executionWorkspace = context?.workspace || useStore.getState().activeWorkspace || 'default'
  let preparedStudio = false
  let preparedStudioAction: AgentPrepareVideoAction | AgentPrepareImageAction | AgentPrepareAudioAction | AgentPrepare3dAction | null = null
  let createdComicId = ''
  let createdStoryId = ''
  let createdStoryTitle = ''
  let stagedProductionId = ''
  let configuredStorySong: ConfiguredStorySongIdentity | null = null
  const orderedActions = orderCompoundActions(actions)
  const failedActionTypes = new Set<string>()
  for (const plannedAction of orderedActions) {
    let action = bindStoryWorkflowAction(plannedAction, {
      createdStoryId,
      createdStoryTitle,
      configuredSong: configuredStorySong,
      stagedProductionId,
    })
    let actionExecutionKey = ''
    if (action.type === 'start_director_production' && !action.productionId) {
      const handoffProductionId = useStore.getState().directorStoryProductionHandoff?.productionId || ''
      if (handoffProductionId) action = { ...action, productionId: handoffProductionId }
    }
    const predecessors = (requiredPredecessor(action.type) || '').split('|').filter(Boolean)
    const failedPredecessor = predecessors.find(type => (
      failedActionTypes.has(type) && orderedActions.some(candidate => candidate.type === type)
    ))
    if (failedPredecessor) {
      results.push({
        action,
        ok: false,
        message: i18n.t('wizard:actionErrors.predecessorFailed', { action: action.type, predecessor: failedPredecessor }),
        report: executionReport({
          state: 'failed',
          message: i18n.t('wizard:actionErrors.blockedByPredecessor', { predecessor: failedPredecessor }),
          recoverable: true,
        }),
      })
      failedActionTypes.add(action.type)
      continue
    }
    const changesOutputFolder = action.type === 'select_workspace' || action.type === 'create_workspace'
    const visibleWorkspace = useStore.getState().activeWorkspace || 'default'
    if (!changesOutputFolder && visibleWorkspace !== executionWorkspace) {
      const message = i18n.t('wizard:replies.outputFolderChanged', { from: executionWorkspace, to: visibleWorkspace })
      results.push({
        action,
        ok: false,
        message,
        report: executionReport({ state: 'awaiting_input', message, recoverable: true }),
      })
      break
    }
    const registeredProgress = translateWizardProgress(getCapability(action.type)?.progress)
    const storyAdaptationKind = action.type === 'stage_story_video' && action.kind === 'trailer'
      ? i18n.t('wizard:replies.trailer')
      : i18n.t('wizard:replies.shortFilm')
    const seriesAttemptProgress = action.type === 'review_series_attempts' && action.decision === 'approve'
      ? i18n.t('wizard:replies.approvingSeriesAttempts')
      : i18n.t('wizard:replies.rejectingSeriesAttempts')
    const working = registeredProgress || (action.type === 'open_tab'
      ? i18n.t('wizard:replies.openingTab', { tab: TAB_LABELS[action.tab] })
      : action.type === 'open_story_section'
        ? i18n.t('wizard:replies.openingStorySection', { section: action.section })
        : action.type === 'open_series_section'
          ? i18n.t('wizard:replies.openingSeriesSection', { section: action.section })
      : action.type === 'prepare_video'
        ? i18n.t('wizard:replies.tracingVideo')
        : action.type === 'prepare_image'
          ? i18n.t('wizard:replies.tracingImage')
        : action.type === 'prepare_audio'
          ? i18n.t('wizard:replies.tracingAudio')
        : action.type === 'prepare_3d'
          ? i18n.t('wizard:replies.tracing3d')
        : action.type === 'queue_sfx_pack'
          ? i18n.t('wizard:replies.queueingSfx')
        : action.type === 'start_generation'
          ? i18n.t('wizard:replies.sendingToQueue')
          : action.type === 'create_story'
            ? i18n.t('wizard:replies.writingStory')
            : action.type === 'update_story'
              ? i18n.t('wizard:replies.updatingStory')
            : action.type === 'generate_story_section'
              ? i18n.t('wizard:replies.invokingStoryProposal', { scope: action.scope })
            : action.type === 'apply_story_proposal'
              ? i18n.t('wizard:replies.applyingStoryProposal')
            : action.type === 'approve_story_section'
              ? i18n.t('wizard:replies.approvingStorySection', { section: action.section })
            : action.type === 'approve_story_visuals'
              ? i18n.t('wizard:replies.linkingStoryVisuals')
            : action.type === 'generate_story_visuals'
              ? i18n.t('wizard:replies.generatingStoryVisuals', { scope: action.scope })
            : action.type === 'stage_story_comic'
              ? i18n.t('wizard:replies.adaptingStoryComic')
            : action.type === 'stage_story_video'
              ? i18n.t('wizard:replies.adaptingStoryAs', { kind: storyAdaptationKind })
            : action.type === 'stage_story_music_video'
              ? i18n.t('wizard:replies.prepareMusicVideoDirector')
            : action.type === 'start_director_production'
              ? i18n.t('wizard:replies.openingDirectorPortal')
            : action.type === 'create_series_episode'
              ? i18n.t('wizard:replies.preparingSeriesEpisode')
            : action.type === 'update_series_episode'
              ? i18n.t('wizard:replies.updatingEpisode')
            : action.type === 'generate_series_plan'
              ? i18n.t('wizard:replies.invokingSeriesPlan', { scope: action.scope })
            : action.type === 'apply_series_plan'
              ? i18n.t('wizard:replies.applyingSeriesPlan')
            : action.type === 'render_series_shots'
              ? i18n.t('wizard:replies.queueingSeriesRender', { mode: action.mode })
            : action.type === 'review_series_attempts'
              ? seriesAttemptProgress
            : action.type === 'assemble_series_episode'
              ? i18n.t('wizard:replies.assemblingEpisode')
            : action.type === 'commit_series_canon'
              ? i18n.t('wizard:replies.recordingCanon')
            : action.type === 'open_3d_scene'
              ? i18n.t('wizard:replies.opening3dScene', { name: action.sceneName })
            : action.type === 'save_3d_scene'
              ? i18n.t('wizard:replies.saving3dScene')
            : action.type === 'export_3d_scene'
              ? i18n.t('wizard:replies.rendering3dMp4')
            : action.type === 'apply_3d_rhythm'
              ? i18n.t('wizard:replies.analyzingSongKeyframes')
              : action.type === 'create_character_kit'
                ? i18n.t('wizard:replies.creatingCharacterKit', { name: action.name })
              : action.type === 'open_character_kit'
                ? i18n.t('wizard:replies.openingCharacterKit', { name: action.kitName })
              : action.type === 'update_character_kit'
                ? i18n.t('wizard:replies.updatingCharacterKit')
              : action.type === 'attach_character_kit_references'
                ? i18n.t('wizard:replies.attachingKitReferences')
              : action.type === 'build_character_kit'
                ? i18n.t('wizard:replies.buildingCharacterKit')
              : action.type === 'open_character_kit_rig'
                ? i18n.t('wizard:replies.openedFaceRig')
              : action.type === 'apply_character_kit_preset'
                ? i18n.t('wizard:replies.applyingPreset', { preset: action.presetId })
              : action.type === 'track_character_kit_job'
                ? i18n.t('wizard:replies.checkingKitJob')
              : action.type === 'create_video_editor_project'
                ? i18n.t('wizard:replies.creatingVideoEditorProject', { name: action.projectName })
              : action.type === 'open_video_editor_project'
                ? i18n.t('wizard:replies.openingVideoEditor')
              : action.type === 'add_video_editor_clips'
                ? i18n.t('wizard:replies.addingExactClips')
              : action.type === 'order_video_editor_clips'
                ? i18n.t('wizard:replies.reorderingTimeline')
              : action.type === 'trim_video_editor_clip'
                ? i18n.t('wizard:replies.trimmingClip', { name: action.clipName })
              : action.type === 'add_video_editor_audio'
                ? i18n.t('wizard:replies.addingTimelineAudio')
              : action.type === 'validate_video_editor_timeline'
                ? i18n.t('wizard:replies.validatingTimeline')
              : action.type === 'export_video_editor'
                ? i18n.t('wizard:replies.queueingVideoEditorExport')
              : action.type === 'track_video_editor_export'
                ? i18n.t('wizard:replies.checkingVideoEditorExport')
              : action.type === 'create_comic'
                ? i18n.t('wizard:replies.mountingSampleComic')
              : action.type === 'generate_comic'
                ? i18n.t('wizard:replies.drawingComicPanels')
              : action.type === 'generate_comic_panel'
                ? i18n.t('wizard:replies.regeneratingPanel', { panel: action.panelNumber, page: action.pageNumber })
              : action.type === 'attach_studio_references'
                ? i18n.t('wizard:replies.attachingStudioReferences')
              : action.type === 'configure_studio_loras'
                ? i18n.t('wizard:replies.configuringLoras')
              : action.type === 'inspect_queue'
                ? i18n.t('wizard:replies.consultingQueue')
                : action.type === 'cancel_task'
                  ? i18n.t('wizard:replies.cancellingQueueTask')
                  : action.type === 'resume_task'
                    ? i18n.t('wizard:replies.resumingQueueTask')
                    : action.type === 'retry_task'
                      ? i18n.t('wizard:replies.retryingQueueTask')
                      : action.type === 'select_workspace'
                        ? i18n.t('wizard:replies.switchingWorkspace', { name: action.workspaceName })
                        : i18n.t('wizard:replies.creatingWorkspace', {
                          name: String((action as { workspaceName?: string }).workspaceName || ''),
                        }))
    onStep?.(working)
    if (isExpensiveAction(action.type)) {
      let targetId = createdComicId
      if (action.type === 'generate_comic' || action.type === 'generate_comic_panel') {
        const { useComicStore } = await import('../comics/store')
        const project = useComicStore.getState().project
        targetId = bindGenerateComicTarget(createdComicId, project.id, project.title)
      }
      if (action.type === 'start_director_production') {
        const handoff = useStore.getState().directorStoryProductionHandoff
        targetId = bindDirectorProductionTarget(
          stagedProductionId,
          handoff?.productionId || '',
          handoff?.productionId || i18n.t('wizard:replies.openProduction'),
        )
      }
      const keyParams = action.type === 'start_generation' && preparedStudioAction
        ? { action, preparedStudioAction }
        : action.type === 'generate_story_song' && configuredStorySong
          ? { action, configuration: configuredStorySong.configuration }
          : action
      const key = executionKey({
        workspace: executionWorkspace,
        type: action.type,
        targetId,
        params: keyParams,
      })
      actionExecutionKey = key
      const reused = reuseExecution(key)
      const reusedTaskId = String(reused?.taskId || '')
      const reusedJob = reusedTaskId
        ? useStore.getState().jobs.find(job => (
            job.id === reusedTaskId
            || job.taskId === reusedTaskId
            || job.rootTaskId === reusedTaskId
            || `task-generation-${job.id}` === reusedTaskId
          ))
        : undefined
      const reusableTask = !reusedJob || !['failed', 'cancelled', 'canceled'].includes(reusedJob.status)
      if (reused && reusableTask) {
        results.push({
          action,
          ok: true,
          message: i18n.t('wizard:replies.reusePreviousExecution', { state: reused.state, detail: reused.message }),
          report: reused,
        })
        if (action.type === 'generate_story_song' && reused.target?.id) {
          configuredStorySong = bindGeneratedSongCandidate(configuredStorySong, reused.target.id)
        }
        continue
      }
    }
    try {
      if (action.type === 'start_generation' && !preparedStudio) {
        throw new Error(i18n.t('wizard:actionErrors.studioNotPrepared'))
      }
      const registeredResult = await runRegisteredCapability(action, {
        adapters: defaultApplicationAdapters,
        workspace: executionWorkspace,
        onStep,
      })
      if (registeredResult) {
        results.push(registeredResult)
        if (changesOutputFolder && registeredResult.ok) {
          executionWorkspace = useStore.getState().activeWorkspace || executionWorkspace
        }
        if (action.type === 'prepare_video' || action.type === 'prepare_image'
          || action.type === 'prepare_audio' || action.type === 'prepare_3d') {
          preparedStudio = true
          preparedStudioAction = action
        }
        if (action.type === 'create_story' && registeredResult.report?.target?.id) {
          createdStoryId = registeredResult.report.target.id
          createdStoryTitle = registeredResult.report.target.title
        }
        if (action.type === 'configure_story_song' && registeredResult.report?.target?.title) {
          const configuredProject = registeredResult.report.projectTarget
          if (!configuredProject?.id) throw new Error(i18n.t('wizard:actionErrors.storyMissingConfiguredId'))
          configuredStorySong = {
            targetStoryId: configuredProject.id,
            targetStoryTitle: configuredProject.title,
            cueId: registeredResult.report.target.id,
            cueTitle: registeredResult.report.target.title,
            configuration: action,
          }
        }
        if (action.type === 'generate_story_song' && registeredResult.report?.target?.id) {
          configuredStorySong = bindGeneratedSongCandidate(configuredStorySong, registeredResult.report.target.id)
        }
        if ((action.type === 'stage_story_video' || action.type === 'stage_story_music_video') && registeredResult.report?.target?.id) {
          stagedProductionId = registeredResult.report.target.id
        }
      } else if (action.type === 'open_story_section') {
        await defaultApplicationAdapters.storyLab.open()
        const { openAgentStorySection } = await import('./agentUiBus')
        openAgentStorySection(action.section)
        results.push({ action, ok: true, message: i18n.t('wizard:replies.openedStorySection', { section: action.section }) })
      } else if (action.type === 'open_series_section') {
        await defaultApplicationAdapters.seriesLab.open()
        const { openAgentSeriesSection } = await import('./agentUiBus')
        openAgentSeriesSection(action.section)
        results.push({ action, ok: true, message: i18n.t('wizard:replies.openedSeriesSection', { section: action.section }) })
      } else if (action.type === 'prepare_video') {
        const outcome = await defaultApplicationAdapters.studio.prepareVideo(action)
        preparedStudio = true
        preparedStudioAction = action
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'prepare_image') {
        const outcome = await defaultApplicationAdapters.studio.prepareImage(action)
        preparedStudio = true
        preparedStudioAction = action
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'prepare_audio') {
        const outcome = await defaultApplicationAdapters.studio.prepareAudio(action)
        preparedStudio = true
        preparedStudioAction = action
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'prepare_3d') {
        const outcome = await defaultApplicationAdapters.studio.prepare3d(action)
        preparedStudio = true
        preparedStudioAction = action
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'queue_sfx_pack') {
        const outcome = await defaultApplicationAdapters.studio.queueSfxPack(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'start_generation') {
        if (!preparedStudio) throw new Error(i18n.t('wizard:actionErrors.studioNotPrepared'))
        const outcome = await defaultApplicationAdapters.studio.startGeneration(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'create_story') {
        const outcome = await defaultApplicationAdapters.storyLab.create(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'update_story') {
        const outcome = await defaultApplicationAdapters.storyLab.update(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'generate_story_section') {
        const outcome = await defaultApplicationAdapters.storyLab.generateProposal(action, onStep)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'apply_story_proposal') {
        const outcome = await defaultApplicationAdapters.storyLab.applyProposal(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'approve_story_section') {
        const outcome = await defaultApplicationAdapters.storyLab.approveSection(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'approve_story_visuals') {
        const outcome = await defaultApplicationAdapters.storyLab.approveVisuals(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'generate_story_visuals') {
        const outcome = await defaultApplicationAdapters.storyLab.generateVisuals(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'stage_story_comic') {
        const outcome = await defaultApplicationAdapters.storyLab.stageComic(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'stage_story_video') {
        const outcome = await defaultApplicationAdapters.storyLab.stageVideo(action)
        stagedProductionId = useStore.getState().directorStoryProductionHandoff?.productionId || ''
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'stage_story_music_video') {
        const outcome = await defaultApplicationAdapters.storyLab.stageMusicVideo(action)
        stagedProductionId = useStore.getState().directorStoryProductionHandoff?.productionId || ''
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'start_director_production') {
        const outcome = await defaultApplicationAdapters.storyLab.startDirectorProduction(action, stagedProductionId || undefined)
        results.push({
          action,
          ok: true,
          message: outcome.message,
          report: executionReport({
            state: 'running',
            message: outcome.message,
            pipelineId: outcome.pipelineId,
            target: outcome.target,
            recoverable: true,
            executionKey: executionKey({
              workspace: executionWorkspace,
              type: action.type,
              targetId: outcome.target.id || stagedProductionId,
              params: action,
            }),
          }),
        })
      } else if (action.type === 'create_series_episode') {
        const outcome = await defaultApplicationAdapters.seriesLab.createEpisode(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'update_series_episode') {
        const outcome = await defaultApplicationAdapters.seriesLab.updateEpisode(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'generate_series_plan') {
        const outcome = await defaultApplicationAdapters.seriesLab.generatePlan(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'apply_series_plan') {
        const outcome = await defaultApplicationAdapters.seriesLab.applyPlan(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'render_series_shots') {
        const outcome = await defaultApplicationAdapters.seriesLab.renderShots(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'review_series_attempts') {
        const outcome = await defaultApplicationAdapters.seriesLab.reviewAttempts(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'assemble_series_episode') {
        const outcome = await defaultApplicationAdapters.seriesLab.assembleEpisode(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'commit_series_canon') {
        const outcome = await defaultApplicationAdapters.seriesLab.commitCanon(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'open_3d_scene') {
        await defaultApplicationAdapters.video3d.open()
        const { requestAgentSceneControl } = await import('./agentUiBus')
        results.push({ action, ok: true, message: await requestAgentSceneControl(action) })
      } else if (action.type === 'save_3d_scene') {
        await defaultApplicationAdapters.video3d.open()
        const { requestAgentSceneControl } = await import('./agentUiBus')
        results.push({ action, ok: true, message: await requestAgentSceneControl(action) })
      } else if (action.type === 'export_3d_scene') {
        await defaultApplicationAdapters.video3d.open()
        const { requestAgentSceneControl } = await import('./agentUiBus')
        results.push({ action, ok: true, message: await requestAgentSceneControl(action) })
      } else if (action.type === 'create_character_kit') {
        const outcome = await defaultApplicationAdapters.characterKit.create(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'open_character_kit') {
        const outcome = await defaultApplicationAdapters.characterKit.openKit(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'update_character_kit') {
        const outcome = await defaultApplicationAdapters.characterKit.update(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'attach_character_kit_references') {
        const outcome = await defaultApplicationAdapters.characterKit.attachReference(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'build_character_kit') {
        const outcome = await defaultApplicationAdapters.characterKit.build(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'open_character_kit_rig') {
        const outcome = await defaultApplicationAdapters.characterKit.openRig(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'apply_character_kit_preset') {
        const outcome = await defaultApplicationAdapters.characterKit.applyPreset(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'track_character_kit_job') {
        const outcome = await defaultApplicationAdapters.characterKit.trackJob(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'create_video_editor_project') {
        const outcome = await defaultApplicationAdapters.videoEditor.create(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'open_video_editor_project') {
        const outcome = await defaultApplicationAdapters.videoEditor.openProject(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'add_video_editor_clips') {
        const outcome = await defaultApplicationAdapters.videoEditor.addClips(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'order_video_editor_clips') {
        const outcome = await defaultApplicationAdapters.videoEditor.orderClips(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'trim_video_editor_clip') {
        const outcome = await defaultApplicationAdapters.videoEditor.trimClip(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'add_video_editor_audio') {
        const outcome = await defaultApplicationAdapters.videoEditor.addAudio(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'validate_video_editor_timeline') {
        const outcome = await defaultApplicationAdapters.videoEditor.validateTimeline()
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'export_video_editor') {
        if (!action.confirm) throw new Error(i18n.t('wizard:actionErrors.exportVideoEditorConfirm'))
        const outcome = await defaultApplicationAdapters.videoEditor.exportProject(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'track_video_editor_export') {
        const outcome = await defaultApplicationAdapters.videoEditor.trackExport()
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'create_comic') {
        const outcome = await defaultApplicationAdapters.comic.create(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'generate_comic') {
        if (!action.confirm) throw new Error(i18n.t('wizard:actionErrors.drawPanelsConfirm'))
        const outcome = await defaultApplicationAdapters.comic.generate(action, createdComicId || undefined, onStep)
        results.push({
          action,
          ok: outcome.state !== 'failed',
          message: outcome.message,
          report: executionReport({
            state: outcome.state,
            message: outcome.message,
            recoverable: outcome.state === 'partial' || outcome.state === 'failed',
            target: outcome.target,
            executionKey: executionKey({
              workspace: executionWorkspace,
              type: action.type,
              targetId: outcome.target.id,
              params: action,
            }),
          }),
        })
      } else if (action.type === 'generate_comic_panel') {
        if (!action.confirm) throw new Error(i18n.t('wizard:actionErrors.regeneratePanelConfirm'))
        const outcome = await defaultApplicationAdapters.comic.generatePanel(action.pageNumber, action.panelNumber, onStep)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'attach_studio_references') {
        const outcome = await defaultApplicationAdapters.studio.attachReferences(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'configure_studio_loras') {
        const outcome = await defaultApplicationAdapters.studio.configureLoras(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'inspect_queue') {
        const outcome = await defaultApplicationAdapters.queue.inspect(action.scope)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'cancel_task') {
        const { requestComicArtworkCancel } = await import('../comics/generateArtwork')
        const cancelledBatch = requestComicArtworkCancel()
        try {
          const outcome = await defaultApplicationAdapters.queue.cancel(action.taskId, action.confirm)
          results.push({
            action,
            ok: true,
            message: cancelledBatch
              ? i18n.t('wizard:replies.alsoCancelPanelBatch', { detail: outcome.message })
              : outcome.message,
            report: outcome.report,
          })
        } catch (error) {
          if (!cancelledBatch) throw error
          results.push({
            action,
            ok: true,
            message: i18n.t('wizard:replies.cancelPanelBatch'),
          })
        }
      } else if (action.type === 'resume_task') {
        const outcome = await defaultApplicationAdapters.queue.resume(action.taskId, action.confirm)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'retry_task') {
        const outcome = await defaultApplicationAdapters.queue.retry(action.taskId, action.confirm)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'select_workspace') {
        const outcome = await defaultApplicationAdapters.workspace.select(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else if (action.type === 'create_workspace') {
        const outcome = await defaultApplicationAdapters.workspace.create(action)
        results.push({ action, ok: true, message: outcome.message, report: outcome.report })
      } else {
        throw new Error(i18n.t('wizard:actionErrors.noExecutor', { action: action.type }))
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      results.push({ action, ok: false, message })
      failedActionTypes.add(action.type)
      if (action.type === 'prepare_video' || action.type === 'prepare_image' || action.type === 'prepare_audio' || action.type === 'prepare_3d') preparedStudio = false
    }
    const last = results.at(-1)
    if (last && last.action === action) {
      if (!last.ok) failedActionTypes.add(action.type)
      if (!last.report) {
        let target: AgentExecutionTarget | undefined
        if (action.type === 'create_comic' || action.type === 'generate_comic' || action.type === 'generate_comic_panel') {
          const { useComicStore } = await import('../comics/store')
          const project = useComicStore.getState().project
          target = { kind: 'comic', id: project.id, title: project.title }
          if (action.type === 'create_comic' && last.ok) createdComicId = project.id
        }
        last.report = executionReport({
          state: inferExecutionState(action.type, last.ok),
          message: last.message,
          target,
          recoverable: !last.ok,
          executionKey: executionKey({
            workspace: executionWorkspace,
            type: action.type,
            targetId: target?.id || createdComicId || stagedProductionId,
            params: action,
          }),
        })
      }
      if (actionExecutionKey && last.report) last.report.executionKey = actionExecutionKey
      if (last.ok && isExpensiveAction(action.type) && last.report.executionKey) {
        rememberExecution(last.report)
      }
    }
  }
  return results
}
