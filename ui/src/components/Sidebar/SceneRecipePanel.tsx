/** Plan, run and mount scene recipes under the current generation policy. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { TFunction } from 'i18next'
import { Box, Image as ImageIcon, Loader2, Play, Sparkles, Square, Video, X } from 'lucide-react'
import { fetchOutputMetadata, getFileUrl, getOutputThumbnailUrl, type ApiOutput } from '../../api/client'
import {
  listenForProgrammaticVideoPreparation,
  type ProgrammaticVideoPreparation,
  type ProgrammaticVideoPreparationAck,
} from '../../features/agent/programmaticVideoHandoff'
import { controlReason } from '../../i18n/controlLabel'
import { useUiTranslation } from '../../i18n'
import { RecipePlanningControls, type RecipePlanningOptions } from '../../features/scene3d/RecipePlanningControls'
import { AssetInput } from '../../features/asset-picker/AssetInput.tsx'
import { useStore } from '../../stores/useStore'
import {
  EXAMPLE_SAUCER_CRUISE_RECIPE,
  compileRecipeShot,
  listRecipeShots,
  parseSceneRecipeText,
  RECIPE_RIG_ANIMATIONS,
  RECIPE_RIG_PROFILES,
  withResolvedSources,
  type RecipeAssetKind,
  type RecipeRigAnimation,
  type RecipeRigProfile,
  type SceneRecipe,
  type SceneRecipeShot,
} from '../../lib/sceneRecipe'
import { watchRecipeStep, throwIfAborted } from '../../lib/sceneRecipe/jobs'
import { requestScenePlan } from '../../lib/sceneRecipe/requestPlan'
import { RecipeRigHistory, resolveRecipeAssets } from '../../lib/sceneRecipeAssets'
import {
  effectiveSceneGenerationPolicy,
  SceneGenerationPolicyError,
  withSceneGenerationPolicy,
  type SceneGenerationPolicy,
} from '../../lib/sceneGenerationPolicy'
import { characterKitRecipeInventory, type CharacterKitLibrary } from '../../lib/characterKit'
import type { Scene } from '../../types'

type LoadedAsset = {
  key: string
  name: string
  kind: RecipeAssetKind
  source: string
  previewUrl: string
  description?: string
  rig_profile?: RecipeRigProfile
  animations?: RecipeRigAnimation[]
  seamlessHorizontal?: boolean
}

const DEFAULT_INTENT = 'Same saucer: first it rises behind the ridge, then it cruises left to right.'

type PendingProgrammaticPreparationAck = {
  request: ProgrammaticVideoPreparation
  selectedSources: string[]
  resolve: (ack: ProgrammaticVideoPreparationAck) => void
  reject: (error: Error) => void
}

function assetKindLabel(kind: RecipeAssetKind, t: TFunction<'scene3d'>) {
  return kind === 'model3d' ? t('recipe.typeModel') : kind === 'video' ? t('recipe.typeVideo') : t('recipe.typeStill')
}

function assetPlanLabel(asset: SceneRecipe['assets'][number], t: TFunction<'scene3d'>): string {
  const type = assetKindLabel(asset.kind, t)
  return asset.source ? t('recipe.useAsset', { type, source: asset.source }) : t('recipe.generateAsset', { type, prompt: asset.prompt || asset.id })
}

function shotPlanLabel(shot: SceneRecipeShot, t: TFunction<'scene3d'>): string {
  if (shot.template) return `${shot.template} · ${Object.values(shot.slots ?? {}).join(' · ') || t('recipe.templateSlots')}`
  const layers = shot.layers ?? []
  const camera = layers.find(layer => layer.type === 'camera')?.cameraPreset || 'camera-locked'
  const action = layers
    .filter(layer => layer.type === 'model3d' || layer.type === 'image' || layer.type === 'video')
    .map(layer => layer.motion || layer.asset || layer.id)
    .join(' · ')
  return `${camera}${action ? ` · ${action}` : ''}`
}

function RecipePlanSummary({ plannedRecipe }: { plannedRecipe: SceneRecipe }) {
  const { t } = useUiTranslation('scene3d')
  const shots = listRecipeShots(plannedRecipe)
  return (
    <section aria-label={t('recipe.planAria')} className="space-y-1.5 rounded border border-cyan-400/30 bg-cyan-400/[.07] p-2">
      <div className="text-[9px] font-medium uppercase tracking-wider text-cyan-100">{t('recipe.reviewPlan', { count: shots.length })}</div>
      <div className="space-y-1">
        {plannedRecipe.assets.map(asset => (
          <p key={asset.id} className="text-[8px] leading-relaxed text-text-secondary"><span className="font-medium text-cyan-100">{asset.id}</span> — {assetPlanLabel(asset, t)}</p>
        ))}
      </div>
      <div className="space-y-1 border-t border-cyan-400/15 pt-1">
        {shots.map((shot, index) => (
          <p key={`${shot.name}-${index}`} className="text-[8px] text-text-muted">{index + 1}. {shot.name} · {t('recipe.shotDuration', { seconds: shot.duration || plannedRecipe.scene.duration || 5 })} · {shotPlanLabel(shot, t)}</p>
        ))}
      </div>
    </section>
  )
}

function callerGenerationPolicy(
  mode: 'manual' | 'auto',
  noVideoGeneration: boolean,
  trustedPolicy?: ProgrammaticVideoPreparation['generationPolicy'],
): SceneGenerationPolicy {
  const selectedPolicy = mode === 'manual' ? 'provided_only' : noVideoGeneration ? 'no_video_generation' : 'auto'
  return effectiveSceneGenerationPolicy(
    trustedPolicy,
    selectedPolicy,
  )
}

function recipeErrorMessage(reason: unknown, t: TFunction<'scene3d'>): string {
  if (reason instanceof SceneGenerationPolicyError) {
    if (reason.code === 'generation_forbidden') {
      return t('recipe.policyError.generationForbidden', {
        policy: reason.policy,
        assetId: reason.assetId,
        kind: reason.kind === 'audio' ? t('recipe.typeAudio') : assetKindLabel(reason.kind as RecipeAssetKind, t),
      })
    }
    return t('recipe.policyError.unknown')
  }
  return reason instanceof Error ? reason.message : String(reason)
}

function previewForOutput(item: ApiOutput): string {
  if (item.thumbnail_url) return item.thumbnail_url
  if (item.type === 'image') return item.url
  if (item.type === 'model3d') return getOutputThumbnailUrl(item.name)
  return ''
}

function kindForOutput(item: ApiOutput): RecipeAssetKind {
  if (item.type === 'model3d') return 'model3d'
  if (item.type === 'video') return 'video'
  return 'image'
}

function describeOutputParams(params: Record<string, unknown> | null): string | undefined {
  if (!params) return undefined
  const candidates = [params.prompt, params._tts_original_prompt, params.description, params.source_prompt]
  const prompt = candidates.find(value => typeof value === 'string' && value.trim())
  const animations = Array.isArray(params.animations)
    ? params.animations.filter(value => typeof value === 'string').slice(0, 16)
    : []
  const parts = [
    typeof prompt === 'string' ? prompt.replace(/\s+/g, ' ').trim().slice(0, 700) : '',
    animations.length ? `Embedded skeletal clips: ${animations.join(', ')}.` : '',
  ].filter(Boolean)
  return parts.length ? parts.join(' ') : undefined
}

function AssetThumb({
  name, kind, previewUrl, onRemove, disabledReason,
}: {
  name: string
  kind: RecipeAssetKind
  previewUrl: string
  onRemove: () => void
  disabledReason?: string
}) {
  const { t } = useUiTranslation('scene3d')
  const [broken, setBroken] = useState(false)
  const showImage = Boolean(previewUrl) && !broken
  return (
    <div className="relative">
      <div title={name} className="relative aspect-square w-full overflow-hidden rounded-lg border border-cyan-300 text-left ring-2 ring-cyan-300/70">
        {showImage ? (
          <img src={previewUrl} alt="" className="h-full w-full object-cover bg-bg-active" onError={() => setBroken(true)} />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-bg-active text-text-muted">
            {kind === 'model3d' ? <Box size={18} /> : kind === 'video' ? <Video size={18} /> : <ImageIcon size={18} />}
          </div>
        )}
        <span className="absolute inset-x-0 bottom-0 truncate bg-black/70 px-1 py-0.5 text-[8px] text-white">{name}</span>
        <span className="absolute left-1 top-1 rounded bg-black/65 px-1 text-[7px] uppercase tracking-wide text-cyan-100">
          {kind === 'model3d' ? t('recipe.kindGlb') : kind === 'video' ? t('recipe.kindVideo') : t('recipe.kindImage')}
        </span>
      </div>
      <button
        type="button"
        disabled={Boolean(disabledReason)}
        title={disabledReason || t('recipe.removeAria', { name })}
        onClick={onRemove}
        className="absolute -right-1 -top-1 z-10 rounded-full border border-border bg-black/80 p-0.5 text-red-200 hover:bg-red-600"
        aria-label={t('recipe.removeAria', { name })}
      >
        <X size={10} />
      </button>
    </div>
  )
}

type PanelProps = {
  disabled?: boolean
  title?: string
  outputs: ApiOutput[]
  characterKits?: CharacterKitLibrary
  onApply: (recipe: SceneRecipe, scene: Scene, status: (message: string) => void, prompt: string) => Promise<void>
}

type RecipeDraft = RecipePlanningOptions & {
  recipeText: string
  selected: LoadedAsset[]
  shots: SceneRecipeShot[]
  plannedRecipe: SceneRecipe | null
  activeShot: number
  rigs: RecipeRigHistory
}

function newDraft(workspace: string): RecipeDraft {
  return {
    mode: 'auto', noVideoGeneration: false, intent: DEFAULT_INTENT, selected: [],
    recipeText: JSON.stringify(EXAMPLE_SAUCER_CRUISE_RECIPE, null, 2),
    shots: [], plannedRecipe: null, activeShot: 0, rigs: new RecipeRigHistory(workspace),
  }
}

type PanelSession = { drafts: Map<string, RecipeDraft>; wizardActive: boolean }

export function SceneRecipePanel(props: PanelProps) {
  const workspace = useStore(s => s.activeWorkspace)
  // The key detaches metadata, viewer and planning callbacks from previous
  // workspaces. Drafts are local to this mounted editor, never persisted.
  const [session] = useState<PanelSession>(() => ({ drafts: new Map(), wizardActive: false }))
  return <WorkspaceRecipePanel key={workspace} {...props} workspace={workspace} session={session} />
}

function WorkspaceRecipePanel({
  disabled, title, outputs, characterKits, onApply, workspace, session,
}: PanelProps & { workspace: string; session: PanelSession }) {
  const { t } = useUiTranslation('scene3d')
  const [draft, setDraft] = useState(() => session.drafts.get(workspace) ?? newDraft(workspace))
  const { mode, noVideoGeneration, intent, recipeText, selected, shots, plannedRecipe, activeShot, rigs } = draft
  const updateDraft = (changes: Partial<RecipeDraft>) => setDraft(current => ({ ...current, ...changes }))
  const updateSelection = (transform: (assets: LoadedAsset[]) => LoadedAsset[]) => {
    setDraft(current => ({ ...current, selected: transform(current.selected) }))
  }
  const [programmaticPreparation, setProgrammaticPreparation] = useState<ProgrammaticVideoPreparation | null>(null)

  const [busy, setBusy] = useState<'write' | 'run' | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(() => session.wizardActive ? t('recipe.wizardPreparationWorkspaceCleared') : null)
  const abortRef = useRef<AbortController | null>(null)
  const outputsRef = useRef(outputs)
  const pendingPreparationAckRef = useRef<PendingProgrammaticPreparationAck | null>(null)
  const disabledRef = useRef(Boolean(disabled))
  const translationRef = useRef(t)
  outputsRef.current = outputs
  disabledRef.current = Boolean(disabled)
  translationRef.current = t

  useLayoutEffect(() => () => {
    abortRef.current?.abort()
    abortRef.current = null
  }, [])

  useLayoutEffect(() => {
    // Never turn a trusted Wizard handoff into an unrestricted local draft.
    session.wizardActive = Boolean(programmaticPreparation)
    if (!programmaticPreparation) session.drafts.set(workspace, draft)
  }, [session, workspace, programmaticPreparation, draft])

  const gallery = useMemo(() => {
    const images = outputs.filter(item => item.type === 'image' || item.type === 'video')
    const models = outputs.filter(item => item.type === 'model3d' && /\.glb$/i.test(item.name))
    return { images, models }
  }, [outputs])


  useLayoutEffect(() => {
    const unsubscribe = listenForProgrammaticVideoPreparation(async request => {
      if (disabledRef.current) {
        throw new Error(translationRef.current('recipe.wizardPreparationDisabled'))
      }
      if (abortRef.current) {
        throw new Error(translationRef.current('recipe.wizardPreparationBusy'))
      }
      if (workspace !== request.workspace) {
        throw new Error(translationRef.current('recipe.wizardPreparationWorkspaceMismatch', {
          expected: request.workspace,
          current: workspace,
        }))
      }
      if (pendingPreparationAckRef.current) {
        const stale = pendingPreparationAckRef.current
        pendingPreparationAckRef.current = null
        stale.reject(new Error(translationRef.current('recipe.wizardPreparationSuperseded')))
      }

      const selectedSources = [...request.outputNames]
      const loaded = selectedSources.map(name => {
        const matches = outputsRef.current.filter(output => output.name === name)
        if (!matches.length) {
          throw new Error(translationRef.current('recipe.wizardOutputMissing', { name }))
        }
        if (matches.length !== 1) {
          throw new Error(translationRef.current('recipe.wizardOutputAmbiguous', { name }))
        }
        const output = matches[0]
        if (output.type !== 'image' && output.type !== 'video' && output.type !== 'model3d') {
          throw new Error(translationRef.current('recipe.wizardOutputNonVisual', { name }))
        }
        return {
          key: output.name,
          name: output.name,
          kind: kindForOutput(output),
          source: output.name,
          previewUrl: previewForOutput(output),
        } satisfies LoadedAsset
      })
      const accepted: ProgrammaticVideoPreparation = {
        ...request,
        intent: request.intent,
        outputNames: loaded.map(asset => asset.source),
      }
      const reflected = new Promise<ProgrammaticVideoPreparationAck>((resolve, reject) => {
        pendingPreparationAckRef.current = {
          request: accepted,
          selectedSources: accepted.outputNames,
          resolve,
          reject,
        }
      })
      setProgrammaticPreparation(accepted)
      setDraft({
        ...newDraft(workspace),
        mode: accepted.generationPolicy === 'provided_only' ? 'manual' : 'auto',
        noVideoGeneration: accepted.generationPolicy === 'no_video_generation',
        intent: accepted.intent, selected: loaded, recipeText: '',
      })
      setError(null)
      setStatus(translationRef.current('recipe.wizardPreparationLoaded', { policy: accepted.generationPolicy }))
      return reflected
    })
    return () => {
      const pending = pendingPreparationAckRef.current
      pendingPreparationAckRef.current = null
      pending?.reject(new Error(translationRef.current('recipe.wizardPreparationUnmounted')))
      unsubscribe()
    }
  }, [workspace])

  useEffect(() => {
    const pending = pendingPreparationAckRef.current
    const active = programmaticPreparation
    if (!pending || !active) return
    if (pending.request !== active) return
    if (workspace !== pending.request.workspace) {
      pendingPreparationAckRef.current = null
      pending.reject(new Error(translationRef.current('recipe.wizardPreparationWorkspaceRejected')))
      setProgrammaticPreparation(null)
      setDraft(newDraft(workspace))
      setError(translationRef.current('recipe.wizardPreparationWorkspaceRejected'))
      return
    }
    const reflectedSources = selected.map(asset => asset.source)
    const sourcesMatch = reflectedSources.length === pending.selectedSources.length
      && reflectedSources.every((source, index) => source === pending.selectedSources[index])
    if (intent !== pending.request.intent || !sourcesMatch) return
    pendingPreparationAckRef.current = null
    pending.resolve({
      message: translationRef.current('recipe.wizardPreparationReady', { policy: active.generationPolicy }),
      policy: active.generationPolicy,
    })
  }, [intent, programmaticPreparation, selected, workspace])

  const resetProgrammaticPreparation = () => {
    const pending = pendingPreparationAckRef.current
    pendingPreparationAckRef.current = null
    pending?.reject(new Error(t('recipe.wizardPreparationReset')))
    setProgrammaticPreparation(null)
    setDraft(newDraft(workspace))
    setStatus(t('recipe.wizardPreparationReset'))
    setError(null)
  }

  const trustedPolicy = programmaticPreparation?.generationPolicy

  const perform = async (phase: 'run' | 'write', start: (signal: AbortSignal) => Promise<void>) => {
    if (abortRef.current) return
    const controller = new AbortController()
    abortRef.current = controller
    setBusy(phase)
    setError(null)
    try {
      await watchRecipeStep(start, controller.signal)
    } catch (reason) {
      if (!controller.signal.aborted) setError(recipeErrorMessage(reason, t))
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null
        if (controller.signal.aborted) setStatus(null)
        setBusy(null)
      }
    }
  }

  const applyShot = async (recipe: SceneRecipe, shot: SceneRecipeShot, resolved: Record<string, string>, signal: AbortSignal) => {
    throwIfAborted(signal)
    const scene = compileRecipeShot(recipe, shot, resolved, filename => getFileUrl(filename, workspace))
    await onApply({ ...recipe, record: false, save: false }, scene, message => {
      if (!signal.aborted) setStatus(message)
    }, intent.trim())
    throwIfAborted(signal)
  }

  const showRecipe = (recipe: SceneRecipe, nextShots: SceneRecipeShot[], index = 0) => {
    updateDraft({
      recipeText: JSON.stringify(recipe, null, 2), plannedRecipe: recipe,
      shots: nextShots, activeShot: index,
    })
  }

  const addOutput = async (item: ApiOutput) => {
    const kind = kindForOutput(item)
    updateSelection(current => current.some(asset => asset.source === item.name) ? current : [
      ...current,
      { key: item.name, name: item.name, kind, source: item.name, previewUrl: previewForOutput(item) },
    ])
    try {
      const metadata = await fetchOutputMetadata(item.name, workspace)
      const description = describeOutputParams(metadata.params)
      const rawProfile = typeof metadata.params?.rig_profile === 'string' ? metadata.params.rig_profile : ''
      const rigProfile = RECIPE_RIG_PROFILES.find(profile => profile === rawProfile)
      const animations = Array.isArray(metadata.params?.animations)
        ? metadata.params.animations.filter((animation): animation is RecipeRigAnimation => typeof animation === 'string' && RECIPE_RIG_ANIMATIONS.includes(animation as RecipeRigAnimation))
        : []
      const seamlessHorizontal = metadata.params?.seamlessHorizontal === true || metadata.params?.seamless_horizontal === true
      if (!description && !animations.length && !seamlessHorizontal) return
      updateSelection(current => current.map(asset => asset.source === item.name ? {
        ...asset,
        description,
        rig_profile: rigProfile,
        animations: animations.length ? animations : undefined,
        seamlessHorizontal: seamlessHorizontal || undefined,
      } : asset))
    } catch {
      // Imported and legacy outputs may not have a readable sidecar. The exact
      // source and filename remain enough for manual composition.
    }
  }

  const writeRecipe = () => perform('write', async signal => {
    if (!intent.trim()) return
    const policy = callerGenerationPolicy(mode, noVideoGeneration, trustedPolicy)
    setStatus(t('recipe.interpreting'))
    const loaded = selected.map(({ name, kind, source, description, rig_profile, animations, seamlessHorizontal }) =>
      ({ name, kind, source, description, rig_profile, animations, seamlessHorizontal }))
    const kit = characterKits ? characterKitRecipeInventory(characterKits) : []
    const inventory = [...loaded, ...kit.filter(item => !loaded.some(asset => asset.source === item.source))]
    const recipe = await requestScenePlan({
      intent, workspace, inventory, mode, policy, signal,
      onRepair: (attempt, message) => setStatus(t('recipe.repairing', { attempt, message })),
    })
    throwIfAborted(signal)
    const nextShots = listRecipeShots(recipe)
    showRecipe(recipe, nextShots)
    setStatus(t('recipe.ready', { name: recipe.name, count: nextShots.length }))
  })

  const readRecipe = () => withSceneGenerationPolicy(
    parseSceneRecipeText(recipeText), callerGenerationPolicy(mode, noVideoGeneration, trustedPolicy),
  )

  const runRecipe = () => perform('run', async signal => {
    const recipe = readRecipe()
    setStatus(mode === 'manual' ? t('recipe.usingLoaded') : t('recipe.resolving'))
    const resolved = await resolveRecipeAssets(recipe, {
      workspace, rigs, signal,
      onCheckpoint: sources => showRecipe(withResolvedSources(recipe, sources), []),
      onStatus: setStatus,
      generateMissing: mode === 'auto',
      policy: recipe.generationPolicy,
    })
    throwIfAborted(signal)
    const stored = withResolvedSources(recipe, resolved)
    const nextShots = listRecipeShots(stored)
    showRecipe(stored, nextShots)
    await applyShot(stored, nextShots[0], resolved, signal)
    setStatus(t('recipe.mounted', { name: nextShots[0].name }))
  })

  const mountShot = (index: number) => perform('run', async signal => {
    // The editable JSON is authoritative even when an earlier shot was mounted.
    const recipe = readRecipe()
    const resolved = Object.fromEntries(recipe.assets.filter(asset => asset.source).map(asset => [asset.id, asset.source as string]))
    const nextShots = listRecipeShots(recipe)
    const shot = nextShots[index]
    if (!shot) return
    await applyShot(recipe, shot, resolved, signal)
    showRecipe(recipe, nextShots, index)
    setStatus(t('recipe.mountedEdit', { name: shot.name }))
  })

  const locked = Boolean(busy || disabled)
  const disabledReason = (disabled && title) || controlReason(locked, 'disabled.actionInProgress')

  return (
    <div className="space-y-2 rounded border border-cyan-400/30 bg-cyan-400/[.04] p-2">
      <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-cyan-200">
        <Sparkles size={12} /> {t('recipe.title')}
      </div>
      <RecipePlanningControls
        mode={mode}
        noVideoGeneration={noVideoGeneration}
        intent={intent}
        disabledReason={disabledReason}
        writing={busy === 'write'}
        hasSelection={selected.length > 0}
        wizardPolicy={trustedPolicy}
        onChange={updateDraft}
        onReset={resetProgrammaticPreparation}
        onPlan={writeRecipe}
        onExample={() => showRecipe(EXAMPLE_SAUCER_CRUISE_RECIPE, listRecipeShots(EXAMPLE_SAUCER_CRUISE_RECIPE))}
      >
        <div className="space-y-2">
          <AssetInput
            label={t('recipe.imagesFromApp')}
            placeholder={t('recipe.images')}
            items={gallery.images}
            accept="image/*,video/*"
            disabled={locked}
            title={disabledReason}
            constraints={{ kinds: ['image', 'video'], maxCount: 1, optional: true }}
            onChoose={item => { if (item) void addOutput(item) }}
          />
          <AssetInput
            label={t('recipe.glbFromApp')}
            placeholder={t('recipe.models')}
            items={gallery.models}
            accept=".glb,model/gltf-binary"
            disabled={locked}
            title={disabledReason}
            constraints={{ kinds: ['model3d'], maxCount: 1, optional: true }}
            onChoose={item => { if (item) void addOutput(item) }}
          />
          {selected.length > 0 && (
            <div>
              <div className="mb-1 text-[9px] uppercase tracking-wider text-text-muted">{t('recipe.selectedCount', { count: selected.length })}</div>
              <div className="grid grid-cols-3 gap-1.5">
                {selected.map(asset => (
                  <AssetThumb
                    key={asset.key}
                    name={asset.name}
                    kind={asset.kind}
                    previewUrl={asset.previewUrl}
                    disabledReason={disabledReason}
                    onRemove={() => updateSelection(current => current.filter(item => item.key !== asset.key))}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </RecipePlanningControls>
      {plannedRecipe && <RecipePlanSummary plannedRecipe={plannedRecipe} />}
      <details className="rounded border border-border bg-bg-primary/30 px-2 py-1.5">
        <summary className="cursor-pointer text-[9px] text-text-muted">{t('recipe.advancedJson')}</summary>
        <textarea
          aria-label={t('recipe.jsonAria')}
          rows={8}
          value={recipeText}
          disabled={locked}
          title={disabledReason}
          onChange={event => updateDraft({ recipeText: event.target.value, plannedRecipe: null, shots: [], activeShot: 0 })}
          spellCheck={false}
          className="mt-1 w-full resize-y rounded border border-border bg-bg-primary px-2 py-1.5 font-mono text-[9px] text-text-primary"
        />
      </details>
      <div className="flex gap-1.5">
        <button
          type="button"
          disabled={locked}
          title={disabledReason}
          onClick={() => void runRecipe()}
          className="flex flex-1 items-center justify-center gap-1 rounded bg-cyan-600 py-1.5 text-[10px] text-white disabled:opacity-40"
        >
          {busy === 'run' ? <Loader2 size={11} className="animate-spin" /> : <Play size={11} />}
          {busy === 'run' ? t('recipe.working') : mode === 'manual' ? t('recipe.compose') : t('recipe.generateCompose')}
        </button>
        {busy && (
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            className="flex items-center justify-center gap-1 rounded border border-red-400/50 px-2 py-1.5 text-[10px] text-red-200"
          >
            <Square size={10} /> {t('recipe.cancel')}
          </button>
        )}
      </div>
      {shots.length > 1 && (
        <div className="flex flex-wrap gap-1">
          {shots.map((shot, index) => (
            <button
              key={`${shot.name}-${index}`}
              type="button"
              disabled={locked}
              title={disabledReason}
              onClick={() => void mountShot(index)}
              className={`rounded border px-1.5 py-1 text-[9px] ${
                index === activeShot ? 'border-cyan-300 bg-cyan-400/15 text-cyan-100' : 'border-border text-text-muted'
              }`}
            >
              {shot.name}
            </button>
          ))}
        </div>
      )}
      {status && <p className="text-[9px] text-cyan-200">{status}</p>}
      {error && <p className="text-[9px] text-red-300">{error}</p>}
    </div>
  )
}
