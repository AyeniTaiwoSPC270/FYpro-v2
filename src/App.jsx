import { lazy, Suspense, useEffect } from 'react'
import { tryChunkReload } from './lib/chunkReload'
import { markInitialLoadDone } from './lib/initialLoad'

// A failed chunk reaches us as undefined rather than a rejection: main.jsx default-prevents
// vite:preloadError, and Vite's preload helper then swallows the error and resolves the import
// with undefined. tryChunkReload() reports the reload it already started, so we render nothing
// until the page swaps out. If the budget is spent (the reload didn't fix it) we surface the
// error so the boundary's fallback shows instead of looping or rendering a silent blank.
function safeLazy(factory) {
  return lazy(() =>
    factory().then(mod => {
      if (!mod?.default) {
        // While a reload is in flight, render nothing to avoid an error-boundary flash.
        if (tryChunkReload()) return { default: () => null }
        throw new Error('Chunk resolved without a default export')
      }
      return mod
    }).catch(err => {
      tryChunkReload()
      throw err instanceof Error ? err : new Error('Chunk failed to load')
    })
  )
}
import { BrowserRouter, Routes, Route, useLocation, useNavigate, Navigate } from 'react-router-dom'
import { AppProvider } from './context/AppContext'
import { AuthProvider } from './context/AuthContext'
import { ToastProvider } from './components/Toast'
import { ProjectStateProvider } from './hooks/useProjectState'
import ProtectedRoute from './components/ProtectedRoute'
import RouteProgressBar from './components/RouteProgressBar'
import CookieBanner from './components/CookieBanner'
import PWAInstallPrompt from './components/PWAInstallPrompt'
import {
  AuthPageSkeleton,
  PublicPageSkeleton,
  DashboardPageSkeleton,
  AccountPageSkeleton,
  AppShellSkeleton,
} from './components/skeletons/PageSkeletons'

// These four, and the guides (see loadGuides), are the only routes scripts/prerender.mjs ships as static HTML
// (see vercel.json's rewrite carve-out). Puppeteer-scraped markup has none of
// the hydration boundary markers real SSR (renderToString) embeds, so a
// Suspense boundary that "resolved" in that scrape can't hydrate cleanly
// against a still-pending lazy import on the client — React throws a
// hydration mismatch and regenerates the subtree, which is exactly the
// blank-flash-then-repaint prerendering was meant to avoid. Importing them
// statically removes the Suspense boundary (and the lazy-chunk network hop)
// entirely for these routes, so hydration has nothing async to race against.
import LandingPage from './pages/LandingPage'
import Pricing from './pages/Pricing'
import About from './pages/About'
import Contact from './pages/Contact'
import { guides } from './features/guides/ready'

// Lazy-loaded route components
const Privacy           = safeLazy(() => import('./pages/Privacy'))
const Terms             = safeLazy(() => import('./pages/Terms'))
const CookiePolicy      = safeLazy(() => import('./pages/CookiePolicy'))
const Login             = safeLazy(() => import('./pages/Login'))
const Signup            = safeLazy(() => import('./pages/Signup'))
const ForgotPassword    = safeLazy(() => import('./pages/ForgotPassword'))
const ResetPassword     = safeLazy(() => import('./pages/ResetPassword'))
const VerifyEmail       = safeLazy(() => import('./pages/VerifyEmail'))
const PaymentSuccess    = safeLazy(() => import('./pages/PaymentSuccess'))
const MaintenancePage   = safeLazy(() => import('./pages/MaintenancePage'))
const AuthConfirm       = safeLazy(() => import('./pages/auth/AuthConfirm'))
const NotFound          = safeLazy(() => import('./pages/NotFound'))
const VerifyCertificate = safeLazy(() => import('./pages/VerifyCertificate'))
const SplashOnboarding  = safeLazy(() => import('./pages/SplashOnboarding'))
const Dashboard         = safeLazy(() => import('./pages/Dashboard'))
const Profile           = safeLazy(() => import('./pages/Profile'))
const Settings          = safeLazy(() => import('./pages/Settings'))
const MyCertificates    = safeLazy(() => import('./pages/account/MyCertificates'))
const Write             = safeLazy(() => import('./pages/Write'))
const Guides            = safeLazy(() => import('./pages/Guides'))
const Slides            = safeLazy(() => import('./pages/Slides'))
const AppShell          = safeLazy(() => import('./features/shell/AppShell'))
const AdminHealth       = safeLazy(() => import('./pages/admin/Health'))

const guidesPage = () => (guides.Page ? <guides.Page /> : <S fallback={<PublicPageSkeleton />}><Guides /></S>)

function S({ fallback, children }) {
  return <Suspense fallback={fallback}>{children}</Suspense>
}

function CanonicalTag() {
  const { pathname } = useLocation()
  useEffect(() => {
    const BASE = 'https://www.fypro.com.ng'
    let el = document.querySelector('link[rel="canonical"]')
    if (!el) {
      el = document.createElement('link')
      el.setAttribute('rel', 'canonical')
      document.head.appendChild(el)
    }
    el.setAttribute('href', BASE + pathname)
  }, [pathname])
  return null
}

// Intercepts Supabase auth hash fragments that land on the wrong page.
// Supabase ignores redirect_to when the URL isn't in its allowlist and
// falls back to the Site URL (homepage) with tokens in the hash.
// This catches that case globally and routes to /auth/confirm.
function RecoveryHashInterceptor() {
  const navigate = useNavigate()
  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1))
    if (hash.get('type') === 'recovery' && hash.get('access_token')) {
      navigate('/auth/confirm' + window.location.hash, { replace: true })
    }
  }, [navigate])
  return null
}

// Route transitions — lives inside BrowserRouter so useLocation() works.
// ToastProvider, CookieBanner, and RouteProgressBar sit outside so they
// persist across navigations and are never caught by the AnimatePresence.
function AppRoutes() {
  const location = useLocation()
  return (
    <>
    <CanonicalTag />
    <RecoveryHashInterceptor />
    <Routes location={location}>
      {/* Auth pages */}
      <Route path="/login"           element={<S fallback={<AuthPageSkeleton />}><Login /></S>} />
      <Route path="/signup"          element={<S fallback={<AuthPageSkeleton />}><Signup /></S>} />
      <Route path="/forgot-password" element={<S fallback={<AuthPageSkeleton />}><ForgotPassword /></S>} />
      <Route path="/reset-password"  element={<S fallback={<AuthPageSkeleton />}><ResetPassword /></S>} />
      <Route path="/verify-email"    element={<S fallback={<AuthPageSkeleton />}><VerifyEmail /></S>} />
      <Route path="/auth/confirm"    element={<S fallback={<AuthPageSkeleton />}><AuthConfirm /></S>} />
      <Route path="/auth/callback"   element={<S fallback={<AuthPageSkeleton />}><AuthConfirm /></S>} />

      {/* Public pages */}
      <Route path="/"            element={<LandingPage />} />
      <Route path="/pricing"     element={<Pricing />} />
      <Route path="/about"       element={<About />} />
      <Route path="/contact"     element={<Contact />} />
      <Route path="/privacy"     element={<S fallback={<PublicPageSkeleton />}><Privacy /></S>} />
      <Route path="/terms"       element={<S fallback={<PublicPageSkeleton />}><Terms /></S>} />
      <Route path="/cookie-policy" element={<S fallback={<PublicPageSkeleton />}><CookiePolicy /></S>} />
      <Route path="/maintenance" element={<S fallback={<PublicPageSkeleton />}><MaintenancePage /></S>} />
      <Route path="/verify"              element={<S fallback={<PublicPageSkeleton />}><VerifyCertificate /></S>} />
      <Route path="/verify/:certNumber" element={<S fallback={<PublicPageSkeleton />}><VerifyCertificate /></S>} />

      {/* Dashboard + account pages */}
      <Route path="/dashboard" element={<ProtectedRoute><S fallback={<DashboardPageSkeleton />}><Dashboard /></S></ProtectedRoute>} />
      <Route path="/start"     element={<ProtectedRoute><S fallback={<AuthPageSkeleton />}><SplashOnboarding /></S></ProtectedRoute>} />
      <Route path="/profile"   element={<ProtectedRoute><S fallback={<AccountPageSkeleton />}><Profile /></S></ProtectedRoute>} />
      <Route path="/settings"  element={<ProtectedRoute><S fallback={<AccountPageSkeleton />}><Settings /></S></ProtectedRoute>} />
      <Route path="/account/email-preferences" element={<Navigate to="/settings#emails" replace />} />
      <Route path="/account/certificates"      element={<ProtectedRoute><S fallback={<AccountPageSkeleton />}><MyCertificates /></S></ProtectedRoute>} />
      <Route path="/payment-success"           element={<ProtectedRoute><S fallback={<PublicPageSkeleton />}><PaymentSuccess /></S></ProtectedRoute>} />
      <Route path="/admin/health"              element={<ProtectedRoute adminOnly><S fallback={<DashboardPageSkeleton />}><AdminHealth /></S></ProtectedRoute>} />

      {/* App shell */}
      <Route path="/app"             element={<ProtectedRoute><S fallback={<AppShellSkeleton />}><AppShell /></S></ProtectedRoute>} />

      <Route path="/guides"          element={guidesPage()} />
      <Route path="/guides/:slug"    element={guidesPage()} />
      <Route path="/slides"          element={<ProtectedRoute><S fallback={<AppShellSkeleton />}><Slides /></S></ProtectedRoute>} />
      <Route path="/write"           element={<ProtectedRoute><S fallback={<AppShellSkeleton />}><Write /></S></ProtectedRoute>} />

      {/* Retired pages — old links and bookmarks still land somewhere useful */}
      {['/express', '/express/*', '/express-onboarding', '/supervisor-prep', '/account/achievements', '/account/referrals'].map(path => (
        <Route key={path} path={path} element={<Navigate to="/dashboard" replace />} />
      ))}
      {['/changelog', '/roadmap'].map(path => (
        <Route key={path} path={path} element={<Navigate to="/" replace />} />
      ))}

      {/* 404 */}
      <Route path="*" element={<S fallback={<PublicPageSkeleton />}><NotFound /></S>} />
    </Routes>
    </>
  )
}

export default function App() {
  // Runs once after the very first commit — see src/lib/initialLoad.ts for why.
  useEffect(() => { markInitialLoadDone() }, [])

  return (
    <AuthProvider>
    <AppProvider>
      <BrowserRouter>
        <ProjectStateProvider>
        {import.meta.env.VITE_APP_ENV === 'staging' && (
          <div style={{
            position: 'fixed', top: 0, left: 0, right: 0, zIndex: 9999,
            background: '#A35200', color: '#000', textAlign: 'center',
            padding: '4px 0', fontSize: '12px', fontWeight: 600,
            fontFamily: 'monospace', letterSpacing: '0.03em',
          }}>
            ⚠ STAGING — Paystack test mode · throwaway database
          </div>
        )}
        <RouteProgressBar />
        <ToastProvider />
        <CookieBanner />
        <PWAInstallPrompt />
        <AppRoutes />
        </ProjectStateProvider>
      </BrowserRouter>
    </AppProvider>
    </AuthProvider>
  )
}
