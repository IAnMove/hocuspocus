import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { ParseKeys, TFunction } from 'i18next'
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Box, Camera, Eye, Loader2, MessageCircle, PersonStanding, RefreshCw, Search, SlidersHorizontal, UserRound } from 'lucide-react'
import { fetchAllCharacterReferences, type CharacterReference, type CharacterReferenceList, type CharacterReferenceOrder, type CharacterReferenceSort } from '../../api/characterReferences'
import { useUiTranslation } from '../../i18n'
import { activeFilterCount, facetOptions, filterCharacters, NO_FILTERS, voiceModelName, type CharacterFilters, type Facet } from './characterBrowserFilters'
import { onAnyCharacterKitsChanged } from './characterKitEvents'

const SORTS: CharacterReferenceSort[] = ['created', 'used', 'uses', 'name']
const COLUMNS = 'lg:grid-cols-[3.5rem_minmax(12rem,2fr)_minmax(7rem,1fr)_7rem_minmax(7rem,1fr)_minmax(8rem,1fr)_minmax(7rem,1fr)_6.5rem_6.5rem]'
const select = 'w-full rounded-md border border-border bg-bg-primary px-2 py-1 text-xs text-text-primary'
const iconButton = 'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border text-text-secondary hover:bg-bg-hover hover:text-text-primary disabled:opacity-40'

type T = TFunction<'characters'>

function languageName(t: T, language: string) {
  if (language === 'default') return t('browser.options.language.default')
  return t(`personCreator.languages.${language}` as ParseKeys<'characters'>, { defaultValue: language })
}

function optionLabel(t: T, facet: Facet, value: string) {
  switch (facet) {
    case 'workspace': return value
    case 'kind': return t(`personCreator.kinds.${value}` as ParseKeys<'characters'>)
    case 'style': return t(`referenceTags.${value}` as ParseKeys<'characters'>, { defaultValue: value })
    case 'language': return languageName(t, value)
    case 'voiceModel': return voiceModelName(value)
    default: return t(`browser.options.${facet}.${value}` as ParseKeys<'characters'>)
  }
}

function formatDate(value: string, language: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(language, { day: 'numeric', month: 'short', year: 'numeric' })
}

/** The whole index for the search and order; it reloads when a character is saved anywhere in the app. */
function useCharacterIndex(query: string, sort: CharacterReferenceSort, order: CharacterReferenceOrder) {
  // The list keeps the time it was read, so «last 7 days» never shifts while the page is open.
  const [list, setList] = useState<CharacterReferenceList & { readAt: number }>()
  const [done, setDone] = useState<{ key: string; error: string }>()
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion(value => value + 1), [])
  useEffect(() => onAnyCharacterKitsChanged(reload), [reload])
  const key = JSON.stringify([query, sort, order, version])
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      void fetchAllCharacterReferences({ workspace: '*', q: query, sort, order }, controller.signal)
        .then(next => { if (!controller.signal.aborted) { setList({ ...next, readAt: Date.now() }); setDone({ key, error: '' }) } })
        .catch(cause => { if (!controller.signal.aborted) setDone({ key, error: cause instanceof Error ? cause.message : String(cause) }) })
    }, query ? 200 : 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [key, query, sort, order])
  return { list, error: done?.error ?? '', loading: done?.key !== key, reload }
}

function FacetSelect({ facet, options, value, onChange }: {
  facet: Facet; options: { value: string; count: number }[]; value: string; onChange: (value: string) => void
}) {
  const { t } = useUiTranslation('characters')
  return <label className="min-w-[9rem] flex-1 space-y-0.5 text-[10px] text-text-muted sm:max-w-[13rem]">
    <span>{t(`browser.facets.${facet}`)}</span>
    <select className={`${select} ${value ? 'border-violet-400/60 bg-violet-500/10' : ''}`} value={value} onChange={event => onChange(event.target.value)}>
      <option value="">{t('browser.all')}</option>
      {options.map(option => <option key={option.value} value={option.value}>
        {t('browser.option', { label: optionLabel(t, facet, option.value), count: option.count })}
      </option>)}
    </select>
  </label>
}

function BrowserToolbar({ query, setQuery, sort, setSort, order, setOrder, loading, reload }: {
  query: string; setQuery: (value: string) => void; sort: CharacterReferenceSort; setSort: (value: CharacterReferenceSort) => void
  order: CharacterReferenceOrder; setOrder: (value: CharacterReferenceOrder) => void; loading: boolean; reload: () => void
}) {
  const { t } = useUiTranslation('characters')
  const reverse = order === 'desc' ? 'asc' : 'desc'
  return <div className="flex flex-wrap items-center gap-2">
    <label className="flex min-w-[14rem] flex-1 items-center gap-2 rounded-md border border-border bg-bg-primary px-2.5 py-1.5 text-xs focus-within:border-accent-blue">
      <Search size={14} className="shrink-0 text-text-muted" />
      <input type="search" maxLength={200} value={query} aria-label={t('browser.search')} placeholder={t('browser.searchHint')}
        className="w-full min-w-0 bg-transparent text-text-primary outline-none" onChange={event => setQuery(event.target.value)} />
    </label>
    <label className="flex items-center gap-1.5 text-[11px] text-text-secondary">
      <span className="whitespace-nowrap">{t('referencePicker.sortBy')}</span>
      <select className={select} value={sort} onChange={event => setSort(event.target.value as CharacterReferenceSort)}>
        {SORTS.map(id => <option key={id} value={id}>{t(`referencePicker.sort.${id}`)}</option>)}
      </select>
    </label>
    <button type="button" className={iconButton} onClick={() => setOrder(reverse)}
      aria-label={`${t('referencePicker.reverse')}: ${t(order === 'desc' ? 'referencePicker.descending' : 'referencePicker.ascending')}`}
      title={t(order === 'desc' ? 'referencePicker.descending' : 'referencePicker.ascending')}>
      {order === 'desc' ? <ArrowDownWideNarrow size={14} /> : <ArrowUpNarrowWide size={14} />}
    </button>
    <button type="button" className={iconButton} disabled={loading} onClick={reload}
      aria-label={t('browser.refresh')} title={loading ? t('referencePicker.loading') : t('browser.refresh')}>
      <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
    </button>
  </div>
}

function Pictures({ row }: { row: CharacterReference }) {
  const { t } = useUiTranslation('characters')
  const photos = row.pictures.filter(picture => picture.role === 'photo').length
  const poses = row.pictures.filter(picture => picture.role === 'pose').length
  const drawing = row.pictures.some(picture => picture.role === 'base' || picture.role === 'identity')
  if (!row.pictures.length) return <span className="text-text-muted">{t('browser.noPictures')}</span>
  return <span className="inline-flex flex-wrap gap-x-2 gap-y-0.5">
    {photos > 0 && <span className="inline-flex items-center gap-1"><Camera size={11} aria-hidden />{t('browser.photos', { count: photos })}</span>}
    {poses > 0 && <span className="inline-flex items-center gap-1"><PersonStanding size={11} aria-hidden />{t('browser.poses', { count: poses })}</span>}
    {drawing && !poses && <span>{t('browser.drawing')}</span>}
  </span>
}

function Voices({ row }: { row: CharacterReference }) {
  const { t } = useUiTranslation('characters')
  if (!row.voices.length) return <span className="text-text-muted">{t('browser.noVoice')}</span>
  const models = [...new Set(row.voices.map(voice => voiceModelName(voice.model)).filter(Boolean))]
  return <span className="lg:block">
    <span className="lg:block lg:truncate">{row.voices.map(voice => languageName(t, voice.language)).join(' · ')}</span>
    {models.length > 0 && <span className="text-[10px] text-text-muted lg:block lg:truncate">
      <span className="lg:hidden"> · </span>{models.join(' · ')}
    </span>}
  </span>
}

function Ready({ row }: { row: CharacterReference }) {
  const { t } = useUiTranslation('characters')
  const traits = row.traits
  const models = row.models3d ?? {}
  if (!traits || (!traits.mouthShapes && !traits.blink && !traits.model3d && !models.bust && !models.body)) {
    return <span className="text-text-muted">{t('browser.nothingReady')}</span>
  }
  return <span className="inline-flex flex-wrap gap-x-2 gap-y-0.5">
    {traits.mouthShapes > 0 && <span className="inline-flex items-center gap-1"><MessageCircle size={11} aria-hidden />{t('browser.mouths', { count: traits.mouthShapes })}</span>}
    {traits.blink && <span className="inline-flex items-center gap-1"><Eye size={11} aria-hidden />{t('browser.blink')}</span>}
    {traits.model3d && <span className="inline-flex items-center gap-1"><Box size={11} aria-hidden />{t('browser.model3d')}</span>}
    {models.bust && <span className="inline-flex items-center gap-1"><Box size={11} aria-hidden />{t('browser.bust3d')}</span>}
    {models.body && <span className="inline-flex items-center gap-1"><Box size={11} aria-hidden />{t('browser.body3d')}</span>}
  </span>
}

function Cover({ row }: { row: CharacterReference }) {
  const [broken, setBroken] = useState(false)
  return <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-bg-tertiary">
    {row.cover && !broken
      ? <img loading="lazy" src={row.cover} alt="" className="h-full w-full object-contain" onError={() => setBroken(true)} />
      : <UserRound size={22} className="text-text-muted" />}
  </span>
}

function Cell({ label, children }: { label: string; children: ReactNode }) {
  return <span className="min-w-0 text-[11px] text-text-secondary">
    <span className="mr-1 text-[10px] text-text-muted lg:hidden">{label}:</span>{children}
  </span>
}

function CharacterRowButton({ row, opening, locked, onOpen }: {
  row: CharacterReference; opening: boolean; locked: boolean; onOpen: (row: CharacterReference) => void
}) {
  const { t, i18n } = useUiTranslation('characters')
  const created = formatDate(row.createdAt, i18n.language)
  const notes = row.lookNotes || row.personality
  return <li>
    <button type="button" disabled={locked} onClick={() => onOpen(row)}
      aria-label={t('browser.openAria', { name: row.name, workspace: row.workspace })}
      title={opening ? t('browser.opening', { name: row.name }) : locked ? t('personCreator.loading') : undefined}
      className={`grid w-full grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 rounded-lg border border-transparent p-2 text-left hover:border-violet-400/40 hover:bg-bg-hover focus-visible:outline-2 focus-visible:outline-accent-blue disabled:cursor-wait ${COLUMNS}`}>
      <span className="row-span-2 lg:row-span-1"><Cover row={row} /></span>
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 text-sm font-medium text-text-primary [overflow-wrap:anywhere]">
          {opening && <Loader2 size={13} className="shrink-0 animate-spin" />}{row.name}
        </span>
        {notes && <span className="line-clamp-2 text-[11px] text-text-muted">{notes}</span>}
      </span>
      <span className="col-start-2 flex min-w-0 flex-wrap gap-x-3 gap-y-0.5 lg:contents">
        <Cell label={t('browser.columns.workspace')}><span className="[overflow-wrap:anywhere]">{row.workspace}</span></Cell>
        <Cell label={t('browser.columns.kind')}>{t(`personCreator.kinds.${row.personKind ?? 'fictional'}`)}</Cell>
        <Cell label={t('browser.columns.pictures')}><Pictures row={row} /></Cell>
        <Cell label={t('browser.columns.voices')}><Voices row={row} /></Cell>
        <Cell label={t('browser.columns.ready')}><Ready row={row} /></Cell>
        <Cell label={t('browser.columns.uses')}>
          {row.useCount
            ? <span title={row.lastUsedAt ? t('browser.lastUsed', { date: formatDate(row.lastUsedAt, i18n.language) }) : undefined}>{t('referencePicker.uses', { count: row.useCount })}</span>
            : <span className="text-text-muted">{t('referencePicker.neverUsed')}</span>}
        </Cell>
        <Cell label={t('browser.columns.created')}>
          {row.createdAtExact ? created : <span title={t('browser.approximate', { date: created })}>≈ {created}</span>}
        </Cell>
      </span>
    </button>
  </li>
}

function ColumnHeader() {
  const { t } = useUiTranslation('characters')
  const columns = ['character', 'workspace', 'kind', 'pictures', 'voices', 'ready', 'uses', 'created'] as const
  return <div aria-hidden className={`hidden gap-x-3 border-b border-border px-2 pb-1 text-[10px] uppercase tracking-wide text-text-muted lg:grid ${COLUMNS}`}>
    <span />
    {columns.map(id => <span key={id}>{t(`browser.columns.${id}`)}</span>)}
  </div>
}

function BrowserResults({ rows, total, loading, opening, onOpen }: {
  rows: CharacterReference[]; total: number; loading: boolean; opening: string; onOpen: (row: CharacterReference) => void
}) {
  const { t } = useUiTranslation('characters')
  if (!rows.length) {
    return <p className="flex min-h-0 flex-1 items-center justify-center p-6 text-sm text-text-secondary">
      {loading ? t('referencePicker.loading') : total ? t('browser.noMatch') : t('browser.none')}
    </p>
  }
  return <div className="scrollbar-visible min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2 sm:px-3">
    <ColumnHeader />
    <ul aria-label={t('browser.title')} aria-busy={loading || Boolean(opening)} className="space-y-0.5 pt-1">
      {rows.map(row => {
        const key = `${row.workspace}/${row.id}`
        return <CharacterRowButton key={key} row={row} opening={opening === key} locked={Boolean(opening)} onOpen={onOpen} />
      })}
    </ul>
  </div>
}

function useOpenRow(onOpen: (row: CharacterReference) => Promise<void>) {
  const [opening, setOpening] = useState('')
  const [error, setError] = useState('')
  const open = async (row: CharacterReference) => {
    setOpening(`${row.workspace}/${row.id}`); setError('')
    try { await onOpen(row) } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) } finally { setOpening('') }
  }
  return { opening, error, open }
}

/** «View characters»: every character of every workspace as rows, with filters over what each one has. */
export function CharacterBrowser({ onOpen }: { onOpen: (row: CharacterReference) => Promise<void> }) {
  const { t } = useUiTranslation('characters')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<CharacterReferenceSort>('created')
  const [order, setOrder] = useState<CharacterReferenceOrder>('desc')
  const [filters, setFilters] = useState<CharacterFilters>(NO_FILTERS)
  const { list, error, loading, reload } = useCharacterIndex(query, sort, order)
  const opener = useOpenRow(onOpen)
  const now = list?.readAt ?? 0
  const rows = useMemo(() => list?.characters ?? [], [list])
  const facets = useMemo(() => facetOptions(rows, filters, now), [rows, filters, now])
  const shown = useMemo(() => filterCharacters(rows, filters, now), [rows, filters, now])
  const active = activeFilterCount(filters)
  // On a phone the filters fold behind one button, so the rows stay in view.
  const [showFilters, setShowFilters] = useState(false)
  return <section aria-label={t('browser.title')} className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-bg-primary">
    <header className="shrink-0 space-y-2 border-b border-border bg-bg-secondary px-3 py-2">
      <p className="text-[11px] text-text-muted">{t('browser.intro')}</p>
      <BrowserToolbar query={query} setQuery={setQuery} sort={sort} setSort={setSort} order={order} setOrder={setOrder} loading={loading} reload={reload} />
      {facets.length > 0 && <button type="button" aria-expanded={showFilters} onClick={() => setShowFilters(value => !value)}
        className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs text-text-secondary hover:bg-bg-hover lg:hidden">
        <SlidersHorizontal size={13} aria-hidden />{active ? `${t('browser.filters')} (${active})` : t('browser.filters')}
      </button>}
      {facets.length > 0 && <fieldset className={`${showFilters ? 'flex' : 'hidden'} flex-wrap gap-2 lg:flex`}>
        <legend className="sr-only">{t('browser.filters')}</legend>
        {facets.map(({ facet, options }) => <FacetSelect key={facet} facet={facet} options={options} value={filters[facet]}
          onChange={value => setFilters(current => ({ ...current, [facet]: value }))} />)}
      </fieldset>}
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-text-secondary">
        <span role="status" className="tabular-nums">{list ? t('browser.shown', { shown: shown.length, total: rows.length }) : t('referencePicker.loading')}</span>
        {active > 0 && <button type="button" className="underline hover:text-text-primary" onClick={() => setFilters(NO_FILTERS)}>
          {t('browser.clear', { count: active })}
        </button>}
      </div>
    </header>
    {(error || opener.error) && <p role="alert" className="shrink-0 px-3 py-2 text-xs text-red-300 [overflow-wrap:anywhere]">
      {error ? t('referencePicker.failed', { error }) : opener.error}
    </p>}
    <BrowserResults rows={shown} total={rows.length} loading={loading} opening={opener.opening} onOpen={row => void opener.open(row)} />
  </section>
}
