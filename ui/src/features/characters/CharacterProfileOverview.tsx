import { useEffect, useState, type ReactNode } from 'react'
import type { ParseKeys, TFunction } from 'i18next'
import { Star } from 'lucide-react'
import {
  fetchAllCharacterReferences, saveFavoritePicture,
  type CharacterReference, type CharacterReferencePicture, type CreateCharacterResult,
} from '../../api/characterReferences'
import { useUiTranslation } from '../../i18n'
import { voiceModelName } from './characterBrowserFilters'
import { CharacterFiles } from './CharacterFiles'
import { CharacterModels3d } from './CharacterModels3d'
import { notifyCharacterKitsChanged } from './characterKitEvents'

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0">
    <dt className="text-[10px] text-text-muted">{label}</dt>
    <dd className="text-xs text-text-primary [overflow-wrap:anywhere]">{children}</dd>
  </div>
}

function Facts({ row }: { row: CharacterReference }) {
  const { t, i18n } = useUiTranslation('characters')
  const created = new Date(row.createdAt)
  const traits = row.traits
  const ready = [
    traits?.mouthShapes ? t('browser.mouths', { count: traits.mouthShapes }) : '',
    traits?.blink ? t('browser.blink') : '',
    traits?.model3d ? t('browser.model3d') : '',
    row.models3d?.bust ? t('browser.bust3d') : '',
    row.models3d?.body ? t('browser.body3d') : '',
  ].filter(Boolean)
  return <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-6">
    <Fact label={t('overview.workspace')}>{row.workspace}</Fact>
    <Fact label={t('overview.kind')}>{t(`personCreator.kinds.${row.personKind ?? 'fictional'}`)}</Fact>
    {row.style && <Fact label={t('overview.style')}>{t(`referenceTags.${row.style}` as ParseKeys<'characters'>, { defaultValue: row.style })}</Fact>}
    <Fact label={t('overview.created')}>
      {Number.isNaN(created.getTime()) ? '' : `${row.createdAtExact ? '' : '≈ '}${created.toLocaleDateString(i18n.language)}`}
    </Fact>
    <Fact label={t('overview.uses')}>{row.useCount ? t('referencePicker.uses', { count: row.useCount }) : t('referencePicker.neverUsed')}</Fact>
    <Fact label={t('overview.ready')}>{ready.length ? ready.join(' · ') : t('browser.nothingReady')}</Fact>
  </dl>
}

function pictureLabel(t: TFunction<'characters'>, picture: CharacterReferencePicture) {
  return picture.role === 'pose' ? t('overview.pose', { label: picture.label }) : t(`referencePicker.role.${picture.role}`)
}

export type FavoriteControl = { revision: number; kitRevision?: number; locked: boolean; onSaved: (result: CreateCharacterResult) => void }

function FavoriteButton({ row, picture, label, control }: {
  row: CharacterReference; picture: CharacterReferencePicture; label: string; control: FavoriteControl
}) {
  const { t } = useUiTranslation('characters')
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const chosen = row.favorite === picture.url
  const save = async () => {
    setBusy(true); setError('')
    try {
      const saved = await saveFavoritePicture(row.workspace, row.id, control.revision, chosen ? '' : picture.url, control.kitRevision)
      notifyCharacterKitsChanged(row.workspace)
      control.onSaved(saved)
    } catch (cause) { setError(t('overview.favoriteFailed', { error: cause instanceof Error ? cause.message : String(cause) })) } finally { setBusy(false) }
  }
  const locked = control.locked || busy
  return <>
    <button type="button" aria-pressed={chosen} aria-label={t('overview.favoriteLabel', { label })} disabled={locked}
      title={control.locked ? t('overview.favoriteSaveFirst') : busy ? t('overview.favoriteSaving') : undefined} onClick={() => void save()}
      className={`mt-1 inline-flex w-full items-center justify-center gap-1 rounded border px-1 py-0.5 text-[10px] disabled:opacity-60 ${
        chosen ? 'border-amber-400/70 bg-amber-400/15 text-amber-200' : 'border-border text-text-secondary hover:bg-bg-hover'}`}>
      <Star size={11} aria-hidden fill={chosen ? 'currentColor' : 'none'} />{chosen ? t('overview.favorite') : t('overview.makeFavorite')}
    </button>
    {error && <span role="alert" className="block text-[10px] text-red-300">{error}</span>}
  </>
}

function Pictures({ row, favorite }: { row: CharacterReference; favorite?: FavoriteControl }) {
  const { t } = useUiTranslation('characters')
  const pictures = row.pictures
  return <section className="space-y-1">
    <h4 className="text-[11px] font-medium text-text-secondary">{t('overview.pictures', { count: pictures.length })}</h4>
    {favorite && pictures.length > 0 && <p className="text-[10px] text-text-muted">{t('overview.favoriteHelp')}</p>}
    {pictures.length ? <ul className="flex gap-2 overflow-x-auto pb-1">
      {pictures.map(picture => {
        const label = pictureLabel(t, picture)
        return <li key={picture.url} className="w-28 shrink-0">
          <a href={picture.url} target="_blank" rel="noreferrer" aria-label={t('overview.openPicture', { label })}
            className={`block overflow-hidden rounded-lg border bg-bg-tertiary hover:border-violet-400/60 ${
              row.favorite === picture.url ? 'border-amber-400/70' : 'border-border'}`}>
            <img loading="lazy" src={picture.url} alt="" className="h-32 w-full object-contain" />
          </a>
          <span className="mt-0.5 block truncate text-[10px] text-text-secondary" title={label}>{label}</span>
          {favorite && <FavoriteButton row={row} picture={picture} label={label} control={favorite} />}
        </li>
      })}
    </ul> : <p className="text-[11px] text-text-muted">{t('overview.noDrawings')}</p>}
    {pictures.some(picture => picture.role === 'photo') && <p className="text-[10px] text-text-muted">{t('overview.photosBelow')}</p>}
  </section>
}

function Voices({ row }: { row: CharacterReference }) {
  const { t } = useUiTranslation('characters')
  if (!row.voices.length) return null
  return <section className="space-y-1">
    <h4 className="text-[11px] font-medium text-text-secondary">{t('overview.voices', { count: row.voices.length })}</h4>
    <ul className="grid gap-2 md:grid-cols-2">
      {row.voices.map(voice => {
        const language = voice.language === 'default'
          ? t('browser.options.language.default')
          : t(`personCreator.languages.${voice.language}` as ParseKeys<'characters'>, { defaultValue: voice.language })
        return <li key={voice.language} className="space-y-1 rounded-lg border border-border bg-bg-secondary p-2 text-[11px]">
          <p className="text-text-primary">{language} · {voiceModelName(voice.model)}{voice.name ? ` · ${voice.name}` : ''}</p>
          {voice.audioUrl && <audio controls preload="none" src={voice.audioUrl} className="h-8 w-full" />}
          {voice.transcript && <p className="line-clamp-2 text-text-muted">«{voice.transcript}»</p>}
        </li>
      })}
    </ul>
  </section>
}

/**
 * Everything the index knows about the open character: where it lives, what it is ready for, its drawings and poses,
 * its own 3D models and its voices. Read fresh from the server each time the editor opens it, so a save shows here too.
 * With `favorite` each picture can be made the character's favorite, the reference automatic tasks take, and its 3D
 * bust and body can be added, changed or removed.
 */
export function CharacterProfileOverview({ workspace, kitId, favorite }: { workspace: string; kitId: string; favorite?: FavoriteControl }) {
  const { t } = useUiTranslation('characters')
  const [state, setState] = useState<{ row?: CharacterReference; error?: string }>()
  useEffect(() => {
    const controller = new AbortController()
    void fetchAllCharacterReferences({ workspace }, controller.signal)
      .then(list => setState({ row: list.characters.find(entry => entry.id === kitId) }))
      .catch(cause => { if (!controller.signal.aborted) setState({ error: cause instanceof Error ? cause.message : String(cause) }) })
    return () => controller.abort()
  }, [workspace, kitId])
  const row = state?.row
  return <details open className="rounded-lg border border-border bg-bg-primary/60 p-3">
    <summary className="cursor-pointer text-xs font-semibold text-text-primary">{t('overview.title')}</summary>
    <div className="mt-2 space-y-3">
      {!state && <p role="status" className="text-[11px] text-text-muted">{t('overview.loading')}</p>}
      {state?.error && <p role="alert" className="text-[11px] text-red-300">{t('overview.failed', { error: state.error })}</p>}
      {row && <>
        <Facts row={row} />
        <Pictures row={row} favorite={favorite} />
        <CharacterModels3d row={row} control={favorite} />
        <Voices row={row} />
        <CharacterFiles row={row} control={favorite} />
      </>}
    </div>
  </details>
}
