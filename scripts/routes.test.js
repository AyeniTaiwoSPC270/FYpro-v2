import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'

// Vercel only opens the app for the addresses listed in vercel.json. Anything else is a real 404, so a
// new page that is missing from the list would work locally and be "not found" on the live site.
const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'))
const matches = (source, path) => new RegExp(`^${source}$`).test(path)
const [{ source: appRoutes }] = vercel.rewrites
const prerender = readFileSync('scripts/prerender.mjs', 'utf8')

const paths = [...readFileSync('src/App.jsx', 'utf8').matchAll(/<Route path="(\/[^"]*)"/g)].map(m => m[1])
const isPrerendered = path => path.startsWith('/guides') || prerender.includes(`'${path}'`)

describe('addresses on the live site', () => {
  it('finds the routes', () => expect(paths.length).toBeGreaterThan(20))
  it.each(paths.filter(path => !isPrerendered(path)))('opens the app for %s', path => {
    const example = path.replace(/:\w+/g, 'FYP-2026-ABC123')
    expect(matches(appRoutes, example)).toBe(true)
    expect(matches(appRoutes, `${example}/`)).toBe(true)
  })
  it.each(['/', '/nope', '/guides/nope', '/loginx', '/api/ai', '/assets/old.js', '/sitemap.xml', '/pricing', '/privacy'])('does not open the app for %s', path => {
    expect(matches(appRoutes, path)).toBe(false)
  })
  it('keeps the app out of search results', () => {
    const rule = vercel.headers.find(h => h.source === appRoutes)
    expect(rule.headers).toEqual([{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }])
  })
})
