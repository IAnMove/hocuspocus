import i18n from 'i18next'
import { initReactI18next, useTranslation } from 'react-i18next'
import { detectUiLanguage, persistUiLanguage } from './language'
import { loadFirstAvailable } from './startTexts'
import { DEFAULT_LANGUAGE, NAMESPACES, UI_LANGUAGES, type UiLanguage } from './namespaces'

export { LANGUAGE_STORAGE_KEY, detectUiLanguage, isUiLanguage, persistUiLanguage } from './language'
export { DEFAULT_LANGUAGE, NAMESPACES, UI_LANGUAGES, type UiLanguage } from './namespaces'

type Bundle = Record<string, Record<string, unknown>>

// Each language is its own chunk: only the one on screen is in the first load.
const LOADERS: Record<UiLanguage, () => Promise<{ default: Bundle }>> = {
  en: () => import('./localeEn'),
  es: () => import('./localeEs'),
}

const loaded: Partial<Record<UiLanguage, Bundle>> = {}
let started = false

function addToInstance(language: UiLanguage, bundle: Bundle): void {
  if (!started) return
  for (const [namespace, texts] of Object.entries(bundle)) i18n.addResourceBundle(language, namespace, texts)
}

/** Make texts available synchronously. Tests use it to have both languages at once. */
export function registerUiResources(resources: Partial<Record<UiLanguage, Bundle>>): void {
  for (const language of UI_LANGUAGES) {
    const bundle = resources[language]
    if (!bundle || loaded[language]) continue
    loaded[language] = bundle
    addToInstance(language, bundle)
  }
}

export async function loadUiLanguage(language: UiLanguage): Promise<void> {
  if (!loaded[language]) registerUiResources({ [language]: (await LOADERS[language]()).default })
}

/** The languages whose texts are in memory. */
export function loadedUiResources(): Bundle[] {
  return Object.values(loaded)
}

/** The language that can actually be shown: the chosen one, or the one whose texts arrived. */
function shownLanguage(chosen: UiLanguage): UiLanguage {
  return loaded[chosen] ? chosen : UI_LANGUAGES.find(language => loaded[language]) ?? chosen
}

function initOptions() {
  return {
    resources: { ...loaded },
    // English, unless its chunk is the one that did not arrive.
    fallbackLng: loaded[DEFAULT_LANGUAGE] ? DEFAULT_LANGUAGE : shownLanguage(DEFAULT_LANGUAGE),
    defaultNS: 'common' as const,
    ns: [...NAMESPACES],
    interpolation: { escapeValue: false },
    returnNull: false,
    returnEmptyString: false,
    react: { useSuspense: false },
  }
}

export function createUiI18n(language: UiLanguage = detectUiLanguage()) {
  const instance = i18n.createInstance()
  void instance.use(initReactI18next).init({
    ...initOptions(),
    lng: language,
  })
  persistUiLanguage(language)
  return instance
}

export function ensureUiI18n() {
  if (!started) {
    const language = detectUiLanguage()
    const shown = shownLanguage(language)
    void i18n.use(initReactI18next).init({
      ...initOptions(),
      lng: shown,
    })
    // A fallback is for this visit only: the saved choice stays.
    persistUiLanguage(language)
    if (typeof document !== 'undefined') document.documentElement.lang = shown
    started = true
  }
  return i18n
}

export const useUiTranslation: typeof useTranslation = ((...args) => {
  ensureUiI18n()
  return useTranslation(...args)
}) as typeof useTranslation

let latestSwitch = 0

export async function setUiLanguage(language: UiLanguage): Promise<void> {
  const instance = ensureUiI18n()
  const request = ++latestSwitch
  // Loaded texts switch at once; otherwise wait for them, and let a newer choice win.
  if (!loaded[language]) await loadUiLanguage(language)
  if (request !== latestSwitch) return
  await instance.changeLanguage(language)
  persistUiLanguage(language)
}

// Modules call t() as soon as they are imported, so the active texts come first. A
// failed chunk must not stop the module: the other language serves, or main.tsx
// leaves the page to the boot watchdog of index.html.
await loadFirstAvailable(detectUiLanguage(), UI_LANGUAGES, loadUiLanguage)
const i18nSingleton = ensureUiI18n()

// Content written in the other language (project scaffolds, saved greetings) reads
// it with `lng`, so it follows once the first screen is up.
if (typeof window !== 'undefined') {
  const others = UI_LANGUAGES.filter(language => !loaded[language])
  window.setTimeout(() => others.forEach(language => { void loadUiLanguage(language).catch(() => undefined) }), 1500)
}

export default i18nSingleton
