import { captureException } from './lib/sentry'
import { ErrorBoundary } from '@sentry/react'
import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { loadEarly } from './lib/earlyPages'
import { startAnalytics } from './lib/analytics'
import { helperCodeFromLink } from './lib/helperCode'
import { tryChunkReload } from './lib/chunkReload'

startAnalytics()
helperCodeFromLink(window.location.search)

// A failed lazy-route chunk (stale index.html after a redeploy, or a network
// blip mid-session) is recoverable by reloading — do it automatically instead
// of stranding the user on the error boundary. tryChunkReload() is attempt-
// limited, so if the reload doesn't fix it we fall through to Vite's default
// (which surfaces the error boundary) rather than looping forever.
window.addEventListener('vite:preloadError', (event) => {
  if (tryChunkReload()) event.preventDefault()
})

// Plain markup on purpose: whatever broke may be something a component needs.
const CrashPage = () => (
  <main className="fy-page fy-auth">
    <div className="fy-card fy-auth__sheet">
      <h1 className="fy-h3">This page stopped working</h1>
      <p style={{ margin: '10px 0 20px' }}>Your saved work is safe. Reload the page to carry on.</p>
      <button type="button" className="fy-btn fy-btn--blue fy-btn--wide" onClick={() => window.location.reload()}>Reload the page</button>
    </div>
  </main>
)

const container = document.getElementById('root')
const app = (
  <StrictMode>
    <ErrorBoundary fallback={<CrashPage />}>
      <App />
    </ErrorBoundary>
  </StrictMode>
)

// The build-time prerender step (scripts/prerender.mjs) ships fully-rendered
// static markup inside #root for /, /pricing, /about, /contact and the pages in lib/earlyPages.js — every other
// route falls back to the empty shell.html. createRoot() on a non-empty
// container doesn't reconcile against existing DOM: it wipes it and mounts
// fresh, which is exactly the blank-flash-then-repaint every prerendered page
// showed on load. hydrateRoot() reconciles instead, so the prerendered paint
// stays on screen through the handoff.
if (container.hasChildNodes()) {
  const hydrate = () => hydrateRoot(container, app, {
    // React recovers from a hydration mismatch on its own (regenerates just
    // the mismatched subtree), so this is monitoring, not a crash handler —
    // it should stay quiet in normal use. Routed to Sentry instead of the
    // console so a real regression here surfaces without adding console noise.
    onRecoverableError: (error, errorInfo) => {
      captureException(error, { extra: { componentStack: errorInfo?.componentStack } })
    },
  })
  const loading = loadEarly(window.location.pathname)
  if (loading) loading.then(hydrate)
  else hydrate()
} else {
  createRoot(container).render(app)
}
