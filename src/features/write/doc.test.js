import { describe, it, expect } from 'vitest'
import { sectionList, headingNumbers, headingsDoc, docText, countWords, isEmpty, draftToNodes, hasDraft, citedIds, heading, paragraph, addDraft, leftToDo, EMPTY_DOC } from './doc.js'
import { addSources, splitName, citeLabel, referenceList, sourceId } from './sources.js'

const doc = (...content) => ({ type: 'doc', content })

describe('sectionList', () => {
  it('uses the usual five chapters when there is no plan', () => {
    expect(sectionList(null).map(s => s.key)).toEqual(['abstract', 'chapter-1', 'chapter-2', 'chapter-3', 'chapter-4', 'chapter-5'])
  })
  it('follows the plan but never hides a chapter with writing in it', () => {
    const docs = { 'chapter-6': { title: 'Extra', content: doc(paragraph('Some words')) }, 'chapter-7': { title: 'Blank', content: doc(paragraph('')) }, sources: { content: {} } }
    const list = sectionList([{ title: 'One', word_count_target: 900 }], docs)
    expect(list.map(s => s.title)).toEqual(['Abstract', 'One', 'Extra'])
    expect(list[2].number).toBe(6)
  })
})

describe('headingNumbers', () => {
  it('numbers by level and restarts inside each section', () => {
    const levels = [2, 3, 3, 2, 3, 4].map(level => ({ level, text: 'x' }))
    expect(headingNumbers(levels, 3)).toEqual(['3.1', '3.1.1', '3.1.2', '3.2', '3.2.1', '3.2.1.1'])
  })
  it('leaves typed numbers, empty headings and the abstract alone', () => {
    expect(headingNumbers([{ level: 2, text: '1.1 Background' }, { level: 2, text: ' ' }, { level: 2, text: 'Problem' }], 1)).toEqual([null, null, '1.2'])
    expect(headingNumbers([{ level: 2, text: 'x' }], null)).toEqual([null])
  })
  it('does not mistake a year or a count for a number', () => {
    expect(headingNumbers([{ level: 2, text: '2023 Policy' }, { level: 2, text: '5 themes' }], 2)).toEqual(['2.1', '2.2'])
  })
})

describe('reading a document', () => {
  const d = doc(
    heading('Background'),
    { type: 'paragraph', content: [{ type: 'text', text: 'Traders save ' }, { type: 'cite', attrs: { ids: 'a' } }, { type: 'text', text: '.' }] },
    { type: 'orderedList', attrs: { start: 1 }, content: [{ type: 'listItem', content: [paragraph('First aim')] }, { type: 'listItem', content: [paragraph('Second aim')] }] },
    { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [paragraph('Yes')] }, { type: 'tableCell', content: [paragraph('40')] }] }] },
  )
  it('turns it into text with numbers, lists, tables and citations', () => {
    expect(docText(d, { number: 1, label: () => '(Obi, 2021)' })).toBe('1.1 Background\n\nTraders save (Obi, 2021).\n\n1. First aim\n2. Second aim\n\nYes | 40')
  })
  it('counts written words, not headings', () => {
    expect(countWords(d)).toBe(9)
    expect(countWords(headingsDoc('Introduction'))).toBe(0)
    expect(isEmpty(doc({ type: 'paragraph' }))).toBe(true)
    expect(isEmpty(undefined)).toBe(true)
    expect(isEmpty(headingsDoc('Introduction'))).toBe(false)
  })
})

describe('draftToNodes', () => {
  const nodes = draftToNodes([
    { type: 'heading', text: 'Trust' },
    { type: 'paragraph', text: 'Trust grows [P2][P1]. It is high [add a source] at [your figure: percent] percent [P9].' },
    { type: 'list', ordered: true, items: ['One [P1]'] },
  ], ['a', 'b'])
  it('marks every block as a draft', () => {
    expect(nodes.every(n => n.attrs.draft)).toBe(true)
    expect(hasDraft(doc(...nodes))).toBe(true)
  })
  it('makes one citation from neighbours, highlights gaps and drops unknown papers', () => {
    const p = nodes[1].content
    expect(p[1]).toEqual({ type: 'cite', attrs: { ids: 'b,a' } })
    expect(p.filter(n => n.marks).map(n => n.text)).toEqual(['[add a source]', '[your figure: percent]'])
    expect(JSON.stringify(nodes)).not.toContain('P9')
    expect(citedIds(doc(...nodes))).toEqual(['b', 'a'])
  })
})

describe('sources', () => {
  const papers = [
    { title: 'Mobile money and savings.', authors: ['Adaeze N. Okonkwo', 'K. Mensah'], year: 2021, doi: '10.1000/A1' },
    { title: 'Trust in banking', authors: ['Bello, Tunde', 'Ludwig van der Berg', 'C. Eze'], year: 2019, url: 'https://x.org/1' },
  ]
  const { items, ids } = addSources([], papers)
  it('reads names both ways round', () => {
    expect(splitName('Adaeze N. Okonkwo')).toEqual({ surname: 'Okonkwo', initials: 'A. N.' })
    expect(splitName('Bello, Tunde')).toEqual({ surname: 'Bello', initials: 'T.' })
    expect(splitName('Ludwig van der Berg').surname).toBe('van der Berg')
    expect(splitName('UNESCO')).toEqual({ surname: 'UNESCO', initials: '' })
  })
  it('does not add the same paper twice', () => {
    expect(addSources(items, [{ ...papers[0], doi: 'https://doi.org/10.1000/a1' }]).items).toHaveLength(2)
    expect(sourceId(papers[0])).not.toContain(',')
  })
  it('writes APA citations', () => {
    expect(citeLabel(ids.join(','), items)).toBe('(Bello et al., 2019; Okonkwo & Mensah, 2021)')
    expect(citeLabel(ids[0], items)).toBe('(Okonkwo & Mensah, 2021)')
    expect(citeLabel('gone', items)).toBe('(source missing)')
  })
  it('lists only what is cited', () => {
    expect(referenceList([ids[0]], items)).toEqual(['Okonkwo, A. N., & Mensah, K. (2021). Mobile money and savings. https://doi.org/10.1000/A1'])
  })
})

describe('addDraft', () => {
  const blocks = [{ type: 'heading', text: 'Inner' }, { type: 'paragraph', text: 'Drafted.' }]
  const shape = d => d.content.map(n => (n.type === 'heading' ? `h${n.attrs.level} ` : '') + (n.content?.[0].text ?? '_'))
  it('goes under its own heading, over the blank line, before the next one', () => {
    const d = doc(heading('Background'), paragraph('Mine.'), paragraph(''), heading('Problem'), paragraph(''))
    expect(shape(addDraft(d, 'Background', blocks, []))).toEqual(['h2 Background', 'Mine.', 'h3 Inner', 'Drafted.', 'h2 Problem', '_'])
    expect(shape(addDraft(d, '1.2 problem', blocks, []))).toEqual(['h2 Background', 'Mine.', '_', 'h2 Problem', 'h3 Inner', 'Drafted.'])
  })
  it('stays inside a subheading', () => {
    const d = doc(heading('Theory'), heading('Trust', 3), heading('Risk', 3))
    expect(shape(addDraft(d, 'Trust', blocks, []))).toEqual(['h2 Theory', 'h3 Trust', 'h4 Inner', 'Drafted.', 'h3 Risk'])
  })
  it('adds the heading when the chapter does not have it', () => {
    expect(shape(addDraft(EMPTY_DOC, 'Scope', blocks, []))).toEqual(['h2 Scope', 'h3 Inner', 'Drafted.'])
    expect(shape(addDraft(null, 'Scope', blocks, []))).toEqual(['h2 Scope', 'h3 Inner', 'Drafted.'])
  })
})

it('leftToDo names drafts, missing sources and gaps', () => {
  const d = doc(...draftToNodes([{ type: 'paragraph', text: 'A [add a source] and [add a source] and [your figure: x].' }], []))
  expect(leftToDo(d, 'Chapter One')).toEqual(['Chapter One: an AI draft you have not checked yet', 'Chapter One: 2 places need a source', 'Chapter One: 1 gap to fill with your own figures'])
  expect(leftToDo(doc(paragraph('Fine.')), 'x')).toEqual([])
})
