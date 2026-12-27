// The code of whoever told the student about FYPro. It comes from the box beside the plans, or
// from a helper's link (fypro.com.ng/?ref=TOBI), and is kept on this device for 30 days.
const KEY = 'fypro_helper_code'
const DAYS_30 = 30 * 24 * 60 * 60 * 1000

export const tidyCode = text => String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)

export function keepHelperCode(text) {
  const code = tidyCode(text)
  try {
    if (code) localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() }))
    else localStorage.removeItem(KEY)
  } catch { /* private window: the student types it again */ }
}

export function helperCode() {
  try {
    const { code, at } = JSON.parse(localStorage.getItem(KEY)) || {}
    return Date.now() - at < DAYS_30 ? tidyCode(code) : ''
  } catch { return '' }
}

export function helperCodeFromLink(search) {
  const code = tidyCode(new URLSearchParams(search).get('ref'))
  if (code.length >= 3) keepHelperCode(code)
}
