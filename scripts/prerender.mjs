import { preview } from 'vite'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { basename, dirname, join } from 'path'
import { fileURLToPath } from 'url'
import { GUIDES } from '../src/features/guides/guides.js'
import { pageSchema } from './page-schema.mjs'

// Vercel's build container is a minimal Linux image that's missing the
// shared libraries (libnspr4, libnss3, ...) regular desktop Chrome needs —
// @sparticuz/chromium ships a Chromium build made for exactly these
// serverless/minimal-Linux environments. Locally (any other OS/environment)
// plain `puppeteer`'s bundled Chrome works fine and is simpler, so only pull
// in the serverless build on Vercel.
async function launchBrowser() {
  if (process.env.VERCEL) {
    const { default: chromium } = await import('@sparticuz/chromium')
    const { default: puppeteerCore } = await import('puppeteer-core')
    return puppeteerCore.launch({
      args: chromium.args,
      executablePath: await chromium.executablePath(),
      headless: true,
    })
  }
  const { default: puppeteer } = await import('puppeteer')
  return puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  })
}

const __dirname = dirname(fileURLToPath(import.meta.url))
const distDir = join(__dirname, '..', 'dist')

// title/description left null for '/' — the built shell's meta tags are
// already accurate for the homepage, so no override is needed there.
const ROUTES = [
  {
    path: '/',
    outFile: join(distDir, 'index.html'),
    title: null,
    description: null,
    ogUrl: null,
  },
  {
    path: '/pricing',
    outFile: join(distDir, 'pricing', 'index.html'),
    title: 'FYPro prices: free, ₦2,000 or ₦3,500, paid once',
    description: 'Start free. The Student Plan is ₦2,000 and the Defence Plan is ₦3,500. You pay once, with no subscription.',
    ogUrl: 'https://www.fypro.com.ng/pricing',
  },
  {
    path: '/about',
    outFile: join(distDir, 'about', 'index.html'),
    title: 'About FYPro: what it is and who builds it',
    description: 'FYPro is a web app that helps Nigerian final year students with their project, from topic to defence. A student at the University of Lagos builds it.',
    ogUrl: 'https://www.fypro.com.ng/about',
  },
  {
    path: '/contact',
    outFile: join(distDir, 'contact', 'index.html'),
    title: 'Contact FYPro',
    description: 'Stuck, charged wrongly, or found a bug? Send us a message.',
    ogUrl: 'https://www.fypro.com.ng/contact',
  },
  ...[
    ['/privacy', 'Privacy Policy | FYPro', 'What FYPro collects, why, who processes it, and your rights under the Nigeria Data Protection Act 2023.'],
    ['/terms', 'Terms of Service | FYPro', 'The rules for using FYPro, what it does and does not do for your project, and when you can get a refund.'],
    ['/cookie-policy', 'Cookie Policy | FYPro', 'The cookies FYPro uses, what each one is for and how long it lasts.'],
  ].map(([path, title, description]) => ({
    path, title, description,
    outFile: join(distDir, path.slice(1), 'index.html'),
    ogUrl: `https://www.fypro.com.ng${path}`,
    image: 'og/home.png',
  })),
  // The guides set their own title and description, so those are read from the page.
  ...['/guides', ...GUIDES.map(g => `/guides/${g.slug}`)].map(path => ({
    path,
    outFile: join(distDir, ...path.split('/'), 'index.html'),
    fromPage: true,
    ogUrl: `https://www.fypro.com.ng${path}`,
  })),
]

// Each page has its own share picture, drawn by scripts/make-share-images.mjs.
// The legal pages use the home page's.
function shareImage({ path, image }) {
  const file = image ?? `og/${basename(path)}.png`
  if (!existsSync(join(distDir, file))) throw new Error(`No share picture for ${path}. Add it to scripts/make-share-images.mjs and run npm run share-images.`)
  return `https://www.fypro.com.ng/${file}`
}

async function overrideMeta(page, route) {
  if (!route.title && !route.fromPage) return
  const { title, description } = route.fromPage
    ? await page.evaluate(() => ({ title: document.title, description: document.querySelector('meta[name="description"]').content }))
    : route
  await page.evaluate((meta) => {
    document.title = meta.title
    const setMeta = (selector, value) => {
      const el = document.querySelector(selector)
      if (el) el.setAttribute('content', value)
    }
    setMeta('meta[name="description"]', meta.description)
    setMeta('meta[property="og:title"]', meta.title)
    setMeta('meta[property="og:description"]', meta.description)
    setMeta('meta[property="og:url"]', meta.ogUrl)
    setMeta('meta[name="twitter:title"]', meta.title)
    setMeta('meta[name="twitter:description"]', meta.description)
    setMeta('meta[property="og:image"]', meta.image)
    setMeta('meta[property="og:image:alt"]', meta.title)
    setMeta('meta[name="twitter:image"]', meta.image)
  }, { title, description, ogUrl: route.ogUrl, image: shareImage(route) })
}

// Structured data for this page, beside the site-wide block that index.html already has.
async function addSchema(page, route) {
  const seen = await page.evaluate(() => ({
    name: document.querySelector('h1').textContent,
    faq: [...document.querySelectorAll('.fy-faq details')].map(d => ({ q: d.querySelector('summary').textContent, a: d.querySelector('p').textContent })),
  }))
  const schema = pageSchema({ path: route.path, ...seen })
  if (!schema) return
  await page.evaluate((json) => {
    const tag = document.createElement('script')
    tag.type = 'application/ld+json'
    tag.textContent = json
    document.head.append(tag)
  }, JSON.stringify(schema).replaceAll('<', '\\u003c'))
}

// Vercel answers any address it does not know with 404.html and a real "not found" status, so search
// engines never list a page that isn't there. The app still opens and draws the Page not found screen.
function writeNotFound() {
  const html = readFileSync(join(distDir, 'shell.html'), 'utf8')
    .replace(/<title>.*?<\/title>/, '<title>Page not found | FYPro</title><meta name="robots" content="noindex">')
  writeFileSync(join(distDir, '404.html'), html)
}

async function closeHttpServer(server) {
  await new Promise((resolve, reject) => {
    server.httpServer.close((err) => (err ? reject(err) : resolve()))
  })
}

async function main() {
  // Preserve the original CSR shell — every route this script doesn't
  // prerender (login, dashboard, app/*, ...) falls back to this
  // file via the vercel.json rewrite.
  copyFileSync(join(distDir, 'index.html'), join(distDir, 'shell.html'))
  writeNotFound()

  const server = await preview({ preview: { port: 4173, strictPort: false } })
  const base = server.resolvedUrls.local[0].replace(/\/$/, '')

  const browser = await launchBrowser()

  // Capture every route into memory FIRST. Writing dist/index.html mid-loop
  // would corrupt the shell that vite preview is still serving to the
  // remaining routes.
  const captures = []
  for (const route of ROUTES) {
    console.log(`Prerendering ${route.path}...`)
    const page = await browser.newPage()

    // Third-party calls (fonts, analytics, Supabase) don't affect the markup
    // we're capturing and make network-idle-based waits flaky/slow — block
    // everything but the app itself.
    await page.setRequestInterception(true)
    page.on('request', (req) => (req.url().startsWith(base) ? req.continue() : req.abort()))

    await page.goto(`${base}${route.path}`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    // Wait for a concrete render signal instead of network idle — every one
    // of these routes has an <h1> as part of its actual rendered content.
    // If this times out, fail loudly (non-zero exit fails the build) rather
    // than silently writing near-empty HTML to dist/.
    await page.waitForSelector('h1', { timeout: 15000 })
    await overrideMeta(page, route)
    await addSchema(page, route)
    // ToastProvider (mounted globally, wrapping every route) portals its
    // container straight into document.body via createPortal, outside the
    // #root subtree hydrateRoot() reconciles against. Baking that empty div
    // into the static HTML left a stray body-level sibling that made every
    // client hydration throw (React error #418) and fall back to a full
    // client re-render — exactly the blank-flash-then-repaint this
    // prerendering effort was meant to avoid. It's always empty at capture
    // time (no toast is showing during an automated prerender), so drop it
    // before serializing.
    await page.evaluate(() => {
      document.querySelector('body > .fy-toasts')?.remove()
    })
    // CookieBanner decides whether to show based on localStorage
    // ('cookie_consent'), which is empty in this fresh headless profile —
    // so it always renders visible=true here regardless of what a real
    // visitor has already decided. Baking that in causes the exact same
    // hydration-mismatch flash as the toast container above: the banner
    // shows from the static HTML, then vanishes (or never should have
    // appeared) once CookieBanner's real client-side effect runs against
    // the visitor's actual localStorage. Strip it so hydration always
    // starts from "hidden" and the client effect is what decides.
    await page.evaluate(() => {
      document.querySelector('.fy-cookies')?.remove()
    })
    // React keeps `{name} text` as two text nodes. Saved as HTML they become one, which does not match
    // either, so put a comment between them as React's own server rendering does.
    await page.evaluate(() => {
      const walker = document.createTreeWalker(document.getElementById('root'), NodeFilter.SHOW_TEXT)
      const joined = []
      while (walker.nextNode()) if (walker.currentNode.nextSibling?.nodeType === Node.TEXT_NODE) joined.push(walker.currentNode)
      for (const node of joined) node.after(document.createComment(' '))
    })
    // Vite adds "load this early" links with the full address of the preview server. Make them start from
    // the site instead, or the browser blocks them.
    const html = (await page.content()).replaceAll(`${base}/`, '/')
    if (html.includes('localhost')) throw new Error(`${route.path} still points to the preview server`)
    captures.push({ outFile: route.outFile, html })
    await page.close()
  }

  await browser.close()
  await closeHttpServer(server)

  for (const { outFile, html } of captures) {
    mkdirSync(dirname(outFile), { recursive: true })
    writeFileSync(outFile, html)
    console.log(`  → wrote ${outFile}`)
  }

  console.log('Prerendering done.')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
