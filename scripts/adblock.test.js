import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

// Ad blockers hide many class names that start with "ad-". The admin page once went blank for that reason.
test('no class name starts with "ad-", which ad blockers hide', () => {
  const files = readdirSync('src', { recursive: true }).filter(f => /\.(css|jsx?|tsx?)$/.test(f))
  const bad = files.filter(f => /(?<![\w-])\.?ad-[a-z$]/.test(readFileSync(`src/${f}`, 'utf8')))
  expect(bad).toEqual([])
})
