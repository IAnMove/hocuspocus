const EVENT = 'hocuspocus:character-kits-changed'

/** Tell open character editors that the library of `workspace` changed on the server (a character was created). */
export function notifyCharacterKitsChanged(workspace: string): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new window.CustomEvent(EVENT, { detail: { workspace } }))
}

/** Run `reload` when the library of `workspace` changes elsewhere in the app. Returns the unsubscribe function. */
export function onCharacterKitsChanged(workspace: string, reload: () => void): () => void {
  const listener = (event: Event) => { if ((event as CustomEvent<{ workspace: string }>).detail?.workspace === workspace) reload() }
  window.addEventListener(EVENT, listener)
  return () => window.removeEventListener(EVENT, listener)
}

/** Run `reload` when the library of any workspace changes (a list that spans every workspace). */
export function onAnyCharacterKitsChanged(reload: () => void): () => void {
  window.addEventListener(EVENT, reload)
  return () => window.removeEventListener(EVENT, reload)
}
