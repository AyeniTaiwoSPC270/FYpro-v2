import { useState } from 'react'
import { LimitNote } from '../shell/StepParts'
import LoadingMessages from '../../components/LoadingMessages'
import Spinner from '../../components/Spinner'
import { trackEvent } from '../../lib/analytics'
import { askWorkspace } from './ai.js'

const MIN_WORDS = 50
const KINDS = { problem: 'Fix this', source: 'Needs a source', panel: 'Your panel will ask', good: 'Strong point' }
const READING = ['Reading your chapter', 'Checking it against your other chapters', 'Writing comments']

export default function SupervisorPanel({ words, review, stale, active, onPick, onReview, request, runs, features }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const comments = review.items ?? []

  async function check() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const out = await askWorkspace({ mode: 'review', ...request() })
      onReview({ summary: out.summary, items: out.comments.map(c => ({ ...c, id: crypto.randomUUID() })) })
      trackEvent('chapter_checked', { comments: out.comments.length })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const remove = id => onReview({ ...review, items: comments.filter(c => c.id !== id) })

  return (
    <div className="wr-panel">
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
          {review.summary && <div className="wr-summary"><h2>{comments.length ? `${comments.length} ${comments.length === 1 ? 'comment' : 'comments'}` : 'Nothing left to fix'}</h2><p>{review.summary}</p></div>}
          {error && <p className="fy-note fy-note--bad" role="alert">{error}</p>}
          {runs.over
            ? <LimitNote stepKey="chapter_check" features={features} />
            : (
              <div>
                <button type="button" className={`fy-btn fy-btn--wide ${comments.length ? 'fy-btn--line' : 'fy-btn--blue'}`} onClick={check} disabled={words < MIN_WORDS}>
                  {review.summary ? 'Check it again' : 'Check this chapter'}
                </button>
                <p className="wr-hint">{words < MIN_WORDS ? `Write at least ${MIN_WORDS} words first.` : runs.left !== null ? `${runs.left} of ${runs.limit} checks left.` : ''}</p>
              </div>
            )}
        </>
      )}

      {comments.length > 0 && (
        <ul className="wr-comments">
          {comments.map(c => (
            <li key={c.id} id={`comment-${c.id}`} className={`is-${c.kind}${c.id === active ? ' is-active' : ''}`}>
              <button type="button" className="wr-comments__pick" onClick={() => onPick(c.id)} aria-label={`Show in the text: ${c.title}`}>
                <small>{KINDS[c.kind]}</small>
                <b>{c.title}</b>
                {stale.has(c.id) && <em>You have changed this line</em>}
              </button>
              <p>{c.body}</p>
              {c.fix && <p className="wr-comments__fix">{c.fix}</p>}
              <button type="button" className="fy-link fy-small" onClick={() => remove(c.id)}>{c.kind === 'good' ? 'Hide' : 'Done'}</button>
            </li>
          ))}
        </ul>
      )}
      {review.summary && <p className="wr-hint">AI can be wrong. Your real supervisor has the last word.</p>}
    </div>
  )
}
