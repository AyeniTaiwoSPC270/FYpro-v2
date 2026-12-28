import { useState, useEffect, useRef } from 'react'
import { validateTopic, handleApiError, logFailure } from '../../services/api'
import { checkAndRecord, refundRun, useRunLimit } from '../../hooks/useRunLimit'
import { usePaidFeatures } from '../../hooks/usePaidFeatures'
import { useApp } from '../../context/AppContext'
import { showToast } from '../../components/Toast'
import ApiErrorBox from '../../components/ApiErrorBox'
import { HaveThis, StepHead, Working, LimitNote } from '../shell/StepParts'
import { paperLine } from '../../lib/paperLine'
import { useProjectState } from '../../hooks/useProjectState'
import FeedbackThumbs from '../../components/feedback/FeedbackThumbs'
import { markStepComplete } from '../../lib/progress'
import { trackEvent } from '../../lib/analytics'
import { useUser } from '../../hooks/useUser'
import { notifyStepCompleted } from '../../lib/notifications'
import { keepCheck, knownAnswer } from './lastCheck.js'

const LOADING_MESSAGES = [
  'Reading your topic',
  'Looking for papers on it',
  'Checking if you can get the data',
  'Almost done',
]

const MAX_WORDS = 500

const VERDICTS = {
  'Researchable':     { tone: 'good', title: 'This topic works' },
  'Needs Refinement': { tone: 'mid',  title: 'Close, but it needs narrowing' },
  'Not Suitable':     { tone: 'bad',  title: 'This one will be hard to defend' },
}

export default function TopicValidator() {
  const { state, studentContext, completeStep, navigateStep, set } = useApp()
  const { saveStep, haveAlready, projectId, keepTopic } = useProjectState()
  const { features, loading: featuresLoading } = usePaidFeatures()
  const { user } = useUser()

  // If already completed, restore straight to result section
  const restored = Boolean(state.topicValidation)

  const [section, setSection]           = useState(restored ? 'result' : 'input')
  const [topic, setTopic]               = useState(state.roughTopic || state.validatedTopic || '')
  // The saved topic can arrive after the box has been drawn.
  const [seenRough, setSeenRough]       = useState(state.roughTopic)
  if (state.roughTopic !== seenRough) {
    setSeenRough(state.roughTopic)
    if (!topic) setTopic(state.roughTopic)
  }
  const [error, setError]               = useState(null)
  const [btnDisabled, setBtnDisabled]   = useState(false)
  const [data, setData]                 = useState(restored ? state.topicValidation : null)
  const [hasSubmitted, setHasSubmitted]  = useState(false)
  const [isEditing, setIsEditing]       = useState(false)
  const [editedTopic, setEditedTopic]   = useState('')

  const { isOverLimit } = useRunLimit(features, featuresLoading)
  const overLimit = isOverLimit('topic_validator')

  const loadingTimerRef = useRef(null)
  const inflightRef     = useRef(false)
  const timedOutRef     = useRef(false)

  // Restore autosaved input on mount if form is empty
  useEffect(() => {
    if (topic) return
    try {
      const saved = localStorage.getItem('fypro_autosave_topic_validator')
      if (saved) {
        const data = JSON.parse(saved)
        if (data.topic) setTopic(data.topic)
      }
    } catch {}
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Safety timeout: force-stop loading after 30s
  useEffect(() => {
    if (section === 'loading') {
      timedOutRef.current = false
      loadingTimerRef.current = setTimeout(() => {
        timedOutRef.current = true
        setSection('input')
        setBtnDisabled(false)
        setError('That took too long. Check your connection and try again.')
        refundRun('topic_validator')
      }, 30000)
    } else {
      clearTimeout(loadingTimerRef.current)
    }
    return () => clearTimeout(loadingTimerRef.current)
  }, [section])

  // ── Validate ──────────────────────────────────────────────────────────────
  async function handleValidate() {
    if (inflightRef.current) return
    const trimmed = topic.trim()
    if (!trimmed || trimmed.length < 5) {
      setError('Type your topic first, even if it is rough.')
      return
    }

    setError(null)
    // Our own suggestion, or the same words again: no need to ask the AI, and no run is used.
    const known = knownAnswer(trimmed, state.topicValidation)
    if (known) {
      set({ topicValidation: known })
      keepTopic(trimmed)
      setData(known)
      setIsEditing(false)
      setSection('result')
      saveStep('topic_validator', known, trimmed, { suggestion: true })
      return
    }
    inflightRef.current = true
    setBtnDisabled(true)

    let allowed
    try {
      allowed = await checkAndRecord('topic_validator', features)
    } catch {
      inflightRef.current = false
      setBtnDisabled(false)
      return
    }
    if (!allowed) {
      inflightRef.current = false
      setBtnDisabled(false)
      return
    }

    trackEvent('workflow_step_started', { step: 'topic_validator' })
    keepTopic(trimmed)
    localStorage.setItem('fypro_autosave_topic_validator', JSON.stringify({ topic: trimmed }))
    setHasSubmitted(true)
    setSection('loading')

    validateTopic(studentContext, trimmed, state.topicValidation)
      .then(answer => {
        if (timedOutRef.current) return
        inflightRef.current = false
        trackEvent('workflow_step_completed', { step: 'topic_validator' })
        const result = keepCheck(answer, trimmed, state.topicValidation)
        set({ topicValidation: result })
        setData(result)
        setSection('result')
        setBtnDisabled(false)
        saveStep('topic_validator', result, trimmed, { suggestion: true })
      })
      .catch(err => {
        inflightRef.current = false
        // If the 30s timer already fired it refunded the run — don't double it here.
        if (!timedOutRef.current) refundRun('topic_validator')
        logFailure('Topic Validator', err, topic.trim())
        if (timedOutRef.current) return
        setSection('input')
        if (!handleApiError(err, msg => {
          setError(msg)
          if (!msg) setBtnDisabled(false)
        })) {
          setBtnDisabled(false)
          setError('That did not work. Check your connection and try again.')
        }
      })
  }

  // ── Use This Topic ────────────────────────────────────────────────────────
  async function handleUseThisTopic() {
    const finalTopic = isEditing
      ? editedTopic.trim()
      : (data.refined_topic || '').trim()

    if (!finalTopic) return

    // Capture before completeStep flips stepsCompleted[0] to true
    const isFirstCompletion = !state.stepsCompleted[0]

    // Update AppContext + localStorage cache
    completeStep(0, { validatedTopic: finalTopic })
    await saveStep('topic_validator', { ...data, refined_topic: finalTopic }, topic.trim())
    markStepComplete('topic_validator')
    if (isFirstCompletion) notifyStepCompleted(user?.id, 'topic_validator', 0).catch(() => {})
    showToast('Topic saved')
  }

  // Their department has already said yes, so there is nothing to check.
  async function handleApproved() {
    const mine = topic.trim()
    if (mine.length < 5) { setError('Type your approved topic first.'); return }
    setError(null)
    setBtnDisabled(true)
    try {
      await haveAlready({ topic: mine })
      navigateStep(1)
    } catch {
      setError('Your topic was not saved. Check your connection and try again.')
      setBtnDisabled(false)
    }
  }

  // ── Select alternative ────────────────────────────────────────────────────
  function handleSelectAlternative(altTopic) {
    setTopic(altTopic)
    keepTopic(altTopic)
    setError(null)
    setSection('input')
  }

  function startAgain() {
    setIsEditing(false)
    setSection('input')
  }

  if (section === 'loading' && hasSubmitted) {
    return <div className="st"><StepHead title="Checking your topic" /><Working messages={LOADING_MESSAGES} /></div>
  }

  if (section === 'result' && data) {
    const verdict = VERDICTS[data.verdict] ?? { tone: 'mid', title: data.verdict }
    const works = data.verdict === 'Researchable'
    const problems = !works && Array.isArray(data.problems) ? data.problems.filter(p => typeof p === 'string') : []
    return (
      <div className="st">
        <div className={`st-lead st-lead--${verdict.tone}`}>
          <h1>{verdict.title}</h1>
          <p>{data.verdict_reason}</p>
        </div>

        <section className="st-card">
          <h2>{data.verdict === 'Not Suitable' ? 'A version that could work' : works ? 'Your topic' : 'Your topic, sharpened'}</h2>
          {isEditing ? (
            <textarea
              className="fy-input" style={{ marginTop: 14 }} rows={3} aria-label="Edit your topic" autoFocus
              value={editedTopic} onChange={e => setEditedTopic(e.target.value)}
            />
          ) : (
            <p className="st-topic">{data.refined_topic}</p>
          )}
          <p>{data.refined_explanation}</p>
          <div className="st-actions">
            <button type="button" id="btn-use" className="fy-btn fy-btn--blue" onClick={handleUseThisTopic}>Use this topic</button>
            {!isEditing && (
              <button type="button" className="fy-btn fy-btn--line" onClick={() => { setEditedTopic(data.refined_topic || ''); setIsEditing(true) }}>Edit it</button>
            )}
            <button type="button" className="fy-btn fy-btn--quiet" onClick={startAgain}>Check another topic</button>
          </div>
        </section>

        {problems.length > 0 && (
          <section className="st-card">
            <h2>What was wrong with the first version</h2>
            <ul className="st-list">{problems.map((problem, i) => <li key={i}>{problem}</li>)}</ul>
          </section>
        )}

        {data.alternatives?.length > 0 && data.verdict === 'Not Suitable' && (
          <section className="st-card">
            <h2>Other topics for your department</h2>
            <ul className="st-rows">
              {data.alternatives.map((alt, i) => (
                <li key={i}>
                  <b>{alt.topic}</b>
                  <p>{alt.explanation}</p>
                  <div className="st-actions" style={{ marginTop: 12 }}>
                    <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={() => handleSelectAlternative(alt.topic)}>Check this one</button>
                    {alt.difficulty && <span className="st-tag">{alt.difficulty}</span>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {data.papers?.length > 0 && (
          <section className="st-card">
            <h2>Papers close to your topic</h2>
            {data.sparse_literature && <p>There are not many. That can mean you have found a gap, so say so in Chapter One.</p>}
            <ul className="st-rows">
              {data.papers.map((paper, i) => <li key={i}><b>{paper.title}</b><small>{paperLine(paper)}</small></li>)}
            </ul>
          </section>
        )}

        <FeedbackThumbs feature="topic_validator" contextId={projectId || undefined} />
      </div>
    )
  }

  return (
    <div className="st">
      <StepHead title="Will your topic be accepted?">
        Type it the way you would say it to your supervisor. You will find out if it is too broad, if people have done it, and if you can get the data.
      </StepHead>
      <div className="st-card st-form">
        <div className="fy-field">
          <label htmlFor="tv-textarea">Your topic</label>
          <textarea
            id="tv-textarea" className="fy-input" rows={4} placeholder="Mobile money and savings among market traders in Mushin"
            value={topic} onChange={e => setTopic(e.target.value.split(/(\s+)/).slice(0, MAX_WORDS * 2 - 1).join(''))}
          />
          <span className="fy-small fy-muted">No topic yet? Type an area you like and we will suggest one.</span>
        </div>
        <ApiErrorBox error={error} onRetry={handleValidate} />
        {overLimit
          ? <LimitNote stepKey="topic_validator" features={features} />
          : <button type="button" id="btn-validate" className="fy-btn fy-btn--blue fy-btn--large" onClick={handleValidate} disabled={btnDisabled}>Check my topic</button>}
        <HaveThis title="Already approved?">
          <button type="button" className="fy-btn fy-btn--line" onClick={handleApproved} disabled={btnDisabled}>Use my topic as it is</button>
        </HaveThis>
      </div>
    </div>
  )
}
