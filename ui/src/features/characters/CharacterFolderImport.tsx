import { useEffect, useRef, useState } from 'react'
import { FolderInput, Loader2 } from 'lucide-react'
import { importCharacters, type CharacterImport, type CreateCharacterRequest, type ImportedPerson, type ImportPlaces } from '../../api/characterReferences'
import { uploadImage } from '../../api/generation'
import { useUiTranslation } from '../../i18n'
import { notifyCharacterKitsChanged } from './characterKitEvents'
import { pathInFolder } from './folderPath'

const PLACES = ['photos', 'voice', 'bust', 'body', 'notes', 'personality', 'files'] as const satisfies readonly (keyof ImportPlaces)[]
const KINDS = ['real', 'inspired', 'fictional'] as const
const button = 'inline-flex items-center gap-2 rounded border border-border px-3 py-2 text-xs text-text-primary hover:bg-violet-500/20 disabled:opacity-40'

type States = Record<string, ImportedPerson | 'working'>

const filesOf = (person: ImportedPerson) => PLACES.flatMap(place => person[place] ?? [])

function PersonRow({ person, state, included, onToggle, locked }: {
  person: ImportedPerson; state?: ImportedPerson | 'working'; included: boolean; onToggle: () => void; locked: boolean
}) {
  const { t } = useUiTranslation('characters')
  const done = state === 'working' ? undefined : state
  return <li className="space-y-1 rounded-lg border border-border bg-bg-secondary p-2 text-[11px]">
    <label className="flex items-center gap-2 text-xs text-text-primary">
      <input type="checkbox" checked={included} disabled={locked} title={locked ? t('folderImport.working') : undefined} onChange={onToggle} />
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{person.name}</span>
      {state === 'working' && <Loader2 size={12} className="animate-spin" aria-label={t('folderImport.working')} />}
      <span className={done?.status === 'failed' ? 'text-red-300' : 'text-text-muted'}>
        {done?.status ? t(`folderImport.status.${done.status}`) : t(person.exists ? 'folderImport.exists' : 'folderImport.new')}
      </span>
    </label>
    {PLACES.filter(place => person[place]?.length).map(place => <p key={place} className="text-text-muted [overflow-wrap:anywhere]">
      <span className="text-text-secondary">{t(`folderImport.places.${place}`)}:</span> {person[place]?.join(', ')}
    </p>)}
    {done?.error && <p role="alert" className="text-red-300">{done.error}</p>}
    {done?.warnings?.map(warning => <p key={warning.code} className="text-amber-200">{warning.message}</p>)}
  </li>
}

function Plan({ plan, left, states, busy, waiting, onToggle, onSave }: {
  plan: CharacterImport; left: string[]; states: States; busy: boolean; waiting: number; onToggle: (name: string) => void; onSave: () => void
}) {
  const { t } = useUiTranslation('characters')
  const reason = busy ? t('folderImport.working') : waiting ? undefined : t('folderImport.done')
  return <>
    {!plan.people.length && <p role="status" className="text-xs text-text-secondary">{t('folderImport.nobody')}</p>}
    <ul className="grid gap-2 md:grid-cols-2">
      {plan.people.map(person => <PersonRow key={person.name} person={person} state={states[person.name]} locked={busy} included={!left.includes(person.name)}
        onToggle={() => onToggle(person.name)} />)}
    </ul>
    {plan.unassigned.length > 0 && <details className="text-[11px] text-text-muted">
      <summary className="cursor-pointer text-amber-200">{t('folderImport.unassigned', { count: plan.unassigned.length })}</summary>
      <ul>{plan.unassigned.map(item => <li key={item.name}>{item.name}: {t(`folderImport.reasons.${item.reason}`)}</li>)}</ul>
    </details>}
    {plan.people.length > 0 && <button type="button" disabled={busy || !waiting} title={reason} className={`${button} border-violet-400/50 bg-violet-500/20`} onClick={onSave}>
      {busy && <Loader2 size={14} className="animate-spin" />}{waiting ? t('folderImport.save', { count: waiting }) : t('folderImport.done')}
    </button>}
  </>
}

/** Many people at once from a folder whose files are named after them. The server decides who each file belongs to; the person checks it first. */
export function CharacterFolderImport({ workspace, onBusyChange }: { workspace: string; onBusyChange?: (busy: boolean) => void }) {
  const { t } = useUiTranslation('characters')
  const picker = useRef<HTMLInputElement>(null)
  const files = useRef(new Map<string, File>())
  const alive = useRef(true)
  const [plan, setPlan] = useState<CharacterImport>()
  const [kind, setKind] = useState<NonNullable<CreateCharacterRequest['personKind']>>('real')
  const [left, setLeft] = useState<string[]>([])
  const [states, setStates] = useState<States>({})
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => { onBusyChange?.(busy); return () => onBusyChange?.(false) }, [busy, onBusyChange])
  const chosen = plan?.people.filter(person => !left.includes(person.name)) ?? []
  const waiting = chosen.filter(person => { const state = states[person.name]; return !state || (state !== 'working' && state.status === 'failed') })
  const read = async (list: FileList | null) => {
    files.current = new Map([...list ?? []].map(file => [pathInFolder(file), file]))
    if (picker.current) picker.current.value = ''
    if (!files.current.size) return
    setBusy(true); setError(''); setPlan(undefined); setStates({}); setLeft([])
    try {
      const answer = await importCharacters({ workspace, dryRun: true, files: [...files.current.keys()].map(name => ({ name })) })
      if (alive.current) setPlan(answer)
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) } finally { setBusy(false) }
  }
  const importOne = async (person: ImportedPerson): Promise<ImportedPerson> => {
    try {
      const sent: { name: string; url: string }[] = []
      for (const name of filesOf(person)) {
        const file = files.current.get(name)
        if (file) sent.push({ name, url: (await uploadImage(file)).url })
      }
      const answer = await importCharacters({ workspace, personKind: kind, files: sent, people: [{ name: person.name, fileNames: sent.map(item => item.name) }] })
      return answer.people[0]
    } catch (cause) { return { ...person, status: 'failed', error: cause instanceof Error ? cause.message : String(cause) } }
  }
  const save = async () => {
    setBusy(true)
    // One person per request: each one is saved before the next, so stopping halfway keeps what is done.
    for (const person of waiting) {
      if (!alive.current) break
      setStates(current => ({ ...current, [person.name]: 'working' }))
      const row = await importOne(person)
      setStates(current => ({ ...current, [person.name]: row }))
      if (row.status === 'created' || row.status === 'updated') notifyCharacterKitsChanged(workspace)
    }
    setBusy(false)
  }
  const toggle = (name: string) => setLeft(current => current.includes(name) ? current.filter(item => item !== name) : [...current, name])
  return <div className="space-y-3">
    <p className="text-xs text-text-secondary">{t('folderImport.help')}</p>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={button} disabled={busy} title={busy ? t('folderImport.working') : undefined} onClick={() => picker.current?.click()}>
        {busy && !plan ? <Loader2 size={14} className="animate-spin" /> : <FolderInput size={14} />}{t('folderImport.choose')}
      </button>
      <input ref={node => { picker.current = node; node?.setAttribute('webkitdirectory', '') }} type="file" multiple className="hidden"
        aria-label={t('folderImport.choose')} onChange={event => void read(event.target.files)} />
      <select aria-label={t('personCreator.kind')} value={kind} disabled={busy} title={busy ? t('folderImport.working') : undefined} onChange={event => setKind(event.target.value as typeof kind)}
        className="rounded border border-border bg-bg-primary px-2 py-2 text-xs text-text-primary">
        {KINDS.map(option => <option key={option} value={option}>{t(`personCreator.kinds.${option}`)}</option>)}
      </select>
    </div>
    {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
    {plan && <Plan plan={plan} left={left} states={states} busy={busy} waiting={waiting.length} onToggle={toggle} onSave={() => void save()} />}
  </div>
}
