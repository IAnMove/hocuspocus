import { useFieldIds } from '../common/fieldIds'
import { useState, useCallback, useEffect, useRef } from 'react'
import { ChevronDown, ChevronRight, RotateCcw, Check, Download, Trash2, Cpu, RefreshCw, Loader2, FolderOpen, Plus, HardDrive } from 'lucide-react'
import type { ModelFolderCandidate } from '../../types'
import { useStore, getFamiliesForMode, getModelsForFamily } from '../../stores/useStore'
import * as api from '../../api/client'
import type { GenerationMode, ModelLicence } from '../../types'
import { FAMILIES, resolveVariant, onOsThemeChange, themeTextKey, type FamilyId, type ThemeMode } from '../../lib/theme'
import { setUiLanguage, useUiTranslation, type UiLanguage } from '../../i18n'
import { controlLabel } from '../../i18n/controlLabel'
import { H3ModelName } from '../Sidebar/H3ModelInfo'
import { ModelCatalogInfo } from '../Sidebar/ModelCatalogInfo'
import { LicenceNotice } from '../common/LicenceNotice'
import { licenceForModel } from '../../lib/licenceNotice'
import { catalogVramGb, isRemoteModel } from '../../lib/modelCatalog'
import { showsCudaControls, usePlatformCapabilities } from '../../lib/usePlatformCapabilities'
import { MINIMAX_MUSIC_COMMUNITY_MODELS, modelRequirementsText } from '../../lib/minimaxMusicCatalog'

const VISIBILITY_MODES: GenerationMode[] = ['image', 'video', 'audio', 'model3d', 'avatar']

interface DownloadModelState {
  model_type: string
  runtime?: { installed?: boolean; compatible?: boolean; install_hint?: string | null } | null
}

function modelDownloadLabel(model: DownloadModelState, error?: string) {
  const blocked = model.model_type === 'trellis2' && (!model.runtime?.installed || model.runtime?.compatible === false)
  if (blocked) return model.runtime?.install_hint || controlLabel('disabled.modelNotInstalled')
  if (error) return controlLabel('a11y.downloadFailed', { error })
  return controlLabel('a11y.downloadModel')
}

function modelDeleteLabel(deleting: boolean, confirming: boolean) {
  if (deleting) return controlLabel('disabled.deletingModel')
  if (confirming) return controlLabel('a11y.confirmDeleteModel')
  return controlLabel('a11y.deleteModel')
}

// Family collapse state persists so "collapse the families I never use"
// (issue #14) sticks across sessions — unlike the mode groups, which are
// navigational and reset each visit.
const COLLAPSED_FAMILIES_KEY = 'maestro-collapsed-model-families'

function ModelVisibilitySection() {
  const { t } = useUiTranslation('studio')
  const { t: tSettings } = useUiTranslation('settings')
  const models = useStore(s => s.models)
  const families = useStore(s => s.families)
  const enabledModels = useStore(s => s.enabledModels)
  const toggleModelEnabled = useStore(s => s.toggleModelEnabled)
  const resetEnabledModels = useStore(s => s.resetEnabledModels)
  const setAllModelsEnabled = useStore(s => s.setAllModelsEnabled)
  const setModelsEnabled = useStore(s => s.setModelsEnabled)
  const loadModels = useStore(s => s.loadModels)
  // Mature Mode gate: nsfw_only models are hidden from this list when
  // Mature Mode is off. When the user enables Mature Mode (via the
  // Services panel), updateServicesConfig auto-adds them to
  // enabledModels — they appear here pre-checked and ready to use.
  const nsfwMode = useStore(s => s.servicesConfig?.nsfw_mode ?? false)
  const modelVisibilityFocus = useStore(s => s.modelVisibilityFocus)
  const clearModelVisibilityFocus = useStore(s => s.clearModelVisibilityFocus)
  // Root open by default so the section is discoverable; mode groups
  // (Image/Video/Audio/Edit) start collapsed to keep the list scannable.
  const [open, setOpen] = useState(true)
  const [expandedModes, setExpandedModes] = useState<Set<GenerationMode>>(new Set())
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  // Model pre-downloads in flight (click on the download icon). Byte-level
  // progress shows in the global DownloadStatusBanner; this set only drives
  // the per-row spinner and the completion refresh.
  const [downloading, setDownloading] = useState<Set<string>>(new Set())
  const [downloadErrors, setDownloadErrors] = useState<Record<string, string>>({})
  const sectionRef = useRef<HTMLDivElement>(null)

  // Poll download status while any model download is in flight. Also runs
  // once on mount so a download started before the drawer was closed and
  // reopened picks its spinner back up.
  useEffect(() => {
    let cancelled = false
    const tick = async () => {
      try {
        const { downloads } = await api.fetchModelDownloads()
        if (cancelled) return
        const active = new Set<string>()
        const errors: Record<string, string> = {}
        let anyCompleted = false
        for (const [mt, d] of Object.entries(downloads)) {
          if (d.status === 'downloading') active.add(mt)
          else if (d.status === 'failed' && d.error) errors[mt] = d.error
          else if (d.status === 'completed') anyCompleted = true
        }
        setDownloading(prev => {
          if (prev.size === active.size && [...prev].every(mt => active.has(mt))) return prev
          return active
        })
        setDownloadErrors(errors)
        // A download finished since the last poll — refresh so the row
        // flips to the downloaded check mark.
        if (anyCompleted && downloading.size > 0 && active.size < downloading.size) loadModels()
      } catch { /* endpoint unavailable — ignore */ }
    }
    tick()
    if (downloading.size === 0) return
    const interval = setInterval(tick, 2000)
    return () => { cancelled = true; clearInterval(interval) }
  }, [downloading.size, loadModels])

  const handleDownload = useCallback(async (modelType: string) => {
    setDownloadErrors(prev => { const next = { ...prev }; delete next[modelType]; return next })
    setDownloading(prev => new Set(prev).add(modelType))
    try {
      await api.downloadModel(modelType)
    } catch (e) {
      console.error('Download start failed:', e)
      setDownloading(prev => { const next = new Set(prev); next.delete(modelType); return next })
      setDownloadErrors(prev => ({ ...prev, [modelType]: String(e) }))
    }
  }, [])

  // When the ModelSelector "+N more" hint fires, open this section, expand
  // the requested mode, and scroll it into view — then clear the request.
  useEffect(() => {
    if (!modelVisibilityFocus) return
    setOpen(true)
    setExpandedModes(prev => new Set(prev).add(modelVisibilityFocus))
    requestAnimationFrame(() => sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    clearModelVisibilityFocus()
  }, [modelVisibilityFocus, clearModelVisibilityFocus])

  const toggleMode = (mode: GenerationMode) => {
    setExpandedModes(prev => {
      const next = new Set(prev)
      if (next.has(mode)) next.delete(mode)
      else next.add(mode)
      return next
    })
  }

  // Collapsed family groups, keyed "mode:familyId", persisted (issue #14).
  const [collapsedFamilies, setCollapsedFamilies] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(COLLAPSED_FAMILIES_KEY)
      return raw ? new Set(JSON.parse(raw) as string[]) : new Set()
    } catch { return new Set() }
  })
  const toggleFamily = (key: string) => {
    setCollapsedFamilies(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      try { localStorage.setItem(COLLAPSED_FAMILIES_KEY, JSON.stringify([...next])) } catch { /* ignore */ }
      return next
    })
  }

  const handleDelete = useCallback(async (modelType: string) => {
    if (confirmDelete !== modelType) {
      setConfirmDelete(modelType)
      setTimeout(() => setConfirmDelete(null), 3000)
      return
    }
    setConfirmDelete(null)
    setDeleting(modelType)
    try {
      await api.deleteModel(modelType)
      // Refresh models to update download status
      await loadModels()
    } catch (e) {
      console.error('Delete failed:', e)
    } finally {
      setDeleting(null)
    }
  }, [confirmDelete, loadModels])

  // Group models by generation mode, hiding nsfw_only entries when
  // Mature Mode is off (they reappear instantly when the toggle flips).
  const visibleModels = models.filter(m => !m.nsfw_only || nsfwMode)
  type ModelRow = {
    model_type: string
    name: string
    is_downloaded?: boolean
    runtime?: { installed: boolean; compatible?: boolean; install_hint?: string | null }
    architecture?: string
    family?: string
    description?: string
    selector_help?: string
    shared_cache_group?: string[]
    resource_requirements?: { vram_gb?: number; ram_gb?: number; storage_gb?: number; platform?: string; backend?: string; tier?: 'stable' | 'experimental' | 'remote'; note?: string }
    is_i2v?: boolean
    is_t2v?: boolean
    generates_audio?: boolean
    supports_end_frame?: boolean
    supports_ref_images?: boolean
    tool_only?: boolean
    licenceId?: string
  }
  const modelsByMode = new Map<GenerationMode, { familyId: string; familyLabel: string; licence?: ModelLicence | null; models: ModelRow[] }[]>()
  for (const mode of VISIBILITY_MODES) {
    const modeFamilies = getFamiliesForMode(mode, families)
    const groups: { familyId: string; familyLabel: string; licence?: ModelLicence | null; models: ModelRow[] }[] = []
    for (const fam of modeFamilies) {
      const familyModels = getModelsForFamily(fam.id, visibleModels, mode)
      if (familyModels.length > 0) {
        groups.push({
          familyId: fam.id,
          familyLabel: fam.label,
          licence: fam.licence,
          models: familyModels.map(m => ({
            model_type: m.model_type,
            name: m.name,
            is_downloaded: m.is_downloaded,
            runtime: m.runtime,
            architecture: m.architecture,
            family: m.family,
            description: m.description,
            selector_help: m.selector_help,
            shared_cache_group: m.shared_cache_group,
            resource_requirements: m.resource_requirements,
            is_i2v: m.is_i2v,
            is_t2v: m.is_t2v,
            generates_audio: m.generates_audio,
            supports_end_frame: m.supports_end_frame,
            supports_ref_images: m.supports_ref_images,
            tool_only: m.tool_only,
            licenceId: m.licenceId,
          })),
        })
      }
    }
    modelsByMode.set(mode, groups)
  }

  // Hunyuan3D variants share HF repos, so deleting one removes the weights
  // of its downloaded siblings too — name them before the user confirms.
  const modelByType = new Map(models.map(m => [m.model_type, m]))
  const sharedDeleteNames = (m: ModelRow): string[] =>
    (m.shared_cache_group ?? [])
      .map(id => modelByType.get(id))
      .filter((sibling): sibling is NonNullable<typeof sibling> => !!sibling?.is_downloaded)
      .map(sibling => sibling.name)

  const enabledCount = enabledModels.size
  const totalCount = visibleModels.length
  const downloadedCount = visibleModels.filter(m => m.is_downloaded).length

  return (
    <div ref={sectionRef} className="scroll-mt-2">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1.5 text-[11px] text-text-secondary uppercase tracking-wider font-medium hover:text-text-primary transition-colors w-full"
      >
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        <span className="flex-1 text-left">{tSettings('system.enabledModels')}</span>
        <span className="text-[10px] text-text-muted font-normal normal-case flex items-center gap-1.5">
          {enabledCount}/{totalCount}
          <span className="text-text-muted">|</span>
          <span className="flex items-center gap-0.5">
            <Download size={9} />
            {downloadedCount}
          </span>
        </span>
      </button>

      {open && (
      <div className="mt-3 space-y-3">
      <div className="flex gap-2">
        <button
          onClick={resetEnabledModels}
          className="flex items-center gap-1 px-2 py-1 text-[10px] border border-border rounded text-text-secondary hover:text-text-primary hover:border-border-light transition-colors"
        >
          <RotateCcw size={10} />
          {tSettings('system.reset')}
        </button>
        <button
          onClick={() => setAllModelsEnabled(true)}
          className="px-2 py-1 text-[10px] border border-border rounded text-text-secondary hover:text-text-primary hover:border-border-light transition-colors"
        >
          {tSettings('system.all')}
        </button>
        <button
          onClick={() => setAllModelsEnabled(false)}
          className="px-2 py-1 text-[10px] border border-border rounded text-text-secondary hover:text-text-primary hover:border-border-light transition-colors"
        >
          {tSettings('system.none')}
        </button>
      </div>

      {VISIBILITY_MODES.map(mode => {
        const label = mode === 'image' ? tSettings('system.modes.image')
          : mode === 'video' ? tSettings('system.modes.video')
          : mode === 'audio' ? tSettings('system.modes.audio')
          : mode === 'model3d' ? tSettings('system.modes.model3d')
          : tSettings('system.modes.avatar')
        const groups = modelsByMode.get(mode) ?? []
        const modeModels = groups.flatMap(g => g.models)
        const modeEnabled = modeModels.filter(m => enabledModels.has(m.model_type)).length
        const modeDownloaded = modeModels.filter(m => m.is_downloaded).length
        const isExpanded = expandedModes.has(mode)

        return (
          <div key={mode}>
            <button
              onClick={() => toggleMode(mode)}
              className="flex items-center gap-1.5 w-full text-left"
            >
              {isExpanded ? <ChevronDown size={11} className="text-text-muted shrink-0" /> : <ChevronRight size={11} className="text-text-muted shrink-0" />}
              <span className="text-xs text-text-primary font-medium">{label}</span>
              <span className="text-[10px] text-text-muted ml-auto">
                {modeEnabled}/{modeModels.length}
                {modeDownloaded > 0 && (
                  <span className="ml-1 text-indicator-success">
                    ({modeDownloaded} <Download size={8} className="inline -mt-0.5" />)
                  </span>
                )}
              </span>
            </button>

            {isExpanded && (
              <div className="mt-1.5 ml-4 space-y-0.5">
                {groups.map(group => {
                  const famKey = `${mode}:${group.familyId}`
                  const famCollapsed = collapsedFamilies.has(famKey)
                  const famEnabled = group.models.filter(m => enabledModels.has(m.model_type)).length
                  const famAllEnabled = famEnabled === group.models.length && group.models.length > 0
                  // Single-family modes render flat — a header would be noise.
                  const showFamilyHeader = groups.length > 1
                  return (
                  <div key={group.familyId}>
                    {showFamilyHeader && (
                      <div className="flex items-center gap-1.5 mt-2 mb-1">
                        {/* Tri-state family toggle: checked = all enabled,
                            indeterminate = some. Click enables the rest,
                            or disables the whole family when all are on. */}
                        <input
                          type="checkbox"
                          checked={famAllEnabled}
                          ref={el => { if (el) el.indeterminate = famEnabled > 0 && !famAllEnabled }}
                          onChange={() => setModelsEnabled(group.models.map(m => m.model_type), !famAllEnabled)}
                          className="w-3 h-3 rounded border-border bg-bg-tertiary accent-accent-blue shrink-0"
                          aria-label={famAllEnabled ? tSettings('modelFamilies.disableAll', { family: group.familyLabel }) : tSettings('modelFamilies.enableAll', { family: group.familyLabel })}
                          title={famAllEnabled ? tSettings('modelFamilies.disableAll', { family: group.familyLabel }) : tSettings('modelFamilies.enableAll', { family: group.familyLabel })}
                        />
                        <button
                          onClick={() => toggleFamily(famKey)}
                          className="flex items-center gap-1 flex-1 min-w-0 text-left"
                        >
                          {famCollapsed
                            ? <ChevronRight size={10} className="text-text-muted shrink-0" />
                            : <ChevronDown size={10} className="text-text-muted shrink-0" />}
                          <span className="text-[10px] text-text-muted uppercase tracking-wider truncate">{group.familyLabel}</span>
                          <span className="text-[9px] text-text-muted ml-auto shrink-0 tabular-nums">{famEnabled}/{group.models.length}</span>
                        </button>
                      </div>
                    )}
                    <LicenceNotice licence={group.licence} />
                    {(!showFamilyHeader || !famCollapsed) && group.models.map((m, index) => {
                      const modelLicence = group.licence ? null : licenceForModel(m, families)
                      const previousLicence = index > 0 ? licenceForModel(group.models[index - 1], families) : null
                      const showModelLicence = Boolean(modelLicence && modelLicence.id !== previousLicence?.id)
                      const alsoDeletes = confirmDelete === m.model_type ? sharedDeleteNames(m) : []
                      const vramGb = catalogVramGb(m)
                      return (
                      <div key={m.model_type}>
                      {showModelLicence && <LicenceNotice licence={modelLicence} />}
                      <div
                        className="flex items-center gap-2 py-0.5 group"
                      >
                        <label className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={enabledModels.has(m.model_type)}
                            onChange={() => toggleModelEnabled(m.model_type)}
                            className="w-3.5 h-3.5 rounded border-border bg-bg-tertiary accent-accent-blue shrink-0"
                          />
                          {/* Download status / click-to-download. preventDefault
                              keeps the label from forwarding the click to the
                              enable checkbox. MMAudio rows are virtual entries
                              with no backend model def, so no button there —
                              their files fetch on first SFX generation. */}
                          {m.is_downloaded ? (
                            <Check size={10} className="text-indicator-success shrink-0" />
                          ) : m.model_type === 'ace_music_v1_flash' ? (
                            <span className="text-[10px] text-text-muted" title={tSettings('system.flashSetup')}>○</span>
                          ) : downloading.has(m.model_type) ? (
                            <Loader2 size={10} className="text-accent-blue shrink-0 animate-spin" />
                          ) : m.architecture === 'mmaudio' ? (
                            <Download size={10} className="text-text-muted shrink-0" />
                          ) : (
                            <button
                              disabled={m.model_type === 'trellis2' && (!m.runtime?.installed || m.runtime?.compatible === false)}
                              onClick={e => { e.preventDefault(); e.stopPropagation(); handleDownload(m.model_type) }}
                              className={`p-0.5 -m-0.5 rounded transition-colors shrink-0 ${
                                downloadErrors[m.model_type]
                                  ? 'text-red-400 hover:text-red-300'
                                  : 'text-text-muted hover:text-accent-blue'
                              }`}
                              title={modelDownloadLabel(m, downloadErrors[m.model_type])}
                              aria-label={modelDownloadLabel(m, downloadErrors[m.model_type])}
                            >
                              <Download size={10} />
                            </button>
                          )}
                          <span className={`text-xs truncate ${
                            m.is_downloaded
                              ? 'text-text-primary'
                              : 'text-text-muted group-hover:text-text-secondary'
                          }`}>
                            <H3ModelName modelType={m.model_type} fallback={m.name} />
                          </span>
                          {vramGb != null && (
                            <span className="shrink-0 text-[9px] text-text-muted tabular-nums">
                              {t('modelCatalog.vramBadge', { vram: vramGb })}
                            </span>
                          )}
                        </label>
                        {/* Delete button — only for downloaded models; a remote model has no files */}
                        {m.is_downloaded && m.model_type !== 'ace_music_v1_flash' && !isRemoteModel(m) && (
                          <button
                            onClick={() => handleDelete(m.model_type)}
                            disabled={deleting === m.model_type}
                            className={`p-0.5 rounded transition-colors shrink-0 ${
                              confirmDelete === m.model_type
                                ? 'bg-red-500/20 text-red-400'
                                : deleting === m.model_type
                                  ? 'text-text-muted cursor-wait'
                                  : 'text-text-muted opacity-0 group-hover:opacity-100 hover:text-red-400'
                            }`}
                            title={modelDeleteLabel(deleting === m.model_type, confirmDelete === m.model_type)}
                            aria-label={modelDeleteLabel(deleting === m.model_type, confirmDelete === m.model_type)}
                          >
                            <Trash2 size={11} />
                          </button>
                        )}
                      </div>
                      <ModelCatalogInfo model={m} />
                      {alsoDeletes.length > 0 && (
                        <p className="ml-6 text-[10px] text-red-400/90 leading-snug">
                          Shared weights — also deletes: {alsoDeletes.join(', ')}
                        </p>
                      )}
                      </div>
                      )
                    })}
                  </div>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}
    </div>
      )}
    </div>
  )
}

function CommunityMusicModelsSection() {
  const { t } = useUiTranslation('settings')
  const [open, setOpen] = useState(false)
  const formatFor = (id: string): string => {
    if (id === 'minimax_music3_webgpu') return t('communityMusic.formatWebgpu')
    return MINIMAX_MUSIC_COMMUNITY_MODELS.find(item => item.id === id)?.format || ''
  }
  const noteFor = (id: string): string => {
    if (id === 'minimax_music3_gguf') return t('communityMusic.noteGguf')
    if (id === 'minimax_music3_mlx') return t('communityMusic.noteMlx')
    if (id === 'minimax_music3_webgpu') return t('communityMusic.noteWebgpu')
    return ''
  }
  return (
    <div>
      <button
        onClick={() => setOpen(value => !value)}
        className="flex items-center gap-1.5 text-[11px] text-text-secondary uppercase tracking-wider font-medium hover:text-text-primary transition-colors w-full"
      >
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        <span className="flex-1 text-left">{t('communityMusic.title')}</span>
        <span className="text-[10px] text-text-muted font-normal normal-case">{t('communityMusic.experimental')}</span>
      </button>
      {open && (
        <div className="mt-3 space-y-2">
          <p className="text-[10px] text-text-muted leading-relaxed">
            {t('communityMusic.intro')}
          </p>
          {MINIMAX_MUSIC_COMMUNITY_MODELS.map(model => {
            const requirementsText = modelRequirementsText({
              ...model.requirements,
              platform: model.id === 'minimax_music3_gguf' ? t('communityMusic.platformGguf') : model.requirements.platform,
              backend: model.id === 'minimax_music3_webgpu' ? t('communityMusic.backendWebgpu') : model.requirements.backend,
              note: noteFor(model.id) || model.requirements.note,
            })
            return (
            <div key={model.id} className="rounded-lg border border-border bg-bg-tertiary/40 px-2.5 py-2">
              <div className="flex items-center gap-2">
                <span className="flex-1 min-w-0 text-[11px] text-text-primary truncate">{model.name}</span>
                <span className="shrink-0 rounded bg-amber-500/10 px-1.5 py-0.5 text-[9px] text-amber-300">{t('communityMusic.experimental')}</span>
                <a
                  href={model.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[10px] text-accent-blue hover:text-accent-blue-hover"
                  title={t('communityMusic.openRepo')}
                >
                  ↗
                </a>
              </div>
              <div className="mt-0.5 text-[10px] text-text-muted">{formatFor(model.id)}</div>
              <div className="mt-1 text-[10px] text-text-secondary" title={requirementsText}>
                {requirementsText}
              </div>
            </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function LinkedModelFoldersSection() {
  const { t } = useUiTranslation('settings')
  const systemConfig = useStore(s => s.systemConfig)
  const loadSystemConfig = useStore(s => s.loadSystemConfig)
  const loadModels = useStore(s => s.loadModels)
  const [open, setOpen] = useState(false)
  const [candidates, setCandidates] = useState<ModelFolderCandidate[] | null>(null)
  const [scanning, setScanning] = useState(false)
  const [saving, setSaving] = useState(false)
  const [manualPath, setManualPath] = useState('')
  const [error, setError] = useState<string | null>(null)

  const folders = systemConfig?.model_folders ?? []

  // Direct API call (not the store action) so backend validation errors
  // ("Folder does not exist: ...") surface here instead of being swallowed.
  // Returns success so callers can decide what to reset.
  const save = async (next: string[]): Promise<boolean> => {
    if (saving) return false
    setSaving(true)
    setError(null)
    try {
      await api.updateSystemConfig({ model_folders: next })
      await loadSystemConfig()
      // Applied live server-side — refresh so downloaded badges light up.
      await loadModels()
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : t('system.saveFailed'))
      return false
    } finally {
      setSaving(false)
    }
  }

  const scan = async () => {
    setScanning(true)
    setError(null)
    try {
      const res = await api.scanModelFolders()
      setCandidates(res.candidates)
      if (res.candidates.length === 0) setError(t('system.scanEmpty'))
    } catch {
      setError(t('system.scanFailed'))
    } finally {
      setScanning(false)
    }
  }

  const addFolder = async (path: string) => {
    if (saving) return
    // Tolerate Windows Explorer "Copy as path" quoting.
    const p = path.trim().replace(/^["']+|["']+$/g, '').trim()
    if (!p || folders.includes(p)) return
    const ok = await save([...folders, p])
    // Keep the typed path visible on failure so the user can correct it.
    if (ok) setManualPath('')
  }

  return (
    <div>
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1.5 text-[11px] text-text-secondary uppercase tracking-wider font-medium hover:text-text-primary transition-colors w-full"
      >
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        <span className="flex-1 text-left">{t('system.linkedFolders')}</span>
        <span className="text-[10px] text-text-muted font-normal normal-case">{t('system.linkedCount', { count: folders.length })}</span>
      </button>

      {open && (
        <div className="mt-3 space-y-3">
          <p className="text-[10px] text-text-muted leading-relaxed">
            {t('system.linkedBody')}
          </p>

          {folders.length > 0 && (
            <div className="space-y-1">
              {folders.map(f => (
                <div key={f} className="flex items-center gap-2 group">
                  <FolderOpen size={11} className="text-text-secondary shrink-0" />
                  <span className="flex-1 text-[11px] text-text-primary truncate" title={f}>{f}</span>
                  <button
                    onClick={() => save(folders.filter(x => x !== f))}
                    disabled={saving}
                    className="p-1 rounded text-text-muted opacity-0 group-hover:opacity-100 hover:text-red-400 transition-colors shrink-0"
                    title={t('system.unlink')} aria-label={t('system.unlink')}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-2">
            <button
              onClick={scan}
              disabled={scanning || saving}
              className="flex items-center gap-1 px-2 py-1 text-[10px] border border-border rounded text-text-secondary hover:text-text-primary hover:border-border-light transition-colors disabled:opacity-50"
            >
              {scanning ? <Loader2 size={10} className="animate-spin" /> : <RefreshCw size={10} />}
              {t('system.scanPinokio')}
            </button>
          </div>

          {candidates && candidates.filter(c => !c.linked && !folders.includes(c.path)).length > 0 && (
            <div className="space-y-1">
              {candidates.filter(c => !c.linked && !folders.includes(c.path)).map(c => (
                <div key={c.path} className="flex items-center gap-2">
                  <button
                    onClick={() => addFolder(c.path)}
                    disabled={saving}
                    className="p-1 rounded text-accent-blue hover:text-accent-blue-hover shrink-0 disabled:opacity-50"
                    title={t('system.linkFolder', { path: c.path })} aria-label={t('system.linkFolder', { path: c.path })}
                  >
                    <Plus size={12} />
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="text-[11px] text-text-primary truncate">{c.app}</div>
                    <div className="text-[10px] text-text-muted truncate" title={c.path}>
                      {c.size_gb > 0
                        ? t('system.folderStatsSize', { files: c.files, folders: c.folders, size: c.size_gb })
                        : t('system.folderStats', { files: c.files, folders: c.folders })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-1.5">
            <input aria-label={t('system.pastePath')}
              type="text"
              value={manualPath}
              onChange={e => setManualPath(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && addFolder(manualPath)}
              placeholder={t('system.pastePath')}
              className="flex-1 bg-bg-tertiary border border-border rounded px-2 py-1 text-[11px] text-text-primary focus:outline-none focus:border-accent-blue"
            />
            <button
              onClick={() => addFolder(manualPath)}
              disabled={saving || !manualPath.trim()}
              className="px-2 py-1 text-[10px] border border-border rounded text-text-secondary hover:text-text-primary hover:border-border-light transition-colors disabled:opacity-50"
            >
              {t('system.add')}
            </button>
          </div>

          {error && <p className="text-[10px] text-red-400">{error}</p>}
        </div>
      )}
    </div>
  )
}

function SelectField({ label, value, options, onChange }: {
  label: string
  value: string | number
  options: { value: string | number; label: string }[]
  onChange: (val: string) => void
}) {
  const fieldIds = useFieldIds()

  return (
    <div>
      <label htmlFor={fieldIds('f0')} className="text-[11px] text-text-muted uppercase tracking-wider mb-1.5 block">
        {label}
      </label>
      <select aria-label={label} id={fieldIds('f0')}
        value={value}
        onChange={e => onChange(e.target.value)}
        className="w-full bg-bg-tertiary border border-border rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-blue"
      >
        {options.map(opt => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
    </div>
  )
}

function LanguageSection() {
  const { t, i18n } = useUiTranslation('settings')
  const language: UiLanguage = String(i18n.resolvedLanguage || i18n.language).startsWith('es') ? 'es' : 'en'
  return (
    <div className="space-y-2">
      <h3 className="text-[11px] text-text-secondary uppercase tracking-wider font-medium">{t('language.title')}</h3>
      <label className="text-[11px] text-text-muted uppercase tracking-wider mb-1.5 block" htmlFor="ui-language">
        {t('language.label')}
      </label>
      <select
        id="ui-language"
        aria-label={t('language.label')}
        value={language === 'es' ? 'es' : 'en'}
        onChange={event => { void setUiLanguage(event.target.value as UiLanguage) }}
        className="w-full bg-bg-tertiary border border-border rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-blue"
      >
        <option value="es">{t('language.optionEs')}</option>
        <option value="en">{t('language.optionEn')}</option>
      </select>
      <p className="text-[10px] text-text-muted">{t('language.help')}</p>
    </div>
  )
}

function ThemeSection() {
  const fieldIds = useFieldIds()

  const { t } = useUiTranslation('settings')
  const prefs = useStore(s => s.themePrefs)
  const setThemeMode = useStore(s => s.setThemeMode)
  const setThemeFamily = useStore(s => s.setThemeFamily)
  // Re-render when the OS flips its scheme while in auto mode so the
  // swatch and hint track the effective variant.
  const [, setOsTick] = useState(0)
  useEffect(() => onOsThemeChange(() => setOsTick(n => n + 1)), [])

  const family = FAMILIES.find(f => f.id === prefs.family) ?? FAMILIES[0]
  const variant = resolveVariant(prefs)
  // Swatch previews the variant the mode currently resolves to, so
  // toggling Dark/Light/Auto updates the preview immediately.
  const swatch = family[variant].swatch
  const modes: { value: ThemeMode; label: string }[] = [
    { value: 'dark', label: t('appearance.dark') },
    { value: 'light', label: t('appearance.light') },
    { value: 'auto', label: t('appearance.auto') },
  ]

  return (
    <div className="space-y-3">
      <h3 className="text-[11px] text-text-secondary uppercase tracking-wider font-medium">{t('appearance.title')}</h3>
      <div>
        <label className="text-[11px] text-text-muted uppercase tracking-wider mb-1.5 block">
          {t('appearance.mode')}
        </label>
        <div className="flex rounded-lg border border-border overflow-hidden">
          {modes.map(m => (
            <button
              key={m.value}
              onClick={() => setThemeMode(m.value)}
              className={`flex-1 px-3 py-1.5 text-xs transition-colors ${
                prefs.mode === m.value
                  ? 'bg-accent-blue text-white'
                  : 'bg-bg-tertiary text-text-secondary hover:bg-bg-hover'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
        {prefs.mode === 'auto' && (
          <p className="text-[10px] text-text-muted mt-1.5">
            {t('appearance.autoHint', { variant })}
          </p>
        )}
      </div>
      <div>
        <label htmlFor={fieldIds('f0')} className="text-[11px] text-text-muted uppercase tracking-wider mb-1.5 block">
          {t('appearance.theme')}
        </label>
        <div className="flex items-center gap-2">
          {/* Swatch — three colors stacked horizontally for a quick
              preview of the bg / surface / accent palette of the
              variant currently in effect. */}
          <div className="flex shrink-0 rounded-md overflow-hidden border border-border">
            <div className="w-3 h-7" style={{ background: swatch.bg }} />
            <div className="w-3 h-7" style={{ background: swatch.surface }} />
            <div className="w-3 h-7" style={{ background: swatch.accent }} />
          </div>
          <select aria-label={t('appearance.theme')} id={fieldIds('f0')}
            value={family.id}
            onChange={e => setThemeFamily(e.target.value as FamilyId)}
            className="flex-1 bg-bg-tertiary border border-border rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-blue"
          >
            {FAMILIES.map(f => (
              <option key={f.id} value={f.id}>{t(themeTextKey(f.id, 'label'))}</option>
            ))}
          </select>
        </div>
        <p className="text-[10px] text-text-muted mt-1.5">
          {t(themeTextKey(family.id, 'description'))}
        </p>
      </div>
    </div>
  )
}

function DeveloperModeSection() {
  const { t } = useUiTranslation('settings')
  const developerMode = useStore(s => s.developerMode)
  const setDeveloperMode = useStore(s => s.setDeveloperMode)
  return (
    <label className="flex items-start gap-2 rounded-lg border border-border bg-bg-tertiary/40 px-3 py-2">
      <input aria-label={t('developerMode.label')}
        type="checkbox"
        checked={developerMode}
        onChange={event => setDeveloperMode(event.target.checked)}
        className="mt-0.5"
      />
      <span>
        <span className="block text-xs text-text-primary">{t('developerMode.label')}</span>
        <span className="block text-[10px] leading-relaxed text-text-muted">{t('developerMode.hint')}</span>
      </span>
    </label>
  )
}

/**
 * AutoPerformanceCard — top of the Performance section.
 *
 * Shows the user's detected hardware + the recommended profile in
 * plain English. The toggle controls whether the rest of the
 * Performance + Profiles fields are hidden under "Show advanced
 * settings" (auto on) or shown directly (auto off).
 *
 * State sources:
 *   - servicesConfig.auto_performance — the toggle's value
 *     (loaded once at app boot; updated optimistically on toggle)
 *   - GET /api/v1/system-detect — fetched on mount and on Re-detect
 *     click. Returns hardware + recommendation. Always succeeds; on
 *     systems without CUDA it returns a "no GPU detected" payload.
 *
 * Side effects:
 *   - Toggle ON  → POST /api/v1/system-detect/apply (writes recommended
 *                  values to wgp_config.json + sets auto_performance=true)
 *   - Toggle OFF → PUT  /api/v1/services-config { auto_performance: false }
 *                  (preserves current settings; user is now in manual mode)
 *   - Re-detect  → POST /api/v1/system-detect/apply (re-runs detection,
 *                  applies fresh recommendation. Only enabled when auto is on)
 */
function AutoPerformanceCard() {
  const { t } = useUiTranslation('settings')
  const servicesConfig = useStore(s => s.servicesConfig)
  const updateServicesConfig = useStore(s => s.updateServicesConfig)
  const loadServicesConfig = useStore(s => s.loadServicesConfig)
  const loadSystemConfig = useStore(s => s.loadSystemConfig)
  // Detect data lives in the store so the rest of the System panel
  // can read it too (e.g. the VRAM coefficient subtext that shows
  // "Max VRAM target: ~19 GB of 24 GB" using the actual VRAM size).
  const detect = useStore(s => s.systemDetect)
  const loadSystemDetect = useStore(s => s.loadSystemDetect)
  const [loading, setLoading] = useState(!detect)
  const [applying, setApplying] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  const autoOn = !!servicesConfig?.auto_performance

  // Initial fetch on mount. We don't refetch when the toggle changes
  // because the hardware detection itself doesn't change — only the
  // applied config does, and that's reflected in systemConfig. If
  // another mount of the panel already loaded detect into the store,
  // skip the fetch.
  useEffect(() => {
    if (detect) {
      setLoading(false)
      return
    }
    let alive = true
    loadSystemDetect().finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [detect, loadSystemDetect])

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 4000)
  }

  // Toggle ON → call apply endpoint (writes recommendation + sets
  // services.auto_performance=true server-side). Refresh both configs
  // to pick up the new state.
  const handleToggleOn = useCallback(async () => {
    setApplying(true)
    try {
      const res = await api.applySystemDetect()
      await Promise.all([loadServicesConfig(), loadSystemConfig()])
      if (res.profile_changed) {
        showToast(t('system.autoAppliedProfile'))
      } else {
        showToast(t('system.autoApplied'))
      }
    } catch (e) {
      console.error('apply failed:', e)
      showToast(t('system.autoApplyFailed'))
    } finally {
      setApplying(false)
    }
  }, [loadServicesConfig, loadSystemConfig, t])

  // Toggle OFF → just flip the flag. Preserves current settings so
  // the user has the same config they were just running, just no
  // longer being auto-managed.
  const handleToggleOff = useCallback(async () => {
    setApplying(true)
    try {
      await updateServicesConfig({ auto_performance: false })
      showToast(t('system.autoDisabled'))
    } catch (e) {
      console.error('toggle off failed:', e)
    } finally {
      setApplying(false)
    }
  }, [updateServicesConfig, t])

  // Re-detect = same as toggle-on, just runs the apply again. Useful
  // after a hardware change (new GPU, more RAM) or driver update.
  const handleRedetect = useCallback(async () => {
    setApplying(true)
    try {
      const res = await api.applySystemDetect()
      // Refresh detect payload too via the store — hardware itself
      // may have changed (e.g. user upgraded GPU). Also refresh
      // services + system configs so the rest of the panel reflects
      // the newly-applied recommendation.
      await Promise.all([loadSystemDetect(), loadServicesConfig(), loadSystemConfig()])
      if (res.profile_changed) {
        showToast(t('system.redetectedProfile'))
      } else {
        showToast(t('system.redetectedSame'))
      }
    } catch (e) {
      console.error('re-detect failed:', e)
      showToast(t('system.redetectFailed'))
    } finally {
      setApplying(false)
    }
  }, [loadServicesConfig, loadSystemConfig, loadSystemDetect, t])

  if (loading) {
    return (
      <div className="space-y-3">
        <h3 className="text-[11px] text-text-secondary uppercase tracking-wider font-medium">{t('tabs.performance')}</h3>
        <div className="rounded-lg bg-bg-tertiary border border-border p-3 text-xs text-text-muted flex items-center gap-2">
          <Loader2 size={12} className="animate-spin" /> {t('system.detecting')}
        </div>
      </div>
    )
  }

  const hw = detect?.hardware
  const rec = detect?.recommended
  const cudaOK = !!hw?.cuda_available

  return (
    <div className="space-y-3">
      <h3 className="text-[11px] text-text-secondary uppercase tracking-wider font-medium">{t('tabs.performance')}</h3>

      <div className="rounded-lg bg-bg-tertiary border border-border p-3 space-y-2.5">
        {/* Hardware readout — GPU name, VRAM, RAM */}
        <div className="flex items-start gap-2">
          <Cpu size={16} className="text-text-secondary shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <div className="text-sm text-text-primary truncate" title={hw?.gpu_name || ''}>
              {cudaOK ? hw!.gpu_name : t('system.noCuda')}
            </div>
            <div className="text-[11px] text-text-muted">
              {cudaOK
                ? t('system.vramRam', { vram: hw!.gpu_vram_gb, ram: hw!.ram_gb })
                : t('system.ramOnly', { ram: hw?.ram_gb ?? 0 })}
            </div>
          </div>
        </div>

        {/* Profile readout — only meaningful when auto is on, but always
            visible so users can see what auto WOULD pick before flipping
            the toggle. */}
        {rec && (
          <div className="text-[11px] text-text-secondary leading-snug pl-6" title={rec._recommendation_reason}>
            {autoOn ? '✨ ' : ''}{rec._recommendation_label}
          </div>
        )}

        {/* Toggle + Re-detect button row */}
        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border/40">
          <div className="flex items-center gap-2">
            <button
              onClick={autoOn ? handleToggleOff : handleToggleOn}
              disabled={applying}
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                autoOn ? 'bg-amber-500' : 'bg-bg-tertiary border border-border'
              } ${applying ? 'opacity-50 cursor-wait' : ''}`}
              title={autoOn ? t('system.autoTuneOnTitle') : t('system.autoTuneOffTitle')}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white border border-border transition-transform ${
                  autoOn ? 'translate-x-4' : 'translate-x-0.5'
                }`}
              />
            </button>
            <span className="text-xs text-text-secondary">
              {autoOn ? t('system.autoTuneOn') : t('system.autoTuneOff')}
            </span>
          </div>
          {/* Re-detect only relevant in auto mode. In manual mode, a
              "Reset to auto-tune" affordance lives at the bottom of the
              advanced section instead, so it's not duplicated. */}
          {autoOn && cudaOK && (
            <button
              onClick={handleRedetect}
              disabled={applying}
              className="text-[11px] text-text-secondary hover:text-text-primary flex items-center gap-1 disabled:opacity-50"
              title={t('system.redetectTitle')}
            >
              <RefreshCw size={11} className={applying ? 'animate-spin' : ''} /> {t('system.redetect')}
            </button>
          )}
        </div>

        {/* Toast — feedback after toggle / re-detect */}
        {toast && (
          <div className="text-[10px] text-indicator-warning bg-amber-500/10 border border-amber-500/30 rounded px-2 py-1.5">
            {toast}
          </div>
        )}
      </div>
    </div>
  )
}

export function SystemSettingsPanel() {
  const fieldIds = useFieldIds()

  const systemConfig = useStore(s => s.systemConfig)
  const systemConfigLoading = useStore(s => s.systemConfigLoading)
  const updateConfig = useStore(s => s.updateSystemConfig)
  const servicesConfig = useStore(s => s.servicesConfig)
  const updateServicesConfig = useStore(s => s.updateServicesConfig)
  const cudaControls = showsCudaControls(usePlatformCapabilities())
  // Detected VRAM is used in the VRAM coefficient subtext (see below)
  // so the "Max VRAM target: ~X GB of Y GB" line shows real numbers
  // instead of a hardcoded 24 GB. AutoPerformanceCard populates this
  // on mount; if it hasn't fired yet (e.g. user opened Settings →
  // System extremely fast), we fall back to 24 GB.
  const systemDetect = useStore(s => s.systemDetect)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const { t } = useUiTranslation('settings')

  if (systemConfigLoading && !systemConfig) {
    return <div className="text-xs text-text-muted py-4 text-center">{t('system.loading')}</div>
  }

  if (!systemConfig) {
    return <div className="text-xs text-text-muted py-4 text-center">{t('system.loadFailed')}</div>
  }

  const attentionOptions = (systemConfig.attention_modes_available || ['auto', 'sdpa']).map(m => ({
    value: m,
    label: m === 'auto' ? t('system.attentionAuto') : m === 'sdpa' ? t('system.attentionSdpa') : m.charAt(0).toUpperCase() + m.slice(1),
  }))

  const profileOptions = [
    { value: '1', label: t('system.profileLabels.1') },
    { value: '2', label: t('system.profileLabels.2') },
    { value: '3', label: t('system.profileLabels.3') },
    { value: '3.5', label: t('system.profileLabels.3_5') },
    { value: '4', label: t('system.profileLabels.4') },
    { value: '4.5', label: t('system.profileLabels.4_5') },
    { value: '5', label: t('system.profileLabels.5') },
  ]
  const quantizationOptions = [
    { value: 'int8', label: t('system.quantOptions.int8') },
    { value: 'fp8', label: t('system.quantOptions.fp8') },
    { value: 'bf16', label: t('system.quantOptions.bf16') },
  ]
  const vaeOptions = [
    { value: 0, label: t('system.vae.auto') },
    { value: 1, label: t('system.vae.full') },
    { value: 2, label: t('system.vae.medium') },
    { value: 3, label: t('system.vae.aggressive') },
  ]
  const compileOptions = [
    { value: '', label: t('system.compileOptions.none') },
    { value: 'transformer', label: t('system.compileOptions.transformer') },
  ]
  const videoCodecOptions = [
    { value: 'libx264_8', label: t('system.codecs.h264q8') },
    { value: 'libx264_10', label: t('system.codecs.h264q10') },
    { value: 'libx264_lossless', label: t('system.codecs.h264lossless') },
    { value: 'libx265_8', label: t('system.codecs.h265crf8') },
    { value: 'libx265_28', label: t('system.codecs.h265crf28') },
  ]
  const imageCodecOptions = [
    { value: 'jpeg_95', label: t('system.codecs.jpeg95') },
    { value: 'jpeg_85', label: t('system.codecs.jpeg85') },
    { value: 'jpeg_70', label: t('system.codecs.jpeg70') },
    { value: 'png', label: t('system.codecs.png') },
    { value: 'webp_95', label: t('system.codecs.webp95') },
    { value: 'webp_85', label: t('system.codecs.webp85') },
    { value: 'webp_lossless', label: t('system.codecs.webpLossless') },
  ]

  const autoOn = !!servicesConfig?.auto_performance

  // Wraps updateConfig so that any change to a Performance / Profile
  // field while auto is ON automatically flips auto OFF. Otherwise
  // the user would think they're editing manually but the auto card
  // would keep claiming "auto-tuned" — confusing and a lie.
  // Auto stays on if the user is just toggling fields *while already
  // in manual mode* (autoOn === false), which is the normal case.
  const updateConfigWithAutoFlip = (partial: Partial<typeof systemConfig>) => {
    updateConfig(partial)
    if (autoOn) {
      updateServicesConfig({ auto_performance: false })
    }
  }

  // Render the Performance + Profiles fields. Used both inside the
  // advanced expander (when auto is on) and inline (when auto is off).
  const renderAdvancedFields = () => (
    <>
      {/* Performance */}
      <div className="space-y-4">
        {!autoOn && (
          <h3 className="text-[11px] text-text-secondary uppercase tracking-wider font-medium">{t('tabs.performance')}</h3>
        )}

        <SelectField
          label={t('system.attentionMode')}
          value={systemConfig.attention_mode}
          options={attentionOptions}
          onChange={val => updateConfigWithAutoFlip({ attention_mode: val })}
        />

        <div>
          <SelectField
            label={t('system.quantization')}
            value={systemConfig.transformer_quantization}
            options={quantizationOptions}
            onChange={val => updateConfigWithAutoFlip({ transformer_quantization: val })}
          />
          {/* FP8 footgun: many models ship only BF16 + INT8 files (no
              FP8 variant). Picking FP8 here silently falls back to
              INT8 for those models — UI says FP8 but you get INT8
              precision. The model name itself is the only place
              that tells you what's actually loaded — e.g. picking
              "LTX-2.3 Distilled FP8 22B" in the model selector loads
              FP8 regardless of this setting. Worth a hint so users
              don't think "I selected FP8 but performance/quality
              feels like INT8 — must be broken." */}
          {systemConfig.transformer_quantization === 'fp8' && (
            <p className="text-[10px] text-indicator-warning mt-1">
              ⚠ {t('system.fp8Warning')}
            </p>
          )}
        </div>

        <SelectField
          label={t('system.vaeTiling')}
          value={systemConfig.vae_config}
          options={vaeOptions}
          onChange={val => updateConfigWithAutoFlip({ vae_config: Number(val) })}
        />

        <SelectField
          label={t('system.compile')}
          value={systemConfig.compile}
          options={compileOptions}
          onChange={val => updateConfigWithAutoFlip({ compile: val })}
        />
      </div>

      <hr className="border-border" />

      {/* Profiles */}
      <div className="space-y-4">
        <h3 className="text-[11px] text-text-secondary uppercase tracking-wider font-medium">{t('system.profilesTitle')}</h3>

        <SelectField
          label={t('system.videoProfile')}
          value={String(systemConfig.video_profile)}
          options={profileOptions}
          onChange={val => updateConfigWithAutoFlip({ video_profile: parseFloat(val) })}
        />

        <SelectField
          label={t('system.imageProfile')}
          value={String(systemConfig.image_profile)}
          options={profileOptions}
          onChange={val => updateConfigWithAutoFlip({ image_profile: parseFloat(val) })}
        />

        <SelectField
          label={t('system.audioProfile')}
          value={String(systemConfig.audio_profile)}
          options={profileOptions}
          onChange={val => updateConfigWithAutoFlip({ audio_profile: parseFloat(val) })}
        />

        <p className="text-[10px] text-text-muted">
          {t('system.profileEffect')}
        </p>

        {/* VRAM Safety Coefficient */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor={fieldIds('f0')} className="text-[11px] text-text-muted uppercase tracking-wider">{t('system.vramSafety')}</label>
            <span className="text-xs text-text-secondary">{(systemConfig.vram_safety_coefficient ?? 0.8).toFixed(2)}</span>
          </div>
          <input aria-label={t('system.vramSafety')} id={fieldIds('f0')}
            type="range" min={0.5} max={0.95} step={0.05}
            value={systemConfig.vram_safety_coefficient ?? 0.8}
            onChange={e => updateConfigWithAutoFlip({ vram_safety_coefficient: parseFloat(e.target.value) })}
            className="w-full"
          />
          <div className="flex justify-between text-[8px] text-text-muted mt-0.5 px-0.5">
            <span>{t('system.vramConservative')}</span>
            <span>{t('system.vramDefault')}</span>
            <span>{t('system.vramAggressive')}</span>
          </div>
          <p className="text-[10px] text-text-muted mt-1">
            {(() => {
              // Use detected VRAM when available so the math is honest.
              // Falls back to 24 GB if detection hasn't completed yet
              // — the auto card populates the store on mount.
              const totalVram = systemDetect?.hardware?.gpu_vram_gb ?? 24
              const coef = systemConfig.vram_safety_coefficient ?? 0.8
              return t('system.vramTarget', { used: (totalVram * coef).toFixed(1), total: totalVram })
            })()} {t('system.vramHint')}
          </p>
        </div>
      </div>
    </>
  )

  return (
    <div className="space-y-5">
      <LanguageSection />
      <ThemeSection />

      <hr className="border-border" />

      <DeveloperModeSection />

      <hr className="border-border" />

      {/* Storage Manager — usage analytics + duplicate reclaim */}
      <button
        onClick={() => useStore.getState().setStorageDashboardOpen(true)}
        className="flex items-center gap-2 w-full px-3 py-2 rounded-lg border border-border text-xs text-text-secondary hover:text-text-primary hover:border-border-light transition-colors"
      >
        <HardDrive size={13} className="text-accent-blue" />
        <span className="flex-1 text-left">{t('installation.storageManager')}</span>
        <span className="text-[10px] text-text-muted">{t('system.storageHint')}</span>
      </button>

      <hr className="border-border" />

      {/* Model Visibility — moved to top */}
      <ModelVisibilitySection />

      <hr className="border-border" />

      <CommunityMusicModelsSection />

      <hr className="border-border" />

      {/* Linked model folders — reuse checkpoints from other installs */}
      <LinkedModelFoldersSection />

      <hr className="border-border" />

      {cudaControls && <AutoPerformanceCard />}

      {/* Auto ON: collapse the advanced fields under an expander.
          The expander defaults closed — power users who want to peek
          at what auto picked can open it without leaving the page. */}
      {cudaControls && (autoOn ? (
        <div>
          <button
            onClick={() => setAdvancedOpen(o => !o)}
            className="flex items-center gap-1 text-[11px] text-text-muted hover:text-text-secondary transition-colors"
          >
            {advancedOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
            {advancedOpen ? t('system.hideAdvanced') : t('system.showAdvanced')}
          </button>
          {advancedOpen && (
            <div className="mt-4 space-y-5 pl-2 border-l-2 border-border/30">
              {renderAdvancedFields()}
            </div>
          )}
        </div>
      ) : (
        <>
          {renderAdvancedFields()}
        </>
      ))}

      <hr className="border-border" />

      {/* Output Codecs */}
      <div className="space-y-4">
        <h3 className="text-[11px] text-text-secondary uppercase tracking-wider font-medium">{t('system.outputCodecs')}</h3>

        <SelectField
          label={t('system.videoCodec')}
          value={systemConfig.video_output_codec}
          options={videoCodecOptions}
          onChange={val => updateConfig({ video_output_codec: val })}
        />

        <SelectField
          label={t('system.imageCodec')}
          value={systemConfig.image_output_codec}
          options={imageCodecOptions}
          onChange={val => updateConfig({ image_output_codec: val })}
        />
      </div>
    </div>
  )
}
