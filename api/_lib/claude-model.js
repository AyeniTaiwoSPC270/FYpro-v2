// Single source of truth for which Claude model FYPro runs on and how requests
// to it are shaped. Every Anthropic call site builds its body here, so changing
// model is a one-file edit.

export const CLAUDE_MODEL = 'claude-haiku-5-5';

// The model thinks before it answers and that thinking counts toward
// max_tokens. Callers size max_tokens for the visible answer, so headroom is
// added on top; without it a long answer would be cut off mid-JSON.
const THINKING_HEADROOM = 4000;
// Limits were tuned on Sonnet 4.6, whose tokenizer counts the same text as fewer tokens.
const TOKENIZER_GROWTH = 1.35;

export const REFUSAL_MESSAGE =
  "FYPro's AI couldn't answer this one. Try rewording your topic or text, then run it again.";

/**
 * Builds a Messages API body. temperature/top_p/top_k are deliberately absent:
 * this model rejects them with a 400.
 * @param {object} o
 * @param {number} o.max_tokens - Budget for the visible answer
 * @param {string} o.system
 * @param {Array}  o.messages
 * @param {'none'|'low'|'medium'|'high'} [o.effort='low'] - How much the model thinks first. 'none' is for quick sorting jobs
 * @param {boolean} [o.stream]
 */
export function buildClaudeBody({ max_tokens, system, messages, effort = 'low', stream = false }) {
  const thinks = effort !== 'none';
  return {
    model: CLAUDE_MODEL,
    max_tokens: Math.ceil(max_tokens * TOKENIZER_GROWTH) + (thinks ? THINKING_HEADROOM : 0),
    system,
    messages,
    thinking: { type: thinks ? 'adaptive' : 'disabled' },
    output_config: { effort: thinks ? effort : 'low' },
    ...(stream ? { stream: true } : {}),
  };
}

/**
 * Drops non-text blocks so `content[0].text` is always the answer. Responses can
 * start with thinking blocks, and both the server and the browser read by position.
 * Mutates and returns `data`; error bodies pass through untouched.
 */
export function keepTextBlocks(data) {
  if (Array.isArray(data?.content)) {
    data.content = data.content.filter(b => b?.type === 'text');
  }
  return data;
}

/** True when safety classifiers declined the request (HTTP 200, not an error status). */
export function isRefusal(data) {
  return data?.stop_reason === 'refusal';
}
