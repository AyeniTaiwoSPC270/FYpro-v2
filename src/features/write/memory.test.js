import { describe, it, expect } from 'vitest'
import { afterCheck, afterImport, closeComment, lastCheck, withReviewPoint } from './memory.js'

const item = (id, over) => ({ id, kind: 'problem', level: 'must', title: id, body: 'b', fix: 'f', quote: 'q', ...over })

describe('what the Supervisor remembers', () => {
  it('remembers a comment marked as done, and settles it the second time', () => {
    const once = closeComment({ items: [item('a'), item('b')], seen: ['x'] }, 'a')
    expect(once.items.map(i => i.id)).toEqual(['b'])
    expect(once.closed).toMatchObject([{ title: 'a', closed: true }])
    expect(once.closed[0]).not.toHaveProperty('final')
    expect(closeComment({ items: [item('a', { still: true })] }, 'a').closed[0].final).toBe(true)
  })

  it('does not count corrections and strong points', () => {
    expect(closeComment({ items: [item('a', { kind: 'supervisor' })] }, 'a')).not.toHaveProperty('closed')
    expect(lastCheck({ seen: ['x'], items: [item('s', { kind: 'supervisor' }), item('g', { kind: 'good' }), item('a', { proposal: {} })] }).items).toEqual([{ kind: 'problem', level: 'must', title: 'a', body: 'b', fix: 'f', quote: 'q' }])
  })

  it('has nothing to say about a chapter it has not read', () => {
    expect(lastCheck(undefined)).toBeNull()
    expect(lastCheck({ summary: 'Old check', items: [item('a')] })).toBeNull()
  })

  it('takes in a point from the reviewer once', () => {
    const point = { title: 'Two sizes', detail: 'd', fix: 'f', quote: 'The sample is 120', level: 'must' }
    const first = withReviewPoint(undefined, point, 'x')
    expect(first).toMatchObject({ id: 'x', comments: { items: [{ id: 'x', review: true, level: 'must', body: 'd' }] } })
    expect(withReviewPoint(first.comments, point, 'y')).toEqual({ id: 'x', comments: first.comments })
  })

  it('carries settled points through a check and everything through an import', () => {
    const before = { summary: 's', items: [item('a')], seen: ['x'], closed: [{ title: 'done', level: 'must', closed: true }, { title: 'mine', level: 'must', closed: true, final: true }] }
    expect(afterCheck(before, { items: [], seen: ['y'] })).toEqual({ items: [], seen: ['y'], closed: [before.closed[1]] })
    const imported = afterImport(before)
    expect(imported).not.toHaveProperty('summary')
    expect(lastCheck(imported).items.map(i => i.title)).toEqual(['a', 'done', 'mine'])
  })
})
