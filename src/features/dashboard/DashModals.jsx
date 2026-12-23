import { useState } from 'react'
import Dialog from '../../components/Dialog'
import WhereNow from '../../components/WhereNow'
import { stageReady } from '../../data/stages'

export function NewProjectModal({ onClose, onConfirm, busy }) {
  const [now, setNow] = useState({ stage: 'topic', topic: '', method: '' })
  return (
    <Dialog title="Start a new project?" onClose={onClose}>
      <p>The one you have open is kept. You can go back to it from this page at any time.</p>
      <div className="hm-new"><WhereNow value={now} onChange={setNow} /></div>
      <div className="fy-dialog__row">
        <button type="button" className="fy-btn fy-btn--line" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="button" className="fy-btn fy-btn--blue" onClick={() => onConfirm(now)} disabled={busy || !stageReady(now)}>{busy ? 'Starting…' : 'Start new project'}</button>
      </div>
    </Dialog>
  )
}

export function DeleteProjectModal({ title, onClose, onConfirm, busy }) {
  return (
    <Dialog title="Delete this project?" onClose={onClose}>
      <p>“{title}” and everything saved in it will be gone for good.</p>
      <div className="fy-dialog__row">
        <button type="button" className="fy-btn fy-btn--line" onClick={onClose} disabled={busy}>Keep it</button>
        <button type="button" className="fy-btn fy-btn--danger" onClick={onConfirm} disabled={busy}>{busy ? 'Deleting…' : 'Delete'}</button>
      </div>
    </Dialog>
  )
}
