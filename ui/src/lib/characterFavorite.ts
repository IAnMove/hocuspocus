import type { CharacterKit } from './characterKit'

type Place = { name: string; workspace: string }

/** Where a picture lives, whatever shape the kit saved it in: an upload, a workspace file URL or a bare file name. */
function placeOf(source: string, owner: string): Place | undefined {
  const url = new URL(source, 'http://localhost')
  if (source.startsWith('/api/v1/uploads/')) return { name: decodeURIComponent(url.pathname), workspace: '' }
  if (source.startsWith('/api/v1/file/')) {
    return { name: decodeURIComponent(url.pathname.slice('/api/v1/file/'.length)), workspace: url.searchParams.get('workspace') ?? owner }
  }
  if (/^[^/\\:?#]+\.(png|jpe?g|webp)$/i.test(source)) return { name: source, workspace: owner }
}

const samePlace = (a?: Place, b?: Place) => !!a && !!b && a.name === b.name && a.workspace === b.workspace

/**
 * The kit's favorite picture while it is still one of its usable pictures (base, identity, a pose or a photo), with
 * whether it is the base drawing. A kit source without a workspace belongs to the one the favorite's URL names.
 */
export function characterKitFavorite(kit: CharacterKit): { source: string; isBase: boolean } | undefined {
  const favorite = kit.favoritePicture
  if (!favorite) return
  const owner = new URL(favorite, 'http://localhost').searchParams.get('workspace') ?? ''
  const wanted = placeOf(favorite, owner)
  const matches = (source?: string, workspace?: string) => !!source && samePlace(placeOf(source, workspace || owner), wanted)
  if (kit.base && kit.base.reviewState !== 'rejected' && matches(kit.base.source, kit.base.workspace)) return { source: favorite, isBase: true }
  const drawings = [kit.identityReference, ...Object.values(kit.poses ?? {})]
  const found = drawings.some(asset => asset && asset.reviewState !== 'rejected' && matches(asset.source, asset.workspace))
    || (kit.portraitPhotos ?? []).some(photo => matches(photo))
  return found ? { source: favorite, isBase: false } : undefined
}
