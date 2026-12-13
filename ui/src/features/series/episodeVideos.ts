import type { SeriesAsset, SeriesEpisode, SeriesProject } from './types'

export type EpisodeVideo = {
  asset: SeriesAsset
  filename: string
  kind: 'latest' | 'previous' | 'master'
  number: number
  poster?: string
}

function localFile(asset: SeriesAsset | undefined, workspace: string, episodeId: string, kind: 'video' | 'image') {
  if (!asset || asset.kind !== kind || asset.ownerType !== 'episode' || asset.ownerId !== episodeId) return
  if (asset.workspaceId && asset.workspaceId !== workspace) return
  // Some older assemblies store a bare workspace filename.
  if (/^[A-Za-z0-9_-][A-Za-z0-9._ -]*\.[A-Za-z0-9]+$/.test(asset.uri)) return asset.uri
  if (!/^(assets|outputs)\/[A-Za-z0-9._/-]+$/.test(asset.uri) || asset.uri.split('/').includes('..')) return
  return asset.uri.replace(/^outputs\//, '')
}

function latestPoster(series: SeriesProject, episode: SeriesEpisode, workspace: string, assetId: string) {
  const image = episode.thumbnailAssetId && series.assets[episode.thumbnailAssetId]
  if (!image || (image.metadata?.assemblyAssetId && image.metadata.assemblyAssetId !== assetId)) return
  return localFile(image, workspace, episode.id, 'image')
}

/** Resolve every cut against the local library. A delivery brief can contain URLs from another machine. */
export function episodeVideos(series: SeriesProject, episode: SeriesEpisode, workspace: string): EpisodeVideo[] {
  const videos: EpisodeVideo[] = []
  const seen = new Set<string>()
  const add = (id: unknown, kind: EpisodeVideo['kind'], number: number) => {
    if (typeof id !== 'string' || seen.has(id)) return
    const asset = series.assets[id]
    const filename = localFile(asset, workspace, episode.id, 'video')
    if (!filename || asset.id !== id || asset.isDerivedThumbnail) return
    seen.add(id)
    const poster = kind === 'latest' ? latestPoster(series, episode, workspace, id) : undefined
    videos.push({ asset, filename, kind, number, poster })
  }
  add(episode.latestAssemblyAssetId, 'latest', 0)
  const masters = episode.delivery?.masters
  if (Array.isArray(masters)) {
    for (const master of masters) add(master?.assetId, 'master', videos.length + 1)
  }
  for (const asset of Object.values(series.assets)) {
    if (asset.metadata?.referenceRole === 'episode-master') add(asset.id, 'master', videos.length + 1)
  }
  const history = episode.assemblyAssetIds
  if (Array.isArray(history)) {
    for (let i = history.length - 1; i >= 0; i--) add(history[i], 'previous', i + 1)
  }
  return videos
}
