import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { FolderOpen, UserPlus } from 'lucide-react'
import { useUiTranslation } from '../../i18n'
import { CharacterLoadDialog } from './CharacterLoadDialog'
import { readProfile, type LoadedProfile, type CreateCharacterResult } from '../../api/characterReferences'

const Creator = lazy(() => import('./CharacterPersonCreator').then(module => ({ default: module.CharacterPersonCreator })))
const Definition = lazy(() => import('./CharacterDefinitionEditor').then(module => ({ default: module.CharacterDefinitionEditor })))
const Overview = lazy(() => import('./CharacterProfileOverview').then(module => ({ default: module.CharacterProfileOverview })))
const button = 'inline-flex items-center gap-2 rounded border border-border px-3 py-2 text-xs hover:bg-violet-500/20'

/** `initial` opens that character for editing (a pick in «View characters»); the parent remounts the entry for each pick. */
export function CharacterPersonEntry({ workspace, initial, onDirtyChange }: {
  workspace: string; initial?: LoadedProfile; onDirtyChange?: (dirty: boolean) => void
}) {
  const { t } = useUiTranslation('characters')
  const [session, setSession] = useState(0)
  const [selected, setSelected] = useState<LoadedProfile | undefined>(initial)
  const [mode, setMode] = useState<'closed' | 'profile' | 'advanced'>(initial ? 'profile' : 'closed')
  const section = useRef<HTMLElement>(null)
  const [picker, setPicker] = useState(false), [busy, setBusy] = useState(false), [dirty, setDirty] = useState(false)
  const [error, setError] = useState(''), [notice, setNotice] = useState<CreateCharacterResult>()
  const discard = () => !dirty || window.confirm(t('profile.unsaved'))
  const show = (profile?: LoadedProfile, saved?: CreateCharacterResult) => {
    setSession(value => value + 1); setSelected(profile); setDirty(false); setMode('profile'); setNotice(saved); setError(''); setPicker(false)
  }
  const back = async () => {
    if (!selected || !discard()) return
    setBusy(true)
    try {
      const { kit } = selected
      const fresh = await readProfile({ workspace: selected.workspace, id: kit.id, identityId: kit.identityId })
      if (fresh) show(fresh)
      else setError(t('profile.missing'))
    } catch (cause) { setError(String(cause)) } finally { setBusy(false) }
  }
  useEffect(() => { onDirtyChange?.(dirty) }, [dirty, onDirtyChange])
  useEffect(() => { if (initial) section.current?.scrollIntoView?.({ block: 'start' }) }, [initial])
  const space = selected?.workspace ?? workspace
  return <section ref={section} className="mx-auto mb-4 max-w-5xl scroll-mt-3 space-y-3 rounded-lg border border-violet-400/30 bg-violet-500/5 p-3">
    <fieldset className="flex flex-wrap items-center gap-2" disabled={busy} title={busy ? t('personCreator.busy') : undefined}>
      <button type="button" className={button + ' border-violet-400/50 bg-violet-500/20'} onClick={() => setPicker(true)}><FolderOpen size={16} />{t('profile.load')}</button>
      <button type="button" className={button} onClick={() => { if (discard()) show() }}><UserPlus size={16} />{t('profile.new')}</button>
      {selected && (mode === 'advanced'
        ? <button type="button" className={button} onClick={() => void back()}>{t('profile.back')}</button>
        : <button type="button" className={button} onClick={() => { if (discard()) { setDirty(false); setMode('advanced') } }}>{t('profile.advanced')}</button>)}
      {mode !== 'closed' && <button type="button" className="ml-auto text-xs underline" onClick={() => {
        if (discard()) { setMode('closed'); setSelected(undefined); setDirty(false); setError('') }
      }}>{t('profile.close')}</button>}
    </fieldset>
    {picker && <CharacterLoadDialog onClose={() => setPicker(false)} onSelect={profile => { if (discard()) show(profile) }} />}
    <p className="text-xs text-text-secondary">{mode === 'closed' ? t('profile.intro') :
      t('profile.destination', { name: selected?.kit.name ?? t('profile.new'), workspace: space })}</p>
    {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
    <Suspense fallback={<p role="status">{t('personCreator.loading')}</p>}>
      {mode === 'profile' && selected && <Overview key={`overview-${session}`} workspace={space} kitId={selected.kit.id}
        favorite={{ revision: selected.revision, locked: dirty || busy, onSaved: result => show({ workspace: space, kit: result.character, revision: result.revision }) }} />}
      {mode === 'profile' && <Creator key={session}
        workspace={space} initial={selected} notice={notice} onDirtyChange={setDirty} onBusyChange={setBusy}
        onSaved={result => show({ workspace: space, kit: result.character, revision: result.revision }, result)} />}
      {mode === 'advanced' && selected && <Definition workspace={space} initialKit={selected.kit} lockIdentity spacious
        onDirtyChange={setDirty} onBusyChange={setBusy} />}
    </Suspense>
  </section>
}
