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

export function planName(features) {
  if (features.includes('defense_pack')) return 'Defence Plan'
  if (features.includes('student_pack')) return 'Student Plan'
  if (features.includes('express_defense')) return 'Defence Access'
  return 'Free plan'
}

// One line per feature for the plan card: what is left, or which plan opens it.
export function planUsage(features, runCounts) {
  const defence = features.includes('defense_pack') || features.includes('express_defense')
  const paid = defence || features.includes('student_pack')
  const rows = ROWS.map(([key, label]) => {
    if (!paid && key === 'literature_map') return { key, label, value: 'Student Plan', locked: true }
    const limit = resolveLimit(key, features)
    if (limit === null) return { key, label, value: 'No limit' }
    const left = Math.max(0, limit - (runCounts[key] ?? 0))
    return { key, label, value: `${left} of ${limit} left`, empty: left === 0 }
  })
  rows.push({ key: 'defense_simulator', label: 'Defence Simulator', value: defence ? '5 a day' : 'One free try' })
  return rows
}
