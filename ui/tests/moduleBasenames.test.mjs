import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import test from 'node:test'

test('extensionless imports resolve to one TypeScript source on case-insensitive drives', () => {
  // On Windows a .ts file shadows a similarly named .tsx component before TypeScript checks the casing.
  const seen = new Map()
  for (const file of readdirSync(new URL('../src/', import.meta.url), { recursive: true })) {
    if (!/\.tsx?$/.test(file) || file.endsWith('.d.ts')) continue
    const name = file.replace(/\.tsx?$/, '').toLowerCase()
    assert.ok(!seen.has(name), `Ambiguous TypeScript modules on Windows: ${file} and ${seen.get(name)}`)
    seen.set(name, file)
  }
})
