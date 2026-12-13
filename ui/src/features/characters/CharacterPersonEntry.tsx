import { lazy, Suspense, useState } from 'react'
import { useUiTranslation } from '../../i18n'

const Creator = lazy(() => import('./CharacterPersonCreator').then(module => ({ default: module.CharacterPersonCreator })))

/** «A person from photos and voice»: the form loads the first time the drawer opens and keeps its draft after. */
export function CharacterPersonEntry({ workspace }: { workspace: string }) {
  const { t } = useUiTranslation('characters')
  const [visited, setVisited] = useState(false)
  return <details className="mx-auto mb-4 max-w-5xl rounded-lg border border-violet-400/30 p-3" onToggle={event => { if (event.currentTarget.open) setVisited(true) }}>
    <summary className="cursor-pointer text-sm font-medium text-violet-100">{t('personCreator.title')}</summary>
    {visited && <div className="mt-3"><Suspense fallback={<p role="status">{t('personCreator.loading')}</p>}><Creator workspace={workspace} /></Suspense></div>}
  </details>
}
