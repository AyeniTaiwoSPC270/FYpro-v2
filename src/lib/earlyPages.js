// These pages are prerendered like the four marketing pages, but their text is too much to put in the
// main file for everyone. main.jsx waits for loadEarly() before it hydrates one of them, so App.jsx can
// render it without a Suspense boundary, which would not match the prerendered markup.
const PAGES = {
  'guides': () => import('../pages/Guides'),
  'privacy': () => import('../pages/Privacy'),
  'terms': () => import('../pages/Terms'),
  'cookie-policy': () => import('../pages/CookiePolicy'),
}

// Page name to component, once loaded.
export const early = {}

// Null when the address is not one of these. If a file fails to load, App.jsx loads it the usual way.
export function loadEarly(pathname) {
  const name = pathname.split('/')[1]
  if (!Object.hasOwn(PAGES, name)) return null
  return PAGES[name]().then(mod => { early[name] = mod?.default }, () => {})
}
