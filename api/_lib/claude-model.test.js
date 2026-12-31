import { describe, it, expect } from 'vitest'
import { CLAUDE_MODEL, buildClaudeBody, keepTextBlocks, isRefusal } from './claude-model.js'

describe('buildClaudeBody', () => {
  const body = buildClaudeBody({ max_tokens: 2000, system: 's', messages: [] })

  it('never sends sampling parameters, which this model rejects with a 400', () => {
    expect(body).not.toHaveProperty('temperature')
    expect(body).not.toHaveProperty('top_p')
    expect(body).not.toHaveProperty('top_k')
  })

  it('leaves room for thinking on top of the visible answer', () => {
    expect(body.model).toBe(CLAUDE_MODEL)
    expect(body.max_tokens).toBeGreaterThanOrEqual(2000 + 4000)
  })

  it('can answer without thinking first, with no room kept for it', () => {
    const body = buildClaudeBody({ max_tokens: 100, system: 's', messages: [], effort: 'none' })
    expect(body.thinking).toEqual({ type: 'disabled' })
    expect(body.output_config).toEqual({ effort: 'low' })
    expect(body.max_tokens).toBe(135)
  })
  it('only sets stream when asked', () => {
    expect(body).not.toHaveProperty('stream')
    expect(buildClaudeBody({ max_tokens: 1, stream: true }).stream).toBe(true)
  })
})

describe('keepTextBlocks', () => {
  it('makes content[0].text the answer when a thinking block comes first', () => {
    const data = keepTextBlocks({ content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '{"a":1}' }] })
    expect(data.content[0].text).toBe('{"a":1}')
  })

  it('passes error bodies through', () => {
    const err = { type: 'error', error: { message: 'x' } }
    expect(keepTextBlocks(err)).toEqual(err)
  })
})

it('recognises a refusal', () => {
  expect(isRefusal({ stop_reason: 'refusal' })).toBe(true)
  expect(isRefusal({ stop_reason: 'end_turn' })).toBe(false)
})
