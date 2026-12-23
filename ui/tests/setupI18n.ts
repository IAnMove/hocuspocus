import { ensureUiI18n, registerUiResources, setUiLanguage } from '../src/i18n/index.ts'
import { resources } from '../src/i18n/resources.ts'

registerUiResources(resources)
ensureUiI18n()
await setUiLanguage('en')
