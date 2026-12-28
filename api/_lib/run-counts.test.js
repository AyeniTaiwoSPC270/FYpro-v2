import { describe, it, expect } from 'vitest'
import { mergeRunCounts } from './run-counts.js'

describe('mergeRunCounts — what the browser may save', () => {
  it('ignores a free student\'s count for the steps the server counts itself', () => {
    // The browser counts before the request is sent. Saving that made the server count the same try twice.
    const merged = mergeRunCounts({}, { topic_validator: 1, chapter_architect: 1, methodology_advisor: 1 }, false)
    expect(merged).toEqual({})
  })
  it('leaves the server\'s own number alone', () => {
    expect(mergeRunCounts({ chapter_architect: 1 }, { chapter_architect: 3 }, false)).toEqual({ chapter_architect: 1 })
  })
  it('still keeps the higher number for tools only the browser counts', () => {
    expect(mergeRunCounts({ literature_map: 2 }, { literature_map: 1, red_flag_detector: 1 }, false))
      .toEqual({ literature_map: 2, red_flag_detector: 1 })
  })
  it('keeps saving the steps for a paid student, whom the server does not count', () => {
    expect(mergeRunCounts({ chapter_architect: 1 }, { chapter_architect: 4 }, true)).toEqual({ chapter_architect: 4 })
  })
  it('skips odd keys and values', () => {
    expect(mergeRunCounts({}, { 'Bad Key': 3, literature_map: 'many', _reset_at: '2026-12-28T00:00:00Z' }, true))
      .toEqual({ literature_map: 0, _reset_at: '2026-12-28T00:00:00Z' })
  })
})
