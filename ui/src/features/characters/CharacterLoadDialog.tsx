import { useEffect, useRef, useState } from 'react'
import { Search, UserRound, X } from 'lucide-react'
import { readProfile, type LoadedProfile, fetchCharacterReferences, type CharacterReference, type CharacterReferenceList } from '../../api/characterReferences'
import { ModalShell } from '../../components/common/ModalShell'
import { useUiTranslation } from '../../i18n'

function CharacterRow({ row, opening, onOpen }: {
  row: CharacterReference; opening: boolean; onOpen: (row: CharacterReference) => void
}) {
  const { t } = useUiTranslation('characters')
  const [unavailable, setUnavailable] = useState(false)
  const kind = t(`personCreator.kinds.${row.personKind ?? 'fictional'}`)
  return <li>
    <button type="button" disabled={opening} title={opening ? t('personCreator.loading') : undefined} onClick={() => onOpen(row)}
      className="flex w-full min-w-0 items-center gap-3 rounded-lg p-2 text-left hover:bg-bg-hover focus-visible:bg-bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-blue">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-bg-tertiary">
        {row.cover && !unavailable
          ? <img loading="lazy" src={row.cover} alt="" className="h-full w-full object-contain" onError={() => setUnavailable(true)} />
          : <UserRound size={22} className="text-text-muted" />}
      </span>
      <span className="min-w-0 flex-1 text-sm font-medium [overflow-wrap:anywhere]">
        {row.name}
        <span className="mt-0.5 block text-xs font-normal text-text-secondary">
          {row.workspace}<span className="sm:hidden"> · {kind}</span>
        </span>
      </span>
      <span className="hidden shrink-0 rounded-full bg-bg-tertiary px-2.5 py-1 text-xs text-text-secondary sm:block">{kind}</span>
    </button>
  </li>
}

function ResultsFooter({ page, offset, opening, error, go }: {
  page?: CharacterReferenceList; offset: number; opening: boolean; error: string; go: (start: number) => void
}) {
  const { t } = useUiTranslation('characters')
  const end = offset + (page?.characters.length ?? 0)
  const loading = t('personCreator.loading')
  let status = error ? '' : loading
  if (page && !opening) {
    status = page.total > page.characters.length && end > offset
      ? t('profile.range', { start: offset + 1, end, total: page.total })
      : t('profile.results', { count: page.total })
  }
  return <footer className="flex min-h-10 shrink-0 flex-wrap items-center justify-between gap-x-2 border-t border-border px-3 text-xs text-text-secondary sm:px-5">
    {offset > 0 && <button type="button" className="py-2 hover:underline" disabled={opening} title={opening ? loading : undefined}
      onClick={() => go(0)}>{t('profile.first')}</button>}
    <span role="status" className="tabular-nums">{status}</span>
    {page && end < page.total && end > offset && <button type="button" className="py-2 hover:underline" disabled={opening} title={opening ? loading : undefined}
      onClick={() => go(end)}>{t('profile.next')}</button>}
  </footer>
}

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
  return <ModalShell open title={t('profile.load')} onClose={onClose} className="fixed inset-0 z-[160] flex items-center justify-center bg-black/75 p-2 sm:p-4">
    <div className="flex h-[min(90dvh,42rem)] max-h-full w-full min-w-0 max-w-2xl flex-col overflow-hidden rounded-xl border border-border bg-bg-secondary text-text-primary shadow-2xl">
      <header className="shrink-0 space-y-2 border-b border-border p-3 sm:px-5">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">{t('profile.load')}</h2>
          <button type="button" onClick={onClose} aria-label={t('profile.close')}
            className="-mr-1.5 rounded-lg p-2 text-text-secondary hover:bg-bg-hover hover:text-text-primary"><X size={18} /></button>
        </div>
        <label className="flex items-center gap-2 rounded-lg border border-border bg-bg-primary px-3 py-2 text-sm focus-within:border-accent-blue focus-within:ring-1 focus-within:ring-accent-blue">
          <Search size={16} className="shrink-0 text-text-muted" />
          <input ref={search} type="search" maxLength={200} className="w-full min-w-0 bg-transparent outline-none" value={query} aria-label={t('profile.search')}
            disabled={opening} title={opening ? t('personCreator.loading') : undefined}
            placeholder={t('profile.searchHint')} onChange={event => { setQuery(event.target.value); go(0) }} />
        </label>
      </header>
      {error && <p role="alert" className="max-h-[25%] shrink-0 overflow-auto px-4 py-2 text-xs text-red-300 [overflow-wrap:anywhere]">{error}</p>}
      {/* Keep the scrollport on a normal flex child. A fieldset can let its contents paint over the footer. */}
      {page?.characters.length ? (
        <ul aria-label={t('referencePicker.characters')} aria-busy={opening}
          className="scrollbar-visible min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-1 sm:px-3">
          {page.characters.map(row => <CharacterRow key={row.workspace + '/' + row.id} row={row} opening={opening} onOpen={open} />)}
        </ul>
      ) : (
        <div className="flex min-h-0 flex-1 items-center justify-center px-4 text-sm text-text-secondary">
          {page && t('profile.empty')}
        </div>
      )}
      <ResultsFooter page={page} offset={offset} opening={opening} error={error} go={go} />
    </div>
  </ModalShell>
}
