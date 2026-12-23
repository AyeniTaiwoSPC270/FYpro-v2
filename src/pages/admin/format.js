// Words and dates for the admin page.
export const FEATURE_LABELS = {
  topic_validator:     'Topic Validator',
  chapter_architect:   'Chapter Architect',
  methodology_advisor: 'Methodology Advisor',
  writing_planner:     'Writing Planner (removed)',
  literature_map:      'Literature Map',
  abstract_generator:  'Abstract Generator (removed)',
  instrument_builder:  'Instrument Builder (removed)',
  project_reviewer:    'Project Reviewer',
  defense_simulator:   'Defence Simulator',
  red_flag_detector:   'Defence Brief (removed)',
  defence_brief:       'Defence Brief (removed)',
  meeting_prep:        'Meeting Prep (removed)',
}

export const TIER_LABELS = {
  student_pack:         'Student Plan',
  defense_pack:         'Defence Plan',
  defense_pack_upgrade: 'Defence upgrade',
  express_defense:      'Express Defence (old)',
  project_reset:        'Project reset (old)',
}

export const featureName = (key) => FEATURE_LABELS[key] || words(key)
export const tierName = (key) => TIER_LABELS[key] || words(key)

// "topic_validator" to "Topic validator"
export function words(key) {
  const text = String(key || 'unknown').replace(/[_-]+/g, ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export const naira = (n) => `₦${Number(n || 0).toLocaleString()}`
export const plural = (n, one, many = `${one}s`) => `${Number(n || 0).toLocaleString()} ${Number(n) === 1 ? one : many}`

export function fmtDate(iso) {
  if (!iso) return 'Never'
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function fmtChartDate(iso) {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

export function timeAgo(iso) {
  if (!iso) return 'Never'
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'Just now'
  const m = Math.floor(s / 60)
  if (m < 60) return `${plural(m, 'min')} ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${plural(h, 'hour')} ago`
  return `${plural(Math.floor(h / 24), 'day')} ago`
}
