import { describe, it, expect } from 'vitest'
import { keepCorrections, placeCorrections } from './corrections.js'

const c = (title, over) => ({ kind: 'supervisor', title, original: title, quote: '', ...over })
let n = 0
const id = () => `id${++n}`

describe('corrections', () => {
  it('puts each one in its own chapter, before the AI comments', () => {
    const before = { summary: 'Fine.', items: [{ kind: 'problem', title: 'Old' }] }
    const out = placeCorrections([c('Cite', { chapter: 'chapter-2' }), c('Recast', { chapter: 'chapter-1' }), c('Shorten', { chapter: 'chapter-2' })], key => (key === 'chapter-2' ? before : undefined), id)
    expect(out.map(p => [p.key, p.added, p.comments.items.map(i => i.title)])).toEqual([['chapter-2', 2, ['Cite', 'Shorten', 'Old']], ['chapter-1', 1, ['Recast']]])
    expect(out[0].comments.summary).toBe('Fine.')
    expect(out[0].comments.items[0]).not.toHaveProperty('chapter')
  })

  it('does not add the same one twice, unless it came back after being done', () => {
    const had = done => () => ({ items: [c('Cite', { done })] })
    expect(placeCorrections([c('Cite', { chapter: 'chapter-1' })], had(false), id)).toEqual([])
    expect(placeCorrections([c('Cite', { chapter: 'chapter-1' })], had(true), id)[0].added).toBe(1)
  })

  it('survives a new check and a new import', () => {
    const now = { summary: 'Old', items: [c('Cite'), { kind: 'problem', title: 'Vague' }] }
    expect(keepCorrections(now, { summary: 'New', items: [{ kind: 'good', title: 'Clear' }] })).toEqual({ summary: 'New', items: [c('Cite'), { kind: 'good', title: 'Clear' }] })
    expect(keepCorrections(now)).toEqual({ items: [c('Cite')] })
    expect(keepCorrections(undefined)).toEqual({})
  })
})
