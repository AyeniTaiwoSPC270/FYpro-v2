import Dialog from '../../components/Dialog'

export function NewProjectModal({ onClose, onConfirm, busy }) {
  return (
    <Dialog title="Start a new project?" onClose={onClose}>
      <p>The one you have open is kept. You can go back to it from this page at any time.</p>
      <div className="fy-dialog__row">
        <button type="button" className="fy-btn fy-btn--line" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="button" className="fy-btn fy-btn--blue" onClick={onConfirm} disabled={busy}>{busy ? 'Starting…' : 'Start new project'}</button>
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
