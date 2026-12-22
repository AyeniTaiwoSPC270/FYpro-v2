// Pieces every step screen shares.
import { Link } from 'react-router-dom'
import LoadingMessages from '../../components/LoadingMessages'
import Spinner from '../../components/Spinner'
import { resolveLimit } from '../../hooks/useRunLimit'

const RUN_NAMES = {
  topic_validator:     'topic checks',
  chapter_architect:   'chapter outlines',
  methodology_advisor: 'method plans',
  literature_map:      'literature maps',
  project_reviewer:    'draft reviews',
  defense_simulator:   'practice defences',
  chapter_check:       'chapter checks',
  chapter_draft:       'section drafts',
}

export function StepHead({ title, children }) {
  return (
    <header className="st-head">
      <h1>{title}</h1>
      {children && <p>{children}</p>}
    </header>
  )
}

export function Working({ messages, children }) {
  return (
    <div className="st-card st-working" role="status">
      <span className="st-working__spin"><Spinner size={34} /></span>
      <LoadingMessages messages={messages} />
      {children}
    </div>
  )
}

// Shown in place of the main button when the plan's runs are used up.
export function LimitNote({ stepKey, features }) {
  const used = `You have used your ${resolveLimit(stepKey, features)}`
  if (features.length > 0) {
    return <p className="st-limit"><span><b>{used} {RUN_NAMES[stepKey]}.</b> What you already made stays here.</span></p>
  }
  return (
    <div className="st-limit">
      <p><b>{used} free {RUN_NAMES[stepKey]}.</b> The Student Plan gives you more. What you already made stays here.</p>
      <Link to="/pricing" className="fy-btn fy-btn--blue fy-btn--small">Get the Student Plan, ₦2,000</Link>
    </div>
  )
}
