import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const SRC = fileURLToPath(new URL('../src/', import.meta.url))

function sources(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    const path = join(folder, entry.name)
    return entry.isDirectory() ? sources(path) : /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [path] : []
  })
}

test('no app module imports both languages statically', () => {
  const offenders = sources(SRC)
    .filter(path => !path.endsWith(join('i18n', 'resources.ts')))
    .filter(path => {
      // Inside i18n the texts are './x'; other folders have unrelated files of the same name.
      const prefix = path.includes(join('src', 'i18n')) ? "(?:\\./|[^']*i18n/)" : "[^']*i18n/"
      const texts = new RegExp(`^(?:import|export)\\s+(?!type\\b)[^\\n]*from\\s+'${prefix}(?:resources|localeE[ns])'`, 'm')
      return texts.test(readFileSync(path, 'utf8'))
    })
  assert.deepEqual(offenders, [])
})

test('switching loads the texts first, so no raw key is shown', async () => {
  const { ensureUiI18n, loadUiLanguage, loadedUiResources, setUiLanguage } = await import('../src/i18n/index.ts')
  const i18n = ensureUiI18n()
  await loadUiLanguage('es')
  await setUiLanguage('es')
  try {
    assert.equal(i18n.t('help:button'), 'Ayuda')
    assert.equal(i18n.t('help:button', { lng: 'en' }), 'Help')
    assert.equal(loadedUiResources().length, 2)
  } finally {
    await setUiLanguage('en')
  }
})
