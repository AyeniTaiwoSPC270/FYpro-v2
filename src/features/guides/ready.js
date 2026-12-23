// The guides are prerendered like the four marketing pages, but their text is too much to put in the
// main file for everyone. main.jsx waits for loadGuides() before it hydrates a guide, so App.jsx can
// render it without a Suspense boundary, which would not match the prerendered markup.
export const guides = { Page: null }

// If the file fails to load, App.jsx falls back to loading it the usual way.
export const loadGuides = () => import('../../pages/Guides').then(mod => { guides.Page = mod?.default ?? null }, () => {})
