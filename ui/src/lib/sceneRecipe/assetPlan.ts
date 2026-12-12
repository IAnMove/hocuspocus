/** Order image dependencies before meshes and validate workspace inputs before any job. */
import type { SceneRecipe } from '../sceneRecipe'
import { assertSeparateTrackIds, parseRecipeAssets, type SceneRecipeAsset } from './inputs'

function fileInWorkspace(source: string, workspace: string) {
  const [path, query, extra] = source.split('?')
  const params = Array.from(new URLSearchParams(query))
  if (extra !== undefined || params.length > 1 || params.some(([key, value]) => key !== 'workspace' || value !== workspace)) {
    throw new Error('A 3D input must belong to the requested workspace.')
  }
  const local = /^\/api\/v1\/(file|uploads)\/(.+)$/.exec(path)
  let file = local?.[2] ?? path
  try {
    if (local) file = decodeURIComponent(file)
  } catch {
    throw new Error('Invalid 3D input filename.')
  }
  return { file, upload: local?.[1] === 'uploads' }
}

/** Only workspace files and uploads can be passed to a local 3D job. */
export function local3DInput(source: string, workspace: string, kind: 'image' | 'glb') {
  const { file, upload } = fileInWorkspace(source, workspace)
  const parts = file.split('/')
  const valid = kind === 'glb' ? /\.glb$/i : /\.(png|jpe?g|webp|bmp|tiff?|avif)$/i
  if (!valid.test(file) || /[?#:\\%]/.test(file) || file.includes('\0') || parts.some(part => !part || part === '.' || part === '..')) {
    throw new Error(`Invalid ${kind} file for a local 3D job.`)
  }
  if (upload) {
    if (parts.length !== 1) throw new Error('Invalid upload filename.')
    return '/api/v1/uploads/' + encodeURIComponent(file)
  }
  // The rig endpoint takes the workspace-relative GLB name. A canonical image
  // URL ensures a same-named upload never shadows the selected workspace file.
  return kind === 'glb' ? file : '/api/v1/file/' + encodeURIComponent(file)
}

export function meshViews(asset: SceneRecipeAsset, resolved: ReadonlyMap<string, string>, workspace: string) {
  if (!asset.imageAssets) return undefined
  return Object.fromEntries(Object.entries(asset.imageAssets).map(([view, id]) => {
    const source = resolved.get(id)
    if (!source) throw new Error(`Asset ${asset.id} is missing the ${view} image.`)
    return [view, local3DInput(source, workspace, 'image')]
  }))
}

function visibleAssets(recipe: SceneRecipe): Set<string> {
  const visible = new Set<string>()
  for (const layer of recipe.scene.layers) if (layer.asset) visible.add(layer.asset)
  for (const shot of recipe.shots ?? []) {
    for (const layer of shot.layers ?? []) if (layer.asset) visible.add(layer.asset)
    for (const id of Object.values(shot.slots ?? {})) if (id) visible.add(id)
  }
  return visible
}

function validateAudio(assets: SceneRecipeAsset[], audio: SceneRecipe['audio']) {
  assertSeparateTrackIds(assets, audio)
  for (const track of audio ?? []) {
    if (!track.source?.trim() && !track.prompt?.trim()) throw new Error(`Audio track “${track.id}” needs a prompt or an existing source.`)
  }
}

function checkRigInput(asset: SceneRecipeAsset, workspace: string) {
  if (asset.kind === 'model3d' && asset.source && asset.rig_profile) local3DInput(asset.source, workspace, 'glb')
}

/** One dependency level. Only meshes depend on other assets, and only on images. */
export function planRecipeAssets(recipe: SceneRecipe, workspace: string, providedOnly: boolean) {
  const assets = parseRecipeAssets(recipe.assets)
  validateAudio(assets, recipe.audio)
  const byId = new Map(assets.map(asset => [asset.id, asset]))
  const visible = visibleAssets(recipe)
  const ordered = new Set<SceneRecipeAsset>()
  const meshOnly = new Set<string>()
  for (const asset of assets) {
    if (asset.kind === 'model3d' && !asset.source) {
      for (const key of Object.values(asset.imageAssets ?? {})) {
        const image = byId.get(key)
        if (!image || image.kind !== 'image') throw new Error(`Missing reference image for ${asset.id}.`)
        if (image.source) local3DInput(image.source, workspace, 'image')
        if (!visible.has(key)) meshOnly.add(key)
        ordered.add(image)
      }
    }
    if (!providedOnly) checkRigInput(asset, workspace)
    ordered.add(asset)
  }
  return { ordered, meshOnly }
}
