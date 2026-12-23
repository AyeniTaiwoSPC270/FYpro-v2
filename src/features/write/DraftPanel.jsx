import { useState } from 'react'
import { LimitNote } from '../shell/StepParts'
import LoadingMessages from '../../components/LoadingMessages'
import Spinner from '../../components/Spinner'
import { trackEvent } from '../../lib/analytics'
import { askWorkspace } from './ai.js'

const OTHER = '__other'
const LENGTHS = [[250, 'Short'], [500, 'Medium'], [900, 'Long']]
const WRITING = ['Finding papers on your topic', 'Reading the papers', 'Reading your other chapters', 'Writing the draft', 'Checking the sources']

const NOTES_MAX = 6000 // same as api/_lib/validate.js

export default function DraftPanel({ headings, results = false, onDraft, request, runs, features }) {
  const [choice, setChoice] = useState('')
  const [other, setOther] = useState('')
  const [notes, setNotes] = useState('')
  const [length, setLength] = useState(500)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)

  const picked = headings.includes(choice) || choice === OTHER ? choice : headings[0] ?? OTHER
  const heading = (picked === OTHER ? other : picked).trim()

  async function write(e) {
    e.preventDefault()
    if (busy || !heading) return
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const out = await askWorkspace({ mode: 'draft', ...request(), heading, sections: headings.filter(h => h !== heading).map(h => h.slice(0, 300)).slice(0, 60), notes, length })
      onDraft(heading, out)
      setResult({ heading, check: out.check, sources: out.sources, readInside: out.readInside ?? [] })
      setNotes('')
      trackEvent('section_drafted', { length })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (busy) return <div className="wr-panel"><div className="wr-wait" role="status"><Spinner size={28} /><LoadingMessages messages={WRITING} /><p>You can keep writing.</p></div></div>

  return (
    <div className="wr-panel">
      <h2>Get a first draft</h2>
      <p>It only cites papers it found, and leaves a gap where a figure of yours is missing. Check it, then put it in your own words.</p>

      {result && (
        <div className="fy-note fy-note--good" role="status">
          <b>Added under “{result.heading}”</b>
          {result.check.length > 0 && <><p>Before you use it:</p><ul>{result.check.map(c => <li key={c}>{c}</li>)}</ul></>}
          {result.sources.length > 0 && (
            <>
              <p>It cites these. Read them before you hand it in:</p>
              <ul>{result.sources.map((s, i) => {
                const link = s.doi ? `https://doi.org/${s.doi}` : s.url
                return <li key={s.title}>{link ? <a href={link} target="_blank" rel="noopener noreferrer">{s.title}</a> : s.title} ({s.year}). {result.readInside[i] ? 'FYPro read parts of this one.' : 'FYPro only saw its summary.'}</li>
              })}</ul>
            </>
          )}
        </div>
      )}
      {error && <p className="fy-note fy-note--bad" role="alert">{error}</p>}

      {runs.over ? <LimitNote stepKey="chapter_draft" features={features} /> : (
        <form onSubmit={write}>
          <div className="fy-field">
            <label htmlFor="draft-section">Section</label>
            <select id="draft-section" className="fy-input" value={picked} onChange={e => setChoice(e.target.value)}>
              {headings.map(h => <option key={h} value={h}>{h}</option>)}
              <option value={OTHER}>Another section</option>
            </select>
          </div>
          {picked === OTHER && (
            <div className="fy-field">
              <label htmlFor="draft-heading">Its heading</label>
              <input id="draft-heading" className="fy-input" value={other} maxLength={200} onChange={e => setOther(e.target.value)} />
            </div>
          )}
          <div className="fy-field">
            <label htmlFor="draft-notes">What should it say?</label>
            <textarea id="draft-notes" className="fy-input" value={notes} maxLength={NOTES_MAX} onChange={e => setNotes(e.target.value)} placeholder={results ? 'Paste your results. For example: 120 people answered. 78 (65%) use mobile money every week.' : 'Your own points, facts and dates. The more you give, the less you have to fix.'} aria-describedby={results ? 'draft-notes-hint' : undefined} />
            {results && <p id="draft-notes-hint" className="wr-hint">FYPro uses your numbers exactly as you give them. Anything missing is left as a gap.</p>}
          </div>
          <fieldset>
            <legend className="fy-label">Length</legend>
            <div className="fy-choices">
              {LENGTHS.map(([value, name]) => (
                <label key={value} className="fy-choice"><input type="radio" name="draft-length" checked={length === value} onChange={() => setLength(value)} /><span>{name}</span></label>
              ))}
            </div>
          </fieldset>
          <button type="submit" className="fy-btn fy-btn--blue fy-btn--wide" disabled={!heading}>Write a first draft</button>
          {runs.left !== null && <p className="wr-hint">{runs.left} of {runs.limit} drafts left.</p>}
        </form>
      )}
    </div>
  )
}
