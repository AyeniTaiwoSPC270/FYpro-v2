import { describe, it, expect } from 'vitest'
import { DOMParser, XMLSerializer } from '@xmldom/xmldom'
import mammoth from 'mammoth'
import JSZip from 'jszip'
import { parseEquation, toOmml, toMathML } from './equation.js'
import { docText, addDraft } from './doc.js'
import { toWord, DEFAULT_PAGE } from './toWord.js'
import { prepare, restore, mathText } from './wordExtras.js'
import { hasRoom } from './pictures.js'

Object.assign(globalThis, { DOMParser, XMLSerializer })

const t = text => ({ type: 'text', text })
const p = text => ({ type: 'paragraph', ...(text && { content: [t(text)] }) })
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const picture = caption => ({ type: 'picture', attrs: { src: PIXEL, alt: '', width: 40, height: 40, caption } })
const tableOf = caption => ({ type: 'table', attrs: { caption }, content: [{ type: 'tableRow', content: [{ type: 'tableCell', attrs: { colspan: 1, rowspan: 1 }, content: [p('40')] }] }] })
const code = 'def mean(xs):\n    return sum(xs) / len(xs)\n\nprint(mean([1, 2]))'
const content = { type: 'doc', content: [p('Before.'), picture('The test rig'), tableOf('Hardness readings'), { type: 'codeBlock', content: [t(code)] }, picture('Under load'), picture(null)] }

const read = async (sections, cover = null) => Buffer.from(await (await toWord({ sections, label: () => '', references: [], page: DEFAULT_PAGE, cover })).arrayBuffer())
const chapter = [{ key: 'chapter-4', number: 4, title: 'Results', content }]

describe('equations typed on one line', () => {
  it('reads fractions, powers, subscripts, roots and Greek letters', () => {
    const xml = toOmml('sigma = sqrt(sum (x_i - mu)^2 / (n - 1))')
    for (const tag of ['<m:rad>', '<m:f>', '<m:sSup>', '<m:sSub>', 'σ', 'μ', '∑']) expect(xml).toContain(tag)
  })
  it('keeps a minus with the power it belongs to, and escapes signs Word would choke on', () => {
    expect(toOmml('10^-3')).toContain('<m:sup><m:r><m:t xml:space="preserve">−</m:t></m:r><m:r>')
    expect(toOmml('a < b')).toContain('&lt;')
  })
  it('reads back as text after a Word file', () => {
    const math = new DOMParser().parseFromString(toOmml('y = a/b'), 'application/xml').documentElement
    expect(mathText(math)).toBe('y=a/b')
  })
  it('never fails on half-typed input', () => {
    for (const half of ['', '(', 'a/', 'x^', '_', ')', 'sqrt']) expect(() => { parseEquation(half); toOmml(half); toMathML(half) }).not.toThrow()
  })
})

describe('captions', () => {
  it('number pictures and tables in the order they come, and leave a plain picture alone', () => {
    const text = docText(content, { number: 4 })
    expect(text).toContain('Figure 4.1: The test rig')
    expect(text).toContain('Table 4.1: Hardness readings')
    expect(text).toContain('Figure 4.2: Under load')
    expect(text).not.toContain('Figure 4.3')
  })
  it('keeps code when a section is drafted again', () => {
    const doc = { type: 'doc', content: [{ type: 'heading', attrs: { level: 2 }, content: [t('Method')] }, { type: 'codeBlock', content: [t('x = 1')] }] }
    expect(JSON.stringify(addDraft(doc, 'Method', [{ text: 'New words.' }], new Map(), {}))).toContain('x = 1')
  })
})

describe('Word download', () => {
  it('writes the captions and the code', async () => {
    const { value } = await mammoth.convertToHtml({ buffer: await read(chapter) })
    for (const part of ['Figure 4.1: The test rig', 'Table 4.1: Hardness readings', 'def mean(xs):', '    return sum(xs) / len(xs)']) expect(value).toContain(part)
  })
  it('lists pictures and tables at the front of a whole project', async () => {
    const zip = await JSZip.loadAsync(await read(chapter, { topic: 'T', name: 'N', department: 'D', university: 'U' }))
    const xml = await zip.file('word/document.xml').async('string')
    for (const part of ['LIST OF FIGURES', 'LIST OF TABLES', 'OwnFigureTitle']) expect(xml).toContain(part)
  })
})

describe('coming back from Word', () => {
  it('turns code lines into one block and puts captions back where they were', async () => {
    const { buffer, extras } = await prepare(await read(chapter))
    const { value } = await mammoth.convertToHtml({ arrayBuffer: undefined, buffer: Buffer.from(buffer) }, { ignoreEmptyParagraphs: false })
    // Stands in for the editor's reader: one block for each paragraph, picture and table.
    const blocks = [...value.matchAll(/<table>.*?<\/table>|<p>(.*?)<\/p>/gs)].flatMap(([all, inner]) => {
      if (all.startsWith('<table')) return [{ type: 'table', attrs: {} }]
      const out = inner.includes('<img') ? [{ type: 'picture', attrs: { alt: '' } }] : []
      const words = inner.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
      return words ? [{ type: 'paragraph', content: [t(words)] }, ...out] : out.length ? out : [{ type: 'paragraph' }]
    })
    const back = restore(blocks, extras)
    expect(back.filter(b => b.type === 'codeBlock').map(b => b.content[0].text)).toEqual([code])
    expect(back.filter(b => b.type === 'picture').map(b => b.attrs.caption)).toEqual(['The test rig', 'Under load', undefined])
    expect(back.find(b => b.type === 'table').attrs.caption).toBe('Hardness readings')
    expect(JSON.stringify(back)).not.toContain('Figure 4.')
  })
})

describe('room for pictures', () => {
  it('says when a chapter is full', () => {
    expect(hasRoom({ type: 'doc' }, PIXEL)).toBe(true)
    expect(hasRoom({ type: 'doc' }, 'x'.repeat(3_000_000))).toBe(false)
  })
})
