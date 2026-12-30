// What the last topic check said, so the same words get the same answer and our own suggestions pass.

const plain = topic => String(topic ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const MAX_KEPT = 12

/** The result as it is kept: with the topic that was checked, and every topic FYPro has suggested in this project. */
export function keepCheck(result, topic, before) {
  const now = [
    { topic: result.refined_topic, explanation: result.refined_explanation },
    ...(result.alternatives ?? []).map(a => ({ topic: a?.topic, explanation: a?.explanation })),
  ].filter(s => typeof s.topic === 'string' && s.topic.trim())
  const seen = new Set(now.map(s => plain(s.topic)))
  const older = (before?.suggested ?? []).filter(s => !seen.has(plain(s.topic)))
  return { ...result, checked: topic, suggested: [...now, ...older].slice(0, MAX_KEPT) }
}

/**
 * The answer for a topic we already have one for, or null when it has to be checked.
 * @param {string} topic
 * @param {object|null} last - the last check, as keepCheck left it
 */
export function knownAnswer(topic, last) {
  if (!last) return null
  const words = plain(topic)
  const ours = (last.suggested ?? []).find(s => plain(s.topic) === words)
  if (ours) {
    return {
      ...last, verdict: 'Researchable', verdict_reason: 'This is the wording FYPro suggested, so it passes as it is.',
      problems: [], refined_topic: topic, refined_explanation: ours.explanation ?? '', checked: topic,
      // The papers were found for the last topic. They fit its sharper version, not a different idea.
      papers: plain(last.refined_topic) === words ? last.papers : [],
    }
  }
  return last.checked && plain(last.checked) === words ? last : null
}
