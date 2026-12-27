import { describe, it, expect } from 'vitest'
import { chapterIn, tidyBlocks, splitChapters, splitProject, fromWord } from './fromWord.js'
import { allReferences, endWords } from './endMatter.js'
import { projectText, writtenSections } from './reading.js'
import { toWord, DEFAULT_PAGE } from './toWord.js'
import { countWords } from './doc.js'
import mammoth from 'mammoth'
import { DOMParser, XMLSerializer } from '@xmldom/xmldom'

// The browser has these; here they stand in for it.
Object.assign(globalThis, { DOMParser, XMLSerializer })

const p = (text, bold) => ({ type: 'paragraph', content: [{ type: 'text', text, ...(bold && { marks: [{ type: 'bold' }] }) }] })
const long = p('This sentence is ordinary writing and it says something about traders in the market.')

describe('chapterIn', () => {
  it('reads the ways students write it', () => {
    expect(chapterIn('CHAPTER ONE')).toEqual({ number: 1, title: '' })
    expect(chapterIn('Chapter 3: Research Methodology')).toEqual({ number: 3, title: 'Research Methodology' })
    expect(chapterIn('CHAPTER IV RESULTS')).toEqual({ number: 4, title: 'RESULTS' })
    expect(chapterIn('Chapter two of this study looks at theory, and it goes on for a very long time to explain what each of the authors said about trust, savings and risk in the open market.')).toBeNull()
    expect(chapterIn('Chapters are fun')).toBeNull()
  })
})

describe('tidyBlocks', () => {
  it('turns bold numbered lines into headings without the number', () => {
    expect(tidyBlocks([p('1.2 Statement of the Problem', true), p('2.1.1  Trust', true), p('Conclusion', true)])).toEqual([
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Statement of the Problem' }] },
      { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Trust' }] },
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Conclusion' }] },
    ])
  })
  it('leaves bold sentences and plain text alone, and drops empty lines', () => {
    expect(tidyBlocks([p('This is an important point.', true), long, { type: 'paragraph' }])).toHaveLength(2)
    expect(tidyBlocks([p('This is an important point.', true)])[0].type).toBe('paragraph')
  })
})

describe('splitChapters', () => {
  it('skips the table of contents and the references', () => {
    const parts = splitChapters([
      p('TABLE OF CONTENTS'), p('CHAPTER ONE: INTRODUCTION 1'), p('CHAPTER TWO: LITERATURE REVIEW 9'),
      p('ABSTRACT'), long,
      p('CHAPTER ONE'), p('INTRODUCTION'), long, long,
      p('CHAPTER TWO'), p('LITERATURE REVIEW'), long,
      p('REFERENCES'), p('Obi, A. (2020). A paper.'),
    ])
    expect(parts.map(x => [x.key, x.title])).toEqual([['abstract', 'Abstract'], ['chapter-1', 'INTRODUCTION'], ['chapter-2', 'LITERATURE REVIEW']])
    expect(JSON.stringify(parts)).not.toContain('Obi, A.')
  })
  it('finds nothing in a single chapter without a chapter line', () => {
    expect(splitChapters([p('Background'), long])).toEqual([])
  })
})

describe('Word round trip', () => {
  const content = { type: 'doc', content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Background to the Study' }] },
    { type: 'paragraph', attrs: { textAlign: null }, content: [{ type: 'text', text: 'Traders ' }, { type: 'text', text: 'save', marks: [{ type: 'bold' }] }, { type: 'text', text: ' money ' }, { type: 'cite', attrs: { ids: 'a' } }, { type: 'text', text: '.' }] },
    { type: 'orderedList', content: [{ type: 'listItem', content: [p('First aim')] }, { type: 'listItem', content: [p('Second aim'), { type: 'bulletList', content: [{ type: 'listItem', content: [p('Detail')] }] }] }] },
    { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableHeader', attrs: { colspan: 1, rowspan: 1 }, content: [p('Answer')] }, { type: 'tableCell', attrs: { colspan: 1, rowspan: 1 }, content: [p('40')] }] }] },
  ] }
  const make = cover => toWord({
    sections: [{ key: 'chapter-1', number: 1, title: 'Introduction', content }, { key: 'chapter-2', number: 2, title: 'Literature Review', content }],
    label: () => '(Obi, 2021)', references: [['Obi, A. (2021). Savings.']], page: DEFAULT_PAGE, cover,
  })
  it('writes a file Word readers can open, with everything in it', async () => {
    const buffer = Buffer.from(await (await make({ topic: 'Mobile money', name: 'Ada Obi', department: 'Economics', university: 'UNILAG' })).arrayBuffer())
    const { value } = await mammoth.convertToHtml({ buffer })
    for (const part of ['MOBILE MONEY', 'ADA OBI', 'CHAPTER ONE', '1.1 Background to the Study', '2.1 Background to the Study', '<strong>save</strong>', '(Obi, 2021)', '<li>First aim</li>', 'Detail', '<table>', 'REFERENCES', 'Obi, A. (2021). Savings.']) expect(value).toContain(part)
  })
  it('comes back as the same chapters', async () => {
    const blob = await make(null)
    // Enough of an HTML reader for this file's own output; the browser uses the editor's.
    const toJson = html => ({ content: [...html.matchAll(/<(p|h\d|li)[^>]*>(.*?)<\/\1>/gs)].map(([, tag, inner]) => {
      const text = inner.replace(/<br \/>/g, '\n').replace(/<[^>]+>/g, '')
      return /^h/.test(tag) ? { type: 'heading', attrs: { level: Number(tag[1]) }, content: [{ type: 'text', text }] } : p(text)
    }) })
    const file = { arrayBuffer: async () => Buffer.from(await blob.arrayBuffer()) }
    // Node's mammoth reads buffers, the browser build reads array buffers.
    const spy = mammoth.convertToHtml
    mammoth.convertToHtml = (input, o) => spy({ buffer: Buffer.from(input.arrayBuffer) }, o)
    const { sections, leftOut } = await fromWord(file, toJson)
    mammoth.convertToHtml = spy
    expect(leftOut).toBe(0)
    expect(sections.map(s => [s.key, s.title.toLowerCase()])).toEqual([['chapter-1', 'introduction'], ['chapter-2', 'literature review']])
    expect(sections[0].content.content[0]).toEqual({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Background to the Study' }] })
    expect(countWords(sections[0].content)).toBeGreaterThan(8)
  })
})

describe('what comes after the last chapter', () => {
  const file = [
    p('TABLE OF CONTENTS'), p('CHAPTER ONE: INTRODUCTION'), p('References'), p('Appendix A: Questionnaire'),
    p('CHAPTER ONE'), p('INTRODUCTION'), long, long, p('Appendix A shows the questions that were asked.'), long,
    p('REFERENCES'), p('Obi, A. (2020). Trust and saving among traders. Lagos Journal, 2(1), 1-9.'), p('Bello, T. (2019). Market money. Ibadan Press.'),
    p('APPENDIX A: QUESTIONNAIRE GIVEN TO THE TRADERS IN MUSHIN'), p('How old are you?'),
    p('Appendix B', true), p('Letter of introduction.'),
  ]
  it('keeps the references and appendices, not their lines in the contents page', () => {
    const { sections, end } = splitProject(tidyBlocks(file))
    expect(sections.map(s => s.key)).toEqual(['chapter-1'])
    expect(JSON.stringify(sections)).toContain('shows the questions')
    expect(end.references).toHaveLength(2)
    expect(end.appendices.map(a => a.title)).toEqual(['APPENDIX A: QUESTIONNAIRE GIVEN TO THE TRADERS IN MUSHIN', 'Appendix B'])
    expect(endWords(end)).toBe('2 references and 2 appendices')
    expect(endWords(null)).toBe('')
  })
  it('joins the typed list with papers cited in FYPro, each once and in order', () => {
    const { end } = splitProject(tidyBlocks(file))
    const cited = [['Obi, A. (2020). Trust and saving among traders. ', { i: 'Lagos Journal' }], ['Ade, K. (2021). Loans in the market.']]
    const papers = [{ title: 'Trust and Saving Among Traders' }, { title: 'Loans in the market' }]
    expect(allReferences(end, cited, papers, 'apa').map(r => r.map(x => x.i ?? x).join('').slice(0, 5))).toEqual(['Ade, ', 'Bello', 'Obi, '])
    expect(allReferences(null, cited, papers, 'apa')).toBe(cited)
  })
  it('puts them back in the Word file, and shows the list to the Project Reviewer', async () => {
    const { sections, end } = splitProject(tidyBlocks(file))
    const blob = await toWord({ sections: sections.map(s => ({ ...s, number: 1 })), label: () => '', references: allReferences(end, [], [], 'apa'), appendices: end.appendices, page: DEFAULT_PAGE })
    const { value } = await mammoth.extractRawText({ buffer: Buffer.from(await blob.arrayBuffer()) })
    const at = ['shows the questions', 'REFERENCES', 'Bello, T.', 'Obi, A.', 'APPENDIX A: QUESTIONNAIRE', 'How old are you?', 'APPENDIX B', 'Letter of introduction.'].map(t => value.indexOf(t))
    expect(at).not.toContain(-1)
    expect(at).toEqual([...at].sort((a, b) => a - b))
    const docs = { 'chapter-1': sections[0], endmatter: { content: end } }
    expect(projectText(writtenSections([], docs), docs)).toContain('REFERENCES\n\nBello, T.')
  })
})
