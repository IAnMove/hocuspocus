// Both languages together, for tests and types. The app does not import this: it
// would put every text of both languages in the first load (see index.ts).
import en from './localeEn'
import es from './localeEs'

export * from './namespaces'
export const resources = { en, es } as const
