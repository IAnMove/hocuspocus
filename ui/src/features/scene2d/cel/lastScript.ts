type Spec = Record<string, unknown>
let suggestion: { workspace: string; input: Spec } | undefined
export function rememberScript(workspace: string, input: Spec) {
  suggestion = { workspace, input: structuredClone(input) }
}
export function actorScript(workspace: string) {
  return suggestion?.workspace === workspace ? suggestion.input : undefined
}
