// What an imported Word file must not lose on its way through the editor.
import { describe, it, expect } from 'vitest'
import { DOMParser } from '@xmldom/xmldom'
import { mathText, readChart, restore } from './wordExtras.js'
import { splitProject, tidyBlocks } from './fromWord.js'
import { columnWidths } from './toWord.js'
import { draftInline, inlineText } from './doc.js'
import { endWords } from './endMatter.js'

const xml = text => new DOMParser().parseFromString(text, 'application/xml')
const t = (text, marks) => ({ type: 'text', text, ...(marks && { marks: marks.map(type => ({ type })) }) })
const p = (text, marks, attrs) => ({ type: 'paragraph', ...(attrs && { attrs }), ...(text && { content: [t(text, marks)] }) })
const tok = (kind, value) => `\uE000${kind}${value === undefined ? '' : `:${value}`}\uE001`

describe('equations', () => {
  it('read as one line of text', () => {
    const math = xml('<m:oMath xmlns:m="m"><m:r><m:t>σ=</m:t></m:r><m:f><m:num><m:r><m:t>F</m:t></m:r></m:num><m:den><m:sSup><m:e><m:r><m:t>d</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup></m:den></m:f></m:oMath>')
    expect(mathText(math.documentElement)).toBe('σ=F/(d^2)')
  })
  it('count as words for the tools that read a chapter', () => {
    expect(inlineText({ type: 'paragraph', content: [t('where '), { type: 'equation', attrs: { text: 'a=b' } }] })).toBe('where a=b')
  })
  it('stay when the sentence around them is rewritten', () => {
    const node = { type: 'footnote', attrs: { text: 'See the appendix.' } }
    expect(draftInline('New words[S1].', [], [{ node }])).toEqual([t('New words'), node, t('.')])
  })
})

const chart = (tag, cats, values) => xml(`<c:chartSpace xmlns:c="c" xmlns:a="a"><c:chart><c:plotArea><${tag}><c:ser><c:tx><c:v>Frequency</c:v></c:tx><c:cat>${cats.map((c, i) => `<c:pt idx="${i}"><c:v>${c}</c:v></c:pt>`).join('')}</c:cat><c:val>${values.map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join('')}</c:val></c:ser></${tag}></c:plotArea></c:chart></c:chartSpace>`)

describe('Word charts', () => {
  it('become a figure the student can edit', () => {
    const { figure } = readChart(chart('c:barChart', ['Male', 'Female'], [60, 40]))
    expect(figure.kind).toBe('bar')
    expect(figure.rows).toEqual([{ label: 'Male', values: [60] }, { label: 'Female', values: [40] }])
  })
  it('become a table when a figure can’t hold them all', () => {
    const many = Array.from({ length: 25 }, (_, i) => `Item ${i + 1}`)
    const { table } = readChart(chart('c:barChart', many, many.map((_, i) => i)))
    expect(table).toHaveLength(26)
  })
})

describe('markers', () => {
  it('turn into alignment, colour, tabs, footnotes and list lettering', () => {
    const blocks = restore([
      p(`${tok('al', 'center')}${tok('pb')}A${tok('tab')}B ${tok('colour', 'FF0000')}red${tok('endcolour')}${tok('foot', 0)}`),
      { type: 'orderedList', content: [{ type: 'listItem', content: [p(`${tok('nf', 'i')}First`)] }] },
    ], [{ text: 'A note' }])
    expect(blocks[0].attrs).toEqual({ textAlign: 'center', newPage: true })
    expect(blocks[0].content).toEqual([t('A\tB '), { type: 'text', text: 'red', marks: [{ type: 'textStyle', attrs: { color: '#FF0000' } }] }, { type: 'footnote', attrs: { text: 'A note' } }])
    expect(blocks[1].attrs.type).toBe('i')
    expect(JSON.stringify(blocks)).not.toMatch(/[\uE000\uE001]/)
  })
  it('give table cells their widths, merged ones too', () => {
    const cell = (text, attrs) => ({ type: 'tableCell', attrs: { colspan: 1, rowspan: 1, ...attrs }, content: [p(text)] })
    const [table] = restore([{ type: 'table', content: [
      { type: 'tableRow', content: [cell(`${tok('widths', '40,200,100')}S/N`), cell('Item', { colspan: 2 })] },
      { type: 'tableRow', content: [cell('1'), cell('Rice'), cell('₦400')] },
    ] }], [])
    expect(table.content[0].content.map(c => c.attrs.colwidth)).toEqual([[40], [200, 100]])
    const widths = columnWidths(table, 3400)
    expect(widths).toEqual([400, 2000, 1000])
  })
  it('keep the caption typed under a chart, once', () => {
    const blocks = restore([p(tok('chart', 0)), p('Figure 4.1: Gender of respondents')], [{ figure: { kind: 'bar', show: 'chart', title: '', series: ['n'], rows: [] } }])
    expect(blocks).toHaveLength(1)
    expect(blocks[0].attrs.figure).toMatchObject({ title: 'Gender of respondents', caption: 'Figure 4.1: Gender of respondents' })
  })
})

describe('a table made in the editor', () => {
  it('gives a long column more room than a serial number', () => {
    const row = (...texts) => ({ type: 'tableRow', content: texts.map(x => ({ type: 'tableCell', content: [p(x)] })) })
    const [number, description] = columnWidths({ content: [row('S/N', 'Description'), row('1', 'A long description of what the respondents said about it')] })
    expect(description).toBeGreaterThan(number * 5)
  })
})

describe('headings', () => {
  it('keep italics and footnotes when the typed number is removed', () => {
    const [heading] = tidyBlocks([{ type: 'paragraph', content: [t('2.1 Effect of ', ['bold']), t('Moringa', ['bold', 'italic']), { type: 'footnote', attrs: { text: 'x' } }] }])
    expect(heading.content).toEqual([t('Effect of '), t('Moringa', ['italic']), { type: 'footnote', attrs: { text: 'x' } }])
  })
})

describe('preliminary pages', () => {
  const body = p('Ordinary writing about the study and what it set out to find in the field.')
  const { sections, end } = splitProject([
    p('A STUDY OF MARKET TRADERS', ['bold'], { textAlign: 'center' }), p('BY ADA OBI'),
    p('DECLARATION'), p('I declare that this is my work.'),
    p('TABLE OF CONTENTS'), p('Declaration ii'), p('CHAPTER ONE INTRODUCTION 1'),
    p('ABSTRACT'), body,
    p('DEDICATION'), p('To my mother.'),
    p('CHAPTER ONE'), p('INTRODUCTION'), body, body,
  ])
  it('are kept as typed, without the old contents page', () => {
    expect(end.front.map(n => inlineText(n))).toEqual(['A STUDY OF MARKET TRADERS', 'BY ADA OBI', 'DECLARATION', 'I declare that this is my work.', 'DEDICATION', 'To my mother.'])
    expect(end.front[2].attrs).toMatchObject({ newPage: true, textAlign: 'center' })
  })
  it('don’t end up inside the abstract', () => {
    expect(sections[0].key).toBe('abstract')
    expect(inlineText(sections[0].content)).not.toContain('mother')
    expect(endWords(end)).toBe('preliminary pages')
  })
})
