import { Download, ExternalLink } from 'lucide-react'
import { useMemo, useState } from 'react'
import { getFileUrl } from '../../api/client'
import { useUiTranslation } from '../../i18n'
import { SectionCard } from './components'
import { episodeVideos, type EpisodeVideo } from './episodeVideos'
import { greenButton, secondaryButton, selectClass } from './styles'
import type { SeriesEpisode, SeriesProject } from './types'

interface Props { workspace: string; series: SeriesProject; episode: SeriesEpisode }

export function SeriesSavedAssembly({ workspace, series, episode }: Props) {
  const versions = useMemo(() => episodeVideos(series, episode, workspace), [series, episode, workspace])
  if (!versions.length) return null
  return <EpisodeVersions key={JSON.stringify([workspace, series.id, episode.id])}
    workspace={workspace} title={episode.title} versions={versions} />
}

function EpisodeVersions({ workspace, title, versions }: {
  workspace: string; title: string; versions: EpisodeVideo[]
}) {
  const { t } = useUiTranslation('seriesLab')
  const [picked, setPicked] = useState('')
  const current = versions.find(item => item.asset.id === picked) ?? versions[0]
  const label = ({ asset, number, kind }: EpisodeVideo) => {
    if (kind === 'latest') return t('review.savedAssembly')
    if (kind === 'previous') return t('review.previousAssembly', { number })
    const name = asset.metadata?.name
    return (typeof name === 'string' && name.trim()) || t('review.importedMaster', { number })
  }
  const url = getFileUrl(current.filename, workspace)
  const poster = current.poster ? getFileUrl(current.poster, workspace) : undefined
  return <SectionCard title={t('review.episodeVideos')} description={title}>
    {versions.length > 1 ? <label className="mb-3 block text-xs text-text-secondary">
      {t('review.chooseVersion')}
      <select className={selectClass + ' mt-1'} value={current.asset.id} onChange={event => setPicked(event.target.value)}>
        {versions.map(item => <option key={item.asset.id} value={item.asset.id}>{label(item)}</option>)}
      </select>
    </label> : <p className="mb-2 break-words text-xs text-text-secondary">{label(current)}</p>}
    <EpisodePlayer key={url} url={url} poster={poster} label={title + ' · ' + label(current)} />
    <div className="flex flex-wrap gap-2">
      <a className={greenButton} href={url} target="_blank" rel="noreferrer"><ExternalLink size={14} />{current.kind === 'latest' ? t('review.openJoined') : t('review.openVersion')}</a>
      <a className={secondaryButton} href={url} download><Download size={14} />{current.kind === 'latest' ? t('review.downloadJoined') : t('review.downloadVersion')}</a>
    </div>
  </SectionCard>
}

function EpisodePlayer({ url, poster, label }: { url: string; poster?: string; label: string }) {
  const { t } = useUiTranslation('seriesLab')
  const [failed, setFailed] = useState(false)
  if (failed) return <p role="alert" className="mb-3 text-xs text-amber-300">{t('review.playbackError')}</p>
  return <video className="mb-3 max-h-[50vh] w-full rounded-lg bg-black object-contain" controls playsInline
    preload="metadata" src={url} poster={poster} aria-label={label} onError={() => setFailed(true)} />
}
