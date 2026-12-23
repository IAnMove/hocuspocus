import i18n from '../../i18n'
import type { WorkshopProvider } from '../scene3d/worldWorkshop'

function providerLine([name, provider]: [string, WorkshopProvider]) {
  if (!provider.available) return [name, i18n.t('wizard:replies.workshopUnavailable'), provider.reason].filter(Boolean).join(' · ')
  const ids = provider.presets?.map(row => row.id) ?? []
  const puppets = provider.puppets?.map(row => row.id).join(', ')
  return [name, ids.join(', '), provider.actions?.join(', '), provider.moods?.join(', '), provider.finishes?.join(', '),
    puppets && i18n.t('wizard:replies.workshopPuppets', { ids: puppets })].filter(Boolean).join(' · ')
}

export function workshopMessage(data: Record<string, unknown>) {
  // The drawing instructions are for the model itself: it reads them and sends the strokes in the next call.
  if (typeof data.guide === 'string') return data.guide
  if (data.providers && typeof data.providers === 'object') {
    const providers = data.providers as Record<string, WorkshopProvider>
    const settings = Array.isArray(data.settings) ? data.settings.join(', ') : ''
    return [...Object.entries(providers).map(providerLine), settings].filter(Boolean).join('\n')
  }
  const model = data.model as { file?: string } | undefined
  if (model?.file && data.binding) return i18n.t('wizard:replies.workshopSaved', { file: model.file })
  const scene = data.scene as { sceneId: string; revision: number; warnings?: string[] } | undefined
  if (!scene || !Array.isArray(data.models)) return ''
  const warnings = Array.isArray(data.warnings) ? data.warnings : []
  return [i18n.t('wizard:replies.workshopStaged', { id: scene.sceneId, revision: scene.revision }),
    ...warnings, ...(scene.warnings ?? [])].join('\n')
}
