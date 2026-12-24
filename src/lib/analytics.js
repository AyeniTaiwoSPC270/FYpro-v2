// PostHog is about 200 KB, so it only downloads once a visitor has said yes to
// cookies, and only after the page has loaded. Calls made before it is ready wait
// in a queue. Without consent every call here does nothing.
//
// Send choices and counts only. Never an email, a name, a topic or anything they wrote.
// The admin page and the Telegram bot read these events. Their query is in docs/posthog.
import { cleanEvent } from './cleanUrls'

const KEY = import.meta.env.VITE_POSTHOG_KEY

let client = null
let loading = false
let queue = []
let userId = null
let plan = 'none' // none until they sign in, then free, student or defence

const TEAM_KEY = 'fypro_team_device'

// Said on every event, so the numbers can leave out the old app and our own visits.
function label(event) {
  if (!event) return event
  let team = false
  try { team = localStorage.getItem(TEAM_KEY) === '1' } catch { /* private window */ }
  return { ...event, properties: { ...event.properties, app_version: '2.1', plan, visitor: team ? 'team' : 'public' } }
}

const hasConsent = () => {
  try { return localStorage.getItem('cookie_consent') === 'accepted' } catch { return false }
}

function load() {
  if (!KEY || client || loading) return
  loading = true
  import('posthog-js').then(({ default: posthog }) => {
    posthog.init(KEY, {
      api_host: 'https://app.posthog.com',
      capture_pageview: 'history_change', // first page, then every move to another page
      before_send: event => cleanEvent(label(event)),
    })
    posthog.opt_in_capturing({ captureEventName: false })
    client = posthog
    if (userId) posthog.identify(userId)
    queue.forEach(run => run(posthog))
    queue = []
  }).catch(() => { loading = false; queue = [] }) // blocked or offline: carry on without it
}

function send(run) {
  if (!KEY || !hasConsent()) return
  if (client) run(client)
  else { queue.push(run); load() }
}

export function startAnalytics() {
  if (hasConsent()) load()
}

export function trackEvent(name, properties = {}) {
  send(ph => ph.capture(name, properties))
}

// Remembered even before they say yes to cookies, in case they do so later in the visit.
export function identifyUser(id) {
  if (!id || id === userId) return
  userId = id
  if (client && hasConsent()) client.identify(id)
}

export function setPlan(features) {
  plan = features.includes('defense_pack') || features.includes('express_defense') ? 'defence' : features.includes('student_pack') ? 'student' : 'free'
}

// Opening the admin page marks this device as ours, whichever account it uses after that.
export function markTeamDevice() {
  try { localStorage.setItem(TEAM_KEY, '1') } catch { /* private window */ }
}

// Every way of paying ends on the payment page, which can also be refreshed. Count it once.
export function trackPayment(reference, tier) {
  const key = 'fypro_counted_payment'
  try {
    if (localStorage.getItem(key) === reference) return
    localStorage.setItem(key, reference)
  } catch { /* private window */ }
  trackEvent('payment_completed', { tier })
}

export function resetUser() {
  queue = []
  userId = null
  plan = 'none'
  client?.reset()
}

export function setAnalyticsConsent(allowed) {
  try { localStorage.setItem('cookie_consent', allowed ? 'accepted' : 'declined') } catch { /* private window */ }
  if (!allowed) { queue = []; client?.opt_out_capturing(); return }
  if (client) client.opt_in_capturing()
  else load()
}
