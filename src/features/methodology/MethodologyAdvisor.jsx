import { useState, useRef, useEffect } from 'react'
import { adviseMethodology, handleApiError, logFailure } from '../../services/api'
import { checkAndRecord, refundRun, useRunLimit } from '../../hooks/useRunLimit'
import { usePaidFeatures } from '../../hooks/usePaidFeatures'
import { useApp } from '../../context/AppContext'
import { showToast } from '../../components/Toast'
import ApiErrorBox from '../../components/ApiErrorBox'
import LoadingMessages from '../../components/LoadingMessages'
import Spinner from '../../components/Spinner'
import { useProjectState } from '../../hooks/useProjectState'
import FeedbackThumbs from '../../components/feedback/FeedbackThumbs'
import { markStepComplete } from '../../lib/progress'
import { trackEvent } from '../../lib/analytics'
import { useUser } from '../../hooks/useUser'
import { notifyStepCompleted } from '../../lib/notifications'

const MA_LOADING_MESSAGES = [
  'Evaluating research approaches...',
  'Matching methods to your topic...',
  'Almost done...',
]

export default function MethodologyAdvisor() {
  const { state, studentContext, navigateStep, set } = useApp()
  const { saveStep, projectId } = useProjectState()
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
  const [selectedMethodology, setSelectedMethodology] = useState(state.chosenMethodology || '')
  const [defenseRevealed, setDefenseRevealed]         = useState(false)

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
        setMaError('Request timed out. Please check your connection and try again.')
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
        setMaData(data)
        setMaSection('result')
        setMaBtnDisabled(false)
        saveStep('methodology_advisor', data)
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
          setMaError('Something went wrong. Please check your connection and try again.')
        }
      })
  }

  function handleSelectMethodology(methodology) {
    setSelectedMethodology(methodology)
  }

  function handleRevealDefense() {
    setDefenseRevealed(true)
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
    })
    await saveStep('methodology_advisor', { ...maData, chosen_methodology: selectedMethodology })
    markStepComplete('methodology_advisor')
    if (isFirstMethodologyCompletion) notifyStepCompleted(user?.id, 'methodology_advisor', 2).catch(() => {})
    showToast('Methodology confirmed ✓')

    setConfirmDone(true)
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  function normalizeFitKey(fitScore) {
    const k = (fitScore || 'moderate').toLowerCase()
    return (k === 'strong' || k === 'weak') ? k : 'moderate'
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  const options        = maData?.options || []
  const confirmEnabled = !!selectedMethodology

  return (
    <>
      {/* ── Methodology Advisor card ────────────────────────────────────────── */}
      <div className="ma-card" id="ma-card">

        {/* Input section */}
        <div
          id="ma-input-section"
          className={`ma-input-section ${maSection === 'input' ? 'tv-section--visible' : 'tv-section--hidden'}`}
        >
          <button className="fy-back-btn" onClick={() => navigateStep(1)}>
            ← Back to Chapter Architect
          </button>
          <p className="ma-step-label">Step 3: Methodology Advisor</p>
          <p className="ma-description">
            FYPro will analyse all three research paradigms for your specific topic — Quantitative,
            Qualitative, and Mixed Methods — and explain the trade-offs of each. FYPro will
            recommend one, but the final choice is yours.
          </p>
          <ApiErrorBox error={maError} onRetry={handleAnalyse} />
          <button
            id="btn-analyse"
            className="ma-btn-analyse"
            onClick={handleAnalyse}
            disabled={maBtnDisabled || maOverLimit}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, ...(maOverLimit ? { opacity: 0.5, cursor: 'not-allowed' } : {}) }}
          >
            {maBtnDisabled ? <><Spinner /> Working…</> : 'Analyse Methodology'}
          </button>
          {maOverLimit && (
            <p className="ma-error-text" style={{ marginTop: 8 }}>
              You've reached your limit for this feature. Start a new project or upgrade your plan.
            </p>
          )}

          {/* Empty state — shown before first generation */}
          {!maData && (
            <p style={{
              fontFamily: "'Public Sans', sans-serif",
              fontSize: '0.8125rem',
              color: 'var(--color-text-muted)',
              marginTop: '20px',
              lineHeight: 1.6,
              textAlign: 'center',
            }}>
              Select your research methodology above. FYPro will recommend data collection approaches,
              sample size guidance, and analysis techniques tailored to your topic and discipline.
            </p>
          )}
        </div>

        {/* Loading section */}
        {maSection === 'loading' && maHasSubmitted && (
          <div id="ma-loading-section" className="ma-loading-section tv-section--visible">
            <div className="skeleton-loader">
              <div className="skeleton-bar" style={{ width: '100%' }} />
              <div className="skeleton-bar" style={{ width: '75%' }} />
              <div className="skeleton-bar" style={{ width: '90%' }} />
              <div className="skeleton-bar" style={{ width: '60%' }} />
            </div>
            <LoadingMessages messages={MA_LOADING_MESSAGES} />
          </div>
        )}

        {/* Result section */}
        <div
          id="ma-result-section"
          className={`ma-result-section ${maSection === 'result' ? 'tv-section--visible' : 'tv-section--hidden'}`}
        >
          {maData && (
            <>
              {/* CLAUDE RECOMMENDS banner */}
              <div id="ma-rec-banner" className="ma-rec-banner">
                <p className="ma-rec-label">FYPro Recommends</p>
                <p id="ma-rec-name" className="ma-rec-name">{maData.recommended || ''}</p>
                <p id="ma-rec-reason" className="ma-rec-reason">{maData.recommended_reason || ''}</p>
              </div>

              {/* Methodology option cards — stacked vertically */}
              <div id="ma-options-list" className="ma-options-list">
                {options.map((option, idx) => {
                  const fitKey        = normalizeFitKey(option.fit_score)
                  const isRecommended = option.methodology === maData.recommended
                  const isSelected    = option.methodology === selectedMethodology
                  const isDimmed      = !!selectedMethodology && !isSelected

                  return (
                    <div
                      key={idx}
                      style={{ '--ma-card-delay': `${idx * 100}ms` }}
                      className={[
                        'ma-option-card',
                        isSelected ? 'ma-option-card--selected' : '',
                        isDimmed   ? 'ma-option-card--dimmed'   : '',
                      ].filter(Boolean).join(' ')}
                      data-methodology={option.methodology}
                    >
                      <div className="ma-option-header">
                        <p className="ma-option-name">{option.methodology}</p>
                        <span className={`ma-fit-badge ma-fit-badge--${fitKey}`}>
                          {option.fit_score}
                        </span>
                        {isRecommended && (
                          <span className="ma-recommended-tag">★ Recommended</span>
                        )}
                      </div>
                      <p className="ma-explanation">{option.explanation}</p>
                      <div>
                        <p className="ma-section-label">Data Collection</p>
                        <ul className="ma-data-list">
                          {(option.data_collection || []).map((method, mi) => (
                            <li key={mi}>{method}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <p className="ma-section-label">Instruments</p>
                        <ul className="ma-instruments-list">
                          {(option.instruments || []).map((inst, ii) => (
                            <li key={ii} className="ma-instrument-item">
                              <p className="ma-instrument-name">{inst.name}</p>
                              <p className="ma-instrument-access">{inst.access}</p>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <p className="ma-section-label">Trade-offs</p>
                        <p className="ma-trade-offs">{option.trade_offs}</p>
                      </div>
                      <button
                        className={`ma-btn-select${isSelected ? ' ma-btn-select--active' : ''}`}
                        onClick={() => handleSelectMethodology(option.methodology)}
                      >
                        {isSelected ? 'Selected ✓' : 'Select This Methodology'}
                      </button>
                    </div>
                  )
                })}
              </div>

              {/* Defense answer — below all option cards */}
              <div id="ma-defense-section" className="ma-defense-section">
                <p className="ma-bento-cell-label">Defense Answer</p>
                <p className="ma-defense-hint">
                  A word-for-word script to memorise and deliver if asked to justify your
                  methodology choice in your defense.
                </p>
                <div
                  id="ma-defense-body"
                  className={`ma-defense-body${defenseRevealed ? '' : ' ma-defense-body--blurred'}`}
                  aria-hidden={!defenseRevealed}
                >
                  <p id="ma-defense-text" className="ma-defense-text">
                    {maData.defense_answer_template || ''}
                  </p>
                </div>
                {!defenseRevealed && (
                  <button
                    id="btn-reveal-defense"
                    className="ma-btn-reveal"
                    onClick={handleRevealDefense}
                  >
                    Reveal Defense Answer
                  </button>
                )}
              </div>

              {/* Watch Out — below defense */}
              <div id="ma-watch-out" className="ma-watch-out-box">
                <p className="ma-watch-out-label">⚠ Watch Out</p>
                <p id="ma-watch-out-text" className="ma-watch-out-text">
                  {maData.watch_out || ''}
                </p>
              </div>

              <button
                id="btn-confirm-method"
                className="ma-btn-confirm"
                onClick={handleConfirm}
                disabled={!confirmEnabled}
              >
                Confirm Methodology
              </button>

              {confirmDone && (
                <button
                  className="ma-btn-continue"
                  style={{ marginTop: '12px' }}
                  onClick={() => navigateStep(3)}
                >
                  Continue to Project Reviewer →
                </button>
              )}

              <FeedbackThumbs feature="methodology_advisor" contextId={projectId || undefined} />
            </>
          )}
        </div>

      </div>
    </>
  )
}
