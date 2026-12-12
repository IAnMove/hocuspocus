/** Remember completed rigs for one editor and reuse their original meshes after edits. */
import type { SceneRecipeAsset } from './inputs'

type CompletedRig = { mesh: string; output: string; settings: string }

function settings(asset: SceneRecipeAsset) {
  return JSON.stringify([asset.rig_profile, asset.animations ?? []])
}

/** One editor and one workspace. Never infer that a supplied GLB is already
 * rigged from its filename or from a planner's description of its capabilities. */
export class RecipeRigHistory {
  private readonly completed = new Map<string, CompletedRig>()

  readonly workspace: string

  constructor(workspace: string) {
    this.workspace = workspace
  }

  retain(assets: SceneRecipeAsset[]) {
    const ids = new Set(assets.map(asset => asset.id))
    for (const id of this.completed.keys()) if (!ids.has(id)) this.completed.delete(id)
  }

  lookup(asset: SceneRecipeAsset) {
    const previous = this.completed.get(asset.id)
    if (!previous || previous.output !== asset.source) return undefined
    return { mesh: previous.mesh, ready: previous.settings === settings(asset) }
  }

  remember(asset: SceneRecipeAsset, mesh: string, output: string) {
    this.completed.set(asset.id, { mesh, output, settings: settings(asset) })
  }
}
