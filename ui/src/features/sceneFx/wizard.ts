import { useStore } from '../../stores/useStore'
import { galleryWorkspaceEpoch, galleryWorkspaceName } from '../../stores/gallerySlice'
import { parseScene3DDocument } from '../scene3d/document'
import { parseSceneFile } from '../../lib/sceneFile'
import { presentSceneDocument } from './handoff'
import i18n from '../../i18n'

export type ScenePreparationCommand = { version: 1; operation: string; input: Record<string, unknown> }
const operations = ['scenes.effects.apply', 'scenes.effects.showcase', 'scenes.speech.prepare', 'scenes.cels.compose']
export function isScenePreparationCommand(raw: unknown): raw is ScenePreparationCommand {
  if (!raw || typeof raw !== 'object') return false
  const value = raw as ScenePreparationCommand
  return value.version === 1 && operations.includes(value.operation) && !!value.input && typeof value.input === 'object' && !Array.isArray(value.input)
}

async function prepare(command: ScenePreparationCommand, workspace: string) {
  const cels = command.operation === 'scenes.cels.compose'
  const path = cels ? '/api/v1/scenes/templates/commands' : '/api/v1/scenes/commands'
  const payload = cels ? { ...command, input: { ...command.input, workspace, full: true } } : command
  const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hocus-UI-Surface': 'wizard' }, body: JSON.stringify(payload) })
  const receipt = await response.json() as {
    status?: string; detail?: string | { message?: string }
    result?: { state: string; document: unknown; sha256: string; warnings?: { code: string }[] }
  }
  if (!response.ok || receipt.status !== 'completed' || receipt.result?.state !== 'prepared') {
    const detail = typeof receipt.detail === 'string' ? receipt.detail : receipt.detail?.message
    throw new Error(detail || 'Scene preparation failed.')
  }
  return receipt.result
}

function dialogueMetadata(doc: ReturnType<typeof parseSceneFile> | NonNullable<ReturnType<typeof parseScene3DDocument>>, warnings?: { code: string }[]) {
  if ('slots' in doc) {
    const drivers = doc.slots.flatMap(slot => slot.speech?.clips?.map(clip => clip.driver) ?? (slot.speech ? [slot.speech.driver] : []))
    const speechFallback = doc.slots.some(slot => slot.speech?.analysisFallback || slot.speech?.clips?.some(clip => clip.analysisFallback))
    return { speechDrivers: [...new Set(drivers)], speechFallback }
  }
  const voices = doc.layers.flatMap(layer => layer.cel?.kind === 'actor' ? layer.cel.speech ?? [] : [])
  return { speechDrivers: [...new Set(voices.map(v => v.driver))], speechFallback: !!warnings?.some(w => w.code === 'phoneme_not_installed') }
}

export async function prepareWizardScene(command: ScenePreparationCommand) {
  const source = { epoch: galleryWorkspaceEpoch(), workspace: galleryWorkspaceName(useStore.getState()) }
  const current = () => source.epoch === galleryWorkspaceEpoch()
    && source.workspace === galleryWorkspaceName(useStore.getState())
  const result = await prepare(command, source.workspace)
  const world = parseScene3DDocument(result.document)
  const document = world ?? parseSceneFile(JSON.stringify(result.document))
  // Keep the actual service result before changing navigation. Presentation failures cannot lose it.
  sessionStorage.setItem('hocuspocus:prepared-scene:' + result.sha256, JSON.stringify(document))
  if (!current()) throw new Error('Workspace changed while preparing the scene. The returned document remains recoverable.')
  const state = useStore.getState()
  state.setSettingsOpen(false); state.setDashboardOpen(false); state.setMediaFilter(world ? 'world3d' : 'scene3d')
  await presentSceneDocument(world ? '3d' : '2d', document, current)
  const { speechDrivers, speechFallback } = dialogueMetadata(document, result.warnings)
  const cels = command.operation === 'scenes.cels.compose'
  const prepared = i18n.t('scene3d:cel.prepared') + (speechFallback ? ' ' + i18n.t('scene3d:cel.fallback') : '')
  return { message: cels ? prepared : 'Scene prepared and opened in the editor. Save or export it there; no video has been exported.',
    target: { kind: 'video_3d_scene' as const, id: result.sha256, title: world ? world.templateId : cels ? i18n.t('scene3d:cel.studio') : 'Scene SFX' },
    metadata: { prepared: true, exported: false, documentDigest: result.sha256, speechDrivers, speechFallback } }
}
