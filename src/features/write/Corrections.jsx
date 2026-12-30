import { useState } from 'react'
import Dialog from '../../components/Dialog'
import LoadingMessages from '../../components/LoadingMessages'
import Spinner from '../../components/Spinner'
import { LimitNote } from '../shell/StepParts'

const MAX = 8000 // api/_lib/validate.js has the same limit
const READING = ['Reading what your supervisor wrote', 'Finding the lines they mean', 'Putting it in plain words', 'Almost done']

/**
 * Paste what the supervisor wrote, get a checklist.
 * @param {(text: string) => Promise<{ total: number, places: [string, number][], ignored: string[] }>} onSend - saves the
 *   corrections in their chapters, even if this window has been closed by then
 */
export function CorrectionsDialog({ hasWriting, onSend, onImport, onShow, onClose, runs, features }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(null)

  async function send(e) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try { setDone(await onSend(text)) } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  if (!hasWriting) {
    return (
      <Dialog title="First, bring in your chapter" onClose={onClose}>
        <p>FYPro matches each correction to the line your supervisor means, so it needs the chapter they marked. Use the same version you sent them.</p>
        <div className="fy-dialog__row">
          <button type="button" className="fy-btn fy-btn--line" onClick={onClose}>Cancel</button>
          <button type="button" className="fy-btn fy-btn--blue" onClick={onImport}>Bring in my Word file</button>
        </div>
      </Dialog>
    )
  }

  if (done) {
    return (
      <Dialog title={done.total === 0 ? 'No corrections in that' : `${done.total} ${done.total === 1 ? 'thing' : 'things'} to sort out`} onClose={onClose}>
        {done.total === 0
          ? <p>Nothing in what you pasted asks for a change, so it did not count as one of your runs.</p>
          : <ul className="wr-found">{done.places.map(([name, count]) => <li key={name}><b>{name}</b><span>{count} {count === 1 ? 'correction' : 'corrections'}</span></li>)}</ul>}
        {done.ignored.length > 0 && (
          <div className="fy-note wr-warn"><b>Not counted as corrections</b><ul>{done.ignored.map(line => <li key={line}>{line}</li>)}</ul></div>
        )}
        <div className="fy-dialog__row">
          <button type="button" className="fy-btn fy-btn--blue" onClick={done.total ? onShow : onClose}>{done.total ? 'Show me' : 'Close'}</button>
        </div>
      </Dialog>
    )
  }

  return (
    <Dialog title="What did your supervisor say?" onClose={onClose}>
      <form onSubmit={send}>
        <p>Paste it exactly as they wrote it, from WhatsApp, email or your marked copy. You get a checklist that says what each one means and which line it is about.</p>
        <textarea
          className="fy-input wr-gap wr-paste" aria-label="Your supervisor’s corrections" maxLength={MAX} rows={8} value={text} readOnly={busy} onChange={e => setText(e.target.value)}
          placeholder={'For example:\nYour problem statement is too long\nCite this in 2.3\nWhy 150 respondents?'}
        />
        {busy && <div className="wr-wait wr-gap" role="status"><Spinner size={28} /><LoadingMessages messages={READING} /><p>You can close this and keep writing. They will appear beside your text.</p></div>}
        {error && <p className="fy-note fy-note--bad wr-gap" role="alert">{error}</p>}
        {runs.over && <LimitNote stepKey="supervisor_corrections" features={features} />}
        {!busy && !runs.over && runs.left !== null && <p className="fy-small">{runs.left} of {runs.limit} lists left. You can paste many corrections at once.</p>}
        <div className="fy-dialog__row">
          <button type="button" className="fy-btn fy-btn--line" onClick={onClose}>{busy ? 'Close' : 'Cancel'}</button>
          {!runs.over && <button type="submit" className="fy-btn fy-btn--blue" disabled={busy || text.trim().length < 5}>{busy ? 'Reading…' : 'Make my checklist'}</button>}
        </div>
      </form>
    </Dialog>
  )
}
