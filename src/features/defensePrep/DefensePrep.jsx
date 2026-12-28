import { useState, useRef, useEffect } from 'react'
import { detectRedFlags, startPanel, answerPanel, panelVerdict, finalizeDefense, handleApiError, logFailure } from '../../services/api'
import { checkAndRecord, refundRun, useRunLimit } from '../../hooks/useRunLimit'
import { usePaidFeatures } from '../../hooks/usePaidFeatures'
import { useProjectState } from '../../hooks/useProjectState'
import { useUser } from '../../hooks/useUser'
import { useApp } from '../../context/AppContext'
import { PANEL, ANSWERS_FOR_A_SCORE, isWeakAnswer, QUESTIONS_PER_DEFENCE, whatHappensNext, nextQuestion, withExaminerMarks } from '../../data/defence'
import { markStepComplete, markDefenseSimulatorRun } from '../../lib/progress'
import { notifyStepCompleted } from '../../lib/notifications'
import { trackEvent } from '../../lib/analytics'
import { supabase } from '../../lib/supabase'
import { showToast } from '../../components/Toast'
import ApiErrorBox from '../../components/ApiErrorBox'
import FeedbackThumbs from '../../components/feedback/FeedbackThumbs'
import PaidFeatureGate from '../../components/PaidFeatureGate'
import { StepHead, Working, LimitNote } from '../shell/StepParts'
import { shareOut } from '../write/reading'
import { useWritten } from '../write/useWritten'
import { useExaminerVoice } from './useExaminerVoice'
import DefenceRoom from './DefenceRoom'
import DefenceResults from './DefenceResults'
import { clearRoom, readRoom, saveRoom } from './savedRoom'
import PastSessions from './PastSessions'

const SCANNING = ['Reading your project', 'Looking for what a panel would attack', 'Almost done']
const NEXT_QUESTION_DELAY = 700
const READING_CHARS = 24000   // sent again with every answer, so it stays short

const asScore = value => Number.isFinite(Number(value)) ? Math.round(Number(value)) : null

export default function DefensePrep() {
  const { state, studentContext, navigateStep, set } = useApp()
  const { saveStep, projectId, ensureProject } = useProjectState()
  const { user } = useUser()
  const { features, loading: featuresLoading } = usePaidFeatures()
  const { isOverLimit } = useRunLimit(features, featuresLoading)
  const voice = useExaminerVoice()

  const isFree = !features.includes('defense_pack') && !features.includes('express_defense')
  const review = state.uploadedProject?.reviewData
  const { written } = useWritten(projectId, user?.id, state.chapterStructure?.chapters)
  const { redFlags, defenseSummary: summary } = state

  const [view, setView]             = useState('now')     // now | past
  const [scanning, setScanning]     = useState(false)
  const [error, setError]           = useState(null)
  const [practising, setPractising] = useState(false)     // chose to go again after a result
  const [finished, setFinished]     = useState([])        // this student's completed sessions, newest first
  const [trialUsed, setTrialUsed]   = useState(false)

  // The room
  const [roomOpen, setRoomOpen]   = useState(false)
  const [phase, setPhase]         = useState('thinking')  // thinking | answer | scoring | failed
  const [roomError, setRoomError] = useState(null)
  const [turns, setTurns]         = useState([])
  const [draft, setDraft]         = useState('')
  const [answered, setAnswered]   = useState(0)
  const [weak, setWeak]           = useState(0)
  const [examiner, setExaminer]   = useState(PANEL[0].name)
  const [voiceOn, setVoiceOn]     = useState(true)
  const [, setDiscarded]          = useState(0)       // redraws the page once a saved defence is thrown away
  const talk        = useRef(null)    // what the server needs back with every answer (services/api.js)
  const marks       = useRef([])
  const turnId      = useRef(0)
  const visitRef    = useRef(0)       // changes when the room closes, so late replies are dropped
  const scanRef     = useRef(0)
  const voiceOnRef  = useRef(true)
  const endedEarlyRef = useRef(false)

  // Finished defences decide three things: the history tab, the used free trial, and the certificate.
  useEffect(() => {
    if (!user?.id) return
    supabase
      .from('defense_sessions')
      .select('id, project_id')
      .eq('user_id', user.id)
      .eq('status', 'completed')
      .order('completed_at', { ascending: false })
      .then(({ data }) => { if (data) setFinished(data) })
  }, [user?.id])
  const here = finished.filter(s => s.project_id === projectId)
  const freeTryUsed = isFree && (trialUsed || finished.length > 0)

  // Kept while waiting for an answer or a score. While a reply is on its way the last copy stands, with the answer still typed.
  useEffect(() => {
    if (!roomOpen || !talk.current) return
    const finishing = phase === 'scoring' || (phase === 'failed' && marks.current.length > 0)
    if (phase !== 'answer' && !finishing) return
    saveRoom(user?.id, projectId, { talk: talk.current, turns, marks: marks.current, draft, answered: marks.current.length, weak, examiner, finishing, endedEarly: endedEarlyRef.current })
  }, [roomOpen, phase, turns, draft, weak, examiner, user?.id, projectId])
  const saved = roomOpen ? null : readRoom(user?.id, projectId)

  // The examiners read what is in the editor now, so their questions fit the latest version.
  const reading = () => (written?.length ? shareOut(written, READING_CHARS) : null)

  function toTop() {
    document.getElementById('main-content')?.scrollTo({ top: 0 })
  }

  // ── Weak-spot scan (paid plans only: the server refuses it on a free trial) ──
  async function scan() {
    setError(null)
    if (!await checkAndRecord('red_flag_detector', features).catch(() => false)) return
    const run = ++scanRef.current
    setScanning(true)
    const timer = setTimeout(() => {
      if (scanRef.current !== run) return
      scanRef.current++
      setScanning(false)
      setError('That took too long. Check your connection and try again.')
      refundRun('red_flag_detector')
    }, 30000)
    try {
      const { flags } = await detectRedFlags(
        studentContext, state.validatedTopic || '', state.methodology?.defense_answer_template || '', state.chapterStructure?.chapters || [], review || null, reading()
      )
      if (scanRef.current !== run) return
      set({ redFlags: flags })
      saveStep('red_flag_detector', { flags })
      toTop()
    } catch (err) {
      logFailure('Defence Simulator', err, state.validatedTopic || '')
      if (scanRef.current !== run) return
      refundRun('red_flag_detector')
      handleApiError(err, setError)
    } finally {
      clearTimeout(timer)
      if (scanRef.current === run) setScanning(false)
    }
  }

  // ── The defence ─────────────────────────────────────────────────────────────

  // The certificate reads its score from this row, so it has to exist before the first answer.
  async function createSession() {
    try {
      const pid = projectId || await ensureProject()
      if (!user || !pid) return null
      const { data } = await supabase
        .from('defense_sessions')
        .insert({ project_id: pid, user_id: user.id, examiner_persona: 'external_examiner', status: 'in_progress', turns_count: 0 })
        .select('id')
        .single()
      return data?.id ?? null
    } catch {
      return null
    }
  }

  function addTurn(turn) {
    const id = turnId.current++
    setTurns(prev => [...prev, { id, ...turn }])
    return id
  }

  function ask(name, text) {
    setExaminer(name)
    addTurn({ type: 'question', examiner: name, text })
    setPhase('answer')
    if (!isFree && voiceOnRef.current) voice.speak(text, name)
  }

  function closeRoom() {
    visitRef.current++
    voice.stop()
    setRoomOpen(false)
    set({ defenseStarted: false })
  }

  // Nothing is counted again: this is the same defence.
  function resume() {
    const room = readRoom(user?.id, projectId)
    if (!room) return
    visitRef.current++
    talk.current = room.talk
    marks.current = room.marks
    turnId.current = room.turns.reduce((next, t) => Math.max(next, t.id + 1), 0)
    setTurns(room.turns)
    setDraft(room.draft)
    setAnswered(room.answered)
    setWeak(room.weak)
    setExaminer(room.examiner)
    setRoomError(null)
    setPhase('answer')
    setRoomOpen(true)
    set({ defenseStarted: true })
    if (room.finishing) finish(room.endedEarly)
  }

  async function start() {
    setError(null)
    if (!await checkAndRecord('defense_simulator', features).catch(() => false)) return
    trackEvent('workflow_step_started', { step: 'defense_prep' })
    trackEvent('defense_simulator_started')
    const visit = ++visitRef.current
    talk.current = null
    marks.current = []
    setTurns([])
    setDraft('')
    setAnswered(0)
    setWeak(0)
    setRoomError(null)
    setPhase('thinking')
    setRoomOpen(true)
    set({ defenseStarted: true })

    try {
      const sessionId = await createSession()
      const { parsed, talk: opened } = await startPanel({ studentCtx: studentContext, redFlags: redFlags || [], uploadedReview: review, writing: reading() }, sessionId)
      if (visitRef.current !== visit) return
      talk.current = opened
      if (parsed.panel_intro) addTurn({ type: 'intro', text: parsed.panel_intro })
      ask(parsed.opening_examiner || PANEL[0].name, parsed.question || '')
    } catch (err) {
      if (visitRef.current !== visit) return   // left while waiting: leave() gave the run back
      refundRun('defense_simulator')
      if (err.code === 'FREE_TRIAL_USED') { setTrialUsed(true); closeRoom(); return }
      logFailure('Defence Simulator', err, state.validatedTopic || '')
      setPhase('failed')
      handleApiError(err, setRoomError)
    }
  }

  async function send(answer) {
    const visit = visitRef.current
    const count = answered + 1
    voice.stop()
    setRoomError(null)
    setDraft('')
    setPhase('thinking')
    const id = addTurn({ type: 'answer', text: answer, scores: null })

    let reply
    try {
      reply = await answerPanel(talk.current, answer)
    } catch (err) {
      logFailure('Defence Simulator', err, state.validatedTopic || '')
      if (visitRef.current !== visit) return
      // Nothing was marked, so put the answer back and let them send it again.
      setTurns(prev => prev.filter(t => t.id !== id))
      setDraft(answer)
      setPhase('answer')
      if (err.code === 'FREE_TRIAL_USED') setRoomError('You have used up your free try. The Defence Plan gives you 5 defences a day.')
      else handleApiError(err, setRoomError)
      return
    }
    if (visitRef.current !== visit) return

    const { parsed } = reply
    const weakAnswers = weak + (isWeakAnswer(parsed.scores) ? 1 : 0)
    talk.current = reply.talk
    marks.current = [...marks.current, parsed.scores]
    setTurns(prev => prev.map(t => t.id === id ? { ...t, scores: parsed.scores } : t))
    setAnswered(count)
    setWeak(weakAnswers)

    const next = whatHappensNext({ answered: count, weakAnswers })
    if (next !== 'next-question') { finish(next === 'stopped-early'); return }
    setTimeout(() => {
      if (visitRef.current !== visit) return
      ask(parsed.next_examiner || PANEL[0].name, nextQuestion(parsed.next_examiner_reaction, parsed.next_question))
    }, NEXT_QUESTION_DELAY)
  }

  async function finish(endedEarly = false) {
    const visit = visitRef.current
    endedEarlyRef.current = endedEarly
    voice.stop()
    setRoomError(null)
    setPhase('scoring')
    const { sessionId } = talk.current
    try {
      const data = await panelVerdict(talk.current)
      // The certificate uses the server's score, worked out from saved turns. Show the same number here.
      const final = sessionId
        ? await finalizeDefense(sessionId).catch(err => { console.warn('[defense] finalize-defense failed:', err.message); return null })
        : null
      if (visitRef.current !== visit) return
      const score = asScore(final?.score) ?? asScore(data.panel_score) ?? 0
      const result = { ...data, verdicts: withExaminerMarks(data.verdicts, marks.current), panel_score: score, ended_early: endedEarly }

      trackEvent('defense_simulator_completed', { score, examiner: 'three_examiner_panel', passed: score >= 7 })
      const isFirst = !state.stepsCompleted[4]
      set({ stepsCompleted: state.stepsCompleted.map((done, i) => i === 4 || done), defenseSummary: result, currentStep: 4 })
      saveStep('defense_prep', result)
      markStepComplete('defense_prep').then(() => markDefenseSimulatorRun())
      if (isFirst) notifyStepCompleted(user?.id, 'defense_prep', 4).catch(() => {})

      if (final) setFinished(prev => [{ id: sessionId, project_id: projectId }, ...prev])
      if (isFree) setTrialUsed(true)
      clearRoom()
      showToast('Defence finished')
      setPractising(false)
      closeRoom()
      toTop()
    } catch (err) {
      logFailure('Defence Simulator', err, state.validatedTopic || '')
      if (visitRef.current !== visit) return
      setPhase('failed')
      setRoomError('Your answers are safe, but your score did not come back. Try again.')
    }
  }

  function leave() {
    trackEvent('defense_left_early', { answers: answered })
    // Nothing was answered, so it does not count as a run. A failed start was given back already.
    if (answered === 0 && phase !== 'failed') refundRun('defense_simulator')
    clearRoom()
    closeRoom()
  }

  function toggleVoice() {
    voiceOnRef.current = !voiceOnRef.current
    setVoiceOn(voiceOnRef.current)
    if (!voiceOnRef.current) voice.stop()
  }

  // ── Screens ─────────────────────────────────────────────────────────────────

  if (featuresLoading) return <Working messages={['Opening']} />
  if (scanning) return <div className="st"><StepHead title="Finding your weak spots" /><Working messages={SCANNING} /></div>

  const startButton = isOverLimit('defense_simulator')
    ? <LimitNote stepKey="defense_simulator" features={features} />
    : <button type="button" id="btn-start-defence" className="fy-btn fy-btn--blue fy-btn--large" onClick={start}>Start the defence</button>

  function renderNow() {
    if (saved) {
      return (
        <div className="dr-intro-card">
          <h1>Your defence is still open</h1>
          <p>{saved.finishing ? 'You answered the last question. Carry on to get your score.' : `You have answered ${saved.answered} of ${QUESTIONS_PER_DEFENCE} questions. Carry on from where you stopped.`}</p>
          <div className="st-actions">
            <button type="button" id="btn-resume-defence" className="fy-btn fy-btn--blue fy-btn--large" onClick={resume}>Carry on</button>
            <button type="button" className="fy-btn fy-btn--line fy-btn--large" onClick={() => { clearRoom(); setDiscarded(n => n + 1) }}>Discard it</button>
          </div>
        </div>
      )
    }
    if (summary && !practising) {
      return (
        <>
          <DefenceResults data={summary} topic={state.validatedTopic || ''} sessionId={here[0]?.id ?? null} />
          {isFree
            ? <PaidFeatureGate requiredPack="defense_pack" />
            : <div className="st-actions"><button type="button" className="fy-btn fy-btn--blue fy-btn--large" onClick={() => { setPractising(true); toTop() }}>Practise again</button></div>}
          <FeedbackThumbs feature="defense_simulator" contextId={projectId || undefined} />
        </>
      )
    }
    if (freeTryUsed) {
      return (
        <>
          <StepHead title="You have used your free defence">Get the Defence Plan to face the panel again, with voices.</StepHead>
          <PaidFeatureGate requiredPack="defense_pack" />
        </>
      )
    }
    if (!state.validatedTopic && !review) {
      return (
        <>
          <StepHead title="Give the panel something to ask about">The examiners need your topic before they can question you on it.</StepHead>
          <div className="st-actions"><button type="button" className="fy-btn fy-btn--blue fy-btn--large" onClick={() => navigateStep(0)}>Check my topic</button></div>
        </>
      )
    }
    return (
      <>
        <div className="dr-intro-card">
          <h1>{isFree ? 'Face the panel once, free' : 'Face the panel before the real one'}</h1>
          <p>Five questions about your own project. Each examiner listens to your answer and follows up. You need {ANSWERS_FOR_A_SCORE} answers to get a score, and 7 out of 10 earns a certificate.</p>
          <ul>{PANEL.map(p => <li key={p.name}><b>{p.name}</b>{p.line}</li>)}</ul>
          {!redFlags?.length && (isFree || isOverLimit('red_flag_detector')
            ? startButton
            : <button type="button" id="btn-scan" className="fy-btn fy-btn--blue fy-btn--large" onClick={scan}>Find my weak spots first</button>)}
        </div>
        <ApiErrorBox error={error} onRetry={isFree ? start : scan} />
        {isFree && (!state.chapterStructure || !state.methodology) && <p className="st-hint">The questions get sharper once you have done the chapter and method steps. You only get one free defence, so you may want to do those first.</p>}
        {redFlags?.length > 0 && (
          <>
            <section className="st-card">
              <h2>What they will go for</h2>
              <div className="st-notes">
                {redFlags.map((flag, i) => (
                  <div key={i} className="st-note st-note--bad">
                    <b>{flag.title}</b>
                    <p>{flag.description}</p>
                    {flag.likely_question && <p><strong>They could ask:</strong> {flag.likely_question}</p>}
                    {flag.advice && <p className="st-fix"><strong>Prepare:</strong> {flag.advice}</p>}
                  </div>
                ))}
              </div>
            </section>
            <div className="st-actions">
              {startButton}
              {!isFree && !isOverLimit('red_flag_detector') && <button type="button" className="fy-btn fy-btn--line fy-btn--large" onClick={scan}>Check for weak spots again</button>}
            </div>
          </>
        )}
      </>
    )
  }

  return (
    <div className="st">
      {here.length > 0 && (
        <div className="fy-choices" role="group" aria-label="Defence Simulator">
          <button type="button" className="dr-tab" aria-pressed={view === 'now'} onClick={() => setView('now')}>Defence</button>
          <button type="button" className="dr-tab" aria-pressed={view === 'past'} onClick={() => setView('past')}>Past defences</button>
        </div>
      )}
      {view === 'past' && here.length > 0 ? <PastSessions projectId={projectId} /> : renderNow()}

      {roomOpen && (
        <DefenceRoom
          turns={turns} answered={answered} phase={phase} error={roomError} warned={weak === 2} examiner={examiner}
          draft={draft} setDraft={setDraft} onSend={send} onFinish={() => finish()} onLeave={leave}
          onRetry={() => answered > 0 ? finish(endedEarlyRef.current) : start()}
          hasVoice={!isFree} voiceOn={voiceOn} onToggleVoice={toggleVoice} onListen={voice.stop}
        />
      )}
    </div>
  )
}
