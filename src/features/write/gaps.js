// Gaps the AI leaves for the student, such as "[your figure: sample size]". It doesn't always start
// them with "your", so other instructions count too: "[state the test used]", "[Cu __ wt%]".
// Numbers like "[2, 3]" and words added to a quote, "[the economy]", are not gaps.
const ASKS = 'your|state|confirm|insert|specify|describe|enter|provide|include|attach|explain|give|name the|list the|fill in|write|if (?:already|you|any)|to be|add (?!a source)'
export const GAP = new RegExp(`\\[(?:(?:${ASKS})\\s*\\b[^\\]]+|[^\\]]*__[^\\]]*)\\]`, 'gi')
export const countGaps = text => (text.match(GAP) ?? []).length
