import { create } from 'zustand'

export interface RegenerateRequest {
  pageId: string
  /** The clicked panel or picture. */
  elementId: string
}

interface RegenerateDialogState {
  request: RegenerateRequest | null
  open: (pageId: string, elementId: string) => void
  close: () => void
}

/** Lives outside the canvas so the dialog survives a change of selection while a picture renders. */
export const useRegenerateDialog = create<RegenerateDialogState>(set => ({
  request: null,
  open: (pageId, elementId) => set({ request: { pageId, elementId } }),
  close: () => set({ request: null }),
}))
