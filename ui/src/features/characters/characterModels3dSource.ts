import type { ApiOutput } from '../../api/outputs'

/**
 * The URL a picked GLB is saved with. An upload is global and stays as it is. A workspace file keeps the workspace it
 * was listed in, so the server never reads it from another workspace that has a file of the same name.
 */
export function pickedModelUrl(item: Pick<ApiOutput, 'url' | 'workspace_id'>, workspace: string): string {
  const url = item.url
  if (!url.startsWith('/api/v1/file/') || /[?&]workspace=/.test(url)) return url
  return `${url}${url.includes('?') ? '&' : '?'}workspace=${encodeURIComponent(item.workspace_id || workspace)}`
}
