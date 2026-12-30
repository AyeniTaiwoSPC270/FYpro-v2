import { useState, useRef, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { adviseMethodology, handleApiError, logFailure } from '../../services/api'
import { checkAndRecord, refundRun, useRunLimit } from '../../hooks/useRunLimit'
import { usePaidFeatures } from '../../hooks/usePaidFeatures'
import { useApp } from '../../context/AppContext'
import { showToast } from '../../components/Toast'
import ApiErrorBox from '../../components/ApiErrorBox'
import { HaveThis, StepHead, Working, LimitNote } from '../shell/StepParts'
import { useProjectState } from '../../hooks/useProjectState'
import FeedbackThumbs from '../../components/feedback/FeedbackThumbs'
import { markStepComplete } from '../../lib/progress'
import { trackEvent } from '../../lib/analytics'
import { useUser } from '../../hooks/useUser'
import { METHODS } from '../../data/stages'
import { notifyStepCompleted } from '../../lib/notifications'

const FITS = {
  strong:   { tone: 'good', label: 'Fits well' },
  moderate: { tone: 'mid',  label: 'Could work' },
  weak:     { tone: 'bad',  label: 'Poor fit' },
}

const MA_LOADING_MESSAGES = [
  'Comparing the three approaches',
  'Matching them to your topic',
  'Almost done',
]

export default function MethodologyAdvisor() {
  const { state, studentContext, set } = useApp()
  const { saveStep, haveAlready, projectId } = useProjectState()
  const navigate = useNavigate()
  const { features, loading: featuresLoading } = usePaidFeatures()
  const { user } = useUser()

  const { isOverLimit } = useRunLimit(features, featuresLoading)
  const maOverLimit = isOverLimit('methodology_advisor')

  // ── MA state — seed from persisted context on remount ─────────────────────
  const [maHasSubmitted, setMaHasSubmitted]           = useState(false)
  const [maSection, setMaSection]                     = useState(state.methodology ? 'result' : 'input')
  const [maData, setMaData]                           = useState(state.methodology || null)
  const [maError, setMaError]                         = useState(null)
  const [maBtnDisabled, setMaBtnDisabled]             = useState(false)
  const [selectedMethodology, setSelectedMethodology] = useState(state.chosenMethodology || state.methodology?.chosen_methodology || '')

  const [confirmDone, setConfirmDone]           = useState(state.stepsCompleted[2] || false)
  const maLoadingTimerRef = useRef(null)
  const maInflightRef     = useRef(false)
  const maTimedOutRef     = useRef(false)

  // Safety timeout: force-stop MA loading after 55s
  useEffect(() => {
    if (maSection === 'loading') {
      maTimedOutRef.current = false
      maLoadingTimerRef.current = setTimeout(() => {
        maTimedOutRef.current = true
        setMaSection('input')
        setMaBtnDisabled(false)
        setMaError('That took too long. Check your connection and try again.')
        refundRun('methodology_advisor')
      }, 55000)
    } else {
      clearTimeout(maLoadingTimerRef.current)
    }
    return () => clearTimeout(maLoadingTimerRef.current)
  }, [maSection])

  // ── MA handlers ────────────────────────────────────────────────────────────

  async function handleAnalyse() {
    if (maInflightRef.current) return
    setMaError(null)
    maInflightRef.current = true
    setMaBtnDisabled(true)

    let allowed
    try {
      allowed = await checkAndRecord('methodology_advisor', features)
    } catch {
      maInflightRef.current = false
      setMaBtnDisabled(false)
      return
    }
    if (!allowed) {
      maInflightRef.current = false
      setMaBtnDisabled(false)
      return
    }

    trackEvent('workflow_step_started', { step: 'methodology_advisor' })
    setMaHasSubmitted(true)
    setMaSection('loading')

    adviseMethodology(studentContext, state.validatedTopic, state.chapterStructure, features)
      .then(data => {
        if (maTimedOutRef.current) return
        maInflightRef.current = false
        trackEvent('workflow_step_completed', { step: 'methodology_advisor' })
        setMaData(data)
        setMaSection('result')
        setMaBtnDisabled(false)
        saveStep('methodology_advisor', data, undefined, { suggestion: true })
      })
      .catch(err => {
        maInflightRef.current = false
        // If the 55s timer already fired it refunded the run — don't double it here.
        if (!maTimedOutRef.current) refundRun('methodology_advisor')
        logFailure('Methodology Advisor', err, state.validatedTopic || '')
        if (maTimedOutRef.current) return
        setMaSection('input')
        if (!handleApiError(err, msg => {
          setMaError(msg)
          if (!msg) setMaBtnDisabled(false)
        })) {
          setMaBtnDisabled(false)
          setMaError('That did not work. Check your connection and try again.')
        }
      })
  }

  async function handleHaveMethod(method) {
    setMaError(null)
    setMaBtnDisabled(true)
    try {
      await haveAlready({ method })
      navigate('/write')
    } catch {
      setMaError('Your method was not saved. Check your connection and try again.')
      setMaBtnDisabled(false)
    }
  }

  async function handleConfirm() {
    if (!maData || !selectedMethodology) return
    const isFirstMethodologyCompletion = !state.stepsCompleted[2]
    const updatedStepsCompleted = [...state.stepsCompleted]
    updatedStepsCompleted[2] = true
    set({
      methodology: maData,
      chosenMethodology: selectedMethodology,
      stepsCompleted: updatedStepsCompleted,
      stepsSkipped: state.stepsSkipped.map((was, i) => was && i !== 2),
    })
    await saveStep('methodology_advisor', { ...maData, chosen_methodology: selectedMethodology })
    markStepComplete('methodology_advisor')
    if (isFirstMethodologyCompletion) notifyStepCompleted(user?.id, 'methodology_advisor', 2).catch(() => {})
    showToast('Method saved')

    setConfirmDone(true)
  }

  if (maSection === 'loading' && maHasSubmitted) {
    return <div className="st"><StepHead title="Working out your method" /><Working messages={MA_LOADING_MESSAGES} /></div>
  }

  if (maSection === 'result' && maData) {
    return (
      <div className="st">
        <div className="st-lead">
          <h1>{maData.recommended} fits your topic best</h1>
          <p>{maData.recommended_reason}</p>
        </div>

        <div className="st-options" id="ma-options-list">
          {(maData.options || []).map(option => {
            const fit = FITS[(option.fit_score || '').toLowerCase()] ?? FITS.moderate
            const picked = option.methodology === selectedMethodology
            return (
              <section key={option.methodology} className={`st-option${picked ? ' is-picked' : ''}`}>
                <div className="st-option__top">
                  <h2>{option.methodology}</h2>
                  <span className={`st-tag st-tag--${fit.tone}`}>{fit.label}</span>
                </div>
                <p>{option.explanation}</p>
                <h3>How you would collect data</h3>
                <ul className="st-list">{(option.data_collection || []).map((method, i) => <li key={i}>{method}</li>)}</ul>
                <h3>What you would use</h3>
                <ul className="st-list">{(option.instruments || []).map((tool, i) => <li key={i}>{tool.name}. {tool.access}</li>)}</ul>
                <h3>What you give up</h3>
                <p>{option.trade_offs}</p>
                <button type="button" className={`fy-btn ${picked ? 'fy-btn--blue' : 'fy-btn--line'}`} aria-pressed={picked} onClick={() => setSelectedMethodology(option.methodology)}>
                  {picked ? 'Chosen' : `Choose ${option.methodology}`}
                </button>
              </section>
            )
          })}
        </div>

        {maData.defense_answer_template && (
          <section className="st-card">
            <h2>When they ask “Why this method?”</h2>
            <p>Put this in your own words and practise saying it.</p>
            <p className="fy-note" style={{ marginTop: 16 }}>{maData.defense_answer_template}</p>
          </section>
        )}

        {maData.watch_out && (
          <section className="st-card">
            <h2>What examiners attack</h2>
            <p>{maData.watch_out}</p>
          </section>
        )}

        <div className="st-actions">
          <button type="button" id="btn-confirm-method" className={`fy-btn fy-btn--large ${confirmDone ? 'fy-btn--line' : 'fy-btn--blue'}`} onClick={handleConfirm} disabled={!selectedMethodology}>
            {selectedMethodology ? `Save ${selectedMethodology}` : 'Choose one above to save it'}
          </button>
          {confirmDone && <Link to="/write" className="fy-btn fy-btn--blue fy-btn--large">Write my chapters</Link>}
        </div>
        <FeedbackThumbs feature="methodology_advisor" contextId={projectId || undefined} />
      </div>
    )
  }

  return (
    <div className="st">
      <StepHead title="Choose a method you can defend">
        See how quantitative, qualitative and mixed methods would each work for your topic, and what you give up with each. You make the final choice.
      </StepHead>
      <div className="st-card st-form">
        <div>
          <h2>Your topic</h2>
          <p className="st-topic">{state.validatedTopic || state.roughTopic}</p>
        </div>
        <ApiErrorBox error={maError} onRetry={handleAnalyse} />
        {maOverLimit
          ? <LimitNote stepKey="methodology_advisor" features={features} />
          : <button type="button" id="btn-analyse" className="fy-btn fy-btn--blue fy-btn--large" onClick={handleAnalyse} disabled={maBtnDisabled}>Compare methods</button>}
        <HaveThis title={state.stepsSkipped[2] ? `You are using ${state.chosenMethodology}. Change it to:` : 'Already have a method?'}>
          {METHODS.filter(m => !(state.stepsSkipped[2] && m === state.chosenMethodology)).map(m => <button key={m} type="button" className="fy-btn fy-btn--line" onClick={() => handleHaveMethod(m)} disabled={maBtnDisabled}>{m}</button>)}
        </HaveThis>
      </div>
    </div>
  )
}
