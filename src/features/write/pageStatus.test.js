import { describe, it, expect } from 'vitest'
import { stillFromFile } from './endMatter.js'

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
