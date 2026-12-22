import { Fragment, useEffect, useState, useRef, lazy, Suspense } from 'react'

function safeLazy(factory) {
  return lazy(() =>
    factory().then(mod => {
      if (!mod?.default) {
        if (!sessionStorage.getItem('chunk-reload')) {
          sessionStorage.setItem('chunk-reload', '1')
          window.location.reload()
        }
        return { default: () => null }
      }
      return mod
    }).catch(() => {
      if (!sessionStorage.getItem('chunk-reload')) {
        sessionStorage.setItem('chunk-reload', '1')
        window.location.reload()
      }
      throw new Error('Chunk failed to load')
    })
  )
}
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Link, useNavigate } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useProjectState } from '../../hooks/useProjectState'
import OfflineBanner from '../../components/OfflineBanner'
import AnonymousMigrationModal from '../../components/AnonymousMigrationModal'
import PaidFeatureGate from '../../components/PaidFeatureGate'
const TopicValidator     = safeLazy(() => import('../topicValidator/TopicValidator'))
const ChapterArchitect   = safeLazy(() => import('../chapterArchitect/ChapterArchitect'))
const MethodologyAdvisor = safeLazy(() => import('../methodology/MethodologyAdvisor'))
const ProjectReviewer    = safeLazy(() => import('../projectReviewer/ProjectReviewer'))
const DefensePrep        = safeLazy(() => import('../defensePrep/DefensePrep'))
import { STEPS, SLIDES_BEFORE_STEP, WRITE_BEFORE_STEP, canOpenStep } from '../../data/steps'
import FyproLogo from '../../components/FyproLogo'
import { AppShellSkeleton } from '../../components/skeletons/PageSkeletons'
import FullPageLoadError from '../../components/FullPageLoadError'

const STEP_COMPONENTS = [
  TopicValidator,
  ChapterArchitect,
  MethodologyAdvisor,
  ProjectReviewer,
  DefensePrep,
]

function DoneIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 7.5l3 3 6-7" />
    </svg>
  )
}

function PenIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.5 2.5l3 3L5.5 13.5l-3.5.5.5-3.5z" />
    </svg>
  )
}

function ScreenIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1.5 2.5h13v8h-13zM8 10.5v3M5 13.5h6" />
    </svg>
  )
}

function StepLoadingSkeleton() {
  return (
    <div style={{ width: '100%', maxWidth: 660, margin: '0 auto', padding: '32px 16px' }}>
      <div className="skeleton-shimmer" style={{ height: 32, width: '55%', marginBottom: 20 }} />
      <div className="skeleton-shimmer" style={{ height: 320, width: '100%', borderRadius: 16 }} />
    </div>
  )
}

export default function AppShell() {
  const navigate = useNavigate()
  const { state, navigateStep, isOnboarded, onboardingResolved } = useApp()
  const { isLoading, showMigrationModal, dismissMigrationModal, confirmMigration, isOfflineMode, loadError, retryLoad } = useProjectState()

  useEffect(() => {
    if (isLoading) return
    if (loadError) return  // never redirect off a guess when the load itself failed
    if (!onboardingResolved) return  // wait for Supabase before acting on localStorage cache
    if (!isOnboarded) {
      navigate('/start', { replace: true })
      return
    }

    // Detect hard refresh (F5 / Ctrl+R). The Navigation Timing API reports
    // type === 'reload' for refreshes, vs 'navigate' for normal page loads.
    // On reload the user is already on /app — never redirect them to /dashboard.
    const navEntry = performance.getEntriesByType('navigation')[0]
    const isReload = navEntry?.type === 'reload'
    if (isReload) return

    const flag = sessionStorage.getItem('intentional_app_entry')
    if (flag) {
      sessionStorage.removeItem('intentional_app_entry')
    } else {
      navigate('/dashboard', { replace: true })
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- navigate and isOnboarded are stable refs; onboardingResolved only flips once
  }, [isLoading, onboardingResolved, loadError])

  const [sidebarOpen, setSidebarOpen]           = useState(false)

  // Step slide direction: 1 = forward (slide left), -1 = backward (slide right)
  const prevStepRef  = useRef(state.currentStep)
  const directionRef = useRef(1)
  if (prevStepRef.current !== state.currentStep) {
    directionRef.current = state.currentStep > prevStepRef.current ? 1 : -1
    prevStepRef.current  = state.currentStep
  }

  // Scroll container ref — reset to top when the step changes
  const scrollRef = useRef(null)
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0
  }, [state.currentStep])

  const prefersReduced = useReducedMotion()
  const stepVariants = prefersReduced
    ? {
        enter:  () => ({ opacity: 0 }),
        center: { opacity: 1 },
        exit:   () => ({ opacity: 0 }),
      }
    : {
        enter:  (dir) => ({ x: dir * 24, opacity: 0 }),
        center: { x: 0, opacity: 1 },
        exit:   (dir) => ({ x: -dir * 24, opacity: 0 }),
      }

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)')
    const close = (e) => { if (e.matches) setSidebarOpen(false) }
    mq.addEventListener('change', close)
    return () => mq.removeEventListener('change', close)
  }, [])

  const CurrentStep = STEP_COMPONENTS[state.currentStep] ?? STEP_COMPONENTS[0]

  if (isLoading) return <AppShellSkeleton />
  if (loadError) return <FullPageLoadError onRetry={retryLoad} stepName="app-shell" />

  const { stepsCompleted, currentStep } = state
  const goTo = (i) => { setSidebarOpen(false); navigateStep(i) }

  return (
    <div className="ws">
      <a href="#main-content" className="skip-to-content">Skip to main content</a>
      <OfflineBanner isOfflineMode={isOfflineMode} />

      <AnimatePresence>
        {showMigrationModal && (
          <AnonymousMigrationModal
            onBringOver={confirmMigration}
            onStartFresh={() => { localStorage.removeItem('fypro_session'); dismissMigrationModal() }}
          />
        )}
      </AnimatePresence>

      <div className="ws-body">
        {sidebarOpen && <div className="ws-shade" onClick={() => setSidebarOpen(false)} aria-hidden="true" />}

        <aside id="app-sidebar" className={`ws-side${sidebarOpen ? ' is-open' : ''}`}>
          <Link to="/dashboard" className="ws-side__logo" aria-label="FYPro, my projects"><FyproLogo /></Link>
          <p className="ws-side__project"><span>Your project</span>{state.validatedTopic || state.roughTopic || 'No topic yet'}</p>
          <nav aria-label="Project steps">
            <ol className="ws-steps">
              {STEPS.map((step, i) => {
                const done = stepsCompleted[i]
                const open = canOpenStep(stepsCompleted, i)
                return (
                  <Fragment key={step.key}>
                  {i === WRITE_BEFORE_STEP && (
                    <li><Link to="/write" className="ws-steps__write"><span className="ws-steps__mark"><PenIcon /></span><span><b>Write your chapters</b>Open the editor</span></Link></li>
                  )}
                  {i === SLIDES_BEFORE_STEP && (
                    <li><Link to="/slides" className="ws-steps__write"><span className="ws-steps__mark"><ScreenIcon /></span><span><b>Defence slides</b>Made from your chapters</span></Link></li>
                  )}
                  <li>
                    <button
                      type="button" disabled={!open} aria-current={i === currentStep ? 'step' : undefined}
                      className={done ? 'is-done' : undefined} onClick={() => goTo(i)}
                    >
                      <span className="ws-steps__mark">{done ? <DoneIcon /> : i + 1}</span>
                      <span><b>{step.name}</b>{done ? 'Done' : open ? 'Not started' : `Opens after step ${i}`}</span>
                    </button>
                  </li>
                  </Fragment>
                )
              })}
            </ol>
          </nav>
          <div className="ws-side__foot">
            {stepsCompleted[4] && <Link to="/account/certificates">My certificates</Link>}
            <Link to="/dashboard">All projects</Link>
          </div>
        </aside>

        <main className="ws-main" id="main-content" ref={scrollRef}>
          <div className="ws-top">
            <button
              type="button" className="fy-btn fy-btn--line fy-btn--small" aria-controls="app-sidebar" aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen(o => !o)}
            >
              Steps
            </button>
            <p><b>{STEPS[currentStep]?.name}</b>Step {currentStep + 1} of {STEPS.length}</p>
          </div>
          <AnimatePresence mode="wait" custom={directionRef.current}>
            <motion.div
              key={String(currentStep)}
              className="ws-step"
              custom={directionRef.current}
              variants={stepVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.2, ease: 'easeOut' }}
            >
              {/* Suspense MUST live inside the motion.div. If a lazy step chunk
                  suspends across the AnimatePresence boundary (e.g. after
                  PaidFeatureGate swaps from spinner to children), framer-motion
                  re-applies the `enter` variant on restore and never animates to
                  `center` — the step renders at opacity 0 (blank screen). */}
              <Suspense fallback={<StepLoadingSkeleton />}>
                {currentStep === 3 ? (
                  <PaidFeatureGate requiredPack="student_pack">
                    <CurrentStep />
                  </PaidFeatureGate>
                ) : (
                  /* No gate on the simulator: DefensePrep runs one free trial, then shows its own paywall. */
                  <CurrentStep />
                )}
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  )
}
