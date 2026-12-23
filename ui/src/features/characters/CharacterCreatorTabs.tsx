import { lazy, Suspense, useCallback, useState, type KeyboardEvent, type ReactNode } from 'react'
import { UserPlus, Users } from 'lucide-react'
import { readProfile, type CharacterReference, type LoadedProfile } from '../../api/characterReferences'
import { useUiTranslation } from '../../i18n'
import type { ReportDirty } from './CharacterPersonEntry'

const Browser = lazy(() => import('./CharacterBrowser').then(module => ({ default: module.CharacterBrowser })))

/** A character picked in «View characters», to open in the editor of «Create character». */
export type ProfileOpenRequest = { profile: LoadedProfile; nonce: number; workspace: string }
export type CreateTabProps = { open?: ProfileOpenRequest; onDirtyChange: ReportDirty }

type Tab = 'create' | 'browse'
const TABS: Tab[] = ['create', 'browse']
const tabId = (id: Tab) => `character-creator-tab-${id}`
const panelId = (id: Tab) => `character-creator-panel-${id}`

/**
 * Character Creator in two tabs: «Create character» (make one, or edit one) and «View characters» (every character as
 * rows with filters). Both stay mounted once shown, so a drawing or orbit run in «Create» keeps going while browsing.
 * It always opens on «Create character»: a project, the Wizard or Series Lab that sends someone here means to make or edit.
 */
export function CharacterCreatorTabs({ workspace, children }: { workspace: string; children: (props: CreateTabProps) => ReactNode }) {
  const { t } = useUiTranslation('characters')
  const [tab, setTab] = useState<Tab>('create')
  const [browsed, setBrowsed] = useState(false)
  const [open, setOpen] = useState<ProfileOpenRequest>()
  // A pick belongs to one visit: coming back to its workspace later must not reopen the version read back then.
  const [visited, setVisited] = useState(workspace)
  if (visited !== workspace) { setVisited(workspace); setOpen(undefined) }
  // Unsaved edits in «Create character»: opening another character asks first, like «Load character» does.
  const [{ dirty, forget }, setReport] = useState<{ dirty: boolean; forget?: () => void }>({ dirty: false })
  const onDirtyChange = useCallback<ReportDirty>((dirty, forget) => setReport({ dirty, forget }), [])
  const choose = (next: Tab) => {
    setTab(next)
    if (next === 'browse') setBrowsed(true)
  }
  const openRow = async (row: CharacterReference) => {
    if (dirty && !window.confirm(t('profile.unsaved'))) return
    const profile = await readProfile(row)
    if (!profile) throw new Error(t('profile.missing'))
    if (dirty) forget?.()   // discarded on purpose; what was typed since a clean start is kept as a draft
    setOpen(current => ({ profile, workspace, nonce: (current?.nonce ?? 0) + 1 }))
    choose('create')
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const next = TABS[(TABS.indexOf(tab) + 1) % TABS.length]
    choose(next)
    document.getElementById(tabId(next))?.focus()
  }
  return <div className="flex h-full min-h-0 flex-col gap-2">
    <div role="tablist" aria-label={t('tabs.label')} onKeyDown={onKeyDown}
      className="flex shrink-0 gap-1 rounded-xl border border-border bg-bg-secondary p-1">
      {TABS.map(id => {
        const Icon = id === 'create' ? UserPlus : Users
        const selected = tab === id
        return <button key={id} type="button" role="tab" id={tabId(id)} aria-selected={selected} aria-controls={panelId(id)}
          tabIndex={selected ? 0 : -1} onClick={() => choose(id)}
          className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm sm:flex-none ${selected
            ? 'bg-violet-500/20 font-medium text-violet-100 ring-1 ring-violet-400/50'
            : 'text-text-secondary hover:bg-bg-hover hover:text-text-primary'}`}>
          <Icon size={15} aria-hidden />{t(`tabs.${id}`)}
        </button>
      })}
    </div>
    <div role="tabpanel" id={panelId('create')} aria-labelledby={tabId('create')} hidden={tab !== 'create'} className="min-h-0 flex-1">
      {children({ open, onDirtyChange })}
    </div>
    {browsed && <div role="tabpanel" id={panelId('browse')} aria-labelledby={tabId('browse')} hidden={tab !== 'browse'} className="min-h-0 flex-1">
      <Suspense fallback={<p role="status" className="p-4 text-sm text-text-secondary">{t('referencePicker.loading')}</p>}>
        <Browser onOpen={openRow} />
      </Suspense>
    </div>}
  </div>
}
