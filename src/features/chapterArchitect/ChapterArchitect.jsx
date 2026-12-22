import { useState, useRef, useEffect } from 'react'
import { buildChapters, handleApiError, logFailure } from '../../services/api'
import { checkAndRecord, refundRun, useRunLimit } from '../../hooks/useRunLimit'
import { usePaidFeatures } from '../../hooks/usePaidFeatures'
import { useApp } from '../../context/AppContext'
import { showToast } from '../../components/Toast'
import { useProjectState } from '../../hooks/useProjectState'
import LiteratureMap from '../literatureMap/LiteratureMap'
import ApiErrorBox from '../../components/ApiErrorBox'
import LoadingMessages from '../../components/LoadingMessages'
import Spinner from '../../components/Spinner'
import FeedbackThumbs from '../../components/feedback/FeedbackThumbs'
import { markStepComplete } from '../../lib/progress'
import { trackEvent } from '../../lib/analytics'
import { useUser } from '../../hooks/useUser'
import { notifyStepCompleted } from '../../lib/notifications'

const CHAPTER_LOADING_MESSAGES = [
  'Building your chapter structure...',
  'Mapping content to your methodology...',
  'Almost done...',
]

const GENERIC_LOADING_MESSAGES = [
  'Generating your analysis...',
  'Reviewing the details...',
  'Almost done...',
]

const CHEVRON_PATH = 'M213.66,101.66l-80,80a8,8,0,0,1-11.32,0l-80-80A8,8,0,0,1,53.66,90.34L128,164.69l74.34-74.35a8,8,0,0,1,11.32,11.32Z'


function ProgressRing({ pct }) {
  const radius = 18
  const circumference = 2 * Math.PI * radius
  const offset = circumference * (1 - pct / 100)
  return (
    <svg className="ca-chapter-ring" width="44" height="44" viewBox="0 0 44 44"
      aria-label={`${pct}% of total word count`} role="img">
      <circle cx="22" cy="22" r={radius} fill="none" stroke="rgba(0, 0, 0,0.08)" strokeWidth="3.5" />
      <circle cx="22" cy="22" r={radius} fill="none" stroke="#1F3FA8" strokeWidth="3.5"
        strokeDasharray={circumference.toFixed(2)}
        strokeDashoffset={offset.toFixed(2)}
        strokeLinecap="round"
        transform="rotate(-90 22 22)" />
      <text x="22" y="26" textAnchor="middle" fontFamily="Public Sans, monospace"
        fontSize="8" fontWeight="500" fill="#1B1E24">{pct}%</text>
    </svg>
  )
}

function ChapterRow({ chapter, idx, isOpen, isEditing, editDraft, setBodyRef, onToggle, onEdit, onSave, onDraftChange }) {
  const numStr = String(chapter.number).padStart(2, '0')
  const pct    = chapter.word_count_percentage || 0

  function handleHeaderClick(e) {
    if (e.target.closest('.ca-btn-edit-chapter, .ca-btn-save-chapter')) return
    onToggle(idx)
  }

  function handleHeaderKeyDown(e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (!e.target.closest('.ca-btn-edit-chapter, .ca-btn-save-chapter')) onToggle(idx)
    }
  }

  return (
    <div className={`ca-chapter-row${isOpen ? ' ca-chapter-row--open' : ''}`} style={{ '--ca-row-delay': `${idx * 80}ms` }}>

      <div
        className="ca-chapter-header"
        role="button"
        tabIndex={0}
        aria-expanded={isOpen}
        onClick={handleHeaderClick}
        onKeyDown={handleHeaderKeyDown}
      >
        <span className="ca-chapter-num-bg" aria-hidden="true">{numStr}</span>

        {isEditing ? (
          <input
            type="text"
            className="ca-edit-input ca-edit-title"
            value={editDraft.title || ''}
            onChange={e => onDraftChange(idx, 'title', e.target.value)}
            onClick={e => e.stopPropagation()}
          />
        ) : (
          <p className="ca-chapter-title-text" data-field="title">{chapter.title}</p>
        )}

        <ProgressRing pct={pct} />

        <svg className="ca-chevron" xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 256 256" width="16" height="16" fill="currentColor" aria-hidden="true">
          <path d={CHEVRON_PATH} />
        </svg>
      </div>

      <div className="ca-chapter-body" ref={setBodyRef}>
        <div className="ca-chapter-body-inner">

          <p className="ca-body-label">Core Question</p>
          {isEditing ? (
            <textarea
              className="ca-edit-textarea"
              rows={3}
              value={editDraft.core_question || ''}
              onChange={e => onDraftChange(idx, 'core_question', e.target.value)}
            />
          ) : (
            <p className="ca-body-text" data-field="core_question">{chapter.core_question}</p>
          )}

          <p className="ca-body-label" style={{ marginTop: '14px' }}>Key Content</p>
          <ul className="ca-key-content-list" data-field="key_content">
            {isEditing
              ? (editDraft.key_content || []).map((point, ki) => (
                  <li key={ki} className="ca-content-item">
                    <input
                      type="text"
                      className="ca-edit-input"
                      value={point}
                      onChange={e => onDraftChange(idx, 'key_content', e.target.value, ki)}
                    />
                  </li>
                ))
              : (chapter.key_content || []).map((point, ki) => (
                  <li key={ki} className="ca-content-item">{point}</li>
                ))
            }
          </ul>

          <p className="ca-word-target">
            <span className="ca-word-count-val">{(chapter.word_count_target || 0).toLocaleString()}</span>
            {' words · '}
            <span className="ca-pct-val">{pct}%</span> of total
          </p>

          {isEditing
            ? (
              <button
                className="ca-btn-save-chapter"
                onClick={e => { e.stopPropagation(); onSave(idx) }}
              >
                Save Chapter
              </button>
            ) : (
              <button
                className="ca-btn-edit-chapter"
                onClick={e => { e.stopPropagation(); onEdit(idx) }}
              >
                Edit Chapter
              </button>
            )
          }

        </div>
      </div>
    </div>
  )
}

export default function ChapterArchitect() {
  const { state, studentContext, completeStep, navigateStep } = useApp()
  const { saveStep, projectId } = useProjectState()
  const { features, loading: featuresLoading } = usePaidFeatures()
  const { user } = useUser()

  const hasPaid = features.includes('student_pack') || features.includes('defense_pack') || features.includes('express_defense')
  const { isOverLimit } = useRunLimit(features, featuresLoading)
  const overLimit   = isOverLimit('chapter_architect')

  const restored = Boolean(state.stepsCompleted[1] && state.chapterStructure)

  // ── Main card state ───────────────────────────────────────────────────────
  const [hasSubmitted, setHasSubmitted]     = useState(false)
  const [section, setSection]               = useState(restored ? 'result' : 'input')
  const [structureType, setStructureType]   = useState(state.structureType || 'standard-5')
  const [wordCount, setWordCount]           = useState(state.totalWordCount ? String(state.totalWordCount) : '')
  const [wordCountShaking, setWordCountShaking] = useState(false)
  const [error, setError]                   = useState(null)
  const [resultError, setResultError]       = useState(null)
  const [btnDisabled, setBtnDisabled]       = useState(false)
  const [data, setData]                     = useState(restored ? state.chapterStructure : null)
  const [chapters, setChapters]             = useState(restored ? (state.chapterStructure?.chapters || []) : [])

  // ── Chapter accordion state ───────────────────────────────────────────────
  const [openChapters, setOpenChapters]   = useState({})
  const [editingChapter, setEditingChapter] = useState(null)
  const [editDrafts, setEditDrafts]       = useState({})
  const bodyRefs = useRef([])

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
        setError('Request timed out. Please check your connection and try again.')
        refundRun('chapter_architect')
      }, 30000)
    } else {
      clearTimeout(loadingTimerRef.current)
    }
    return () => clearTimeout(loadingTimerRef.current)
  }, [section])


  // After editing starts/stops, adjust maxHeight so animation stays smooth
  useEffect(() => {
    if (editingChapter !== null) {
      const el = bodyRefs.current[editingChapter]
      if (el) requestAnimationFrame(() => { el.style.maxHeight = el.scrollHeight + 'px' })
    }
  }, [editingChapter])

  // ── Accordion ─────────────────────────────────────────────────────────────

  function toggleChapter(idx) {
    const el = bodyRefs.current[idx]
    if (!el) return
    const isOpen = !!openChapters[idx]
    if (isOpen) {
      el.style.maxHeight = el.scrollHeight + 'px'
      el.getBoundingClientRect()
      el.style.maxHeight = '0'
    } else {
      el.style.maxHeight = el.scrollHeight + 'px'
    }
    setOpenChapters(prev => ({ ...prev, [idx]: !isOpen }))
  }

  function handleEditChapter(idx) {
    if (!openChapters[idx]) {
      const el = bodyRefs.current[idx]
      if (el) el.style.maxHeight = el.scrollHeight + 'px'
      setOpenChapters(prev => ({ ...prev, [idx]: true }))
    }
    setEditDrafts(prev => ({
      ...prev,
      [idx]: {
        title:         chapters[idx].title,
        core_question: chapters[idx].core_question,
        key_content:   [...(chapters[idx].key_content || [])],
      },
    }))
    setEditingChapter(idx)
  }

  function handleSaveChapter(idx) {
    const draft = editDrafts[idx]
    if (!draft) return
    setChapters(prev => prev.map((ch, i) => {
      if (i !== idx) return ch
      return {
        ...ch,
        title:         draft.title.trim()         || ch.title,
        core_question: draft.core_question.trim() || ch.core_question,
        key_content:   (draft.key_content || []).map((kc, ki) => kc.trim() || (ch.key_content[ki] || '')),
      }
    }))
    setEditingChapter(null)
    requestAnimationFrame(() => {
      const el = bodyRefs.current[idx]
      if (el) el.style.maxHeight = el.scrollHeight + 'px'
    })
  }

  function handleDraftChange(idx, field, value, keyIdx) {
    setEditDrafts(prev => {
      const draft = { ...prev[idx] }
      if (field === 'key_content') {
        const kc = [...(draft.key_content || [])]
        kc[keyIdx] = value
        draft.key_content = kc
      } else {
        draft[field] = value
      }
      return { ...prev, [idx]: draft }
    })
  }

  // ── Reset companion cards (called after every generate/regenerate) ─────────

  function resetCompanions() {
  }

  // ── Generate chapters ─────────────────────────────────────────────────────

  async function handleGenerate() {
    if (caInflightRef.current) return
    const wc = parseInt(wordCount, 10)
    if (!wc || wc < 5000) {
      setWordCountShaking(true)
      setError('Please enter a word count of at least 5,000 before generating.')
      return
    }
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
      .then(result => {
        if (caTimedOutRef.current) return
        caInflightRef.current = false
        setData(result)
        setChapters(result.chapters || [])
        setOpenChapters({})
        setEditingChapter(null)
        setEditDrafts({})
        setResultError(null)
        resetCompanions()
        setSection('result')
        setBtnDisabled(false)
        saveStep('chapter_architect', result)
        setTimeout(() => {
          document.getElementById('ca-result-section')
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }, 80)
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
          setError('Something went wrong. Please check your connection and try again.')
        }
      })
  }

  function handleRegenerate() {
    if (regenInflightRef.current) return
    regenInflightRef.current = true
    const wc = parseInt(wordCount, 10) || 0
    setResultError(null)
    setHasSubmitted(true)
    setSection('loading')

    buildChapters(studentContext, state.validatedTopic, structureType, wc)
      .then(result => {
        if (caTimedOutRef.current) return
        regenInflightRef.current = false
        setData(result)
        setChapters(result.chapters || [])
        setOpenChapters({})
        setEditingChapter(null)
        setEditDrafts({})
        resetCompanions()
        setSection('result')
        saveStep('chapter_architect', result)
        setTimeout(() => {
          document.getElementById('ca-result-section')
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }, 80)
      })
      .catch(err => {
        if (caTimedOutRef.current) return
        regenInflightRef.current = false
        logFailure('Chapter Architect', err, state.validatedTopic || '')
        setSection('result')
        if (!handleApiError(err, msg => setResultError(msg))) {
          setResultError('Regeneration failed. Your previous structure is still displayed.')
        }
      })
  }

  // ── Confirm ───────────────────────────────────────────────────────────────

  async function handleConfirm() {
    if (!data) return
    const wc = parseInt(wordCount, 10) || 0
    const structure = { ...data, chapters }
    const isFirstChapterCompletion = !state.stepsCompleted[1]
    completeStep(1, { chapterStructure: structure, structureType, totalWordCount: wc })
    await saveStep('chapter_architect', structure)
    markStepComplete('chapter_architect')
    if (isFirstChapterCompletion) notifyStepCompleted(user?.id, 'chapter_architect', 1).catch(() => {})
    showToast('Chapter structure confirmed ✓')
  }

  // ── Render ────────────────────────────────────────────────────────────────

  const showCompanions = section === 'result'

  return (
    <>
      {/* ── Chapter Architect card ──────────────────────────────────────────── */}
      <div className="ca-card" id="ca-card">

        {/* Input section */}
        <div id="ca-input-section" className={`ca-input-section ${section === 'input' ? 'tv-section--visible' : 'tv-section--hidden'}`}>
          <button className="fy-back-btn" onClick={() => navigateStep(0)}>
            ← Back to Topic Validator
          </button>
          <p className="ca-step-label">Step 2: Chapter Architect</p>
          <p className="ca-description">
            Choose a structure type, enter your total word count target, then let FYPro map out
            your chapters — each with a core question, content outline, and word allocation.
          </p>

          <div className="ca-form-group">
            <p className="ca-form-label">Structure Type</p>
            <div className="ca-structure-toggle" id="ca-structure-toggle">
              <button
                className={`ca-toggle-btn${structureType === 'standard-5' ? ' ca-toggle-btn--active' : ''}`}
                onClick={() => setStructureType('standard-5')}
              >
                Standard 5-Chapter
              </button>
              <button
                className={`ca-toggle-btn${structureType === 'custom' ? ' ca-toggle-btn--active' : ''}`}
                onClick={() => setStructureType('custom')}
              >
                Custom
              </button>
            </div>
            {structureType === 'standard-5' && (
              <p className="ca-toggle-hint" id="ca-toggle-hint">
                Intro → Literature Review → Methodology → Results &amp; Discussion → Conclusion
              </p>
            )}
          </div>

          <div className="ca-form-group">
            <p className="ca-form-label">Total Word Count Target</p>
            <input
              id="ca-word-count"
              className={`ca-word-count-input${wordCountShaking ? ' ca-input--shake' : ''}`}
              type="number"
              min="5000"
              placeholder="e.g. 15000"
              value={wordCount}
              onChange={e => setWordCount(e.target.value)}
              onAnimationEnd={() => setWordCountShaking(false)}
            />
          </div>

          <ApiErrorBox error={error} onRetry={handleGenerate} />

          <button
            id="btn-generate"
            className="ca-btn-generate"
            onClick={handleGenerate}
            disabled={btnDisabled || overLimit}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, ...(overLimit ? { opacity: 0.5, cursor: 'not-allowed' } : {}) }}
          >
            {btnDisabled ? <><Spinner /> Working…</> : 'Generate Chapters'}
          </button>
          {overLimit && (
            <p className="ca-error-text" style={{ marginTop: 8 }}>
              You've reached your limit for this feature. Start a new project or upgrade your plan.
            </p>
          )}

          {/* Empty state — shown before chapter structure is generated */}
          {!data && section === 'input' && (
            <div style={{ textAlign: 'center', padding: '24px 0 8px', color: 'var(--color-text-muted)' }}>
              <p style={{ fontFamily: "'Public Sans', sans-serif", fontSize: '0.875rem', lineHeight: 1.6, maxWidth: '420px', margin: '0 auto' }}>
                Your validated topic is ready. Generate your recommended chapter structure — FYPro will map out a research-appropriate outline based on your discipline.
              </p>
            </div>
          )}
        </div>

        {/* Loading section */}
        {section === 'loading' && hasSubmitted && (
          <div id="ca-loading-section" className="ca-loading-section tv-section--visible">
            <div className="skeleton-loader">
              <div className="skeleton-bar" style={{ width: '100%' }} />
              <div className="skeleton-bar" style={{ width: '75%' }} />
              <div className="skeleton-bar" style={{ width: '90%' }} />
              <div className="skeleton-bar" style={{ width: '60%' }} />
            </div>
            <LoadingMessages messages={CHAPTER_LOADING_MESSAGES} />
          </div>
        )}

        {/* Result section */}
        <div id="ca-result-section" className={`ca-result-section ${section === 'result' ? 'tv-section--visible' : 'tv-section--hidden'}`}>
          {data && (
            <>
              <p id="ca-structure-note" className="ca-structure-note">{data.structure_note || ''}</p>
              <ApiErrorBox error={resultError} />

              <div id="ca-chapters-list" className="ca-chapters-list">
                {chapters.map((chapter, idx) => (
                  <ChapterRow
                    key={idx}
                    chapter={chapter}
                    idx={idx}
                    isOpen={!!openChapters[idx]}
                    isEditing={editingChapter === idx}
                    editDraft={editDrafts[idx] || {}}
                    setBodyRef={el => { bodyRefs.current[idx] = el }}
                    onToggle={toggleChapter}
                    onEdit={handleEditChapter}
                    onSave={handleSaveChapter}
                    onDraftChange={handleDraftChange}
                  />
                ))}
              </div>

              <button id="btn-regenerate" className="ca-btn-regenerate" onClick={handleRegenerate}>
                Regenerate
              </button>
              <button id="btn-confirm" className="ca-btn-confirm" onClick={handleConfirm}>
                I am satisfied with this structure — Continue
              </button>

              <FeedbackThumbs feature="chapter_architect" contextId={projectId || undefined} />
            </>
          )}
        </div>

      </div>

      {/* ── Literature Map companion card — student_pack only ──────────────── */}
      {showCompanions && hasPaid && (
        <LiteratureMap chapters={chapters} />
      )}

    </>
  )
}
