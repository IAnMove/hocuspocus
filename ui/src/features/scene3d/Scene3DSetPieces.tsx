import { useState } from 'react'
import { useUiTranslation } from '../../i18n'
import { arrangeWorld3DDocument } from '../../api/world3dWorkspace'
import { parseScene3DDocument } from './document'
import type { Scene3DDocument, Scene3DSlot } from './types.ts'

const KINDS = ['building', 'house', 'room', 'streetlamp', 'tree', 'tv', 'chair', 'stool', 'bench', 'sofa', 'table', 'desk', 'bed', 'nightstand'] as const
type Kind = typeof KINDS[number]
const FLOORS: Partial<Record<Kind, number>> = { building: 12, house: 3 }
const LIT: readonly string[] = ['building', 'house', 'room', 'streetlamp', 'tv']
const fieldClass = 'ml-2 min-h-10 rounded border border-border bg-bg-tertiary px-2 text-xs'

interface PieceProps {
  document: Scene3DDocument
  workspace: string
  locked: boolean
  onArranged: (next: Scene3DDocument, id: string) => void
}

/** The ``furniture`` binding of ``world3d.scene.patch`` on the editor's own document. */
function useFurniture({ document, workspace, onArranged }: Omit<PieceProps, 'locked'>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const send = async (id: string, furniture: Record<string, unknown>, add = false) => {
    setBusy(true)
    setError('')
    try {
      const reply = await arrangeWorld3DDocument(workspace, document, [{ object_id: id, furniture, ...(add ? { add: true } : {}) }])
      const next = parseScene3DDocument(reply.document)
      if (!next) throw new Error('invalid_world3d_document')
      onArranged(next, id)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, send }
}

/** Add a ready piece at its real size: a building, a house, a street lamp, a tree, a television, furniture. */
export function Scene3DAddSetPiece(props: PieceProps) {
  const { t } = useUiTranslation('scene3dEditor')
  const { busy, error, send } = useFurniture(props)
  const [kind, setKind] = useState<Kind>('building')
  const full = props.document.slots.length >= 64
  const add = () => {
    const taken = new Set(props.document.slots.map(slot => slot.id))
    let number = 1
    while (taken.has(`${kind}_${number}`)) number += 1
    void send(`${kind}_${number}`, { kind }, true)
  }
  return <section className="rounded-xl border border-border p-3 text-xs" aria-busy={busy}>
    <label>{t('setPiece.title')}
      <select aria-label={t('setPiece.title')} value={kind} disabled={props.locked || busy} title={props.locked || busy ? t('setPiece.wait') : undefined} className={fieldClass} onChange={event => setKind(event.target.value as Kind)}>
        {KINDS.map(item => <option key={item} value={item}>{t(`setPiece.kind.${item}`)}</option>)}
      </select>
    </label>
    <button type="button" disabled={props.locked || busy || full} title={full ? t('setPiece.full') : props.locked || busy ? t('setPiece.wait') : undefined} onClick={add}
      className="ml-2 min-h-10 rounded-lg border border-border px-3 hover:bg-bg-hover disabled:opacity-40">{t('setPiece.add')}</button>
    {error && <p role="alert" className="mt-2 text-amber-300">{error}</p>}
  </section>
}

const SHARES = [0, .25, .5, .75, 1]

function LitSelect({ slotId, kind, lit = 1, windows, locked, onChange }: {
  slotId: string; kind: string; lit?: number | number[][]; windows: boolean; locked: boolean; onChange: (lit: number) => void
}) {
  const { t } = useUiTranslation('scene3dEditor')
  const label = t(windows ? 'setPiece.lit' : kind === 'room' ? 'setPiece.daylight' : 'setPiece.on')
  const chosen = Array.isArray(lit)
  return <label>{label}
    <select aria-label={`${label} ${slotId}`} disabled={locked} title={locked ? t('setPiece.wait') : undefined} className={fieldClass}
      value={chosen ? 'chosen' : String(lit)} onChange={event => onChange(Number(event.target.value))}>
      {chosen && <option value="chosen" disabled title={t('setPiece.chosenHelp')}>{t('setPiece.chosen')}</option>}
      {!chosen && !SHARES.includes(lit) && <option value={String(lit)}>{Math.round(lit * 100)} %</option>}
      {(windows ? SHARES : [0, 1]).map(share => <option key={share} value={String(share)}>{windows ? `${share * 100} %` : t(share ? 'setPiece.yes' : 'setPiece.no')}</option>)}
    </select>
  </label>
}

/** Change a placed piece by its numbers; the server makes it again. Nothing for any other object. */
export function Scene3DSetPieceControls({ slot, ...props }: PieceProps & { slot: Scene3DSlot }) {
  const { t } = useUiTranslation('scene3dEditor')
  const { busy, error, send } = useFurniture(props)
  const piece = slot.furniture
  if (!piece?.kind || !(KINDS as readonly string[]).includes(piece.kind)) return null
  const locked = props.locked || busy
  const floors = FLOORS[piece.kind as Kind]
  // A new number of floors makes the windows chosen one by one unknown, so they become a share again.
  const change = (part: Record<string, unknown>) => {
    const next = { ...piece, ...part }
    if (floors) delete next.height
    if ('floors' in part && Array.isArray(next.lit)) delete next.lit
    void send(slot.id, next)
  }
  return <div className="mt-3 flex flex-wrap items-center gap-3 text-xs" aria-busy={busy}>
    {floors && <label>{t('setPiece.floors')}
      <select aria-label={`${t('setPiece.floors')} ${slot.id}`} disabled={locked} title={locked ? t('setPiece.wait') : undefined} value={piece.floors ?? 1} className={fieldClass} onChange={event => change({ floors: Number(event.target.value) })}>
        {Array.from({ length: floors }, (_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}
      </select>
    </label>}
    {LIT.includes(piece.kind) && <LitSelect slotId={slot.id} kind={piece.kind} lit={piece.lit} windows={Boolean(floors)} locked={locked} onChange={lit => change({ lit })} />}
    <label>{t('setPiece.color')}
      <input key={piece.color} type="color" aria-label={`${t('setPiece.color')} ${slot.id}`} disabled={locked} title={locked ? t('setPiece.wait') : undefined} defaultValue={piece.color ?? '#888888'} className="ml-2 h-10 w-12"
        onBlur={event => { if (event.target.value !== piece.color) change({ color: event.target.value }) }} />
    </label>
    {error && <p role="alert" className="text-amber-300">{error}</p>}
  </div>
}
