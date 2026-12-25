// Tells Bing, and the other search engines that use IndexNow, which pages are new or changed.
// ChatGPT search and Copilot use Bing's results. Google does not take part: it reads the sitemap.
// Run `npm run indexnow` after a release that changes public pages. Add a date to send only the pages
// changed since then: `npm run indexnow -- 2026-12-25`. It sends public addresses and nothing else.
import { readdirSync, readFileSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

const HOST = 'www.fypro.com.ng'

// The key is the name of a file in public/. It is not a secret: IndexNow opens that file on the site to
// check that the message came from us.
const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public')
const KEY = readdirSync(PUBLIC).find(name => /^[0-9a-f]{32}\.txt$/.test(name)).replace('.txt', '')

const since = process.argv[2] ?? ''
const sitemap = readFileSync(join(PUBLIC, 'sitemap.xml'), 'utf8')
const urlList = [...sitemap.matchAll(/<loc>(.*?)<\/loc>\s*<lastmod>(.*?)<\/lastmod>/g)].filter(([, , changed]) => changed >= since).map(([, url]) => url)

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList }),
})
console.log(res.status, `${urlList.length} pages sent`, await res.text())
if (!res.ok) process.exit(1)
