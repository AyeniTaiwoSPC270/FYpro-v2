import { useCallback, useEffect, useRef, useState } from 'react'

const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
const WAIT_MS = 12000

let loading
function loadScript() {
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT
    script.async = true
    script.onload = () => resolve(window.turnstile)
    script.onerror = () => { loading = undefined; script.remove(); reject(new Error('blocked')) }
    document.head.append(script)
  })
  return loading
}

// Keeps bots off a form with Cloudflare Turnstile. Most people see nothing; a few get a box to tick.
// Put `humanCheck` above the button, and send what `getHuman()` gives as `human`. It works once, so call it per send.
// It never blocks the form itself: with no answer the server decides.
export function useHumanCheck() {
  const box = useRef(null)
  const [showing, setShowing] = useState(false)
  const widget = useRef(null)
  const state = useRef({ token: null, asking: false, failed: false, waiting: null })

  useEffect(() => {
    if (!SITE_KEY) return
    let gone = false
    const now = state.current
    const settle = (token) => { now.token = token; now.waiting?.(token); now.waiting = null }
    loadScript().then(turnstile => {
      if (gone || !box.current) return
      widget.current = turnstile.render(box.current, {
        sitekey: SITE_KEY,
        appearance: 'interaction-only',
        theme: 'light',
        size: 'flexible',
        callback: (token) => { now.asking = false; settle(token) },
        'expired-callback': () => { now.token = null },
        'before-interactive-callback': () => { now.asking = true; setShowing(true) },
        'after-interactive-callback': () => { now.asking = false; setShowing(false) },
      })
    }).catch(() => { now.failed = true; settle(null) }) // blocked, or no connection
    return () => {
      gone = true
      settle(null)
      if (widget.current !== null) window.turnstile?.remove(widget.current)
      widget.current = null
    }
  }, [])

  const getHuman = useCallback(async () => {
    if (!SITE_KEY) return undefined
    const now = state.current
    if (!now.token && !now.failed) {
      await new Promise(resolve => {
        const giveUp = () => { if (now.asking) timer = setTimeout(giveUp, WAIT_MS); else resolve() } // someone may be ticking the box
        let timer = setTimeout(giveUp, WAIT_MS)
        now.waiting = () => { clearTimeout(timer); resolve() }
      })
    }
    const token = now.token ?? undefined
    now.token = null
    if (widget.current !== null) window.turnstile?.reset(widget.current)
    return token
  }, [])

  return { humanCheck: SITE_KEY ? <div ref={box} style={showing ? undefined : { position: 'absolute' }} /> : null, getHuman }
}
