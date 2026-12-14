import type { ParseKeys } from 'i18next'
import { useUiTranslation } from '../../../i18n'
export const button = 'rounded-md border border-border bg-bg-primary px-2 py-1 text-[11px] text-text-secondary hover:border-sky-400/60 hover:text-text-primary disabled:opacity-40'
export const field = 'w-full min-w-0 rounded border border-border bg-bg-primary px-1.5 py-1 text-[11px] text-text-primary'
export const highlight = 'rounded-md border border-cyan-300/40 bg-cyan-400/10 px-2 py-1 text-[11px] text-cyan-100 hover:bg-cyan-400/20 disabled:opacity-40'
export function useCelLabel() {
  const { t } = useUiTranslation('scene3d')
  return (key: string) => t(('cel.' + key) as ParseKeys<'scene3d'>)
}
