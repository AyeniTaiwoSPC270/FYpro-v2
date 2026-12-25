import { beforeEach, describe, expect, it, vi } from 'vitest'
import { saveDraftTopic, readDraftTopic, clearDraftTopic, saveReviewFirst, saveReviewFirstFrom, takeReviewFirst } from './draftTopic'

describe('draft topic', () => {
  beforeEach(() => {
    const store = new Map()
    vi.stubGlobal('localStorage', {
      getItem: k => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, v),
      removeItem: k => store.delete(k),
    })
  })

  it('keeps a trimmed topic until it is cleared', () => {
    saveDraftTopic('  Solar dryers for cassava  ')
    expect(readDraftTopic()).toBe('Solar dryers for cassava')
    clearDraftTopic()
    expect(readDraftTopic()).toBe('')
  })

  it('ignores an empty topic and does not replace a saved one', () => {
    saveDraftTopic('Solar dryers')
    saveDraftTopic('   ')
    expect(readDraftTopic()).toBe('Solar dryers')
  })

  it('survives blocked storage', () => {
    vi.stubGlobal('localStorage', { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') }, removeItem() { throw new Error('blocked') } })
    expect(() => saveDraftTopic('x')).not.toThrow()
    expect(readDraftTopic()).toBe('')
  })

  it('opens the review once, and only within a day', () => {
    expect(takeReviewFirst()).toBe(false)
    saveReviewFirst()
    expect(takeReviewFirst()).toBe(true)
    expect(takeReviewFirst()).toBe(false)
    localStorage.setItem('fypro_review_first', String(Date.now() - 25 * 60 * 60 * 1000))
    expect(takeReviewFirst()).toBe(false)
  })

  it('opens the review for visitors sent by the link in bio page', () => {
    saveReviewFirstFrom('?utm_source=links')
    expect(takeReviewFirst()).toBe(false)
    saveReviewFirstFrom('?next=review&utm_source=links')
    expect(takeReviewFirst()).toBe(true)
  })
})
