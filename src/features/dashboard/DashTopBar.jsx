import { useState, useRef, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { supabase } from '../../lib/supabase'
import { resetUser } from '../../lib/analytics'
import { useUser } from '../../hooks/useUser'
import { useNotifications } from '../../hooks/useNotifications'
import NotificationPanel from '../../components/NotificationPanel'
import ReportButton from '../../components/ReportButton'
import { SUPPORT_URL } from '../../data/support'
import FyproLogo from '../../components/FyproLogo'
import { clearRoom } from '../defensePrep/savedRoom'

function initialsOf(name) {
  return name ? name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) : 'ST'
}

export default function DashTopBar({ plan }) {
  const navigate = useNavigate()
  const { state, clearState } = useApp()
  const { user } = useUser()
  const { notifications, unreadCount, loading, error, refetch, markAllRead } = useNotifications(user?.id)
  const [panelOpen, setPanelOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [photoFailed, setPhotoFailed] = useState(false)
  const menuRef = useRef(null)
  const photo = user?.user_metadata?.avatar_url || state.avatarUrl

  useEffect(() => {
    if (!menuOpen) return
    const outside = (e) => { if (!menuRef.current?.contains(e.target)) setMenuOpen(false) }
    const escape = (e) => { if (e.key === 'Escape') setMenuOpen(false) }
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', escape) }
  }, [menuOpen])

  async function signOut() {
    setMenuOpen(false)
    await supabase.auth.signOut({ scope: 'local' }) // Settings has "Sign out everywhere"
    clearRoom()
    resetUser()
    clearState()
    navigate('/')
  }

  return (
    <header className="hm-bar">
      <div className="fy-wrap hm-bar__row">
        <Link to="/dashboard" className="hm-bar__logo" aria-label="FYPro, my projects"><FyproLogo /></Link>
        <div className="hm-bar__tools">
          <div className="hm-pop">
            <button
              type="button" className="hm-icon"
              aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
              onClick={() => { if (!panelOpen) refetch(); setPanelOpen(v => !v) }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" />
              </svg>
              {unreadCount > 0 && <span className="hm-icon__count" aria-hidden="true">{unreadCount > 9 ? '9+' : unreadCount}</span>}
            </button>
            
              {panelOpen && (
                <NotificationPanel
                  notifications={notifications} loading={loading} error={error} unreadCount={unreadCount}
                  onMarkAllRead={markAllRead} onRetry={refetch} onClose={() => setPanelOpen(false)}
                />
              )}
            
          </div>
          <div className="hm-pop" ref={menuRef}>
            <button type="button" className="hm-face" aria-label="Account menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(v => !v)}>
              {photo && !photoFailed ? <img src={photo} alt="" onError={() => setPhotoFailed(true)} /> : initialsOf(state.name)}
            </button>
            {menuOpen && (
              <div className="hm-menu">
                <p className="hm-menu__who"><b>{state.name || 'Your account'}</b><span>{plan}</span></p>
                <Link to="/profile">Profile</Link>
                <Link to="/settings">Settings</Link>
                <Link to="/account/certificates">My certificates</Link>
                <Link to="/pricing">Prices</Link>
                <a href={SUPPORT_URL} target="_blank" rel="noopener noreferrer">Help on WhatsApp</a>
                <button type="button" onClick={() => { setMenuOpen(false); setReportOpen(true) }}>Report a problem</button>
                <button type="button" className="hm-menu__out" onClick={signOut}>Sign out</button>
              </div>
            )}
          </div>
        </div>
      </div>
      {reportOpen && (
        <ReportButton type="general" context={{ url: window.location.pathname }} label="" initialOpen onClose={() => setReportOpen(false)} />
      )}
    </header>
  )
}
