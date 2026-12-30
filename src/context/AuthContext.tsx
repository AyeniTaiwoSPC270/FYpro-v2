import { createContext, useContext, useState, useEffect, useRef, useMemo } from 'react'
import type { ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { clearRoutingCache } from '../lib/routingCache'
import { clearUserLocalStorage } from '../lib/storage'
import { identifyUser } from '../lib/analytics'

export interface AuthContextValue {
  user: User | null
  session: Session | null
  loading: boolean
}

export const AuthContext = createContext<AuthContextValue>({
  user: null,
  session: null,
  loading: false,
})

function hasStoredSession(): boolean {
  try {
    return Object.keys(localStorage).some(
      k => k.startsWith('sb-') && k.endsWith('-auth-token')
    )
  } catch {
    return false
  }
}

let signingOut = false

async function forceSignOut(): Promise<void> {
  if (signingOut) return
  signingOut = true
  try {
    await supabase.auth.signOut({ scope: 'local' }) // the default also signs out their other devices
  } catch {
    // ignore — user may already be deleted or token invalid
  } finally {
    signingOut = false  // always reset so retries are possible after transient failures
  }
  clearUserLocalStorage()
  window.location.replace('/login?session_expired=1')
}

// Single auth provider for the entire app. Auth state is resolved exactly once
// here and shared via context. All components must read via useUser() or
// useAuth() — never call getSession()/getUser() on mount in child components.
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser]       = useState<User | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState<boolean>(hasStoredSession)
  // Ref lets the periodic check read the latest session without a stale closure.
  const sessionRef = useRef<Session | null>(null)

  useEffect(() => {
    sessionRef.current = session
  }, [session])

  // However they signed in. The id only, never the email.
  useEffect(() => { identifyUser(user?.id) }, [user?.id])

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session: initial } }) => {
      if (initial) {
        try {
          const { data: { user: verified }, error } = await supabase.auth.getUser()
          if (error || !verified) {
            await forceSignOut()
            return
          }
          sessionRef.current = initial
          setSession(initial)
          setUser(verified)
        } catch {
          // navigatorLock contention (e.g. another tab mid-refresh) throws instead of
          // resolving with {error} — fall back to the unverified session rather than
          // forcing a sign-out; onAuthStateChange/the next interval check will reconcile it
          sessionRef.current = initial
          setSession(initial)
          setUser(initial.user)
        }
      } else {
        sessionRef.current = null
        setSession(null)
        setUser(null)
      }
      setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, updated) => {
      if ((event as string) === 'TOKEN_REFRESH_FAILED') { forceSignOut(); return }
      if (event === 'SIGNED_OUT') clearRoutingCache()
      sessionRef.current = updated
      setSession(updated)
      setUser(updated?.user ?? null)
    })

    // Periodic server-side validity check every 5 min.
    // Reads sessionRef so there is no extra getSession() call in the hot path.
    const intervalId = setInterval(async () => {
      if (!sessionRef.current) return
      try {
        const { data: { user: verified }, error } = await supabase.auth.getUser()
        if (error || !verified) await forceSignOut()
      } catch {
        // navigatorLock contention (e.g. another tab mid-refresh) throws instead of
        // resolving with {error} — benign, just skip this check and retry next interval
      }
    }, 5 * 60 * 1000)

    return () => {
      subscription.unsubscribe()
      clearInterval(intervalId)
    }
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({ user, session, loading }),
    [user, session, loading],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext)
}
