import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const SRC = fileURLToPath(new URL('../src/', import.meta.url))
const UI = fileURLToPath(new URL('../', import.meta.url))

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

test('a language chunk that fails falls back to the other, and neither failing does not throw', async () => {
  const { loadFirstAvailable } = await import('../src/i18n/startTexts.ts')
  const asked: string[] = []
  const load = (broken: string[]) => async (language: string) => {
    asked.push(language)
    if (broken.includes(language)) throw new Error('chunk missing')
  }
  const originalError = console.error
  console.error = () => undefined
  try {
    assert.equal(await loadFirstAvailable('es', ['en', 'es'], load(['es'])), 'en')
    assert.deepEqual(asked, ['es', 'en'])
    assert.equal(await loadFirstAvailable('es', ['en', 'es'], load(['en', 'es'])), null)
  } finally {
    console.error = originalError
  }
})

test('switching before the other language has arrived shows no raw key', () => {
  // A fresh process: here the test setup has already registered both languages.
  const script = `
    const { default: i18n, loadedUiResources, setUiLanguage } = await import('./src/i18n/index.ts')
    const before = loadedUiResources().length
    const switching = setUiLanguage('es')
    const during = i18n.t('help:button')
    await switching
    console.log(JSON.stringify([before, during, i18n.t('help:button')]))
  `
  const run = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], { cwd: UI, encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
  assert.deepEqual(JSON.parse(run.stdout.trim().split('\n').pop()!), [1, 'Help', 'Ayuda'])
})
