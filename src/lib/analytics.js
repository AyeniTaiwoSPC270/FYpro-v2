// PostHog is about 200 KB, so it only downloads once a visitor has said yes to
// cookies, and only after the page has loaded. Calls made before it is ready wait
// in a queue. Without consent every call here does nothing.
import { cleanEvent } from './cleanUrls'

const KEY = import.meta.env.VITE_POSTHOG_KEY

let client = null
let loading = false
let queue = []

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
      before_send: cleanEvent,
    })
    posthog.opt_in_capturing({ captureEventName: false })
    client = posthog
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

export function identifyUser(userId, properties = {}) {
  send(ph => ph.identify(userId, properties))
}

export function resetUser() {
  queue = []
  client?.reset()
}

export function setAnalyticsConsent(allowed) {
  try { localStorage.setItem('cookie_consent', allowed ? 'accepted' : 'declined') } catch { /* private window */ }
  if (!allowed) { queue = []; client?.opt_out_capturing(); return }
  if (client) client.opt_in_capturing()
  else load()
}
