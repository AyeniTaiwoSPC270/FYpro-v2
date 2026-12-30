// Tests for the server-side reviewer prompt registry — specifically the merged
// relevance-gate promptType that lets one Anthropic call both validate document
// relevance and produce the full review (halves PDF token cost).

import { describe, it, expect } from 'vitest'
import { getReviewerSystemPrompt, getWorkspaceSystemPrompt, buildPdfReviewerUserTextBlock } from './ai-prompts.js'

describe('getReviewerSystemPrompt — review-with-relevance', () => {
  it('prepends the relevance gate to the full reviewer prompt', () => {
    const sys = getReviewerSystemPrompt('review-with-relevance', {})
    expect(sys).toContain('"relevant": false')
    expect(sys).toContain('strict external examiner')
    expect(sys.indexOf('RELEVANCE GATE')).toBeGreaterThanOrEqual(0)
    expect(sys.indexOf('RELEVANCE GATE')).toBeLessThan(sys.indexOf('strict external examiner'))
  })

  it('puts previous-steps context before the gate when provided', () => {
    const sys = getReviewerSystemPrompt('review-with-relevance', {
      previousSteps: { validatedTopic: 'Solar micro-grid adoption in Lagos' },
    })
    expect(sys.indexOf('Solar micro-grid adoption in Lagos')).toBeLessThan(sys.indexOf('RELEVANCE GATE'))
  })

  it('leaves the legacy promptTypes untouched', () => {
    expect(getReviewerSystemPrompt('review', {})).toContain('strict external examiner')
    expect(getReviewerSystemPrompt('review', {})).not.toContain('RELEVANCE GATE')
    expect(getReviewerSystemPrompt('relevance-check')).toContain('document validator')
    expect(getReviewerSystemPrompt('unknown-type')).toBeNull()
  })
})

describe('one bar for every tool', () => {
  const bar = 'the method cannot answer the objectives'

  it('asks the reviewer for every real weakness and no fixed number', () => {
    const sys = getReviewerSystemPrompt('review', {})
    expect(sys).toContain('There is no number to reach')
    expect(sys).toContain('1 to 5 specific strengths')
    expect(sys).toContain('Exactly 5 examiner questions')
    expect(sys).toContain(bar)
  })

  it('gives the Supervisor and the drafter the same bar', () => {
    expect(getWorkspaceSystemPrompt('review', 'method')).toContain(bar)
    expect(getWorkspaceSystemPrompt('draft', 'method')).toContain(bar)
  })

  it('shows the reviewer its last review only when there was one, and clips it', () => {
    expect(getReviewerSystemPrompt('review', {})).not.toContain('YOUR LAST REVIEW')
    const sys = getReviewerSystemPrompt('review', { previousSteps: { lastReview: { grade: 'Merit', weaknesses: [{ title: 'No sample size', detail: 'x'.repeat(5000), fix: 'Show it.' }, 'junk'] } } })
    expect(sys).toContain('1. (must) No sample size')
    expect(sys).not.toContain('x'.repeat(601))
  })
})

describe('buildPdfReviewerUserTextBlock', () => {
  it('includes the student faculty/department and asks for the review JSON', () => {
    const text = buildPdfReviewerUserTextBlock({
      faculty: 'Science', department: 'Computer Science',
      level: '400', university: 'UNILAG',
    });
    expect(text).toContain('Computer Science');
    expect(text).toContain('examiner_questions');
    expect(text).toContain('Return only the JSON');
  });

  it('tolerates a missing student context object', () => {
    expect(() => buildPdfReviewerUserTextBlock(undefined)).not.toThrow();
  });
})
