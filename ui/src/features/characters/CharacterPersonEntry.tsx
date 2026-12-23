import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { FolderInput, FolderOpen, UserPlus } from 'lucide-react'
import { useUiTranslation } from '../../i18n'
import { CharacterLoadDialog } from './CharacterLoadDialog'
import { clearProfileDraft, keptDrafts } from './characterProfileDraft'
import { readProfile, type LoadedProfile, type CreateCharacterResult } from '../../api/characterReferences'

const Creator = lazy(() => import('./CharacterPersonCreator').then(module => ({ default: module.CharacterPersonCreator })))
const Definition = lazy(() => import('./CharacterDefinitionEditor').then(module => ({ default: module.CharacterDefinitionEditor })))
const FolderImport = lazy(() => import('./CharacterFolderImport').then(module => ({ default: module.CharacterFolderImport })))
const Overview = lazy(() => import('./CharacterProfileOverview').then(module => ({ default: module.CharacterProfileOverview })))
const button = 'inline-flex items-center gap-2 rounded border border-border px-3 py-2 text-xs hover:bg-violet-500/20'

/** `initial` opens that character for editing (a pick in «View characters»); the parent remounts the entry for each pick. */
export function CharacterPersonEntry({ workspace, initial, onDirtyChange }: {
  workspace: string; initial?: LoadedProfile; onDirtyChange?: (dirty: boolean) => void
}) {
  const { t } = useUiTranslation('characters')
  const [session, setSession] = useState(0)
  const [selected, setSelected] = useState<LoadedProfile | undefined>(initial)
  const [mode, setMode] = useState<'closed' | 'profile' | 'advanced' | 'folder'>(initial ? 'profile' : 'closed')
  const section = useRef<HTMLElement>(null)
  const [picker, setPicker] = useState(false), [busy, setBusy] = useState(false), [dirty, setDirty] = useState(false)
  const [error, setError] = useState(''), [notice, setNotice] = useState<CreateCharacterResult>()
  const discard = () => {
    if (!dirty) return true
    if (!window.confirm(t('profile.unsaved'))) return false
    if (mode === 'profile') clearProfileDraft(selected?.workspace ?? workspace, selected?.kit.id)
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
  const drafts = mode === 'closed' ? keptDrafts(workspace) : []
  useEffect(() => { onDirtyChange?.(dirty) }, [dirty, onDirtyChange])
  useEffect(() => { if (initial) section.current?.scrollIntoView?.({ block: 'start' }) }, [initial])
  const space = selected?.workspace ?? workspace
  return <section ref={section} className="mx-auto mb-4 max-w-5xl scroll-mt-3 space-y-3 rounded-lg border border-violet-400/30 bg-violet-500/5 p-3">
    <fieldset className="flex flex-wrap items-center gap-2" disabled={busy} title={busy ? t('personCreator.busy') : undefined}>
      <button type="button" className={button + ' border-violet-400/50 bg-violet-500/20'} onClick={() => setPicker(true)}><FolderOpen size={16} />{t('profile.load')}</button>
      <button type="button" className={button} onClick={() => { if (discard()) show() }}><UserPlus size={16} />{t('profile.new')}</button>
      <button type="button" className={button} onClick={() => { if (discard()) { setSelected(undefined); setDirty(false); setError(''); setMode('folder') } }}><FolderInput size={16} />{t('folderImport.open')}</button>
      {selected && (mode === 'advanced'
        ? <button type="button" className={button} onClick={() => void back()}>{t('profile.back')}</button>
        : <button type="button" className={button} onClick={() => { if (discard()) { setDirty(false); setMode('advanced') } }}>{t('profile.advanced')}</button>)}
      {mode !== 'closed' && <button type="button" className="ml-auto text-xs underline" onClick={() => {
        if (discard()) { setMode('closed'); setSelected(undefined); setDirty(false); setError('') }
      }}>{t('profile.close')}</button>}
    </fieldset>
    {picker && <CharacterLoadDialog onClose={() => setPicker(false)} onSelect={profile => { if (discard()) show(profile) }} />}
    {drafts.map(draft => <p key={draft.kitId ?? 'new'} role="status" className="flex flex-wrap items-center gap-2 text-xs text-amber-200">
      {t('profile.draft', { name: draft.name || t('profile.new') })}
      <button type="button" className={button} disabled={busy} title={busy ? t('personCreator.busy') : undefined}
        onClick={() => { if (draft.kitId) void openSaved({ workspace, id: draft.kitId }); else show() }}>{t('profile.continueDraft')}</button>
    </p>)}
    <p className="text-xs text-text-secondary">{mode === 'closed' ? t('profile.intro') : mode === 'folder' ? t('folderImport.destination', { workspace }) :
      t('profile.destination', { name: selected?.kit.name ?? t('profile.new'), workspace: space })}</p>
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
