import { useState, useRef, useEffect } from 'react'
import { buildChapters, handleApiError, logFailure } from '../../services/api'
import { checkAndRecord, refundRun, useRunLimit } from '../../hooks/useRunLimit'
import { usePaidFeatures } from '../../hooks/usePaidFeatures'
import { useApp } from '../../context/AppContext'
import { showToast } from '../../components/Toast'
import { useProjectState } from '../../hooks/useProjectState'
import LiteratureMap from '../literatureMap/LiteratureMap'
import ApiErrorBox from '../../components/ApiErrorBox'
import { HaveThis, StepHead, Working, LimitNote } from '../shell/StepParts'
import FeedbackThumbs from '../../components/feedback/FeedbackThumbs'
import { markStepComplete } from '../../lib/progress'
import { trackEvent } from '../../lib/analytics'
import { plannedWords, pagesFor, ASSUMED_WORDS, WORDS_PER_PAGE } from './words.js'
import { useUser } from '../../hooks/useUser'
import { notifyStepCompleted } from '../../lib/notifications'

const TOO_SHORT = {
  words: 'Enter 5,000 words or more, or leave the box empty.',
  pages: `Enter ${Math.ceil(5000 / WORDS_PER_PAGE)} pages or more, or leave the box empty.`,
}

const LOADING_MESSAGES = [
  'Laying out your chapters',
  'Sharing the words between them',
  'Almost done',
]

// What the number in the box comes to, in the other measure.
function lengthHint(typed, unit) {
  const planned = plannedWords(typed, unit)
  if (!planned) return TOO_SHORT[unit]
  if (planned.assumed) return `Don't know it? Leave this empty and we'll plan around ${ASSUMED_WORDS.toLocaleString()} words, about ${pagesFor(ASSUMED_WORDS)} pages.`
  return unit === 'pages'
    ? `About ${planned.words.toLocaleString()} words.`
    : `About ${pagesFor(planned.words)} pages of text. Pictures and tables add more.`
}

function ChapterRow({ chapter, idx, isOpen, isEditing, draft, onToggle, onEdit, onSave, onDraftChange }) {
  const points = chapter.key_content || []
  return (
    <li className="st-fold">
      <button type="button" className="st-fold__top" aria-expanded={isOpen} onClick={() => onToggle(idx)}>
        <span className="st-fold__num">{chapter.number ?? idx + 1}</span>
        <b>{chapter.title}</b>
        <small>{(chapter.word_count_target || 0).toLocaleString()} words</small>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6l5 5 5-5" /></svg>
      </button>
      {isOpen && (
        <div className="st-fold__body">
          {isEditing ? (
            <>
              <div className="fy-field">
                <label htmlFor={`title-${idx}`}>Chapter title</label>
                <input id={`title-${idx}`} className="fy-input" value={draft.title} onChange={e => onDraftChange('title', e.target.value)} />
              </div>
              <div className="fy-field">
                <label htmlFor={`question-${idx}`}>The question it answers</label>
                <textarea id={`question-${idx}`} className="fy-input" value={draft.core_question} onChange={e => onDraftChange('core_question', e.target.value)} />
              </div>
              <fieldset className="fy-field">
                <legend className="fy-label">What goes in it</legend>
                <div className="st-stack">
                  {draft.key_content.map((point, i) => (
                    <input key={i} className="fy-input" aria-label={`Point ${i + 1}`} value={point} onChange={e => onDraftChange('key_content', draft.key_content.map((old, j) => j === i ? e.target.value : old))} />
                  ))}
                </div>
              </fieldset>
              <div className="st-actions"><button type="button" className="fy-btn fy-btn--blue fy-btn--small" onClick={() => onSave(idx)}>Save chapter</button></div>
            </>
          ) : (
            <>
              <h3>The question it answers</h3>
              <p>{chapter.core_question}</p>
              <h3>What goes in it</h3>
              <ul className="st-list">{points.map((point, i) => <li key={i}>{point}</li>)}</ul>
              <div className="st-actions"><button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={() => onEdit(idx)}>Change this chapter</button></div>
            </>
          )}
        </div>
      )}
    </li>
  )
}

export default function ChapterArchitect() {
  const { state, studentContext, completeStep, navigateStep } = useApp()
  const { saveStep, haveAlready, projectId } = useProjectState()
  const { features, loading: featuresLoading } = usePaidFeatures()
  const { user } = useUser()

  const hasPaid = features.includes('student_pack') || features.includes('defense_pack') || features.includes('express_defense')
  const { isOverLimit } = useRunLimit(features, featuresLoading)
  const overLimit   = isOverLimit('chapter_architect')

  const restored = Boolean(state.chapterStructure)

  // ── Main card state ───────────────────────────────────────────────────────
  const [hasSubmitted, setHasSubmitted]     = useState(false)
  const [section, setSection]               = useState(restored ? 'result' : 'input')
  const [structureType, setStructureType]   = useState(state.structureType || 'standard-5')
  const [wordCount, setWordCount]           = useState(String(state.totalWordCount || (!state.chapterStructure?.assumed_words && state.chapterStructure?.total_word_count) || ''))
  // The box holds words or pages. What is saved is always words.
  const [unit, setUnit]                     = useState('words')
  const switchUnit = next => {
    if (next === unit) return
    const number = parseInt(wordCount, 10)
    if (number) setWordCount(String(next === 'pages' ? pagesFor(number) : number * WORDS_PER_PAGE))
    setUnit(next)
  }
  const [error, setError]                   = useState(null)
  const [resultError, setResultError]       = useState(null)
  const [btnDisabled, setBtnDisabled]       = useState(false)
  const [data, setData]                     = useState(restored ? state.chapterStructure : null)
  const [chapters, setChapters]             = useState(restored ? (state.chapterStructure?.chapters || []) : [])

  // ── Chapter accordion state ───────────────────────────────────────────────
  const [openChapters, setOpenChapters]   = useState({ 0: true })
  const [editingChapter, setEditingChapter] = useState(null)
  const [draft, setDraft]                 = useState(null)

  // Restore autosaved inputs on mount if form is empty
  useEffect(() => {
    if (wordCount) return
    try {
      const saved = localStorage.getItem('fypro_autosave_chapter_architect')
      if (saved) {
        const data = JSON.parse(saved)
        if (data.wordCount) setWordCount(data.wordCount)
        if (data.structureType) setStructureType(data.structureType)
      }
    } catch {}
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const loadingTimerRef   = useRef(null)
  const caInflightRef     = useRef(false)
  const regenInflightRef  = useRef(false)
  const caTimedOutRef     = useRef(false)

  // Safety timeout: force-stop main loading after 30s
  useEffect(() => {
    if (section === 'loading') {
      caTimedOutRef.current = false
      loadingTimerRef.current = setTimeout(() => {
        caTimedOutRef.current = true
        setSection('input')
        setBtnDisabled(false)
        setError('That took too long. Check your connection and try again.')
        refundRun('chapter_architect')
      }, 30000)
    } else {
      clearTimeout(loadingTimerRef.current)
    }
    return () => clearTimeout(loadingTimerRef.current)
  }, [section])


  function toggleChapter(idx) {
    setOpenChapters(prev => ({ ...prev, [idx]: !prev[idx] }))
  }

  function handleEditChapter(idx) {
    const { title, core_question, key_content } = chapters[idx]
    setDraft({ title: title || '', core_question: core_question || '', key_content: [...(key_content || [])] })
    setEditingChapter(idx)
  }

  // A field left empty keeps what was there before.
  function handleSaveChapter(idx) {
    setChapters(prev => prev.map((ch, i) => i !== idx ? ch : {
      ...ch,
      title:         draft.title.trim()         || ch.title,
      core_question: draft.core_question.trim() || ch.core_question,
      key_content:   draft.key_content.map((point, ki) => point.trim() || ch.key_content[ki] || ''),
    }))
    setEditingChapter(null)
  }

  // ── Generate chapters ─────────────────────────────────────────────────────

  async function handleGenerate() {
    if (caInflightRef.current) return
    const planned = plannedWords(wordCount, unit)
    if (!planned) {
      setError(TOO_SHORT[unit])
      return
    }
    const { words: wc, assumed } = planned
    setError(null)
    caInflightRef.current = true
    setBtnDisabled(true)

    let allowed
    try {
      allowed = await checkAndRecord('chapter_architect', features)
    } catch {
      caInflightRef.current = false
      setBtnDisabled(false)
      return
    }
    if (!allowed) {
      caInflightRef.current = false
      setBtnDisabled(false)
      return
    }

    trackEvent('workflow_step_started', { step: 'chapter_architect' })
    localStorage.setItem('fypro_autosave_chapter_architect', JSON.stringify({ wordCount, structureType }))
    setHasSubmitted(true)
    setSection('loading')

    buildChapters(studentContext, state.validatedTopic, structureType, wc, features)
      .then(reply => {
        const result = { ...reply, assumed_words: assumed }
        if (caTimedOutRef.current) return
        caInflightRef.current = false
        trackEvent('workflow_step_completed', { step: 'chapter_architect' })
        setData(result)
        setChapters(result.chapters || [])
        setOpenChapters({ 0: true })
        setEditingChapter(null)
        setResultError(null)
        setSection('result')
        setBtnDisabled(false)
        saveStep('chapter_architect', result, undefined, { suggestion: true })
      })
      .catch(err => {
        caInflightRef.current = false
        // If the 30s timer already fired it refunded the run — don't double it here.
        if (!caTimedOutRef.current) refundRun('chapter_architect')
        logFailure('Chapter Architect', err, state.validatedTopic || '')
        if (caTimedOutRef.current) return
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

  function handleRegenerate() {
    if (regenInflightRef.current) return
    regenInflightRef.current = true
    const planned = plannedWords(wordCount, unit)
    if (!planned) {
      regenInflightRef.current = false
      setResultError(TOO_SHORT[unit])
      return
    }
    const { words: wc, assumed } = planned
    setResultError(null)
    trackEvent('workflow_step_started', { step: 'chapter_architect', again: true })
    setHasSubmitted(true)
    setSection('loading')

    buildChapters(studentContext, state.validatedTopic, structureType, wc)
      .then(reply => {
        const result = { ...reply, assumed_words: assumed }
        if (caTimedOutRef.current) return
        regenInflightRef.current = false
        trackEvent('workflow_step_completed', { step: 'chapter_architect' })
        setData(result)
        setChapters(result.chapters || [])
        setOpenChapters({ 0: true })
        setEditingChapter(null)
        setSection('result')
        saveStep('chapter_architect', result, undefined, { suggestion: true })
      })
      .catch(err => {
        if (caTimedOutRef.current) return
        regenInflightRef.current = false
        logFailure('Chapter Architect', err, state.validatedTopic || '')
        setSection('result')
        if (!handleApiError(err, msg => setResultError(msg))) {
          setResultError('That did not work. Your outline has not changed.')
        }
      })
  }

  // ── Confirm ───────────────────────────────────────────────────────────────

  async function handleHaveChapters() {
    setError(null)
    setBtnDisabled(true)
    try {
      await haveAlready({ plan: true })
      navigateStep(2)
    } catch {
      setError('That was not saved. Check your connection and try again.')
      setBtnDisabled(false)
    }
  }

  async function handleConfirm() {
    if (!data) return
    const wc = parseInt(wordCount, 10) || 0
    const structure = { ...data, chapters }
    const isFirstChapterCompletion = !state.stepsCompleted[1]
    completeStep(1, { chapterStructure: structure, structureType, totalWordCount: wc })
    await saveStep('chapter_architect', structure)
    markStepComplete('chapter_architect')
    if (isFirstChapterCompletion) notifyStepCompleted(user?.id, 'chapter_architect', 1).catch(() => {})
    showToast('Outline saved')
  }

  if (section === 'loading' && hasSubmitted) {
    return <div className="st"><StepHead title="Planning your chapters" /><Working messages={LOADING_MESSAGES} /></div>
  }

  if (section === 'result' && data) {
    return (
      <div className="st">
        <StepHead title="Your chapter plan">{data.structure_note}</StepHead>
        <ApiErrorBox error={resultError} />
        {data.assumed_words && <p className="st-hint">We planned around {ASSUMED_WORDS.toLocaleString()} words, about {pagesFor(ASSUMED_WORDS)} pages, because you left this empty. Check what your department asks for.</p>}
        <ol className="st-folds">
          {chapters.map((chapter, idx) => (
            <ChapterRow
              key={idx} chapter={chapter} idx={idx} isOpen={!!openChapters[idx]} isEditing={editingChapter === idx} draft={draft}
              onToggle={toggleChapter} onEdit={handleEditChapter} onSave={handleSaveChapter}
              onDraftChange={(field, value) => setDraft(prev => ({ ...prev, [field]: value }))}
            />
          ))}
        </ol>
        <div className="st-actions">
          <button type="button" id="btn-confirm" className="fy-btn fy-btn--blue fy-btn--large" onClick={handleConfirm}>Use this plan</button>
          {!overLimit && <button type="button" id="btn-regenerate" className="fy-btn fy-btn--line fy-btn--large" onClick={handleRegenerate}>Make another one</button>}
        </div>
        <FeedbackThumbs feature="chapter_architect" contextId={projectId || undefined} />
        <LiteratureMap chapters={chapters} hasPaid={hasPaid} />
      </div>
    )
  }

  return (
    <div className="st">
      <StepHead title="Plan every chapter before you write">
        You get the question each chapter must answer, what goes in it, and how many words to give it.
      </StepHead>
      <div className="st-card st-form">
        <fieldset className="fy-field">
          <legend className="fy-label">Chapters</legend>
          <div className="fy-choices">
            {[['standard-5', 'The usual five'], ['custom', 'Let FYPro decide']].map(([value, label]) => (
              <label key={value} className="fy-choice">
                <input type="radio" name="structure" checked={structureType === value} onChange={() => setStructureType(value)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
          {structureType === 'standard-5' && <p className="st-hint">Introduction, Literature Review, Methodology, Results, Conclusion</p>}
        </fieldset>
        <div className="fy-field">
          <label htmlFor="ca-word-count">How long does your department ask for? (optional)</label>
          <div className="fy-choices">
            {[['words', 'Words'], ['pages', 'Pages']].map(([value, label]) => (
              <label key={value} className="fy-choice">
                <input type="radio" name="length-unit" checked={unit === value} onChange={() => switchUnit(value)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
          <input id="ca-word-count" className="fy-input" style={{ maxWidth: 220 }} type="number" inputMode="numeric" min="1" placeholder={unit === 'pages' ? String(pagesFor(ASSUMED_WORDS)) : String(ASSUMED_WORDS)} value={wordCount} onChange={e => setWordCount(e.target.value)} />
          <p className="st-hint">{lengthHint(wordCount, unit)}</p>
        </div>
        <ApiErrorBox error={error} onRetry={handleGenerate} />
        {overLimit
          ? <LimitNote stepKey="chapter_architect" features={features} />
          : <button type="button" id="btn-generate" className="fy-btn fy-btn--blue fy-btn--large" onClick={handleGenerate} disabled={btnDisabled}>Plan my chapters</button>}
        {!state.stepsCompleted[1] && (
          <HaveThis title="Already have your chapters?">
            <button type="button" className="fy-btn fy-btn--line" onClick={handleHaveChapters} disabled={btnDisabled}>Skip to my method</button>
          </HaveThis>
        )}
      </div>
    </div>
  )
}
