// Shown once after sign-up when this browser holds a project started before the account existed.
import Dialog from './Dialog'

interface Props {
  onBringOver: () => void
  onStartFresh: () => void
}

const stay = () => {}   // the student has to choose, so Escape and outside clicks do nothing

export default function AnonymousMigrationModal({ onBringOver, onStartFresh }: Props) {
  return (
    <Dialog title="Keep the project you started?" onClose={stay}>
      <p>You worked on a project here before you signed up. We can move it into your account.</p>
      <div className="fy-dialog__row">
        <button type="button" className="fy-btn fy-btn--line" onClick={onStartFresh}>Start a new one</button>
        <button type="button" className="fy-btn fy-btn--blue" onClick={onBringOver}>Keep it</button>
      </div>
    </Dialog>
  )
}
