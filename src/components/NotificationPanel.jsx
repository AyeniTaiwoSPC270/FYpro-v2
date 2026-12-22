import { useRef, useEffect } from 'react'
import { GLYPHS, getNotificationIcon } from './icons'

function relativeTime(dateStr) {
  try {
    const diff = Date.now() - new Date(dateStr).getTime()
    const mins = Math.floor(diff / 60000)
    if (mins < 1)  return 'just now'
    if (mins < 60) return `${mins} min ago`
    const hrs = Math.floor(mins / 60)
    if (hrs < 24)  return `${hrs} hr ago`
    const days = Math.floor(hrs / 24)
    return days === 1 ? 'yesterday' : `${days} days ago`
  } catch { return '' }
}

export default function NotificationPanel({
  notifications,
  loading,
  error,
  unreadCount,
  onMarkAllRead,
  onRetry,
  onClose,
}) {
  const panelRef = useRef(null)

  useEffect(() => {
    function handleOutside(e) {
      if (panelRef.current && !panelRef.current.contains(e.target)) {
        onClose()
      }
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('touchstart', handleOutside)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('touchstart', handleOutside)
    }
  }, [onClose])

  return (
    <>
      <div className="hm-bell__veil" onClick={onClose} />
      <div ref={panelRef} className="hm-bell__panel" role="dialog" aria-label="Notifications">
        <div className="hm-bell__top">
          <h2>Notifications</h2>
          {unreadCount > 0 && <button type="button" className="fy-link" onClick={onMarkAllRead}>Mark all read</button>}
        </div>
        {loading && <p className="hm-bell__empty">Loading…</p>}
        {!loading && error && (
          <p className="hm-bell__empty">These did not load. <button type="button" className="fy-link" onClick={onRetry}>Try again</button></p>
        )}
        {!loading && !error && notifications.length === 0 && <p className="hm-bell__empty">Nothing new. Saved steps and payments show up here.</p>}
        {!loading && !error && (
          <ul>
            {notifications.map(n => {
              const icon = getNotificationIcon(n.type)
              return (
                <li key={n.id} className={n.read ? undefined : 'is-new'}>
                  <span className="hm-bell__icon" style={{ background: icon.bg, '--gl-stroke': icon.stroke, '--gl-fill': icon.fill }}>
                    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">{GLYPHS[icon.glyph]}</svg>
                  </span>
                  <div><b>{n.title}</b><p>{n.message}</p><small>{relativeTime(n.created_at)}</small></div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </>
  )
}
