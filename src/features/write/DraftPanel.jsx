import { useRef, useState } from 'react'
import { LimitNote } from '../shell/StepParts'
import LoadingMessages from '../../components/LoadingMessages'
import Spinner from '../../components/Spinner'
import { trackEvent } from '../../lib/analytics'
import { askWorkspace } from './ai.js'

const OTHER = '__other'
const LENGTHS = [[250, 'Short'], [500, 'Medium'], [900, 'Long']]
const WRITING = ['Finding papers on your topic', 'Leaving out papers that don’t fit', 'Reading the papers', 'Reading your other chapters', 'Writing the draft', 'Looking for a source for each claim', 'Checking the sources', 'Reading it again for mistakes']

const NOTES_MAX = 6000 // same as api/_lib/validate.js

export default function DraftPanel({ headings, missing = [], chapter = {}, inSection, results = false, onDraft, request, runs, features }) {
  const [choice, setChoice] = useState('')
  const [other, setOther] = useState('')
  const [notes, setNotes] = useState('')
  const [length, setLength] = useState(500)
  const [place, setPlace] = useState('replace') // replace | below
  const notesBox = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)

  const picked = headings.includes(choice) || choice === OTHER ? choice : headings[0] ?? OTHER
  const heading = (picked === OTHER ? other : picked).trim()
  const already = heading && !busy ? inSection(heading) : { words: 0 }

  // Only a heads up. Some departments want long chapters.
  const total = Math.round((chapter.words - (place === 'replace' ? already.words : 0) + length) / 100) * 100
  const over = chapter.target > 0 && total > chapter.target * 1.15

  // Choosing doesn't use a run. They can add their own facts first.
  function choose(part) {
    setChoice(part)
    setResult(null)
    requestAnimationFrame(() => { notesBox.current?.scrollIntoView({ block: 'center' }); notesBox.current?.focus({ preventScroll: true }) })
  }

  async function write(e) {
    e.preventDefault()
    if (busy || !heading) return
    const replace = already.words > 0 && place === 'replace'
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const out = await askWorkspace({ mode: 'draft', ...request(replace ? heading : null), heading, sections: headings.filter(h => h !== heading).map(h => h.slice(0, 300)).slice(0, 60), notes, length })
      onDraft(heading, out, replace)
      setPlace('replace')
      setResult({ heading, replace, flags: out.flags ?? [], leftOut: out.leftOut ?? [], corrected: out.corrected ?? [], check: out.check, sources: out.sources, readInside: out.readInside ?? [] })
      setNotes('')
      trackEvent('section_drafted', { length, replace })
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
          <b>{result.replace ? `“${result.heading}” has been replaced` : `Added under “${result.heading}”`}</b>
          {result.replace && <p>Undo brings the old version back.</p>}
          {result.corrected.length > 0 && <><p>FYPro read it again and corrected {result.corrected.length === 1 ? 'one line' : `${result.corrected.length} lines`}:</p><ul>{result.corrected.map(c => <li key={c}>{c}</li>)}</ul></>}
          {result.flags.length > 0 && <p>{result.flags.length === 1 ? 'One line is highlighted in the text' : `${result.flags.length} lines are highlighted in the text`} because we are not sure of {result.flags.length === 1 ? 'it' : 'them'}. Decide on {result.flags.length === 1 ? 'it' : 'each one'} there.</p>}
          {result.leftOut.length > 0 && <><p>Left out, because we found no paper that says it:</p><ul>{result.leftOut.map(c => <li key={c}>{c}</li>)}</ul></>}
          {result.check.length > 0 && <><p>Before you use it:</p><ul>{result.check.map(c => <li key={c}>{c}</li>)}</ul></>}
          {result.sources.length > 0 && (
            <>
              <p>Click any citation in the text to see the paper’s own words behind it. It cites these:</p>
              <ul>{result.sources.map((s, i) => {
                const link = s.doi ? `https://doi.org/${s.doi}` : s.url
                return <li key={s.title}>{link ? <a href={link} target="_blank" rel="noopener noreferrer">{s.title}</a> : s.title} ({s.year}). {result.readInside[i] === null ? 'This is the original. FYPro has not read it.' : result.readInside[i] ? 'FYPro read parts of this one.' : 'FYPro only saw its summary.'}</li>
              })}</ul>
            </>
          )}
        </div>
      )}
      {error && <p className="fy-note fy-note--bad" role="alert">{error}</p>}

      {missing.length > 0 && (
        <div className="wr-missing">
          <h3>Still missing from this chapter</h3>
          <ul>{missing.map(part => (
            <li key={part}><span>{part}</span>{!runs.over && <button type="button" className="fy-link" aria-label={`Draft ${part}`} aria-pressed={picked === part} onClick={() => choose(part)}>{picked === part ? 'Chosen' : 'Draft it'}</button>}</li>
          ))}</ul>
        </div>
      )}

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
          {already.words > 0 && (
            <fieldset>
              <legend className="fy-label">This section already has {already.words.toLocaleString()} {already.words === 1 ? 'word' : 'words'}{already.parts > 0 ? ` and ${already.parts} ${already.parts === 1 ? 'sub-section' : 'sub-sections'}` : ''}</legend>
              <div className="fy-choices">
                <label className="fy-choice"><input type="radio" name="draft-place" checked={place === 'replace'} onChange={() => setPlace('replace')} /><span>Replace it</span></label>
                <label className="fy-choice"><input type="radio" name="draft-place" checked={place === 'below'} onChange={() => setPlace('below')} /><span>Add below it</span></label>
              </div>
              {place === 'replace' && <p className="wr-hint is-left">Your charts and tables stay. Undo brings the old words back.</p>}
            </fieldset>
          )}
          <div className="fy-field">
            <label htmlFor="draft-notes">What should it say?</label>
            <textarea ref={notesBox} id="draft-notes" className="fy-input" value={notes} maxLength={NOTES_MAX} onChange={e => setNotes(e.target.value)} placeholder={results ? 'Paste your results. For example: 120 people answered. 78 (65%) use mobile money every week.' : 'Your own points, facts and dates. The more you give, the less you have to fix.'} aria-describedby={results ? 'draft-notes-hint' : undefined} />
            {results && <p id="draft-notes-hint" className="wr-hint">FYPro uses your numbers exactly as you give them. Anything missing is left as a gap.</p>}
          </div>
          <fieldset>
            <legend className="fy-label">Length</legend>
            <div className="fy-choices">
              {LENGTHS.map(([value, name]) => (
                <label key={value} className="fy-choice"><input type="radio" name="draft-length" checked={length === value} onChange={() => setLength(value)} /><span>{name}</span></label>
              ))}
            </div>
            <p className="wr-hint is-left">About {length} words for this section.{over ? ` That makes this chapter about ${total.toLocaleString()} words, and your plan aims for ${chapter.target.toLocaleString()}.` : ''}</p>
          </fieldset>
          <button type="submit" className="fy-btn fy-btn--blue fy-btn--wide" disabled={!heading}>Write a first draft</button>
          {runs.left !== null && <p className="wr-hint">{runs.left} of {runs.limit} drafts left.</p>}
        </form>
      )}
    </div>
  )
}
