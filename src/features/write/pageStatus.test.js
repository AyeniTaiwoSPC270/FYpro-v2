import { describe, it, expect } from 'vitest'
import { pageContent, stillFromFile } from './endMatter.js'
import { leftToDo } from './doc.js'

const p = text => ({ type: 'paragraph', content: [{ type: 'text', text }] })
const h = text => ({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text }] })
const end = { front: [h('UNIVERSITY OF EXAMPLE'), p('DECLARATION'), p('My own work.')], references: [], appendices: [] }

describe('stillFromFile', () => {
  it('is true for a page the imported file had, even one made only of headings', () => {
    expect(stillFromFile('titlepage', {}, end)).toBe(true)
    expect(stillFromFile('declaration', {}, end)).toBe(true)
  })
  it('is false for a page the file did not have', () => {
    expect(stillFromFile('dedication', {}, end)).toBe(false)
    expect(stillFromFile('declaration', {}, null)).toBe(false)
  })
  it('is false once the student has typed on the page', () => {
    expect(stillFromFile('declaration', { declaration: { content: { type: 'doc', content: [] } } }, end)).toBe(false)
  })
})

describe('the blank pages we make', () => {
  it('are all counted under Still to do until filled in', () => {
    const cover = { topic: 'A topic', name: 'A Student', department: 'Economics', university: 'UNILAG' }
    for (const [key, gaps] of [['declaration', 1], ['dedication', 1], ['acknowledgements', 1]]) {
      const page = { type: 'doc', content: pageContent(key, {}, null, cover) }
      expect(leftToDo(page, key)).toEqual([`${key}: ${gaps} ${gaps === 1 ? 'gap' : 'gaps'} to fill in yourself`])
    }
  })
})
