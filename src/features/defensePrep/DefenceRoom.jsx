import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../../lib/supabase'
import { SESSION_ENDED } from '../../services/api'
import Dialog from '../../components/Dialog'
import LoadingMessages from '../../components/LoadingMessages'
import {
  PANEL, QUESTIONS_PER_DEFENCE, ANSWERS_FOR_A_SCORE, MIN_ANSWER_WORDS, MAX_ANSWER_WORDS,
  countWords, trimToWords, examinerIndex,
} from '../../data/defence'
import { useDictation } from './useExaminerVoice'

const SCORING = ['Adding up your scores', 'Writing your feedback', 'Almost done']

function Turn({ turn, latest }) {
  if (turn.type === 'intro') return <p className="dr-intro">{turn.text}</p>
  if (turn.type === 'question') {
    return (
      <div className={`dr-question${latest ? ' is-latest' : ''}`}>
        <small>{PANEL[examinerIndex(turn.examiner)].name}</small>
        <p>{turn.text}</p>
      </div>
    )
  }
  return (
    <div className="dr-answer">
      <p>{turn.text}</p>
      {turn.scores?.length > 0 && (
        <ul>
          {turn.scores.map((s, i) => (
            <li key={i}><b>{PANEL[examinerIndex(s.examiner)].short}, {s.score ?? '?'}/10</b> {s.score_reasoning}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

// The old session is dropped first, or the sign-in page takes them for signed in and sends them straight back.
function SignInAgain() {
  async function go() {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
    window.location.assign(`/login?returnUrl=${encodeURIComponent(window.location.pathname + window.location.search)}`)
  }
  return <button type="button" className="fy-btn fy-btn--blue" onClick={go}>Sign in again</button>
}

const AUTO_SEND = 'fypro_auto_send'
const QUIET_MS = 2500   // long enough to think between two sentences
const COUNT_MS = 2000

export default function DefenceRoom({ turns, answered, phase, error, warned, examiner, draft, setDraft, onSend, onRetry, onFinish, onLeave, hasVoice, voiceOn, onToggleVoice, onListen }) {
  const [leaving, setLeaving] = useState(false)
  const [tooShort, setTooShort] = useState(false)
  const [listening, setListening] = useState(false)
  const scrollRef = useRef(null)
  const boxRef = useRef(null)
  const closeDialog = useCallback(() => setLeaving(false), [])

  const addWords = useCallback(words => setDraft(prev => trimToWords(`${prev.trimEnd()} ${words}`.trimStart())), [setDraft])
  // Off unless the student turns it on, and remembered on this device.
  const [autoSend, setAutoSend] = useState(() => localStorage.getItem(AUTO_SEND) === 'on')
  const [heard, setHeard] = useState(0)        // goes up each time speech comes in
  const [counting, setCounting] = useState(false)
  const stopWaiting = useCallback(() => { setHeard(0); setCounting(false) }, [])
  const onHeard = useCallback(() => { setHeard(n => n + 1); setCounting(false) }, [])
  const dictation = useDictation(addWords, setListening, onHeard)

  const words = countWords(draft)
  const canAnswer = phase === 'answer'

  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [])
  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }) }, [turns, phase, error])
  useEffect(() => { if (canAnswer) boxRef.current?.focus({ preventScroll: true }) }, [canAnswer])

  function send() {
    if (!canAnswer) return
    if (words < MIN_ANSWER_WORDS) { setTooShort(true); return }
    setTooShort(false)
    stopWaiting()
    dictation.stop()
    onSend(draft.trim())
  }

  // Quiet for a moment, then a short count they can stop, then it goes.
  const sendRef = useRef(send)
  useEffect(() => { sendRef.current = send })
  const ready = autoSend && canAnswer && heard > 0 && words >= MIN_ANSWER_WORDS
  useEffect(() => {
    if (!ready) return
    const timer = setTimeout(() => setCounting(true), QUIET_MS)
    return () => clearTimeout(timer)
  }, [ready, heard])
  useEffect(() => {
    if (!counting || !ready) return
    const timer = setTimeout(() => sendRef.current(), COUNT_MS)
    return () => clearTimeout(timer)
  }, [counting, ready])

  function toggleListening() {
    stopWaiting()
    // The examiner's voice would otherwise be heard as the answer.
    if (!listening) onListen?.()
    dictation.toggle()
  }

  function toggleAutoSend(on) {
    localStorage.setItem(AUTO_SEND, on ? 'on' : 'off')
    setAutoSend(on)
    stopWaiting()
  }

  const lastQuestion = turns.map(t => t.type).lastIndexOf('question')
  return createPortal(
    <div className="dr" role="dialog" aria-modal="true" aria-label="Defence Simulator">
      <header className="dr-top">
        <div className="dr-count">
          <b>Question {Math.min(answered + 1, QUESTIONS_PER_DEFENCE)} of {QUESTIONS_PER_DEFENCE}</b>
          <div className="dr-count__bar" aria-hidden="true">
            {Array.from({ length: QUESTIONS_PER_DEFENCE }, (_, i) => <i key={i} className={i < answered ? 'is-done' : undefined} />)}
          </div>
        </div>
        {hasVoice && <button type="button" className="dr-btn" aria-pressed={voiceOn} onClick={onToggleVoice}>{voiceOn ? 'Sound on' : 'Sound off'}</button>}
        <button type="button" className="dr-btn" onClick={() => setLeaving(true)} disabled={phase === 'scoring'}>End</button>
      </header>

      <div className="dr-scroll" ref={scrollRef}>
        <ul className="dr-panel" aria-label="Your panel">
          {PANEL.map((p, i) => (
            <li key={p.name} className={turns.length > 0 && i === examinerIndex(examiner) && phase !== 'scoring' ? 'is-asking' : undefined}>{p.short}</li>
          ))}
        </ul>
        <div className="dr-talk" aria-live="polite">
          {turns.map((turn, i) => <Turn key={turn.id} turn={turn} latest={i === lastQuestion} />)}
          {phase === 'thinking' && <p className="dr-thinking"><i /><i /><i /><span>{turns.length ? 'The panel is thinking' : 'The panel is reading your project'}</span></p>}
        </div>
      </div>

      <footer className="dr-foot">
        <div className="dr-foot__in">
          {phase === 'scoring' ? (
            <LoadingMessages messages={SCORING} />
          ) : phase === 'failed' ? (
            <div className="dr-failed" role="alert">
              <p>{error}</p>
              {error === SESSION_ENDED ? <SignInAgain /> : <button type="button" className="fy-btn fy-btn--blue" onClick={onRetry}>Try again</button>}
            </div>
          ) : (
            <>
              {error && <p className="fy-note fy-note--bad" role="alert">{error}</p>}
              {error === SESSION_ENDED && <SignInAgain />}
              {warned && !error && <p className="fy-note dr-warn">The panel is not satisfied so far. One more weak answer ends this early, so give a reason and an example.</p>}
              <textarea
                ref={boxRef} className="fy-input" rows={3} aria-label="Your answer" placeholder="Answer the way you would in the room"
                value={draft} disabled={!canAnswer}
                onChange={e => { stopWaiting(); setDraft(trimToWords(e.target.value)) }}
                onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); send() } }}
              />
              <div className="dr-send">
                <span className={tooShort && words < MIN_ANSWER_WORDS ? 'is-bad' : undefined} role="status">
                  {tooShort && words < MIN_ANSWER_WORDS
                    ? `Say a bit more. You need at least ${MIN_ANSWER_WORDS} words.`
                    : `${words} of ${MAX_ANSWER_WORDS} words`}
                </span>
                {dictation.supported && (
                  <button type="button" className="fy-btn fy-btn--line" aria-pressed={listening} disabled={!canAnswer} onClick={toggleListening}>
                    {listening ? 'Stop' : 'Speak'}
                  </button>
                )}
                <button type="button" className="fy-btn fy-btn--blue" disabled={!canAnswer || words === 0} onClick={send}>Send answer</button>
              </div>
              {dictation.supported && (counting && ready ? (
                <div className="dr-auto" role="status">
                  <span>Sending your answer…</span>
                  <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={stopWaiting}>Not yet</button>
                </div>
              ) : (
                <label className="dr-auto">
                  <input type="checkbox" checked={autoSend} onChange={e => toggleAutoSend(e.target.checked)} />
                  <span>Send when I stop talking</span>
                </label>
              ))}
            </>
          )}
        </div>
      </footer>

      {leaving && (answered >= ANSWERS_FOR_A_SCORE ? (
        <Dialog title="End and see your score?" onClose={closeDialog}>
          <p>You have answered {answered} of {QUESTIONS_PER_DEFENCE}. Your score will come from those answers.</p>
          <div className="fy-dialog__row">
            <button type="button" className="fy-btn fy-btn--line" onClick={closeDialog}>Keep going</button>
            <button type="button" className="fy-btn fy-btn--blue" onClick={() => { closeDialog(); onFinish() }}>See my score</button>
          </div>
        </Dialog>
      ) : (
        <Dialog title="Leave without a score?" onClose={closeDialog}>
          <p>You need at least {ANSWERS_FOR_A_SCORE} answers to get a score and feedback.</p>
          <div className="fy-dialog__row">
            <button type="button" className="fy-btn fy-btn--line" onClick={onLeave}>Leave</button>
            <button type="button" className="fy-btn fy-btn--blue" onClick={closeDialog}>Keep going</button>
          </div>
        </Dialog>
      ))}
    </div>,
    document.body
  )
}
