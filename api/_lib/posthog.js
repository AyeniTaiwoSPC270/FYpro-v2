// Visits and what people use, for the admin page, the Telegram bot and the daily report.
// The numbers come from the PostHog endpoint "site_numbers" (its query: docs/posthog/site_numbers.sql).
// Only people who allowed cookies are in them.
import { redis } from './rate-limit.js' // not cache.js, which counts every read as a saved AI call

// Pinned, so a change to the query in PostHog can't alter these numbers by surprise.
const VERSION = 1
const URL = `https://us.posthog.com/api/projects/417184/endpoints/site_numbers/run?version=${VERSION}`
const KEEP_SECONDS = 600
const RELAUNCH = '2026-12-23' // the query has nothing older, that was the old app
const DAY_MS = 86400000
const WAIT_MS = 20000

export const RANGES = [1, 7, 30, 90]

const TOOLS = {
  topic_validator: 'Topic Validator', chapter_architect: 'Chapter Architect', literature_map: 'Literature Map',
  methodology_advisor: 'Methodology Advisor', project_reviewer: 'Project Reviewer',
  defense_simulator: 'Defence Simulator', defence_simulator: 'Defence Simulator',
  chapter_draft: 'Section drafts', chapter_check: 'Chapter checks', comment_fix: 'Fixes for comments',
  supervisor_corrections: 'Supervisor corrections', project_slides: 'Defence slides',
  citation_added: 'Citations', figure_added: 'Charts and tables', word_downloaded: 'Word downloads', word_imported: 'Word imports',
  slides_downloaded: 'PowerPoint downloads', report_downloaded: 'Progress reports', certificate_downloaded: 'Certificate downloads',
}

const PAGES = {
  '/': 'Home', '/pricing': 'Pricing', '/guides': 'Guides', '/about': 'About', '/contact': 'Contact',
  '/signup': 'Sign up', '/login': 'Log in', '/start': 'Set up', '/dashboard': 'My projects', '/app': 'The five steps',
  '/write': 'Editor', '/slides': 'Slides', '/settings': 'Settings', '/profile': 'Profile', '/verify': 'Check a certificate',
  '/payment-success': 'Payment received',
}

const DEVICES = { Mobile: 'Phone', Desktop: 'Computer' }

// Google's sign-in page and our own site are not where someone found us.
const NOT_A_SOURCE = /^(\$direct|accounts\.google\.com|(www\.)?fypro\.com\.ng|checkout\.paystack\.com|standard\.paystack\.co)$/
const SOURCES = [
  [/^(www\.)?google\./, 'Google'], [/^bing$|(^|\.)bing\.com$/, 'Bing'], [/instagram/, 'Instagram'], [/facebook|^fb$/, 'Facebook'],
  [/^(t\.co|x|twitter)$|(^|\.)(x|twitter)\.com$/, 'X'], [/whatsapp|^wa\.me$/, 'WhatsApp'], [/linkedin|^lnkd\.in$/, 'LinkedIn'],
  [/tiktok/, 'TikTok'], [/chatgpt|openai/, 'ChatGPT'], [/claude\.ai/, 'Claude'], [/perplexity/, 'Perplexity'], [/youtube|^youtu\.be$/, 'YouTube'],
]

export function sourceName(raw) {
  const text = String(raw || '$direct').toLowerCase()
  if (NOT_A_SOURCE.test(text)) return 'Typed it in or came back'
  return SOURCES.find(([pattern]) => pattern.test(text))?.[1] ?? text
}

// Two raw names can be the same thing (google.com and google.com.ng). A person can be in both,
// so their visitors can't be added up. Visits and views can.
function merge(rows, naming) {
  const out = new Map()
  for (const row of rows) {
    const name = naming(row.name)
    const before = out.get(name)
    out.set(name, before
      ? { name, views: before.views + row.views, visits: before.visits + row.visits, visitors: Math.max(before.visitors, row.visitors) }
      : { ...row, name })
  }
  return [...out.values()]
}

const by = field => (a, b) => b[field] - a[field] || b.views - a.views || a.name.localeCompare(b.name)

// A day with no visits has no row, but a chart must show it as nothing.
function everyDay(rows, days, now) {
  const start = Math.max(Date.parse(RELAUNCH), Math.floor(now / DAY_MS) * DAY_MS - (days - 1) * DAY_MS)
  const out = []
  for (let t = start; t <= now; t += DAY_MS) {
    const date = new Date(t).toISOString().slice(0, 10)
    const { views = 0, visitors = 0, visits = 0 } = rows.find(r => r.name === date) ?? {}
    out.push({ date, views, visitors, visits })
  }
  return out
}

export function shape(results, days, now = Date.now()) {
  const rows = results.map(([kind, name, views, visitors, visits]) => ({ kind, name: name ?? '', views, visitors, visits }))
  const of = kind => rows.filter(r => r.kind === kind).map(({ name, views, visitors, visits }) => ({ name, views, visitors, visits }))
  const step = name => of('step').find(r => r.name === name)?.visitors ?? 0
  const total = of('total')[0] ?? { views: 0, visitors: 0, visits: 0 }
  return {
    days,
    total: { views: total.views, visitors: total.visitors, visits: total.visits },
    by_day: everyDay(of('day'), days, now),
    pages: merge(of('page'), path => PAGES[path] ?? path).sort(by('views')),
    sources: merge(of('source'), sourceName).sort(by('visits')),
    devices: of('device').map(d => ({ ...d, name: DEVICES[d.name] ?? d.name })).sort(by('visitors')),
    tools: merge(of('tool'), key => TOOLS[key] ?? key).sort(by('visitors')),
    failed: merge(of('failed'), key => TOOLS[key] ?? key).sort(by('views')),
    // People who did each of these in the period, not always the same people.
    path: [
      ['Visited', total.visitors], ['Signed up', step('signed_up')], ['Saw a plan offer', step('paywall_shown')],
      ['Opened Paystack', step('payment_initiated')], ['Paid', step('payment_completed')],
    ].map(([name, visitors]) => ({ name, visitors })),
    left: { closed: step('payment_closed'), declined: step('payment_failed'), defence: step('defense_left_early') },
  }
}

// Never throws. { ready: false } when the key is not set, { error } when PostHog did not answer.
export async function siteNumbers(wanted = 7) {
  const days = RANGES.includes(Number(wanted)) ? Number(wanted) : 7
  const key = process.env.POSTHOG_PERSONAL_API_KEY
  if (!key) return { ready: false }

  const cacheKey = `site-numbers:v${VERSION}:${days}`
  const kept = await redis.get(cacheKey).catch(() => null)
  if (kept) return kept

  try {
    const res = await fetch(URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      // PostHog can keep an answer for hours. We keep our own for ten minutes.
      body: JSON.stringify({ variables: { days }, refresh: 'force' }),
      signal: AbortSignal.timeout(WAIT_MS),
    })
    if (res.status === 401 || res.status === 403) return { ready: true, error: 'PostHog refused the key. It needs the "Endpoint: Read" permission for this project.' }
    if (!res.ok) throw new Error(`status ${res.status}`)
    const { results } = await res.json()
    if (!Array.isArray(results)) throw new Error('no results')
    const numbers = { ready: true, as_of: new Date().toISOString(), ...shape(results, days) }
    await redis.set(cacheKey, numbers, { ex: KEEP_SECONDS }).catch(() => {})
    return numbers
  } catch (err) {
    console.error('[posthog] site_numbers failed:', err.message)
    return { ready: true, error: 'PostHog did not answer. Try again in a minute.' }
  }
}
