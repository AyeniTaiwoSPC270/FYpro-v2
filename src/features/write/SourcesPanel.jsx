import { useMemo, useState } from 'react'
import Dialog from '../../components/Dialog'
import Spinner from '../../components/Spinner'
import { findSources } from './ai.js'
import { describeSource, sourceId, splitName, SOURCE_TYPES, STYLES } from './sources.js'

const byline = p => [p.authors?.slice(0, 3).join(', ') + (p.authors?.length > 3 ? ' and others' : ''), p.year, p.venue ?? p.publisher].filter(Boolean).join(' · ')
const sortName = s => (s.authors?.[0] ? splitName(s.authors[0]).surname : s.title)
const linkTo = s => (s.doi ? `https://doi.org/${s.doi}` : /^https?:\/\//.test(s.url ?? '') ? s.url : null)

export function Reference({ source, style }) {
  return describeSource(source, style).map((p, n) => (typeof p === 'string' ? p : <i key={n}>{p.i}</i>))
}

function Papers({ papers, has, onPick }) {
  return (
    <ul className="wr-papers">
      {papers.map(p => (
        <li key={sourceId(p)}>
          <b>{p.title}</b>
          <small>{byline(p)}</small>
          <span>
            <button type="button" className="fy-link" onClick={() => onPick(p, true)}>Cite here</button>
            {has(p) ? <em>In your sources</em> : <button type="button" className="fy-link" onClick={() => onPick(p, false)}>Save for later</button>}
            {linkTo(p) && <a className="fy-link" href={linkTo(p)} target="_blank" rel="noopener noreferrer">Read it</a>}
          </span>
        </li>
      ))}
    </ul>
  )
}

// What a citation rests on: the student's sentence beside the paper's own words.
function Behind({ cite, sources, style, onClose }) {
  const papers = cite.ids.map(id => ({ id, source: sources.find(s => s.id === id), line: cite.lines[id] }))
  return (
    <section id="this-citation" className="wr-behind" aria-label="This citation">
      <div className="wr-row"><h3>Your sentence</h3><button type="button" className="fy-link fy-small" onClick={onClose}>Close</button></div>
      <p className="is-old">{cite.said}</p>
      {papers.map(({ id, source, line }) => (
        <div key={id}>
          <h3>{line ? 'What the paper says' : 'The paper'}</h3>
          {line && <blockquote className="is-new">“{line.quote}”</blockquote>}
          {source ? <p><Reference source={source} style={style} /></p> : <p>This source has been deleted.</p>}
          <small>{!line ? 'FYPro has no exact line for this one. Open the paper and check that it says this.' : line.inside ? 'From inside the paper.' : 'From the paper’s summary.'}</small>
          {source && linkTo(source) && <a className="fy-link" href={linkTo(source)} target="_blank" rel="noopener noreferrer">Read it</a>}
        </div>
      ))}
      {papers.some(p => p.line) && <p className="wr-hint is-left">These are the author’s words. Say it in your own, or put them in quotation marks.</p>}
    </section>
  )
}

export default function SourcesPanel({ picked = null, onUnpick, sources, style, cited, found, onStyle, onCite, onAdd, onChange }) {
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [results, setResults] = useState(null)
  const [dialog, setDialog] = useState(null) // { edit: source | null } | { remove: source }

  const citedIds = useMemo(() => new Set(cited.split(',')), [cited])
  const list = useMemo(() => [...sources].sort((a, b) => sortName(a).localeCompare(sortName(b))), [sources])
  const has = p => sources.some(s => s.id === sourceId(p))
  const mapped = (found ?? []).filter(p => p?.title && !has(p))
  const pick = (paper, now) => { const id = onAdd(paper); if (now) onCite(id) }

  async function search(e) {
    e.preventDefault()
    if (busy || query.trim().length < 5) return
    setBusy(true)
    setError(null)
    try { setResults((await findSources(query.trim())).papers) } catch (err) { setResults(null); setError(err.message) } finally { setBusy(false) }
  }

  return (
    <div className="wr-panel">
      {picked && <Behind cite={picked} sources={sources} style={style} onClose={onUnpick} />}
      <h2>Sources</h2>
      <p>Click where the citation goes in your chapter, then choose a source. Your reference list builds itself.</p>

      <form onSubmit={search}>
        <div className="fy-field">
          <label htmlFor="source-search">Find a paper</label>
          <div className="wr-search">
            <input id="source-search" type="search" className="fy-input" value={query} maxLength={500} onChange={e => setQuery(e.target.value)} placeholder="Title, topic, DOI or link" />
            <button type="submit" className="fy-btn fy-btn--blue" disabled={busy || query.trim().length < 5}>{busy ? <Spinner size={18} /> : 'Search'}</button>
          </div>
        </div>
      </form>
      {error && <p className="fy-note fy-note--bad" role="alert">{error}</p>}
      {results && (
        <div role="status">
          {results.length > 0
            ? <Papers papers={results} has={has} onPick={pick} />
            : <p className="fy-note">Nothing found. Try fewer words, or add it yourself below.</p>}
          <button type="button" className="fy-link fy-small wr-gap" onClick={() => { setResults(null); setQuery('') }}>Close the results</button>
        </div>
      )}

      {!results && mapped.length > 0 && (
        <details className="wr-more">
          <summary>From your Literature Map ({mapped.length})</summary>
          <Papers papers={mapped} has={has} onPick={pick} />
        </details>
      )}

      <div className="wr-row">
        <h3>Your sources{list.length > 0 && ` (${list.length})`}</h3>
        <label className="sr-only" htmlFor="source-style">Citation style</label>
        <select id="source-style" className="fy-input" value={style} onChange={e => onStyle(e.target.value)}>
          {STYLES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </div>
      {list.length === 0 && <p>None yet. Papers you cite, and papers an AI draft uses, are kept here.</p>}
      {list.length > 0 && (
        <ul className="wr-papers">
          {list.map(s => (
            <li key={s.id}>
              <p><Reference source={s} style={style} /></p>
              {!citedIds.has(s.id) && <small>Not cited yet, so it is not in your references.</small>}
              <span>
                <button type="button" className="fy-link" onClick={() => onCite(s.id)}>Cite here</button>
                <button type="button" className="fy-link" onClick={() => setDialog({ edit: s })}>Edit</button>
                <button type="button" className="fy-link" onClick={() => setDialog({ remove: s })}>Delete</button>
                {linkTo(s) && <a className="fy-link" href={linkTo(s)} target="_blank" rel="noopener noreferrer">Read it</a>}
              </span>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="fy-btn fy-btn--line fy-btn--wide" onClick={() => setDialog({ edit: null })}>Add a source yourself</button>

      {dialog?.edit !== undefined && (
        <SourceDialog
          source={dialog.edit} onClose={() => setDialog(null)}
          onSave={next => { if (dialog.edit) onChange(sources.map(s => (s.id === next.id ? next : s))); else onAdd(next) }}
        />
      )}
      {dialog?.remove && (
        <Dialog title="Delete this source?" onClose={() => setDialog(null)}>
          <p>{dialog.remove.title}</p>
          {citedIds.has(dialog.remove.id) && <p className="fy-note wr-warn">You cite it in your chapters. Those places will say “source missing” until you change them.</p>}
          <div className="fy-dialog__row">
            <button type="button" className="fy-btn fy-btn--line" onClick={() => setDialog(null)}>Keep it</button>
            <button type="button" className="fy-btn fy-btn--blue" onClick={() => { onChange(sources.filter(s => s.id !== dialog.remove.id)); setDialog(null) }}>Delete</button>
          </div>
        </Dialog>
      )}
    </div>
  )
}

// What each kind of source needs besides a title, authors and a year.
const EXTRA = {
  article: [['venue', 'Journal'], ['volume', 'Volume'], ['issue', 'Issue'], ['pages', 'Pages'], ['doi', 'DOI']],
  book:    [['publisher', 'Publisher'], ['doi', 'DOI']],
  thesis:  [['publisher', 'University'], ['url', 'Link']],
  report:  [['publisher', 'Published by'], ['url', 'Link']],
  website: [['publisher', 'Name of the website'], ['url', 'Link'], ['accessed', 'Date you read it']],
}
const today = () => new Date().toLocaleDateString('en-CA')

function SourceDialog({ source, onSave, onClose }) {
  const [draft, setDraft] = useState(() => ({ type: 'article', accessed: today(), ...source, authors: (source?.authors ?? []).join('\n') }))
  const [error, setError] = useState(null)
  const set = (field, value) => setDraft(d => ({ ...d, [field]: value }))
  const fields = EXTRA[draft.type] ?? EXTRA.article

  function save(e) {
    e.preventDefault()
    const title = draft.title?.trim()
    if (!title) { setError('Add the title.'); return }
    const year = String(draft.year ?? '').trim()
    if (year && !/^\d{4}$/.test(year)) { setError('Write the year as four digits, or leave it empty.'); return }
    const url = draft.url?.trim()
    if (url && !/^https?:\/\/\S+$/.test(url)) { setError('The link should start with https://'); return }
    const next = { type: draft.type, title, authors: draft.authors.split('\n').map(a => a.trim()).filter(Boolean), year: year ? Number(year) : null }
    for (const [field] of fields) if (draft[field]?.trim()) next[field] = draft[field].trim()
    if (next.doi) next.doi = next.doi.replace(/^.*?(?=10\.\d{4,9}\/)/, '')
    // An article found online keeps its link even though the form doesn't show it.
    if (url && !next.url && !next.doi && draft.type !== 'thesis') next.url = url
    onSave(source ? { id: source.id, ...next } : next)
    onClose()
  }

  return (
    <Dialog title={source ? 'Edit this source' : 'Add a source'} onClose={onClose}>
      <form className="wr-page-form" onSubmit={save}>
        <div className="fy-field">
          <label htmlFor="source-type">What is it?</label>
          <select id="source-type" className="fy-input" value={draft.type} onChange={e => set('type', e.target.value)}>
            {SOURCE_TYPES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </div>
        <div className="fy-field">
          <label htmlFor="source-title">Title</label>
          <input id="source-title" className="fy-input" value={draft.title ?? ''} maxLength={300} onChange={e => set('title', e.target.value)} />
        </div>
        <div className="fy-field">
          <label htmlFor="source-authors">Authors, one on each line</label>
          <textarea id="source-authors" className="fy-input wr-authors" value={draft.authors} maxLength={2000} onChange={e => set('authors', e.target.value)} placeholder={'Adaeze Okonkwo\nCentral Bank of Nigeria'} />
        </div>
        <div className="wr-pair">
          <div className="fy-field">
            <label htmlFor="source-year">Year</label>
            <input id="source-year" className="fy-input" inputMode="numeric" value={draft.year ?? ''} maxLength={4} onChange={e => set('year', e.target.value)} />
          </div>
          {fields.map(([field, name]) => (
            <div className={`fy-field${['volume', 'issue', 'pages', 'accessed'].includes(field) ? '' : ' is-wide'}`} key={field}>
              <label htmlFor={`source-${field}`}>{name}</label>
              <input id={`source-${field}`} className="fy-input" type={field === 'accessed' ? 'date' : 'text'} value={draft[field] ?? ''} maxLength={500} onChange={e => set(field, e.target.value)} />
            </div>
          ))}
        </div>
        {error && <p className="fy-note fy-note--bad" role="alert">{error}</p>}
        <div className="fy-dialog__row">
          <button type="button" className="fy-btn fy-btn--line" onClick={onClose}>Cancel</button>
          <button type="submit" className="fy-btn fy-btn--blue">Save</button>
        </div>
      </form>
    </Dialog>
  )
}
