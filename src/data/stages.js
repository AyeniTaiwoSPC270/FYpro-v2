// "Where are you now?" Asked at setup and when a new project starts, so nobody repeats work they have done.
export const STAGES = [
  { key: 'topic',       name: 'I need a topic, or want mine checked' },
  { key: 'approved',    name: 'My topic is approved' },
  { key: 'writing',     name: 'I have started writing' },
  { key: 'corrections', name: 'My supervisor sent corrections' },
]

// The same names the Methodology Advisor uses.
export const METHODS = ['Quantitative', 'Qualitative', 'Mixed Methods']

const HAS_CHAPTERS = ['writing', 'corrections']
export const hasChapters = stage => HAS_CHAPTERS.includes(stage)

/** False until we know the topic of a student who says they have one. */
export const stageReady = ({ stage, topic }) => stage === 'topic' || topic.trim().length >= 5

/**
 * What to save as already done, and which page opens first.
 * @param {{ stage: string, topic: string, method: string }} now
 * @returns {{ have: { topic?: string, plan?: boolean, method?: string }, step: number, path: string }}
 */
export function startFrom({ stage, topic, method }) {
  if (stage === 'topic') return { have: {}, step: 0, path: '/app' }
  const approved = topic.trim()
  if (!hasChapters(stage)) return { have: { topic: approved }, step: 1, path: '/app' }
  return { have: { topic: approved, plan: true, ...(method && { method }) }, step: 3, path: `/write?start=${stage}` }
}
