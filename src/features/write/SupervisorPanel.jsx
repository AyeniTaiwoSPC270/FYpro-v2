import { useEffect, useState } from 'react'
import { LimitNote } from '../shell/StepParts'
import LoadingMessages from '../../components/LoadingMessages'
import Spinner from '../../components/Spinner'
import { trackEvent } from '../../lib/analytics'
import { askWorkspace } from './ai.js'
import { isCorrection } from './corrections.js'
import { lastCheck } from './memory.js'
import { fingerprint, isMust } from '../../../api/_lib/ready.js'

const MIN_WORDS = 50
const KINDS = { problem: 'Needs fixing', source: 'Needs a source', panel: 'Your panel will ask', good: 'Strong point', repeat: 'Said twice', supervisor: 'Your supervisor wrote' }
const READING = ['Reading your chapter', 'Checking it against your other chapters', 'Checking your conclusions', 'Looking for repeats', 'Writing comments']

// New wording for one comment, next to the old. Nothing in the chapter changes until they choose it.
function Proposal({ comment, preview, onAccept, onKeep }) {
  const { text, papers } = preview(comment.proposal)
  return (
    <div className="wr-fix">
      <h3>Yours</h3>
      <p className="is-old">{comment.proposal.shown}</p>
      <h3>New wording</h3>
      <p className="is-new">{text}</p>
      {papers.length > 0 && <><h3>It cites</h3><ul>{papers.map(p => <li key={p.title}>{p.url ? <a href={p.url} target="_blank" rel="noopener noreferrer">{p.reference}</a> : p.reference}{p.line && <q>{p.line}</q>}</li>)}</ul></>}
      {comment.proposal.note && <p>{comment.proposal.note}</p>}
      <div className="wr-fix__row">
        <button type="button" className="fy-btn fy-btn--blue fy-btn--small" onClick={onAccept}>Use this</button>
        <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={onKeep}>Keep mine</button>
      </div>
    </div>
  )
}

export default function SupervisorPanel({ words, review, stale, active, onPick, onReview, request, runs, fixRuns, features, passageFor, onComment, previewFix, onAccept, copies = [], onCompare, onPaste, onDraft, fixNow = null, onBackToReview = null }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [same, setSame] = useState(false) // nothing has changed since the last check
  const [showCould, setShowCould] = useState(false)
  const [fixing, setFixing] = useState([]) // ids of comments being fixed
  const [fixErrors, setFixErrors] = useState({})
  const all = review.items ?? []
  const corrections = all.filter(isCorrection)
  const comments = all.filter(c => !isCorrection(c))
  const must = comments.filter(isMust)
  const late = comments.filter(c => c.late && !isMust(c))
  const could = comments.filter(c => !isMust(c) && !c.late && c.kind !== 'good')
  const good = comments.filter(c => c.kind === 'good')
  const settled = corrections.filter(c => c.done).length

  async function check() {
    if (busy) return
    const body = request()
    const asked = fingerprint(JSON.stringify(body))
    const last = lastCheck(review)
    setError(null)
    setSame(Boolean(last) && review.asked === asked)
    if (last && review.asked === asked) return
    setBusy(true)
    try {
      const out = await askWorkspace({ mode: 'review', ...body, ...(last && { last }) })
      onReview({ summary: out.summary, items: out.comments.map(c => ({ ...c, id: crypto.randomUUID() })), fixed: out.fixed, ready: out.ready, seen: out.seen, seenOthers: out.seenOthers, asked })
      trackEvent('chapter_checked', { comments: out.comments.length, must: out.comments.filter(isMust).length, late: out.comments.filter(c => c.late).length, again: Boolean(last), ready: out.ready })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function fix(c) {
    const found = passageFor(c)
    if (!found || fixing.includes(c.id)) return
    const { passage, shown, cites, cited } = found
    setFixing(ids => [...ids, c.id])
    setFixErrors(all => ({ ...all, [c.id]: null }))
    try {
      const out = await askWorkspace({ mode: 'fix', ...request(), passage, cited, comment: { kind: c.kind, title: c.title, body: isCorrection(c) ? `The student's supervisor wrote: "${c.original.slice(0, 280)}". ${c.body}`.slice(0, 600) : c.body, fix: c.fix } })
      onComment(c.id, out.text ? { proposal: { passage, shown, cites, text: out.text, sources: out.sources, lines: out.lines, note: out.note }, cannot: undefined } : { cannot: out.note })
      trackEvent('comment_fixed', { kind: c.kind, offered: Boolean(out.text) })
    } catch (err) {
      setFixErrors(all => ({ ...all, [c.id]: err.message }))
    } finally {
      setFixing(ids => ids.filter(id => id !== c.id))
    }
  }

  // They pressed "Fix this" on a point in the Project Reviewer, so the new wording is asked for straight away.
  useEffect(() => {
    const c = fixNow && comments.find(x => x.id === fixNow)
    if (c && !c.proposal && !c.cannot && !c.gaps && !c.cites && !fixRuns.over) fix(c)
  }, [fixNow]) // eslint-disable-line react-hooks/exhaustive-deps -- once for each point they open

  const comment = c => (c.done ? (
    <li key={c.id} id={`comment-${c.id}`} className="is-done">
      <b>{c.title}</b>
      <button type="button" className="fy-link fy-small" onClick={() => onComment(c.id, { done: undefined })} aria-label={`Not done yet: ${c.title}`}>Not done yet</button>
    </li>
  ) : (
    <li key={c.id} id={`comment-${c.id}`} className={`is-${c.kind}${c.id === active ? ' is-active' : ''}`}>
      {isCorrection(c) && <><small>{KINDS.supervisor}</small><q>{c.original}</q></>}
      {c.quote ? (
        <button type="button" className="wr-comments__pick" onClick={() => onPick(c.id)} aria-label={`Show in the text: ${c.title}`}>
          {!isCorrection(c) && <small>{c.review ? 'From your review' : KINDS[c.kind]}{c.still && ', still open'}</small>}
          <b>{c.title}</b>
          {stale.has(c.id) && <em>You have changed this line</em>}
        </button>
      ) : <b>{c.title}</b>}
      <p>{c.body}</p>
      {c.fix && !c.proposal && <p className="wr-comments__fix">{c.fix}</p>}
      {c.cannot && <p className="wr-comments__left"><strong>Left for you.</strong> {c.cannot}</p>}
      {fixErrors[c.id] && <p className="fy-note fy-note--bad" role="alert">{fixErrors[c.id]}</p>}
      {c.proposal && !stale.has(c.id)
        ? <Proposal comment={c} preview={previewFix} onAccept={() => onAccept(c)} onKeep={() => onComment(c.id, { proposal: undefined })} />
        : (
          <div className="wr-comments__row">
            {c.kind === 'repeat' && !stale.has(c.id) && <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={() => onCompare(c)}>Compare them</button>}
            {c.draft && <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={onDraft} aria-label={`Draft it: ${c.title}`}>Draft it</button>}
            {c.quote && !c.draft && c.kind !== 'good' && c.kind !== 'repeat' && !c.cannot && !c.gaps && !c.cites && !stale.has(c.id) && !fixRuns.over && (
              <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={() => fix(c)} disabled={fixing.includes(c.id)} aria-label={`Fix this: ${c.title}`}>{fixing.includes(c.id) ? 'Rewriting it…' : 'Fix this'}</button>
            )}
            <button type="button" className="fy-link fy-small" onClick={() => onComment(c.id, isCorrection(c) ? { done: true, proposal: undefined } : null)}>{c.kind === 'good' ? 'Hide' : 'Done'}</button>
          </div>
        )}
    </li>
  ))

  return (
    <div className="wr-panel">
      {onBackToReview && <button type="button" className="fy-btn fy-btn--line fy-btn--wide" onClick={onBackToReview}>Back to your review</button>}
      <section className="wr-theirs">
        <h2>{corrections.length ? `${settled} of ${corrections.length} corrections done` : 'Did your supervisor send it back?'}</h2>
        {!corrections.length && <p>Paste their corrections. You get a checklist that says what each one means and where it goes.</p>}
        {corrections.length > 0 && <ul className="wr-comments" aria-label="Corrections from your supervisor">{[...corrections.filter(c => !c.done), ...corrections.filter(c => c.done)].map(comment)}</ul>}
        <button type="button" className="fy-btn fy-btn--line fy-btn--wide" onClick={onPaste}>{corrections.length ? 'Paste more corrections' : 'Paste their corrections'}</button>
      </section>

      {!review.summary && !busy && (
        <>
          <h2>Have this chapter checked</h2>
          <p>The AI Supervisor reads it against your topic, your method and your other chapters, then comments on the exact lines to fix.</p>
        </>
      )}

      {busy ? (
        <div className="wr-wait" role="status"><Spinner size={28} /><LoadingMessages messages={READING} /><p>You can keep writing.</p></div>
      ) : (
        <>
          {review.summary && (
            <div className="wr-summary">
              <h2 className={!must.length && review.ready ? 'is-ready' : undefined}>{must.length ? `${must.length} to fix` : review.ready ? 'Ready' : 'All dealt with'}</h2>
              {must.length === 0 && <p>{review.ready ? 'FYPro found nothing you must fix when it last read this chapter.' : 'Check it again to see if this chapter is ready.'}</p>}
              {(must.length > 0 || review.ready) && <p>{review.summary}</p>}
            </div>
          )}
          {review.fixed?.length > 0 && <div className="wr-fixed"><h3>Fixed since the check before</h3><ul>{review.fixed.map(title => <li key={title}>{title}</li>)}</ul></div>}
          {error && <p className="fy-note fy-note--bad" role="alert">{error}</p>}
          {same && <p className="fy-note" role="status">Nothing has changed since the last check, so the answer would be the same. No check was used.</p>}
          {runs.over
            ? <LimitNote stepKey="chapter_check" features={features} />
            : (
              <div>
                <button type="button" className={`fy-btn fy-btn--wide ${must.length || review.ready ? 'fy-btn--line' : 'fy-btn--blue'}`} onClick={check} disabled={words < MIN_WORDS}>
                  {review.summary ? 'Check it again' : 'Check this chapter'}
                </button>
                <p className="wr-hint">{words < MIN_WORDS ? `Write at least ${MIN_WORDS} words first.` : runs.left !== null ? `${runs.left} of ${runs.limit} checks left.` : ''}</p>
              </div>
            )}
        </>
      )}

      {copies.length > 0 && (
        <ul className="wr-comments" aria-label="Paragraphs that are nearly the same">
          {copies.map(c => (
            <li key={c.id} className="is-repeat">
              <small>{KINDS.repeat}</small>
              <b>Nearly the same paragraph twice</b>
              <p>{c.start}</p>
              <div className="wr-comments__row"><button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={() => onCompare(c)}>Compare them</button></div>
            </li>
          ))}
        </ul>
      )}

      {must.length > 0 && <ul className="wr-comments" aria-label="Must fix">{must.map(comment)}</ul>}
      {late.length > 0 && (
        <section className="wr-late">
          <h3>We missed {late.length === 1 ? 'this' : 'these'} last time</h3>
          <p>{late.length === 1 ? 'It was' : 'They were'} there before, so {late.length === 1 ? 'it does' : 'they do'} not stop this chapter being ready. Worth fixing if you can.</p>
          <ul className="wr-comments" aria-label="Missed last time">{late.map(comment)}</ul>
        </section>
      )}
      {could.length > 0 && (
        <details className="wr-more" open={showCould || could.some(c => c.id === active)} onToggle={e => setShowCould(e.currentTarget.open)}>
          <summary>Could improve ({could.length})</summary>
          <ul className="wr-comments">{could.map(comment)}</ul>
        </details>
      )}
      {good.length > 0 && <ul className="wr-comments" aria-label="Strong points">{good.map(comment)}</ul>}
      {all.length > 0 && fixRuns.over && <LimitNote stepKey="comment_fix" features={features} />}
      {all.length > 0 && !fixRuns.over && fixRuns.left !== null && <p className="wr-hint">{fixRuns.left} of {fixRuns.limit} fixes left. You see the new wording before anything changes.</p>}
      {review.summary && <p className="wr-hint">AI can be wrong. Your real supervisor has the last word.</p>}
    </div>
  )
}
