import { Fragment, useEffect, useState, useRef } from 'react'
import { Link, useNavigate, useSearchParams, Navigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { useUser } from '../hooks/useUser'
import { useProjectState } from '../hooks/useProjectState'
import { usePaidFeatures } from '../hooks/usePaidFeatures'
import { useRunLimit } from '../hooks/useRunLimit'
import { usePaystackCheckout } from '../hooks/usePaystackCheckout'
import { getAllUserProjects, updateProject, deleteProject } from '../lib/db'
import { STEPS, SLIDES_BEFORE_STEP, WRITE_BEFORE_STEP, canOpenStep, nextStepIndex, stepNumber } from '../data/steps'
import { startFrom } from '../data/stages'
import { planName, planUsage } from '../data/planUsage'
import { getUsageToday } from '../services/api'
import { trackEvent } from '../lib/analytics'
import { showToast } from '../components/Toast'
import PaymentIssueModal from '../components/PaymentIssueModal'
import PaymentFailedBanner from '../components/PaymentFailedBanner'
import FullPageLoadError from '../components/FullPageLoadError'
import { DashboardPageSkeleton } from '../components/skeletons/PageSkeletons'
import { useWordTotal } from '../features/write/useWritten'
import DashTopBar from '../features/dashboard/DashTopBar'
import { NewProjectModal, DeleteProjectModal } from '../features/dashboard/DashModals'

const UNTITLED = 'Untitled project'

function Tick() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 7.5l3 3 6-7" />
    </svg>
  )
}

function Pen() {
  return (
    <svg width="17" height="17" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.5 2.5l3 3L5.5 13.5l-3.5.5.5-3.5z" />
    </svg>
  )
}

function Screen() {
  return (
    <svg width="17" height="17" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1.5 2.5h13v8h-13zM8 10.5v3M5 13.5h6" />
    </svg>
  )
}

function PlanCard({ features, runCounts, loading, onPaymentIssue }) {
  const paid = features.length > 0
  const [today, setToday] = useState(null)
  useEffect(() => {
    if (paid) getUsageToday().then(setToday)
  }, [paid])
  return (
    <section className="hm-card" aria-labelledby="plan-heading">
      <h2 id="plan-heading" className="fy-h3">{loading ? 'Your plan' : planName(features)}</h2>
      {!loading && (
        <dl className="hm-usage">
          {planUsage(features, runCounts, today).map(row => (
            <div key={row.key} className={row.locked ? 'is-locked' : row.empty ? 'is-empty' : undefined}>
              <dt>{row.label}</dt><dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {!loading && paid && <p className="fy-small fy-muted">Some tools share a daily count. Daily limits reset at 1am, Nigerian time.</p>}
      {!loading && !paid && <Link to="/pricing" className="fy-btn fy-btn--blue fy-btn--wide">Get the Student Plan</Link>}
      <button type="button" className="fy-link fy-small" onClick={onPaymentIssue}>I paid but nothing unlocked</button>
    </section>
  )
}

export default function Dashboard() {
  const navigate = useNavigate()
  const { state, navigateStep, isOnboarded, onboardingResolved } = useApp()
  const { selectProject, startProject, haveAlready, keepTopic, projectId, isLoading: projectStateLoading, loadError, retryLoad } = useProjectState()
  const { user } = useUser()
  const { features, loading: featuresLoading } = usePaidFeatures()
  const { runCounts } = useRunLimit(features)
  const words = useWordTotal(projectId, user?.id)
  const { payError, waiting, failedPayment, retryFailedPayment, setFailedPayment } = usePaystackCheckout({ loginReturnUrl: '/dashboard' })

  const [projects, setProjects] = useState([])
  const [projectsLoading, setProjectsLoading] = useState(true)
  const [askNew, setAskNew] = useState(false)
  const [toDelete, setToDelete] = useState(null)
  const [busy, setBusy] = useState(null) // 'new' | 'delete' | 'report' | id of the project being opened
  const [issueOpen, setIssueOpen] = useState(false)
  const busyRef = useRef(false)

  useEffect(() => {
    if (!user?.id) return
    let cancelled = false
    getAllUserProjects(user.id).then(list => { if (!cancelled) { setProjects(list); setProjectsLoading(false) } })
    return () => { cancelled = true }
  }, [user?.id])

  // Links in old emails and notifications carry ?project=ID. Open that one, then tidy the address.
  const [searchParams, setSearchParams] = useSearchParams()
  const linkedProject = searchParams.get('project')
  useEffect(() => {
    if (!linkedProject || projectStateLoading) return
    let cancelled = false
    const open = linkedProject === projectId ? Promise.resolve(true) : selectProject(linkedProject)
    open.finally(() => { if (!cancelled) setSearchParams({}, { replace: true }) })
    return () => { cancelled = true }
  }, [linkedProject, projectStateLoading]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (payError) showToast(payError) }, [payError])
  useEffect(() => { if (waiting) showToast(waiting) }, [waiting])

  // Runs one action at a time, so a double tap cannot create two projects.
  async function run(name, action) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(name)
    try {
      await action()
    } catch {
      showToast('That did not work. Please try again.')
    } finally {
      busyRef.current = false
      setBusy(null)
    }
  }

  function openStep(index) {
    sessionStorage.setItem('intentional_app_entry', 'true')
    navigateStep(index)
    navigate('/app')
  }

  const createNew = now => run('new', async () => {
    if (!await startProject()) throw new Error('create failed')
    const start = startFrom(now)
    if (start.have.topic) await haveAlready(start.have)
    if (now.topic.trim()) keepTopic(now.topic.trim())
    navigateStep(start.step)
    sessionStorage.setItem('intentional_app_entry', 'true')
    navigate(start.path)
  })

  const switchTo = (id) => run(id, async () => {
    if (!await selectProject(id)) throw new Error('open failed')
    await updateProject(id, { status: 'active' })
    window.scrollTo({ top: 0 })
  })

  const confirmDelete = () => run('delete', async () => {
    await deleteProject(toDelete.id, user.id)
    setProjects(list => list.filter(p => p.id !== toDelete.id))
    setToDelete(null)
  })

  // The PDF library is large, so it only loads when someone asks for a report.
  const downloadReport = () => run('report', async () => {
    await (await import('../lib/generateReport')).downloadProgressReport(state)
    trackEvent('report_downloaded')
  })

  // The load failed and nothing was cached: offer a retry, never a guessed redirect.
  if (loadError) return <FullPageLoadError onRetry={retryLoad} stepName="dashboard" />
  // Wait until Supabase has confirmed setup is done, so the page never flashes before /start.
  if (projectStateLoading || projectsLoading || !onboardingResolved || linkedProject) return <DashboardPageSkeleton />
  if (!isOnboarded) return <Navigate to="/start" replace />

  const { stepsCompleted, stepsSkipped } = state
  const finished = stepsCompleted.some((done, i) => done && !stepsSkipped[i])
  const doneCount = stepsCompleted.filter(Boolean).length
  const next = nextStepIndex(stepsCompleted)
  const title = state.validatedTopic || state.roughTopic
  // Once the planning steps are done, the next thing to do is write.
  const writing = next === WRITE_BEFORE_STEP || (stepsSkipped[1] && next < WRITE_BEFORE_STEP)
  const others = projects.filter(p => p.id !== projectId)
  const course = [state.department, state.level && `${state.level} level`].filter(Boolean).join(', ')

  return (
    <div className="hm-page">
      <a href="#main" className="skip-to-content">Skip to main content</a>
      <DashTopBar plan={planName(features)} />

      <main id="main" className="fy-wrap hm-main">
        <section className="hm-now">
          <div className="hm-now__text">
            <p>{course || 'Your project'}</p>
            <h1>{title || 'Start with the topic you have in mind'}</h1>
          </div>
          <div className="hm-now__next">
            <div className="hm-meter" role="img" aria-label={`${doneCount} of ${STEPS.length} steps done or already yours`}>
              {STEPS.map((s, i) => <i key={s.key} className={stepsCompleted[i] ? 'is-done' : undefined} />)}
            </div>
            <p>{doneCount === STEPS.length ? 'All five steps done. Keep practising.' : writing ? (words ? `${words.toLocaleString()} words written so far` : 'Next: write your first chapter') : `Next: ${STEPS[next].todo.toLowerCase()}`}</p>
            {writing
              ? <Link to="/write" className="fy-btn fy-btn--white fy-btn--large">{words ? 'Continue writing' : 'Write my chapters'}</Link>
              : <button type="button" className="fy-btn fy-btn--white fy-btn--large" onClick={() => openStep(next)}>{STEPS[next].action}</button>}
          </div>
        </section>

        <div className="hm-grid">
          <section className="hm-card hm-grid__steps" aria-labelledby="steps-heading">
            <h2 id="steps-heading" className="fy-h3">Steps</h2>
            <ol className="hm-steps">
              {STEPS.map((step, i) => {
                const done = stepsCompleted[i]
                const open = canOpenStep(stepsCompleted, i)
                return (
                  <Fragment key={step.key}>
                  {i === WRITE_BEFORE_STEP && (
                    <li>
                      <Link to="/write" className={`hm-step hm-step--write${writing ? ' is-next' : ''}`}>
                        <span className="hm-step__mark"><Pen /></span>
                        <span className="hm-step__text"><b>Write your chapters</b>Type or import from Word, with an AI Supervisor beside you</span>
                        <span className="hm-step__state">{words ? `${words.toLocaleString()} words` : 'Open'}</span>
                      </Link>
                    </li>
                  )}
                  {i === SLIDES_BEFORE_STEP && (
                    <li>
                      <Link to="/slides" className="hm-step hm-step--write">
                        <span className="hm-step__mark"><Screen /></span>
                        <span className="hm-step__text"><b>Defence slides</b>PowerPoint slides from your chapters, with notes on what to say</span>
                        <span className="hm-step__state">Open</span>
                      </Link>
                    </li>
                  )}
                  <li>
                    <button type="button" disabled={!open} onClick={() => openStep(i)} className={`hm-step${done ? ' is-done' : i === next && !writing ? ' is-next' : ''}`}>
                      <span className="hm-step__mark">{done ? <Tick /> : i + 1}</span>
                      <span className="hm-step__text"><b>{step.name}</b>{step.todo}</span>
                      <span className="hm-step__state">{stepsSkipped[i] ? 'You have this' : done ? 'Done' : open ? 'Open' : `After step ${i}`}</span>
                    </button>
                  </li>
                  </Fragment>
                )
              })}
            </ol>
          </section>

          <div className="hm-side">
            <PlanCard features={features} runCounts={runCounts} loading={featuresLoading} onPaymentIssue={() => setIssueOpen(true)} />
            <section className="hm-card" aria-labelledby="report-heading">
              <h2 id="report-heading" className="fy-h3">Progress report</h2>
              <p className="fy-small hm-card__text">A PDF of your topic, outline and method to show your supervisor.</p>
              <button type="button" className="fy-btn fy-btn--line fy-btn--wide" onClick={downloadReport} disabled={!finished || busy === 'report'}>
                {busy === 'report' ? 'Making the PDF…' : finished ? 'Download PDF' : 'Finish a step first'}
              </button>
            </section>
          </div>

          <section className="hm-others" aria-labelledby="others-heading">
            <div className="hm-others__head">
              <h2 id="others-heading" className="fy-h3">{others.length ? 'Other projects' : 'Changing your topic?'}</h2>
              <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={() => setAskNew(true)}>New project</button>
            </div>
            {others.length === 0 ? (
              <p className="hm-others__none">Start a new project and this one stays saved here.</p>
            ) : (
              <ul>
                {others.map(p => (
                  <li key={p.id} className="hm-row">
                    <div>
                      <b>{p.title || UNTITLED}</b>
                      <span>Step {stepNumber(p.current_step)} of {STEPS.length}, last opened {new Date(p.updated_at || p.created_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                    </div>
                    <button type="button" className="fy-btn fy-btn--quiet fy-btn--small" aria-label={`Delete ${p.title || UNTITLED}`} onClick={() => setToDelete(p)}>Delete</button>
                    <button type="button" className="fy-btn fy-btn--line fy-btn--small" aria-label={`Open ${p.title || UNTITLED}`} disabled={busy === p.id} onClick={() => switchTo(p.id)}>{busy === p.id ? 'Opening…' : 'Open'}</button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>

      {askNew && <NewProjectModal busy={busy === 'new'} onClose={() => setAskNew(false)} onConfirm={createNew} />}
      {toDelete && <DeleteProjectModal title={toDelete.title || UNTITLED} busy={busy === 'delete'} onClose={() => setToDelete(null)} onConfirm={confirmDelete} />}
      {failedPayment && (
        <div className="fy-veil">
          <PaymentFailedBanner
            tier={failedPayment.tier} reference={failedPayment.reference} reason={failedPayment.reason}
            onRetry={retryFailedPayment} onDismiss={() => setFailedPayment(null)}
          />
        </div>
      )}
      <PaymentIssueModal isOpen={issueOpen} onClose={() => setIssueOpen(false)} />
    </div>
  )
}
