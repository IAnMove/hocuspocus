// The portable player uses the production painter without loading the editor or touching its build.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

function terms(locale) {
  const file = new URL('../src/i18n/locales/' + locale + '/scene3d.json', import.meta.url)
  const { option, mouths } = JSON.parse(readFileSync(file, 'utf8')).cel
  return { option, mouths }
}

async function bundle(entry) {
  const built = await build({
    configFile: false, publicDir: false, logLevel: 'silent', envFile: false,
    define: {
      WITH_SCREEN_FX: JSON.stringify(process.argv.includes('--effects')),
      WITH_DIRECTOR: JSON.stringify(process.argv.includes('--edit-camera')),
      CEL_TERMS: JSON.stringify({ es: terms('es'), en: terms('en') }),
    },
    build: {
      write: false, minify: 'esbuild', target: 'es2022',
      lib: { entry: fileURLToPath(new URL(entry, import.meta.url)), formats: ['iife'], name: 'CelPlayer' },
      rollupOptions: {
        output: { inlineDynamicImports: true },
        treeshake: { moduleSideEffects: id => !id.endsWith('/sceneFx/paint.ts') },
      },
    },
  })
  const [{ output }] = Array.isArray(built) ? built : [built]
  if (output.length !== 1 || output[0].type !== 'chunk') throw new Error('Expected a self-contained player')
  return output[0].code
}

// Only the optional Web Audio effects need Chromium, and only while packaging.
// No project path or scene string is evaluated as script.
async function soundEffects(destination) {
  const { chromium } = await import('playwright')
  const cues = JSON.parse(readFileSync(0, 'utf8'))
  const code = await bundle('./celPlayerAudio.ts')
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ offline: true })
    await page.addScriptTag({ content: code })
    const wav = await page.evaluate(input => window.CelPlayer.synthesize(input), cues)
    if (!wav) throw new Error('Cannot synthesize the requested effects')
    writeFileSync(destination, Buffer.from(wav.split(',')[1], 'base64'), { flag: 'wx' })
  } finally { await browser.close() }
}

if (process.argv[2] === '--synthesize') await soundEffects(process.argv[3])
else process.stdout.write(await bundle('./celPlayer.ts'))
