// The page stays offline. A directed scene and verified cut boundaries arrive over stdin.
import { json } from 'node:stream/consumers'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { build } from 'vite'

async function inkReader() {
  const entry = fileURLToPath(new URL('../../src/lib/scene2d/cel/faceCoverage.ts', import.meta.url))
  const bundle = await build({
    configFile: false, publicDir: false, logLevel: 'silent', envFile: false,
    build: {
      write: false, target: 'es2022', lib: { entry, formats: ['iife'], name: 'FaceInspector' },
      rollupOptions: { output: { inlineDynamicImports: true } },
    },
  })
  const [{ output }] = Array.isArray(bundle) ? bundle : [bundle]
  return output.find(chunk => chunk.type === 'chunk' && chunk.isEntry).code
}

const request = await json(process.stdin)
const content = await inkReader()
const browser = await chromium.launch({ args: ['--disable-gpu'] })
try {
  const page = await browser.newPage({ offline: true })
  await page.addScriptTag({ content })
  const data = await page.evaluate(({ scene, shots }) => {
    const read = globalThis.FaceInspector.coverageReader(scene)
    return shots.map(shot => {
      const { result, check } = read(shot)
      for (let frame = shot.startFrame; frame < shot.endFrame; frame++) check(frame)
      return result
    })
  }, request)
  process.stdout.write(JSON.stringify(data))
} finally {
  await browser.close()
}
