import { describe, it, expect } from 'vitest'
import { projectText, shareOut, writtenSections } from './reading.js'
import { heading, paragraph } from './doc.js'

const doc = (...content) => ({ content: { type: 'doc', content } })
const source = { id: 's1', title: 'Savings', authors: ['Ada Obi'], year: 2021 }
const cite = { type: 'cite', attrs: { ids: 's1' } }

describe('writtenSections and projectText', () => {
  const docs = {
    'chapter-2': doc(paragraph('Second.')),
    'chapter-1': doc(heading('Background'), { type: 'paragraph', content: [{ type: 'text', text: 'Traders save ' }, cite, { type: 'text', text: '.' }] }),
    'chapter-3': doc(paragraph('')),
    sources: { content: { items: [source] } },
  }
  const sections = writtenSections(null, docs)
  it('lists only what is written, in order, with numbers and citations', () => {
    expect(sections.map(s => s.key)).toEqual(['chapter-1', 'chapter-2'])
    expect(sections[0].text).toContain('1.1 Background')
    expect(sections[0].text).toContain('(Obi, 2021)')
  })
  it('puts the references at the end', () => {
    const text = projectText(sections, docs)
    expect(text.indexOf('REFERENCES')).toBeGreaterThan(text.indexOf('Second.'))
    expect(text).toContain('Savings')
  })
})

describe('shareOut', () => {
  const s = (key, n) => ({ key, title: key, text: 'Word one two. '.repeat(n) })
  it('keeps everything when it fits', () => {
    expect(shareOut([s('a', 2), s('b', 3)], 1000).every(x => !x.text.includes('[...]'))).toBe(true)
  })
  it('gives long chapters what short ones leave, within the limit', () => {
    const out = shareOut([s('long', 1000), s('short', 5), s('longer', 2000)], 6000)
    expect(out.map(x => x.title)).toEqual(['long', 'short', 'longer'])
    expect(out[1].text).toBe(s('short', 5).text)
    expect(out[0].text).toMatch(/\. \[\.\.\.\]$/)
    expect(out.reduce((n, x) => n + x.text.length, 0)).toBeLessThan(6050)
  })
})
