import { useState, useRef, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { reviewProjectStream, reviewProjectDOCXStream, reviewProjectPDFStream, uploadReviewerPdf, checkDocumentRelevance, handleApiError, logFailure } from '../../services/api'
import { recordStepRun, useRunLimit } from '../../hooks/useRunLimit'
import { usePaidFeatures } from '../../hooks/usePaidFeatures'
import { useApp } from '../../context/AppContext'
import { showToast } from '../../components/Toast'
import ApiErrorBox from '../../components/ApiErrorBox'
import { StepHead, Working, LimitNote } from '../shell/StepParts'
import { useProjectState } from '../../hooks/useProjectState'
import FeedbackThumbs from '../../components/feedback/FeedbackThumbs'
import { markStepComplete } from '../../lib/progress'
import { trackEvent } from '../../lib/analytics'
import { useUser } from '../../hooks/useUser'
import { useWritten } from '../write/useWritten'
import { notifyStepCompleted } from '../../lib/notifications'
import { isMust } from '../../../api/_lib/ready.js'

const LOADING_MESSAGES = [
  'Reading your draft',
  'Looking for weak spots',
  'Writing your comments',
]

const MAX_BYTES = 4 * 1024 * 1024

// ── File extractors ────────────────────────────────────────────────────────────

function extractTXT(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      const content = e.target.result || ''
      if (content.trim().length < 20) {
        reject(new Error('The text file appears to be empty or too short to review.'))
        return
      }
      resolve({ text: content })
    }
    reader.onerror = () => reject(new Error('Could not read the text file. Please try again.'))
    reader.readAsText(file)
  })
}

// DOCX files are sent as raw base64 to the server where mammoth extracts the
// full text — no client-side truncation. Only DOCX moves server-side.
function encodeDOCX(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      const dataUrl = e.target.result || ''
      const commaIdx = dataUrl.indexOf(',')
      if (commaIdx === -1) { reject(new Error('Could not encode the Word file. Please try again.')); return }
      const base64 = dataUrl.slice(commaIdx + 1)
      if (!base64) { reject(new Error('Word file appears to be empty. Please try a different file.')); return }
      resolve({ docx: base64 })
    }
    reader.onerror = () => reject(new Error('Could not read the Word file. Please try again.'))
    reader.readAsDataURL(file)
  })
}

function extractTextFromFile(file) {
  const ext = (file.name || '').split('.').pop().toLowerCase()
  // PDFs are uploaded as the raw File straight to storage — no client-side base64
  // encode needed. Return a lightweight marker so the caller takes the PDF branch
  // (and skips the relevance pre-check). Magic-byte validation happens server-side.
  if (ext === 'pdf') return Promise.resolve({ pdf: true })
  if (ext === 'docx') return encodeDOCX(file)
  return extractTXT(file)
}

// So the same draft gets the same review. Null on the few browsers that can't do it, and then it is simply read again.
async function fileMark(file) {
  try {
    const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
    return Array.from(new Uint8Array(hash).slice(0, 12), b => b.toString(16).padStart(2, '0')).join('')
  } catch { return null }
}

const EDITOR_FILE = 'What I wrote in FYPro.txt'

function Points({ items, sectionWith, changed, onFix }) {
  return (
    <div className="st-notes">
      {items.map((item, i) => (
        <div key={i} className="st-note st-note--bad">
          <b>{item.title}{item.still && <span className="st-tag">Still open</span>}</b>
          <p>{item.detail}</p>
          {item.fix && <p className="st-fix"><strong>Do this:</strong> {item.fix}</p>}
          {sectionWith(item.quote)
            ? <button type="button" className="fy-btn fy-btn--line fy-btn--small st-note__go" onClick={() => onFix(item)} aria-label={`Fix this: ${item.title}`}>Fix this</button>
            : changed && item.quote && <p className="fy-small">You have changed this line since the review.</p>}
        </div>
      ))}
    </div>
  )
}

function stripScoreRange(raw) {
  if (!raw) return ''
  return String(raw).replace(/\s*[—-]\s*\S+\s*$/, '')
}

// ── Component ──────────────────────────────────────────────────────────────────

export default function ProjectReviewer() {
  const { state, set, studentContext, completeStep } = useApp()
  const { saveStep, projectId } = useProjectState()
  const { features, loading: featuresLoading } = usePaidFeatures()
  const { user } = useUser()

  const navigate = useNavigate()
  const { written, text: writtenText, sectionWith } = useWritten(projectId, user?.id, state.chapterStructure?.chapters)

  const { isOverLimit, getRemainingRuns } = useRunLimit(features, featuresLoading)
  const overLimit = isOverLimit('project_reviewer')
  const remainingReviews = getRemainingRuns('project_reviewer')

  const savedData = state.uploadedProject?.reviewData ??
    (state.uploadedProject?.grade ? state.uploadedProject : null)
  const [hasSubmitted, setHasSubmitted] = useState(false)
  const [section, setSection]         = useState(savedData ? 'result' : 'input')
  const [reviewData, setReviewData]   = useState(savedData || null)
  const [selectedFile, setSelectedFile] = useState(null)
  const [largeFileWarning, setLargeFileWarning] = useState(null)
  const [error, setError]             = useState(null)
  const [truncationWarning, setTruncationWarning] = useState(null)
  const [isProcessing, setIsProcessing] = useState(false)
  const [isDragging, setIsDragging]   = useState(false)
  const [uploadPct, setUploadPct]     = useState(null) // null = not uploading; 0-100 = uploading

  const fileInputRef          = useRef(null)
  const loadingTimerRef       = useRef(null)
  const slowTimerRef          = useRef(null)
  const inflightRef           = useRef(false)
  const timedOutRef           = useRef(false)
  const processingFileNameRef = useRef('')

  const [slowNetworkMessage, setSlowNetworkMessage] = useState(false)

  // Safety timeout — extended to 120s for poor network conditions.
  // On slow connections, uploading a 4MB PDF as base64 alone can take 40-60s before
  // Anthropic even starts. A 35s slow-network reassurance fires first.
  function startTimers() {
    clearTimeout(loadingTimerRef.current)
    clearTimeout(slowTimerRef.current)
    timedOutRef.current = false
    setSlowNetworkMessage(false)
    slowTimerRef.current = setTimeout(() => setSlowNetworkMessage(true), 35000)
    loadingTimerRef.current = setTimeout(() => {
      timedOutRef.current = true
      setSection('input')
      setSlowNetworkMessage(false)
      setIsProcessing(false)
      setUploadPct(null)
      setError('That took too long on your connection. Try one chapter, or a Word copy.')
      logFailure('Project Reviewer', { message: 'Client timeout (120s)', code: 'GATEWAY_TIMEOUT' }, processingFileNameRef.current)
    }, 120000)
  }

  useEffect(() => {
    if (section === 'loading') {
      startTimers()
    } else {
      clearTimeout(loadingTimerRef.current)
      clearTimeout(slowTimerRef.current)
      setSlowNetworkMessage(false)
    }
    return () => {
      clearTimeout(loadingTimerRef.current)
      clearTimeout(slowTimerRef.current)
    }
  }, [section])

  // Hydration race guard: if this component mounted before project state finished loading,
  // savedData was null at init time so section='input'/reviewData=null got frozen in.
  // This effect fires when hydration arrives and restores the result view.
  useEffect(() => {
    const restored = state.uploadedProject?.reviewData ??
      (state.uploadedProject?.grade ? state.uploadedProject : null)
    if (restored && !reviewData && !isProcessing) {
      setReviewData(restored)
      setSection('result')
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.uploadedProject])

  // ── File selection helpers ─────────────────────────────────────────────────

  function handleFileSelect(file) {
    setError(null)
    setTruncationWarning(null)
    const ext = (file.name || '').split('.').pop().toLowerCase()
    if (!['pdf', 'docx', 'txt'].includes(ext)) {
      setError('That file type does not work. Use a PDF, Word (.docx) or text (.txt) file.')
      return
    }
    if (file.size > MAX_BYTES) {
      setError(`That file is ${(file.size / 1024 / 1024).toFixed(1)} MB and the limit is 4 MB. Try one chapter at a time, or save it as Word.`)
      return
    }
    const isPdf = ext === 'pdf'
    const sizeMB = (file.size / 1024 / 1024).toFixed(1)
    setLargeFileWarning(isPdf && file.size > 2 * 1024 * 1024
      ? `This PDF is ${sizeMB} MB, so it can take up to 2 minutes and may fail on a slow connection. One chapter, or a Word copy, is faster.`
      : null
    )
    setSelectedFile(file)
  }

  function clearFileSelection() {
    setSelectedFile(null)
    setError(null)
    setLargeFileWarning(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  // ── Upload zone events ─────────────────────────────────────────────────────

  function handleDragOver(e) {
    e.preventDefault()
    setIsDragging(true)
  }

  function handleDragLeave() {
    setIsDragging(false)
  }

  function handleDrop(e) {
    e.preventDefault()
    setIsDragging(false)
    const files = e.dataTransfer?.files
    if (files && files.length > 0) handleFileSelect(files[0])
  }

  function handleInputChange(e) {
    if (e.target.files && e.target.files.length > 0) {
      handleFileSelect(e.target.files[0])
    }
  }

  // ── Review handler ─────────────────────────────────────────────────────────

  async function handleReview() {
    if (inflightRef.current || isProcessing || !selectedFile || overLimit) return
    setError(null)
    inflightRef.current = true
    setIsProcessing(true)

    const mark = await fileMark(selectedFile)
    if (mark && savedData?.file_mark === mark) {
      inflightRef.current = false
      setIsProcessing(false)
      setReviewData(savedData)
      setTruncationWarning('Nothing has changed in this file since the last review, so the answer is the same. It did not use a review.')
      setSection('result')
      return
    }

    trackEvent('workflow_step_started', { step: 'project_reviewer' })
    processingFileNameRef.current = selectedFile?.name || ''
    setHasSubmitted(true)
    setSection('loading')

    let result
    try {
      result = await extractTextFromFile(selectedFile)
    } catch (err) {
      inflightRef.current = false
      setIsProcessing(false)
      setSection('input')
      setError(err.message)
      return
    }

    // Relevance pre-check before committing to the full review (text uploads only).
    // PDF skips this — the relevance gate is merged into the single review call
    // server-side (promptType 'review-with-relevance'), so the heavy PDF is only
    // uploaded and processed once. DOCX skips it too — text is only available after
    // server-side mammoth extraction, which happens during the full review call.
    try {
      const relevanceCheck = (result.pdf || result.docx)
        ? null
        : await checkDocumentRelevance(studentContext, result.text)

      if (relevanceCheck && relevanceCheck.relevant === false) {
        inflightRef.current = false
        setIsProcessing(false)
        setSection('input')
        setError(
          `This document does not appear to be a ${studentContext.department} project. ` +
          `${relevanceCheck.reason} Please upload the correct file.`
        )
        return
      }
    } catch {
      // Relevance check failure is non-fatal — proceed to full review
    }

    try {
      const validatedTopic = state.validatedTopic || state.roughTopic
      const previousSteps = {
        validatedTopic:    state.validatedTopic,
        chapterStructure:  state.chapterStructure,
        chosenMethodology: state.chosenMethodology,
        methodology:       state.methodology,
        ...(savedData && { lastReview: { grade: savedData.grade, score_estimate: savedData.score_estimate, weaknesses: savedData.weaknesses, missing_parts: savedData.missing_parts, seen: savedData.seen } }),
      }
      const onChunk = () => {}

      const send = async () => {
        if (result.pdf !== undefined || (selectedFile?.name || '').toLowerCase().endsWith('.pdf')) {
          // Upload the raw PDF straight to storage (off the 60s function budget),
          // then review by reference. Two-phase UI: upload % then analysis spinner.
          setUploadPct(0)
          const storagePath = await uploadReviewerPdf(selectedFile, (pct) => setUploadPct(pct))
          setUploadPct(null)
          return reviewProjectPDFStream(studentContext, storagePath, previousSteps, onChunk)
        }
        if (result.docx) return reviewProjectDOCXStream(studentContext, result.docx, previousSteps, onChunk)
        return reviewProjectStream(studentContext, validatedTopic, result.text, previousSteps, onChunk)
      }

      // A long draft sometimes runs out of room before the first point. It uses no review, and a second reading nearly
      // always finishes, so the student is not asked to press the button again.
      const data = await send().catch(err => {
        if (!err.message?.startsWith('The review was too long') || timedOutRef.current) throw err
        startTimers()
        return send()
      })

      if (timedOutRef.current) return
      // Merged relevance gate: the single PDF call can return a rejection instead
      // of a review. Same UX as the old pre-check rejection; the server has already
      // refunded the run slot.
      if (data && data.relevant === false) {
        inflightRef.current = false
        setIsProcessing(false)
        setSection('input')
        setError(
          `This document does not appear to be a ${studentContext.department} project. ` +
          `${data.reason || ''} Please upload the correct file.`
        )
        return
      }
      if (!data || !data.grade || !data.strengths || !data.weaknesses || !data.examiner_questions) {
        inflightRef.current = false
        setSection('input')
        setError('The review did not come back properly. Please try again.')
        setIsProcessing(false)
        return
      }

      if (mark) data.file_mark = mark
      data.from_editor = selectedFile?.name === EDITOR_FILE
      // Counted only now, so a review that fails never uses one up.
      recordStepRun('project_reviewer')
      trackEvent('workflow_step_completed', { step: 'project_reviewer' })
      inflightRef.current = false
      setTruncationWarning(data._truncationWarning || null)
      setReviewData(data)
      setSection('result')
      setIsProcessing(false)
      set({ uploadedProject: {
        fileName: selectedFile?.name || 'Uploaded document',
        fileType: (selectedFile?.name || '').split('.').pop().toLowerCase() || 'unknown',
        reviewData: data,
      }, stepsCompleted: state.stepsCompleted.map((was, i) => was || i === 3) })
      saveStep('project_reviewer', { reviewData: data })
      markStepComplete('project_reviewer')
      if (!state.stepsCompleted[3]) notifyStepCompleted(user?.id, 'project_reviewer', 3).catch(() => {})
    } catch (err) {
      inflightRef.current = false
      setUploadPct(null)
      // If the 120s timer already fired it logged the failure itself.
      if (!timedOutRef.current) {
        logFailure('Project Reviewer', err, processingFileNameRef.current)
      }
      if (timedOutRef.current) return
      setIsProcessing(false)
      setSection('input')
      handleApiError(err, msg => setError(msg || 'The review did not finish. Please try again.'))
    }
  }

  // ── Confirm handler ────────────────────────────────────────────────────────

  async function handleConfirm() {
    if (!reviewData) return
    const fileName = selectedFile
      ? selectedFile.name
      : (state.uploadedProject?.fileName || 'uploaded-project')
    const fileType = selectedFile
      ? (selectedFile.name || '').split('.').pop().toLowerCase()
      : (state.uploadedProject?.fileType || 'unknown')
    completeStep(3, { uploadedProject: { fileName, fileType, reviewData } })
    await saveStep('project_reviewer', {
      ...reviewData,
      fileName,
    })
    showToast('Review saved')
  }

  // Opens the chapter in the editor with this point beside it. The new wording is offered there, and nothing changes until they accept.
  function fixPoint(point) {
    trackEvent('review_fix_opened', { level: point.level })
    navigate(`/write?section=${sectionWith(point.quote).key}`, { state: { reviewPoint: point } })
  }

  function reviewAnother() {
    clearFileSelection()
    setSection('input')
  }

  if (section === 'loading' && hasSubmitted) {
    return (
      <div className="st">
        <StepHead title="Reading your draft">Keep this page open. It takes about a minute, longer for a big file.</StepHead>
        {uploadPct !== null ? (
          <div className="st-card st-working" role="status">
            <p className="fy-loading-status">Uploading, {uploadPct}%</p>
            <div className="st-meter"><i style={{ transform: `scaleX(${uploadPct / 100})` }} /></div>
          </div>
        ) : (
          <Working messages={LOADING_MESSAGES}>
            {slowNetworkMessage && <p>Still going. This can take 2 minutes on a slow network.</p>}
          </Working>
        )}
      </div>
    )
  }

  if (section === 'result' && reviewData) {
    const score = stripScoreRange(reviewData.score_estimate)
    const missing = (Array.isArray(reviewData.missing_parts) ? reviewData.missing_parts : []).filter(part => typeof part === 'string' && part.trim()).slice(0, 8)
    const { strengths = [], weaknesses = [], examiner_questions: questions = [] } = reviewData
    const must = weaknesses.filter(isMust)
    const late = weaknesses.filter(item => item.late && !isMust(item))
    const could = weaknesses.filter(item => !item.late && !isMust(item))
    const fixing = { sectionWith, changed: Boolean(reviewData.from_editor && written), onFix: fixPoint }
    const canFix = weaknesses.some(item => sectionWith(item.quote))
    const fixed = Array.isArray(reviewData.fixed) ? reviewData.fixed : []
    return (
      <div className="st">
        <div className="st-lead">
          <h1>{reviewData.grade}{score ? `, about ${score}` : ''}</h1>
          <p>{reviewData.grade_justification}</p>
          <p className="fy-small">This is FYPro’s estimate. Your department gives the real grade.</p>
        </div>
        {truncationWarning && <p className="st-limit"><span>{truncationWarning}</span></p>}

        <section className="st-card">
          {must.length > 0 ? (
            <>
              <h2>Must fix ({must.length})</h2>
              <p>Your supervisor would send it back for {must.length === 1 ? 'this' : 'these'}.</p>
              <Points items={must} {...fixing} />
            </>
          ) : reviewData.ready === false ? (
            <>
              <h2>Nothing stands out on its own</h2>
              <p>The grade is low because of the draft as a whole. Start with the points below.</p>
            </>
          ) : (
            <>
              <h2 className="st-ready">Ready</h2>
              <p>FYPro found nothing you must fix in this draft.{missing.length > 0 && ' Check the parts listed below against your department’s format.'} Your supervisor still has the last word.</p>
            </>
          )}
          {late.length > 0 && (
            <div className="st-late">
              <h3>We missed {late.length === 1 ? 'this' : 'these'} last time</h3>
              <p>{late.length === 1 ? 'It was' : 'They were'} there before, so {late.length === 1 ? 'it does' : 'they do'} not stop your draft being ready. Worth fixing if you can.</p>
              <Points items={late} {...fixing} />
            </div>
          )}
          {could.length > 0 && (
            <details className="st-more">
              <summary>Could improve ({could.length})</summary>
              <p>Better with these, fine without them.</p>
              <Points items={could} {...fixing} />
            </details>
          )}
          {weaknesses.length > 0 && !canFix && !reviewData.from_editor && written && <p className="fy-small">Want new wording for these? <Link to="/write?start=writing">Put this draft in the editor</Link>, then have it reviewed from there.</p>}
          {fixed.length > 0 && (
            <div className="st-fixed">
              <h3>Fixed since your last review</h3>
              <ul>{fixed.map(title => <li key={title}>{title}</li>)}</ul>
            </div>
          )}
        </section>

        {missing.length > 0 && (
          <section className="st-card">
            <h2>Parts we could not find</h2>
            <p>Not every department asks for all of these. Check your department’s format.</p>
            <ul className="st-list">{missing.map(part => <li key={part}>{part}</li>)}</ul>
          </section>
        )}

        {strengths.length > 0 && <section className="st-card">
          <h2>What is already strong</h2>
          <div className="st-notes">
            {strengths.map((item, i) => <div key={i} className="st-note"><b>{item.title}</b><p>{item.detail}</p></div>)}
          </div>
        </section>}

        {questions.length > 0 && <section className="st-card">
          <h2>What your panel could ask</h2>
          <p>These come from what you wrote. Prepare an answer for each.</p>
          <ol className="st-asks">
            {questions.map((q, i) => <li key={i}><b>{q.question}</b>{q.target && <small>Because of: {q.target}</small>}</li>)}
          </ol>
        </section>}

        {reviewData.cut_short && <p className="fy-note">This is a long draft, so the review stopped early. What you must fix comes first, but the strengths and panel questions may be missing. Review one chapter at a time to get everything.</p>}

        <div className="st-actions">
          <button type="button" id="pr-btn-confirm" className="fy-btn fy-btn--blue fy-btn--large" onClick={handleConfirm}>{questions.length ? 'Practise these questions' : 'Go to defence practice'}</button>
          {!overLimit && <button type="button" className="fy-btn fy-btn--line fy-btn--large" onClick={reviewAnother}>Review it again</button>}
        </div>
        {overLimit && <LimitNote stepKey="project_reviewer" features={features} />}
        <FeedbackThumbs feature="project_reviewer" contextId={projectId || undefined} />
      </div>
    )
  }

  return (
    <div className="st">
      <StepHead title="Find the weak spots before your supervisor does">
        Upload one chapter or the whole project. You get a likely grade, what you must fix, and five questions your panel could ask.
      </StepHead>
      <div className="st-card st-form">
        {selectedFile ? (
          <div className="st-file" id="pr-file-chip">
            <svg width="20" height="24" viewBox="0 0 28 34" fill="currentColor" aria-hidden="true"><path d="M4 0h13v9a2 2 0 0 0 2 2h9v19a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4V4a4 4 0 0 1 4-4zm15 0l9 9h-9z" /></svg>
            <span>{selectedFile.name}</span>
            <button type="button" className="fy-btn fy-btn--quiet fy-btn--small" onClick={clearFileSelection}>Remove</button>
          </div>
        ) : (
          <button
            type="button" id="pr-upload-zone" className={`st-drop${isDragging ? ' is-over' : ''}`}
            onClick={() => fileInputRef.current?.click()} onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop}
          >
            <svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 26V8m-8 8l8-8 8 8M6 26v4a4 4 0 0 0 4 4h20a4 4 0 0 0 4-4v-4" /></svg>
            <b>Choose your file</b>
            <span>Word, PDF or text, up to 4 MB. Word works best for long projects.</span>
          </button>
        )}
        {!selectedFile && written?.length > 0 && (
          <button type="button" className="fy-btn fy-btn--line fy-btn--wide" onClick={() => handleFileSelect(new File([writtenText()], EDITOR_FILE, { type: 'text/plain' }))}>
            Use what I wrote in FYPro ({written.length} {written.length === 1 ? 'section' : 'sections'})
          </button>
        )}
        <input
          id="pr-file-input" ref={fileInputRef} type="file" hidden onChange={handleInputChange}
          accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
        />
        {largeFileWarning && <p className="st-limit"><span>{largeFileWarning}</span></p>}
        <ApiErrorBox error={error} onRetry={selectedFile ? handleReview : undefined} />
        {overLimit ? (
          <LimitNote stepKey="project_reviewer" features={features} />
        ) : (
          <div className="st-actions" style={{ marginTop: 0 }}>
            <button type="button" id="pr-btn-review" className="fy-btn fy-btn--blue fy-btn--large" disabled={!selectedFile || isProcessing} onClick={handleReview}>Review my draft</button>
            {remainingReviews !== null && <span className="st-hint">{remainingReviews} {remainingReviews === 1 ? 'review' : 'reviews'} left on your plan</span>}
          </div>
        )}
      </div>
    </div>
  )
}
