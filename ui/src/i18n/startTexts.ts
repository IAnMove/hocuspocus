/**
 * Load the preferred language, or else the first other one that arrives.
 * Never rejects: `null` means no texts at all.
 */
export async function loadFirstAvailable<L extends string>(
  preferred: L,
  languages: readonly L[],
  load: (language: L) => Promise<void>,
): Promise<L | null> {
  for (const language of [preferred, ...languages.filter(item => item !== preferred)]) {
    try {
      await load(language)
      return language
    } catch (error) {
      console.error(`Interface texts "${language}" did not load`, error)
    }
  }
  return null
}
