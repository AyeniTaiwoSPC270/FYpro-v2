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
  comment_fix:         'fixes',
  project_slides:      'sets of slides',
  supervisor_corrections: 'lists of corrections',
}

export function StepHead({ title, children }) {
  return (
    <header className="st-head">
      <h1>{title}</h1>
      {children && <p>{children}</p>}
    </header>
  )
}

// For students who did this step before they came to FYPro.
export function HaveThis({ title, children }) {
  return <div className="st-have"><p>{title}</p>{children}</div>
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

const ONE_RUN = { project_slides: 'set of slides', project_reviewer: 'draft review' }

// Shown in place of the main button when the plan's runs are used up.
export function LimitNote({ stepKey, features }) {
  const limit = resolveLimit(stepKey, features)
  const what = limit === 1 ? ONE_RUN[stepKey] ?? RUN_NAMES[stepKey] : RUN_NAMES[stepKey]
  const used = `You have used your ${limit}`
  if (features.length > 0) {
    return <p className="st-limit"><span><b>{used} {what}.</b> What you already made stays here.</span></p>
  }
  return (
    <div className="st-limit">
      <p><b>{used} free {what}.</b> The Student Plan gives you more. What you already made stays here.</p>
      <Link to="/pricing" className="fy-btn fy-btn--blue fy-btn--small">Get the Student Plan, ₦2,000</Link>
    </div>
  )
}
