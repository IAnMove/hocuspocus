import { readdir, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

// A dist folder other than ui/dist can be passed, to measure a build made elsewhere.
const dist = resolve(process.argv[2] || resolve(dirname(fileURLToPath(import.meta.url)), '../dist'))
const assetsDir = resolve(dist, 'assets')
const ENTRY_JS_GZIP_BUDGET = 320 * 1024
// Everything the browser needs before the first screen: the entry, the chunks and
// styles index.html preloads, and the texts of one language (the larger one).
const INITIAL_LOAD_GZIP_BUDGET = 1010 * 1024

const assets = (await readdir(assetsDir))
  .filter(name => name.endsWith('.js') || name.endsWith('.css'))
  .sort()

const entrypoints = assets.filter(name => /^index-[^/]+\.js$/.test(name))
if (entrypoints.length !== 1) {
  throw new Error(`Expected exactly one Vite entry JS asset, found: ${entrypoints.join(', ') || 'none'}`)
}
const directorChunks = assets.filter(name => /^DirectorDashboard-[^/]+\.js$/.test(name))
if (directorChunks.length !== 1) {
  throw new Error(`DirectorDashboard must remain one lazy chunk, found: ${directorChunks.join(', ') || 'none'}`)
}

const measurements = await Promise.all(assets.map(async name => {
  const bytes = await readFile(resolve(assetsDir, name))
  return { name, bytes: bytes.byteLength, gzip: gzipSync(bytes).byteLength }
}))

for (const measurement of measurements) {
  console.log(`${measurement.name}\t${measurement.bytes} B\tgzip ${measurement.gzip} B`)
}

const entrypoint = measurements.find(measurement => measurement.name === entrypoints[0])
if (!entrypoint) throw new Error(`Missing measurement for ${entrypoints[0]}`)
console.log(`Entry JS gzip: ${entrypoint.gzip} B / ${ENTRY_JS_GZIP_BUDGET} B budget`)

if (entrypoint.gzip > ENTRY_JS_GZIP_BUDGET) {
  throw new Error(`Entry JS gzip budget exceeded by ${entrypoint.gzip - ENTRY_JS_GZIP_BUDGET} B`)
}

const html = await readFile(resolve(dist, 'index.html'), 'utf8')
const initialNames = new Set(
  [...html.matchAll(/(?:src|href)="\/assets\/([^"]+\.(?:js|css))"/g)].map(match => match[1]),
)
if (!initialNames.has(entrypoint.name)) throw new Error('index.html does not load the entry asset')
const locales = measurements.filter(measurement => /^locale(En|Es)-[^/]+\.js$/.test(measurement.name))
if (locales.length !== 2) throw new Error('Each language must stay in its own lazy chunk (localeEn, localeEs)')
if (locales.some(measurement => initialNames.has(measurement.name))) {
  throw new Error('A language chunk is preloaded by index.html; only the active one should load')
}
const largestLocale = locales.reduce((a, b) => (a.gzip > b.gzip ? a : b))
const initial = [...measurements.filter(measurement => initialNames.has(measurement.name)), largestLocale]
const initialGzip = initial.reduce((total, measurement) => total + measurement.gzip, 0)
console.log(`Initial load: ${initial.map(measurement => measurement.name).join(', ')}`)
console.log(`Initial load gzip: ${initialGzip} B / ${INITIAL_LOAD_GZIP_BUDGET} B budget`)

if (initialGzip > INITIAL_LOAD_GZIP_BUDGET) {
  throw new Error(`Initial load gzip budget exceeded by ${initialGzip - INITIAL_LOAD_GZIP_BUDGET} B`)
}
