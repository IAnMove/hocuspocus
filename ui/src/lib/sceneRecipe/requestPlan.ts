/** Plan from a fixed inventory and keep every repair in the caller's workspace. */
import { generateLlmText } from '../../api/client'
import { withSceneGenerationPolicy, type SceneGenerationPolicy } from '../sceneGenerationPolicy'
import {
  SCENE_RECIPE_JSON_SCHEMA, buildRecipeSystemPrompt, constrainManualRecipeToInventory,
  parseSceneRecipeText, type SceneRecipeInventoryItem,
} from '../sceneRecipe'
import { throwIfAborted } from './jobs'

function generationPolicyInstructions(policy: SceneGenerationPolicy): string {
  if (policy === 'provided_only') {
    return `TRUSTED CALLER GENERATION POLICY: provided_only.
- Use every supplied image, video, 3D model and audio source exactly as provided.
- Never emit a prompt-only asset or audio track, and never request an image, audio, video, model or rig generation job.
- Preserve the user's requested story and shot order; change only unsupported generated resources into a clear missing-source validation failure.`
  }
  if (policy === 'no_video_generation') {
    return `TRUSTED CALLER GENERATION POLICY: no_video_generation.
- Never request or create a generated video asset. An existing supplied video source is allowed and must be copied exactly.
- Images, audio and 3D assets may still be generated when they are missing and the normal mode permits it.
- Preserve the user's requested story and shot order; do not translate or rewrite the user's intent.`
  }
  return `TRUSTED CALLER GENERATION POLICY: auto.
- Missing assets may be generated according to the normal mode rules.
- Do not weaken or override a more restrictive policy that may already be present in the recipe JSON.`
}

type PlanRequest = {
  intent: string
  workspace: string
  inventory: SceneRecipeInventoryItem[]
  mode: 'auto' | 'manual'
  policy: SceneGenerationPolicy
  signal: AbortSignal
  onRepair: (attempt: number, message: string) => void
}

export async function requestScenePlan({ intent, workspace, inventory, mode, policy, signal, onRepair }: PlanRequest) {
  const policyInstructions = generationPolicyInstructions(policy)
  const common = {
    workspace, signal, max_new_tokens: 4000, json_schema: SCENE_RECIPE_JSON_SCHEMA,
    system_prompt: `${buildRecipeSystemPrompt({ mode, inventory })}\n\n${policyInstructions}`,
  }
  let prompt = intent.trim()
  for (let attempt = 0; ; attempt++) {
    throwIfAborted(signal)
    const text = await generateLlmText({
      ...common, prompt,
      ...(attempt === 0 ? { temperature: 0.15, top_p: 0.85, frequency_penalty: 0.1 } : { temperature: 0.05, top_p: 0.8 }),
    })
    throwIfAborted(signal)
    let recipe
    try {
      recipe = parseSceneRecipeText(text)
    } catch (reason) {
      if (attempt >= 2) throw reason
      const validationMessage = reason instanceof Error ? reason.message : String(reason)
      onRepair(attempt + 1, validationMessage)
      prompt = `Repair your previous recipe without changing the user's intent. Preserve every valid requested subject and action, fix the validation error, and return one complete replacement JSON object.\n\n${policyInstructions}\n\nUSER INTENT:\n${intent.trim()}\n\nVALIDATION ERROR:\n${validationMessage}\n\nPREVIOUS RECIPE:\n${text.slice(0, 16_000)}`
      continue
    }
    const plan = mode === 'manual' ? constrainManualRecipeToInventory(recipe, inventory) : recipe
    return withSceneGenerationPolicy(plan, policy)
  }
}
