import { useEffect, useRef, useState } from 'react'
import { Search, UserRound, X } from 'lucide-react'
import { readProfile, type LoadedProfile, fetchCharacterReferences, type CharacterReference, type CharacterReferenceList } from '../../api/characterReferences'
import { ModalShell } from '../../components/common/ModalShell'
import { useUiTranslation } from '../../i18n'

export function CharacterLoadDialog({ onClose, onSelect }: {
  onClose: () => void; onSelect: (profile: LoadedProfile) => void
}) {
  const { t } = useUiTranslation('characters')
  const [query, setQuery] = useState(''), [offset, setOffset] = useState(0)
  const [page, setPage] = useState<CharacterReferenceList>(), [error, setError] = useState('')
  const [opening, setOpening] = useState(false)
  const search = useRef<HTMLInputElement>(null)
  useEffect(() => { search.current?.focus() }, [])
  const owner = useRef<AbortController | null>(null)
  useEffect(() => () => owner.current?.abort(), [])
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      void fetchCharacterReferences({ workspace: '*', q: query, sort: 'name', order: 'asc', offset }, controller.signal)
        .then(rows => { if (!controller.signal.aborted) setPage(rows) })
        .catch(cause => { if (!controller.signal.aborted) setError(cause.message) })
    }, query ? 180 : 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [query, offset])
  const open = async (row: CharacterReference) => {
    const request = new AbortController()
    owner.current = request
    setOpening(true); setError('')
    try {
      const selected = await readProfile(row, request.signal)
      if (!selected) throw new Error(t('profile.missing'))
      if (!request.signal.aborted) onSelect(selected)
    } catch (cause) {
      if (!request.signal.aborted) setError(String(cause))
    } finally { if (!request.signal.aborted) setOpening(false) }
  }
  const go = (start: number) => { setPage(undefined); setError(''); setOffset(start) }
  const end = offset + (page?.characters.length ?? 0)
  return <ModalShell open title={t('profile.load')} onClose={onClose} className="fixed inset-0 z-[160] flex items-center justify-center bg-black/75 p-3">
    <div className="flex max-h-[85dvh] w-full max-w-2xl flex-col gap-3 rounded-xl border border-border bg-bg-secondary p-4 text-text-primary">
      <div className="flex items-center justify-between"><h2 className="font-semibold">{t('profile.load')}</h2>
        <button type="button" onClick={onClose} aria-label={t('profile.close')}><X size={18} /></button></div>
      <label className="flex items-center gap-2 rounded border border-border bg-bg-primary p-2 text-sm"><Search size={16} />
        <input ref={search} type="search" maxLength={200} className="w-full bg-transparent" value={query} aria-label={t('profile.search')}
          disabled={opening} title={opening ? t('personCreator.loading') : undefined}
          placeholder={t('profile.search')} onChange={event => { setQuery(event.target.value); go(0) }} />
      </label>
      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
      {(!page || opening) && !error && <p role="status">{t('personCreator.loading')}</p>}
      {page && !page.total && <p>{t('profile.empty')}</p>}
      {page && <fieldset className="min-h-0 overflow-y-auto" disabled={opening} title={opening ? t('personCreator.loading') : undefined}>
        {page.characters.map(row => <button key={row.workspace + '/' + row.id} type="button" onClick={() => void open(row)}
          className="flex w-full items-center gap-3 rounded p-2 text-left hover:bg-violet-500/10 focus-visible:bg-violet-500/20">
          {row.cover ? <img loading="lazy" src={row.cover} alt="" className="h-14 w-14 rounded object-contain" /> : <UserRound size={32} className="mx-3" />}
          <span className="min-w-0 break-words text-sm">{row.name}<span className="block text-xs text-text-muted">
            {row.workspace} · {t(`personCreator.kinds.${row.personKind ?? 'fictional'}`)}
          </span></span>
        </button>)}
      </fieldset>}
      {page && !!page.total && !opening && <div className="flex justify-between gap-3 text-xs">
        {offset > 0 && <button type="button" onClick={() => go(0)}>{t('profile.first')}</button>}
        <span>{offset + 1}–{end} / {page.total}</span>
        {end < page.total && <button type="button" onClick={() => go(end)}>{t('profile.next')}</button>}
      </div>}
    </div>
  </ModalShell>
}
