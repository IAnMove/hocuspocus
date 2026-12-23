import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { FolderInput, FolderOpen, UserPlus } from 'lucide-react'
import { useUiTranslation } from '../../i18n'
import { CharacterLoadDialog } from './CharacterLoadDialog'
import { clearProfileDraft, keptDrafts, type KeptDraft } from './characterProfileDraft'
import { readProfile, type LoadedProfile, type CreateCharacterResult } from '../../api/characterReferences'

const Creator = lazy(() => import('./CharacterPersonCreator').then(module => ({ default: module.CharacterPersonCreator })))
const Definition = lazy(() => import('./CharacterDefinitionEditor').then(module => ({ default: module.CharacterDefinitionEditor })))
const FolderImport = lazy(() => import('./CharacterFolderImport').then(module => ({ default: module.CharacterFolderImport })))
const Overview = lazy(() => import('./CharacterProfileOverview').then(module => ({ default: module.CharacterProfileOverview })))
/** `forget` drops the kept draft of what is open, for whoever asked the person to discard it. */
export type ReportDirty = (dirty: boolean, forget?: () => void) => void

type Mode = 'closed' | 'profile' | 'advanced' | 'folder'
const button = 'inline-flex items-center gap-2 rounded border border-border px-3 py-2 text-xs hover:bg-violet-500/20'

function KeptDrafts({ workspace, busy, onOpen }: { workspace: string; busy: boolean; onOpen: (draft: KeptDraft) => void }) {
  const { t } = useUiTranslation('characters')
  const [, setDiscarded] = useState(0)
  return keptDrafts(workspace).map(draft => <p key={draft.kitId ?? 'new'} role="status" className="flex flex-wrap items-center gap-2 text-xs text-amber-200">
    {t('profile.draft', { name: draft.name || t('profile.new') })}
    <button type="button" className={button} disabled={busy} title={busy ? t('personCreator.busy') : undefined} onClick={() => onOpen(draft)}>{t('profile.continueDraft')}</button>
    <button type="button" className={button} disabled={busy} title={busy ? t('personCreator.busy') : undefined}
      onClick={() => { clearProfileDraft(workspace, draft.kitId); setDiscarded(count => count + 1) }}>{t('profile.discardDraft')}</button>
  </p>)
}

function EntryHint({ mode, name, workspace }: { mode: Mode; name?: string; workspace: string }) {
  const { t } = useUiTranslation('characters')
  const text = mode === 'closed' ? t('profile.intro') : mode === 'folder' ? t('folderImport.destination', { workspace })
    : t('profile.destination', { name: name ?? t('profile.new'), workspace })
  return <p className="text-xs text-text-secondary">{text}</p>
}

/** `initial` opens that character for editing (a pick in «View characters»); the parent remounts the entry for each pick. */
export function CharacterPersonEntry({ workspace, initial, onDirtyChange }: {
  workspace: string; initial?: LoadedProfile; onDirtyChange?: ReportDirty
}) {
  const { t } = useUiTranslation('characters')
  const [session, setSession] = useState(0)
  const [selected, setSelected] = useState<LoadedProfile | undefined>(initial)
  const [mode, setMode] = useState<Mode>(initial ? 'profile' : 'closed')
  const section = useRef<HTMLElement>(null)
  const [picker, setPicker] = useState(false), [busy, setBusy] = useState(false), [dirty, setDirty] = useState(false)
  const [error, setError] = useState(''), [notice, setNotice] = useState<CreateCharacterResult>()
  const space = selected?.workspace ?? workspace, openId = selected?.kit.id
  const forget = useCallback(() => { if (mode === 'profile') clearProfileDraft(space, openId) }, [mode, space, openId])
  const discard = () => {
    if (!dirty) return true
    if (!window.confirm(t('profile.unsaved'))) return false
    forget()
    return true
  }
  const show = (profile?: LoadedProfile, saved?: CreateCharacterResult) => {
    setSession(value => value + 1); setSelected(profile); setDirty(false); setMode('profile'); setNotice(saved); setError(''); setPicker(false)
  }
  const openSaved = async (character: Parameters<typeof readProfile>[0]) => {
    setBusy(true)
    try {
      const fresh = await readProfile(character)
      if (fresh) show(fresh)
      else setError(t('profile.missing'))
    } catch (cause) { setError(String(cause)) } finally { setBusy(false) }
  }
  const back = async () => {
    if (selected && discard()) await openSaved({ workspace: selected.workspace, id: selected.kit.id, identityId: selected.kit.identityId })
  }
  const leaveTo = (next: 'closed' | 'folder') => {
    if (discard()) { setMode(next); setSelected(undefined); setDirty(false); setError('') }
  }
  useEffect(() => { onDirtyChange?.(dirty, forget) }, [dirty, forget, onDirtyChange])
  useEffect(() => { if (initial) section.current?.scrollIntoView?.({ block: 'start' }) }, [initial])
  return <section ref={section} className="mx-auto mb-4 max-w-5xl scroll-mt-3 space-y-3 rounded-lg border border-violet-400/30 bg-violet-500/5 p-3">
    <fieldset className="flex flex-wrap items-center gap-2" disabled={busy} title={busy ? t('personCreator.busy') : undefined}>
      <button type="button" className={button + ' border-violet-400/50 bg-violet-500/20'} onClick={() => setPicker(true)}><FolderOpen size={16} />{t('profile.load')}</button>
      <button type="button" className={button} onClick={() => { if (discard()) show() }}><UserPlus size={16} />{t('profile.new')}</button>
      <button type="button" className={button} onClick={() => leaveTo('folder')}><FolderInput size={16} />{t('folderImport.open')}</button>
      {selected && (mode === 'advanced'
        ? <button type="button" className={button} onClick={() => void back()}>{t('profile.back')}</button>
        : <button type="button" className={button} onClick={() => { if (discard()) { setDirty(false); setMode('advanced') } }}>{t('profile.advanced')}</button>)}
      {mode !== 'closed' && <button type="button" className="ml-auto text-xs underline" onClick={() => leaveTo('closed')}>{t('profile.close')}</button>}
    </fieldset>
    {picker && <CharacterLoadDialog onClose={() => setPicker(false)} onSelect={profile => { if (discard()) show(profile) }} />}
    {mode === 'closed' && <KeptDrafts workspace={workspace} busy={busy}
      onOpen={draft => { if (draft.kitId) void openSaved({ workspace, id: draft.kitId, identityId: draft.identityId }); else show() }} />}
    <EntryHint mode={mode} name={selected?.kit.name} workspace={space} />
    {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
    <Suspense fallback={<p role="status">{t('personCreator.loading')}</p>}>
      {mode === 'profile' && selected && <Overview key={`overview-${session}`} workspace={space} kitId={selected.kit.id}
        favorite={{ revision: selected.revision, kitRevision: selected.kit.revision, locked: dirty || busy, onSaved: result => show({ workspace: space, kit: result.character, revision: result.revision }) }} />}
      {mode === 'profile' && <Creator key={session}
        workspace={space} initial={selected} notice={notice} onDirtyChange={setDirty} onBusyChange={setBusy}
        onSaved={result => show({ workspace: space, kit: result.character, revision: result.revision }, result)} />}
      {mode === 'folder' && <FolderImport key={workspace} workspace={workspace} onBusyChange={setBusy} />}
      {mode === 'advanced' && selected && <Definition workspace={space} initialKit={selected.kit} lockIdentity spacious
        onDirtyChange={setDirty} onBusyChange={setBusy} />}
    </Suspense>
  </section>
}
