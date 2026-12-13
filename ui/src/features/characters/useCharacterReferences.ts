import { useEffect, useState } from 'react'
import {
  fetchCharacterReferences,
  type CharacterReference,
  type CharacterReferenceList,
  type CharacterReferenceOrder,
  type CharacterReferenceSort,
} from '../../api/characterReferences'
import type { AssetConstraints } from '../asset-picker/types'

export const ALL_WORKSPACES = '*'
const SORT_KEY = 'hocuspocus.characterReferences.order.v1'
const SORTS: readonly CharacterReferenceSort[] = ['created', 'used', 'uses', 'name']

export type ReferenceOrder = { sort: CharacterReferenceSort; order: CharacterReferenceOrder }

/** The last order the user chose, kept for every picker. */
export function rememberedReferenceOrder(): ReferenceOrder {
  try {
    const saved = JSON.parse(localStorage.getItem(SORT_KEY) || '{}') as Partial<ReferenceOrder>
    return {
      sort: SORTS.includes(saved.sort as CharacterReferenceSort) ? saved.sort as CharacterReferenceSort : 'created',
      order: saved.order === 'asc' ? 'asc' : 'desc',
    }
  } catch {
    return { sort: 'created', order: 'desc' }
  }
}

export function rememberReferenceOrder(value: ReferenceOrder) {
  try { localStorage.setItem(SORT_KEY, JSON.stringify(value)) } catch { /* private mode: the order is simply not kept */ }
}

/** Characters with at least one picture, from one workspace or from all of them. */
export function usableCharacters(list: CharacterReference[], workspace: string): CharacterReference[] {
  return list.filter(item => item.pictures.length > 0 && (workspace === ALL_WORKSPACES || item.workspace === workspace))
}

/** The workspace to show: the user's choice, else the field's own, else all of them when the field's has no characters. */
export function shownWorkspace(choice: string | null, fieldWorkspace: string, data: CharacterReferenceList | null): string {
  if (choice) return choice
  if (!fieldWorkspace || (data && !data.workspaces.some(item => item.name === fieldWorkspace))) return ALL_WORKSPACES
  return fieldWorkspace
}

type State = { status: 'loading' | 'ready' | 'error'; data: CharacterReferenceList | null; error: string }

/** Filter before pagination, including when a workspace contains only voice kits. */
export function useCharacterReferences(q: string, order: ReferenceOrder, choice: string | null, field: string, offset: number): State {
  const [state, setState] = useState<State>({ status: 'loading', data: null, error: '' })
  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      setState(previous => ({ ...previous, status: 'loading' }))
      const load = (workspace: string) => fetchCharacterReferences(
        { workspace, q, ...order, offset, picturesOnly: true }, controller.signal)
      load(choice || field || ALL_WORKSPACES)
        .then(data => !choice && field && !data.workspaces.some(row => row.name === field) ? load(ALL_WORKSPACES) : data)
        .then(data => { if (!controller.signal.aborted) setState({ status: 'ready', data, error: '' }) })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return
          setState({ status: 'error', data: null, error: error instanceof Error ? error.message : String(error) })
        })
    }, q ? 250 : 0)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [q, order, choice, field, offset])
  return state
}

const IMAGE_ACCEPT = /image|\.(png|jpe?g|webp|bmp|gif)\b/i

/** A character can give a picture to any field that takes images. Fields without constraints are read from `accept`. */
export function takesCharacterPictures(constraints: AssetConstraints | undefined, accept: string | undefined): boolean {
  if (constraints) return constraints.kinds.includes('image')
  return Boolean(accept && IMAGE_ACCEPT.test(accept))
}
