import { useEffect, useRef, useState } from 'react'
import type { TFunction } from 'i18next'
import { ArrowDownWideNarrow, ArrowUpNarrowWide, UserRound, X } from 'lucide-react'
import { ModalShell } from '../../components/common/ModalShell'
import { tagFields } from '../../lib/characterReferenceTags'
import { useUiTranslation } from '../../i18n'
import type { ApiOutput } from '../../api/outputs'
import {
  chooseCharacterPicture,
  markCharacterUsed,
  type CharacterReference,
  type CharacterReferenceSort,
} from '../../api/characterReferences'
import {
  ALL_WORKSPACES,
  rememberReferenceOrder,
  rememberedReferenceOrder,
  shownWorkspace,
  usableCharacters,
  useCharacterReferences,
  type ReferenceOrder,
} from './useCharacterReferences'

type Translate = TFunction<'characters'>
const SORTS: readonly CharacterReferenceSort[] = ['created', 'used', 'uses', 'name']
const field = 'rounded border border-border bg-bg-primary px-2 py-1 text-[11px] text-text-primary'

function Toolbar({ t, workspace, workspaces, q, order, onWorkspace, onQuery, onOrder }: {
  t: Translate
  workspace: string
  workspaces: { name: string; characters: number }[]
  q: string
  order: ReferenceOrder
  onWorkspace: (value: string) => void
  onQuery: (value: string) => void
  onOrder: (value: ReferenceOrder) => void
}) {
  const known = workspace === ALL_WORKSPACES || workspaces.some(item => item.name === workspace)
  const descending = order.order === 'desc'
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b border-border px-3 py-2">
      <select aria-label={t('referencePicker.workspace')} className={field} value={workspace} onChange={event => onWorkspace(event.target.value)}>
        <option value={ALL_WORKSPACES}>{t('referencePicker.allWorkspaces')}</option>
        {!known && <option value={workspace}>{workspace} (0)</option>}
        {workspaces.map(item => <option key={item.name} value={item.name}>{item.name} ({item.characters})</option>)}
      </select>
      <input aria-label={t('referencePicker.search')} placeholder={t('referencePicker.search')} className={`${field} min-w-0 flex-1`}
        value={q} onChange={event => onQuery(event.target.value)} />
      <select aria-label={t('referencePicker.sortBy')} className={field} value={order.sort}
        onChange={event => onOrder({ ...order, sort: event.target.value as CharacterReferenceSort })}>
        {SORTS.map(sort => <option key={sort} value={sort}>{t(`referencePicker.sort.${sort}`)}</option>)}
      </select>
      <button type="button" className={`${field} inline-flex items-center gap-1`} aria-label={t('referencePicker.reverse')}
        title={t(descending ? 'referencePicker.descending' : 'referencePicker.ascending')}
        onClick={() => onOrder({ ...order, order: descending ? 'asc' : 'desc' })}>
        {descending ? <ArrowDownWideNarrow size={12} /> : <ArrowUpNarrowWide size={12} />}
        {t(descending ? 'referencePicker.descending' : 'referencePicker.ascending')}
      </button>
    </div>
  )
}

function usageLine(t: Translate, item: CharacterReference, showWorkspace: boolean) {
  const uses = item.useCount ? t('referencePicker.uses', { count: item.useCount }) : t('referencePicker.neverUsed')
  return showWorkspace ? `${item.workspace} · ${uses}` : uses
}

function CharacterList({ t, items, selected, showWorkspace, onSelect }: {
  t: Translate
  items: CharacterReference[]
  selected: CharacterReference | undefined
  showWorkspace: boolean
  onSelect: (item: CharacterReference) => void
}) {
  return (
    <ul className="max-h-48 shrink-0 overflow-y-auto border-b border-border md:max-h-none md:w-60 md:border-b-0 md:border-r" aria-label={t('referencePicker.characters')}>
      {items.map(item => {
        const active = selected?.workspace === item.workspace && selected.id === item.id
        return (
          <li key={`${item.workspace}/${item.id}`}>
            <button type="button" aria-pressed={active} onClick={() => onSelect(item)}
              className={`flex w-full items-center gap-2 px-2 py-1.5 text-left text-[11px] ${active ? 'bg-accent/15 text-text-primary' : 'text-text-secondary hover:bg-bg-hover'}`}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded bg-bg-active">
                {item.cover ? <img src={item.cover} alt="" loading="lazy" className="h-full w-full object-contain" /> : <UserRound size={16} className="text-text-muted" />}
              </span>
              <span className="min-w-0">
                <span className="block truncate font-medium">{item.name}</span>
                <span className="block truncate text-[9px] text-text-muted">{usageLine(t, item, showWorkspace)}</span>
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function Pictures({ t, item, busy, onPick }: { t: Translate; item: CharacterReference; busy: boolean; onPick: (url: string) => void }) {
  if (!item.pictures.length) return null
  // The owner's favorite comes first: it is the picture automatic tasks take for this character.
  const pictures = [...item.pictures].sort((a, b) => Number(b.url === item.favorite) - Number(a.url === item.favorite))
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5">
      {pictures.map(picture => (
        <button key={picture.url} type="button" disabled={busy} onClick={() => onPick(picture.url)}
          title={busy ? t('referencePicker.preparing') : t('referencePicker.useThis', { name: picture.label })}
          className="group overflow-hidden rounded border border-border bg-bg-active text-left hover:border-accent focus:border-accent">
          <span className="flex aspect-square items-center justify-center bg-[repeating-conic-gradient(#0000_0_25%,#ffffff0d_0_50%)] bg-[length:16px_16px]">
            <img src={picture.url} alt={picture.label} loading="lazy" className="max-h-full max-w-full object-contain" />
          </span>
          <span className="block truncate px-1 py-0.5 text-[9px] text-text-secondary">
            {picture.url === item.favorite && <span className="text-amber-300">★ {t('referencePicker.favorite')} · </span>}
            {t(`referencePicker.role.${picture.role}`)} · {picture.label}
            {picture.tags && <span className="block whitespace-normal">{tagFields.flatMap(field => {
              const option = picture.tags?.[field]
              return option ? [t(`referenceTags.${option}`)] : []
            }).join(' · ')}</span>}
          </span>
        </button>
      ))}
    </div>
  )
}

function Detail({ t, item, busy, error, onPick }: {
  t: Translate
  item: CharacterReference | undefined
  busy: boolean
  error: string
  onPick: (url: string) => void
}) {
  if (!item) return <p className="p-4 text-[11px] text-text-muted">{t('referencePicker.chooseCharacter')}</p>
  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
      <div>
        <div className="text-sm font-medium text-text-primary">{item.name}</div>
        {item.lookNotes && <p className="mt-0.5 line-clamp-2 text-[10px] text-text-muted">{item.lookNotes}</p>}
      </div>
      <Pictures t={t} item={item} busy={busy} onPick={onPick} />
      {busy && <p className="text-[10px] text-text-muted">{t('referencePicker.preparing')}</p>}
      {error && <p className="text-[10px] text-red-300">{t('referencePicker.pickFailed', { error })}</p>}
    </div>
  )
}

function Empty({ t, status, error, filtered }: { t: Translate; status: string; error: string; filtered: boolean }) {
  if (status === 'loading') return <p className="p-4 text-[11px] text-text-muted">{t('referencePicker.loading')}</p>
  if (status === 'error') return <p className="p-4 text-[11px] text-red-300">{t('referencePicker.failed', { error })}</p>
  return <p className="p-4 text-[11px] text-text-muted">{t(filtered ? 'referencePicker.noMatch' : 'referencePicker.none')}</p>
}

/**
 * Choose a reference picture from a character made in Character Creator, in this or any other workspace.
 * `workspace` is the field's own workspace: the list starts there. The pick is read where it lives.
 */
export function CharacterReferenceDialog({ open, title, workspace: fieldWorkspace, scope, onChoose, onClose }: {
  open: boolean
  title: string
  workspace: string
  /** The field's own `workspaceId`, kept on an upload like AssetInput keeps it. */
  scope?: string
  onChoose: (item: ApiOutput) => void
  onClose: () => void
}) {
  const { t } = useUiTranslation('characters')
  const [choice, setChoice] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [order, setOrder] = useState<ReferenceOrder>(rememberedReferenceOrder)
  const [selectedKey, setSelectedKey] = useState('')
  const [picking, setPicking] = useState({ busy: false, error: '' })
  const [offset, setOffset] = useState(0)
  const pending = useRef<AbortController | null>(null)
  const cancel = () => pending.current?.abort()
  useEffect(() => () => pending.current?.abort(), [fieldWorkspace, scope, open])
  const close = () => { cancel(); onClose() }
  const state = useCharacterReferences(q, order, choice, fieldWorkspace, offset)
  const workspace = shownWorkspace(choice, fieldWorkspace, state.data)
  const items = usableCharacters(state.data?.characters ?? [], workspace)
  const selected = items.find(item => `${item.workspace}/${item.id}` === selectedKey) ?? items[0]

  const changePage = (start = 0) => {
    cancel()
    setPicking({ busy: false, error: '' })
    setSelectedKey('')
    setOffset(start)
  }
  const changeOrder = (next: ReferenceOrder) => { changePage(); setOrder(next); rememberReferenceOrder(next) }
  const pick = (url: string) => {
    if (!selected || picking.busy) return
    setPicking({ busy: true, error: '' })
    const controller = new AbortController()
    pending.current = controller
    chooseCharacterPicture(url, selected.workspace, fieldWorkspace, scope, controller.signal).then(item => {
      if (controller.signal.aborted) return
      void markCharacterUsed(selected.workspace, selected.id)
      setPicking({ busy: false, error: '' })
      onChoose(item)
    }, (error: unknown) => {
      if (!controller.signal.aborted) setPicking({ busy: false, error: error instanceof Error ? error.message : String(error) })
    })
  }

  return (
    <ModalShell open={open} title={title} onClose={close}
      className="fixed inset-0 z-[135] flex items-center justify-center bg-black/70 p-2 sm:p-6"
      onMouseDown={event => { if (event.target === event.currentTarget) close() }}>
      <div className="flex h-[min(42rem,92vh)] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-border bg-bg-secondary shadow-2xl">
        <div className="flex items-center gap-2 border-b border-border px-3 py-2">
          <UserRound size={14} className="text-text-muted" />
          <h2 className="min-w-0 flex-1 truncate text-xs font-medium text-text-primary">{title}</h2>
          <button type="button" aria-label={t('referencePicker.close')} onClick={close} className="rounded p-1 text-text-muted hover:bg-bg-hover"><X size={14} /></button>
        </div>
        <Toolbar t={t} workspace={workspace} workspaces={state.data?.workspaces ?? []} q={q} order={order}
          onWorkspace={value => { changePage(); setChoice(value) }} onQuery={value => { changePage(); setQ(value) }} onOrder={changeOrder} />
        {items.length ? (
          <div className="flex min-h-0 flex-1 flex-col md:flex-row">
            <CharacterList t={t} items={items} selected={selected} showWorkspace={workspace === ALL_WORKSPACES}
              onSelect={item => { changePage(offset); setSelectedKey(`${item.workspace}/${item.id}`) }} />
            <Detail t={t} item={selected} busy={picking.busy} error={picking.error} onPick={pick} />
          </div>
        ) : <Empty t={t} status={state.status} error={state.error} filtered={Boolean(q.trim())} />}
        {state.data && (offset > 0 || state.data.total > 200) && (
          <div className="flex items-center justify-center gap-3 p-1 text-xs">
            <button type="button" className={field} disabled={!offset}
              title={t(offset ? 'referencePicker.previous' : 'referencePicker.firstPage')} onClick={() => changePage(Math.max(0, offset - 200))}>{t('referencePicker.previous')}</button>
            <span>{offset + 1}–{offset + items.length} / {state.data.total}</span>
            <button type="button" className={field} disabled={offset + 200 >= state.data.total}
              title={t(offset + 200 >= state.data.total ? 'referencePicker.lastPage' : 'referencePicker.next')} onClick={() => changePage(offset + 200)}>{t('referencePicker.next')}</button>
          </div>
        )}
        <p className="border-t border-border px-3 py-1.5 text-[9px] text-text-muted">{t('referencePicker.hint')}</p>
      </div>
    </ModalShell>
  )
}
