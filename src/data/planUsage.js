import { DAILY_LIMITS, DEFENCES_A_DAY } from '../../api/_lib/free-limits.js'
import { resolveLimit } from '../hooks/useRunLimit'

const ROWS = [
  ['topic_validator',     'Topic Validator'],
  ['chapter_architect',   'Chapter Architect'],
  ['methodology_advisor', 'Methodology Advisor'],
  ['literature_map',      'Literature Map'],
  ['chapter_check',       'Chapter checks'],
  ['chapter_draft',       'Section drafts'],
  ['comment_fix',         'Fixes for comments'],
  ['supervisor_corrections', 'Supervisor corrections'],
  ['project_slides',      'Defence slides'],
  ['project_reviewer',    'Project Reviewer'],
]

// Which daily counter each row draws on.
const COUNTER = {
  topic_validator: 'topic-validator', chapter_architect: 'claude', methodology_advisor: 'claude', literature_map: 'literature-map',
  chapter_check: 'workspace', chapter_draft: 'workspace', supervisor_corrections: 'workspace', project_slides: 'workspace',
  comment_fix: 'workspace-fix', project_reviewer: 'reviewer',
}

export function planName(features) {
  if (features.includes('defense_pack')) return 'Defence Plan'
  if (features.includes('student_pack')) return 'Student Plan'
  if (features.includes('express_defense')) return 'Defence Access'
  return 'Free plan'
}

// One line per feature for the plan card: what is left, or which plan opens it.
// `today` is what the server says is left of the daily limits, or null if it has not said.
export function planUsage(features, runCounts, today = null) {
  const defence = features.includes('defense_pack') || features.includes('express_defense')
  const paid = defence || features.includes('student_pack')
  const daily = (left, max) => (left === null || left === undefined ? null : `${left} of ${max} left today`)
  const rows = ROWS.map(([key, label]) => {
    if (!paid && key === 'literature_map') return { key, label, value: 'Student Plan', locked: true }
    const limit = resolveLimit(key, features)
    if (limit === null) {
      const max = DAILY_LIMITS[COUNTER[key]]
      const left = today?.left?.[COUNTER[key]]
      return { key, label, value: daily(left, max) ?? `Up to ${max} a day`, empty: left === 0 }
    }
    const left = Math.max(0, limit - (runCounts[key] ?? 0))
    return { key, label, value: `${left} of ${limit} left`, empty: left === 0 }
  })
  rows.push({
    key: 'defense_simulator', label: 'Defence Simulator',
    value: defence ? daily(today?.defences, DEFENCES_A_DAY) ?? `${DEFENCES_A_DAY} a day` : 'One free try',
    empty: defence && today?.defences === 0,
  })
  return rows
}
