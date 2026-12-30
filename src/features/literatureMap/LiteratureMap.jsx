import { useState, useRef, useEffect } from 'react'
import { generateLiteratureMap, handleApiError, logFailure } from '../../services/api'
import { trackEvent } from '../../lib/analytics'
import { checkAndRecord, refundRun, useRunLimit } from '../../hooks/useRunLimit'
import { usePaidFeatures } from '../../hooks/usePaidFeatures'
import { useApp } from '../../context/AppContext'
import { useProjectState } from '../../hooks/useProjectState'
import ApiErrorBox from '../../components/ApiErrorBox'
import { Working, LimitNote } from '../shell/StepParts'
import { paperLine } from '../../lib/paperLine'
import { Link } from 'react-router-dom'
import FeedbackThumbs from '../../components/feedback/FeedbackThumbs'

const LOADING_MESSAGES = [
  'Searching for papers',
  'Grouping them by theme',
  'Almost done',
]

export default function LiteratureMap({ chapters, hasPaid }) {
  const { state, set, studentContext } = useApp()
  const { saveStep, projectId } = useProjectState()
  const { features, loading: featuresLoading } = usePaidFeatures()
  const { isOverLimit } = useRunLimit(features, featuresLoading)
  const overLimit = isOverLimit('literature_map')

  const [hasSubmitted, setHasSubmitted] = useState(false)
  const [section, setSection]         = useState(() => state.literatureMap ? 'result' : 'input')
  const [data, setData]               = useState(() => state.literatureMap ?? null)

  // Late hydration: Supabase data arrives after mount (e.g. on page refresh)
  useEffect(() => {
    if (state.literatureMap && !data) {
      setData(state.literatureMap)
      setSection('result')
    }
  }, [state.literatureMap])
  const [btnDisabled, setBtnDisabled] = useState(false)
  const [error, setError]             = useState(null)
  const [copied, setCopied]           = useState(false)
  const [copiedChip, setCopiedChip]   = useState(null)
  const chipTimers      = useRef({})
  const loadingTimerRef = useRef(null)
  const inflightRef     = useRef(false)
  const timedOutRef     = useRef(false)

  useEffect(() => {
    return () => { Object.values(chipTimers.current).forEach(clearTimeout) }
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
        refundRun('literature_map')
      }, 30000)
    } else {
      clearTimeout(loadingTimerRef.current)
    }
    return () => clearTimeout(loadingTimerRef.current)
  }, [section])

  async function handleGenerate() {
    if (inflightRef.current) return
    setError(null)
    inflightRef.current = true
    setBtnDisabled(true)

    let allowed
    try {
      allowed = await checkAndRecord('literature_map', features)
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
    trackEvent('workflow_step_started', { step: 'literature_map' })
    setHasSubmitted(true)
    setSection('loading')

    const chaps = chapters?.length ? chapters : []

    generateLiteratureMap(studentContext, state.validatedTopic, chaps)
      .then(result => {
        if (timedOutRef.current) return
        inflightRef.current = false
        let lmResult = result
        if (!Array.isArray(lmResult?.thematic_areas)) {
          const unwrapped = Object.values(lmResult || {}).find(
            v => v && typeof v === 'object' && Array.isArray(v.thematic_areas)
          )
          if (unwrapped) lmResult = unwrapped
        }
        trackEvent('workflow_step_completed', { step: 'literature_map' })
        setData(lmResult)
        setSection('result')
        set({ literatureMap: lmResult })
        saveStep('literature_map', lmResult)
      })
      .catch(err => {
        inflightRef.current = false
        // If the 30s timer already fired it refunded the run — don't double it here.
        if (!timedOutRef.current) refundRun('literature_map')
        logFailure('Literature Map', err, state.validatedTopic || '')
        if (timedOutRef.current) return
        setSection('input')
        setBtnDisabled(false)
        if (!handleApiError(err, msg => setError(msg))) {
          setError('That did not work. Check your connection and try again.')
        }
      })
  }

  function copyChip(term) {
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(term).catch(() => {})
    setCopiedChip(term)
    if (chipTimers.current[term]) clearTimeout(chipTimers.current[term])
    chipTimers.current[term] = setTimeout(() => setCopiedChip(null), 1400)
  }

  function copyMap() {
    if (!data) return
    const lines = ['LITERATURE MAP', '', 'THEMATIC AREAS']
    ;(data.thematic_areas || []).forEach((area, i) => {
      lines.push('', `${i + 1}. ${area.theme || ''}`)
      ;(area.search_terms || []).forEach(t => lines.push(`   • ${t}`))
    })
    lines.push('', 'RECOMMENDED SOURCES')
    ;(data.source_types || []).forEach(st => {
      lines.push('', `${st.type || ''} — ${st.rationale || ''}`, `Access: ${st.access || ''}`)
    })
    lines.push('', 'SYNTHESIS GUIDE', data.synthesis_guide || '')
    if (Array.isArray(data.papers) && data.papers.length > 0) {
      lines.push('', 'CITATIONS')
      data.papers.forEach((p, i) => {
        const author = p.authors?.[0] || 'Unknown'
        const year   = p.year ? ` (${p.year})` : ''
        const doi    = p.doi ? ` doi:${p.doi}` : ''
        lines.push(`${i + 1}. ${author}${year}. ${p.title}.${doi}`)
      })
    }
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(lines.join('\n')).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  if (section === 'loading' && hasSubmitted) return <Working messages={LOADING_MESSAGES} />

  if (section !== 'result' || !data) {
    return (
      <section className="st-card st-form" id="lm-card">
        <div>
          <h2>Literature Map</h2>
          <p>Real papers on your topic from Semantic Scholar and OpenAlex, grouped by theme so you can write Chapter Two as an argument and not a list.</p>
        </div>
        <ApiErrorBox error={error} onRetry={handleGenerate} />
        {!hasPaid
          ? <Link to="/pricing" className="fy-btn fy-btn--line">Part of the Student Plan, ₦2,000</Link>
          : overLimit
            ? <LimitNote stepKey="literature_map" features={features} />
            : <button type="button" id="lm-btn-generate" className="fy-btn fy-btn--blue" onClick={handleGenerate} disabled={btnDisabled || !state.validatedTopic?.trim()}>Find papers for me</button>}
      </section>
    )
  }

  const papers = Array.isArray(data.papers) ? data.papers : []
  return (
    <>
      <section className="st-card" id="lm-card">
        <h2>Literature Map</h2>
        <p>{data.sparse_literature
          ? 'There is not much published on this. That can mean you have found a gap, so say so in Chapter One.'
          : 'Each theme can be a section of Chapter Two. Tap a search phrase to copy it.'}</p>
        <ul className="st-rows">
          {(data.thematic_areas || []).map((area, i) => (
            <li key={i}>
              <b>{area.theme}</b>
              <div className="st-chips">
                {(area.search_terms || []).map(term => (
                  <button key={term} type="button" className={copiedChip === term ? 'is-copied' : undefined} onClick={() => copyChip(term)}>
                    {copiedChip === term ? 'Copied' : term}
                  </button>
                ))}
              </div>
              {area.paper_indices?.length > 0 && papers.length > 0 && (
                <ul className="st-list" style={{ marginTop: 14 }}>
                  {area.paper_indices.map(n => papers[n - 1]).filter(Boolean).map((paper, j) => (
                    <li key={j}>{paper.title} <small>({paperLine(paper)})</small></li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </section>

      {data.synthesis_guide && (
        <section className="st-card">
          <h2>How to join them into one argument</h2>
          <p>{data.synthesis_guide}</p>
        </section>
      )}

      {data.source_types?.length > 0 && (
        <section className="st-card">
          <h2>Where to look for more</h2>
          <ul className="st-rows">
            {data.source_types.map((source, i) => (
              <li key={i}><b>{source.type}</b><p>{source.rationale}</p><small>Where: {source.access}</small></li>
            ))}
          </ul>
        </section>
      )}

      {papers.length > 0 && (
        <section className="st-card">
          <h2>All the papers</h2>
          <ol className="st-rows">
            {papers.map((paper, i) => (
              <li key={i}>
                <b>{paper.title}</b>
                <small>{paperLine(paper)}{paper.doi && <> <a href={`https://doi.org/${paper.doi}`} target="_blank" rel="noopener noreferrer">Open the paper</a></>}</small>
              </li>
            ))}
          </ol>
          <div className="st-actions"><button type="button" id="lm-btn-copy" className="fy-btn fy-btn--line" onClick={copyMap}>{copied ? 'Copied' : 'Copy the whole map'}</button></div>
        </section>
      )}
      <FeedbackThumbs feature="literature_map" contextId={projectId || undefined} />
    </>
  )
}
