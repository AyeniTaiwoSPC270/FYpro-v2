import { useState, useEffect, useCallback, useRef, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

const subscribeNoop = () => () => {}

// ── Internal store (singleton, no React needed for triggering) ─────────────────
let _listeners = []
let _nextId = 1

export function showToast(message, type = 'success') {
  const id = _nextId++
  _listeners.forEach((fn) => fn({ id, message, type }))
  return id
}

// ── Provider ───────────────────────────────────────────────────────────────────
export function ToastProvider() {
  const [toasts, setToasts] = useState([])
  const timers = useRef({})

  // This portal targets document.body, outside the tree hydrateRoot()
  // reconciles against — prerendered pages (scripts/prerender.mjs) never have
  // it in their static HTML, so rendering it on the first client pass would
  // be an immediate hydration mismatch. useSyncExternalStore's server/client
  // snapshot split defers the portal to post-hydration (client snapshot only
  // becomes true after mount) without a synchronous setState-in-effect.
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false)

  const remove = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
    clearTimeout(timers.current[id])
    delete timers.current[id]
  }, [])

  useEffect(() => {
    const handler = (toast) => {
      setToasts((prev) => [...prev, toast])
      timers.current[toast.id] = setTimeout(() => remove(toast.id), 3500)
    }
    _listeners.push(handler)
    return () => {
      _listeners = _listeners.filter((fn) => fn !== handler)
    }
  }, [remove])

  useEffect(() => {
    return () => { Object.values(timers.current).forEach(clearTimeout) }
  }, [])

  if (!mounted) return null

  return createPortal(
    <div className="fy-toasts">
      {toasts.map((t) => (
        <div key={t.id} className={`fy-toast${t.type === 'error' ? ' fy-toast--bad' : ''}`} role="status">
          <span>{t.message}</span>
          <button type="button" onClick={() => remove(t.id)}>Close</button>
        </div>
      ))}
    </div>,
    document.body
  )
}
