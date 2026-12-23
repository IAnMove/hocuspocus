import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import i18n from '../src/i18n/index.ts'
import { WHATS_NEW, WHATS_NEW_CHANGELOG_MARK, latestWhatsNewPr } from '../src/whatsNew.ts'

/** CHANGELOG paragraphs allowed above the mark before the welcome list counts as stale. */
const MAX_UNLISTED = 30

test('the welcome list does not fall far behind the CHANGELOG', () => {
  const changelog = readFileSync(new URL('../../CHANGELOG.md', import.meta.url), 'utf8')
  const titles = [...changelog.matchAll(/^\*\*(.+?)\*\*/gm)].map(match => match[1])
  const behind = titles.indexOf(WHATS_NEW_CHANGELOG_MARK)
  assert.notEqual(behind, -1, `no CHANGELOG paragraph is titled "${WHATS_NEW_CHANGELOG_MARK}"`)
  assert.ok(
    behind <= MAX_UNLISTED,
    `${behind} CHANGELOG paragraphs are newer than the welcome list: add the notable ones to ui/src/whatsNew.ts and move WHATS_NEW_CHANGELOG_MARK`,
  )
})

test('the welcome lines are newest first and translated in both languages', () => {
  const numbers = WHATS_NEW.map(item => item.pr)
  assert.equal(latestWhatsNewPr(), Math.max(...numbers))
  assert.deepEqual(numbers, [...numbers].sort((a, b) => b - a))
  for (const item of WHATS_NEW) {
    const en = String(i18n.t(item.key, { ns: 'common', lng: 'en' }))
    const es = String(i18n.t(item.key, { ns: 'common', lng: 'es' }))
    assert.notEqual(en, item.key)
    assert.notEqual(es, item.key)
    assert.notEqual(en, es)
  }
})
