import { describe, it, expect } from 'vitest'
import { chapterIn, tidyBlocks, splitChapters, splitProject, fromWord } from './fromWord.js'
import { allReferences, endWords, frontForWord } from './endMatter.js'
import { prepare, restore } from './wordExtras.js'
import JSZip from 'jszip'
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
  it('keeps every letter of a heading that starts with a line break', () => {
    const br = { type: 'hardBreak' }
    const heading = content => ({ type: 'heading', attrs: { level: 3 }, content })
    const words = content => tidyBlocks([heading(content)])[0].content
    expect(words([br, { type: 'text', text: 'Time series' }])).toEqual([{ type: 'text', text: 'Time series' }])
    expect(words([br, br, { type: 'text', text: '2.3 Time series' }])).toEqual([{ type: 'text', text: 'Time series' }])
    expect(words([{ type: 'text', text: '2.3' }, br, { type: 'text', text: 'Time series' }])).toEqual([{ type: 'text', text: 'Time series' }])
  })
  it('leaves bold sentences and plain text alone, and drops empty lines', () => {
    expect(tidyBlocks([p('This is an important point.', true), long, { type: 'paragraph' }])).toHaveLength(2)
    expect(tidyBlocks([p('This is an important point.', true)])[0].type).toBe('paragraph')
  })
})

describe('a project with no CHAPTER lines', () => {
  const body = 'Words about the study that are long enough to count as writing under a heading.'
  const titles = out => out.sections.map(s => `${s.key}: ${s.title}`)

  it('splits at the main headings, numbered or not, bold or not', () => {
    for (const bold of [false, true]) {
      const out = splitProject(tidyBlocks([
        p('UNIVERSITY OF LAGOS'), p('A study of pipes'),
        p(' INTRODUCTION', bold), p('1.1 Background to the Study', bold), p(body),
        p('2.0 LITERATURE REVIEW', bold), p('2.1 Conceptual Framework', bold), p(body),
        p('3.0 METHODOLOGY', bold), p(body),
        p('REFERENCES', bold), p('Ade, B. (2020). Pipes.'),
      ]))
      expect(titles(out)).toEqual(['chapter-1: INTRODUCTION', 'chapter-2: LITERATURE REVIEW', 'chapter-3: METHODOLOGY'])
      expect(out.end.front).toHaveLength(2)
      expect(out.end.references).toHaveLength(1)
    }
  })

  it('takes a heading of its own when it is numbered like a chapter', () => {
    const out = splitProject(tidyBlocks([p('1.0 Introduction', true), p(body), p('2.0 Literature Review', true), p(body), p('4.0 SYSTEM DESIGN'), p(body)]))
    expect(titles(out)).toEqual(['chapter-1: Introduction', 'chapter-2: Literature Review', 'chapter-4: SYSTEM DESIGN'])
  })

  it('leaves a single chapter alone', () => {
    expect(splitChapters([p('1.0 INTRODUCTION'), p(body), p('2.0 g of sample'), p(body)])).toEqual([])
    expect(splitChapters([p('INTRODUCTION'), p(body), p('Literature review'), p(body)])).toEqual([])
    expect(splitChapters([p('LITERATURE REVIEW'), p(body), p('METHODOLOGY'), p(body)])).toEqual([])
  })

  it('keeps to the CHAPTER lines when the file has them', () => {
    const out = splitProject([p('CHAPTER ONE'), p('INTRODUCTION'), p(body), p('2.0 LITERATURE REVIEW'), p(body)])
    expect(titles(out)).toEqual(['chapter-1: INTRODUCTION'])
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

describe('the whole project in one file', () => {
  const figure = { kind: 'bar', show: 'chart', title: 'Traders who save, by market', first: 'Market', series: ['Frequency'], percent: true, rows: Array.from({ length: 12 }, (_, i) => ({ label: `Market “${i + 1}” & sons`, values: [i * 3] })) }
  const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), c => c.charCodeAt(0))
  const cover = { topic: 'Mobile money', name: 'Ada Obi', department: 'Economics', university: 'UNILAG' }
  const heading = text => ({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text }] })
  const make = async (o = {}) => {
    const blob = await toWord({ sections: [{ number: 1, title: 'Introduction', content: { type: 'doc', content: [heading('Background'), ...Array(60).fill(long), heading('Scope'), { type: 'figure', attrs: { figure, data: figure } }] } }],
      label: () => '', references: [], page: DEFAULT_PAGE, cover, draw: async () => ({ data: png, width: 100, height: 60 }), ...o })
    const buffer = Buffer.from(await blob.arrayBuffer())
    return { buffer, xml: await (await JSZip.loadAsync(buffer)).file('word/document.xml').async('string') }
  }
  it('has page numbers on the contents page before Word opens it', async () => {
    const { xml } = await make()
    const numbers = [...xml.matchAll(/PAGEREF .*?<w:t[^>]*>(\d+)<\/w:t>/gs)].map(m => Number(m[1]))
    expect(numbers).toHaveLength(4) // three headings, and the one figure in the list of figures
    expect(numbers[0]).toBe(1) // Chapter One starts the count again
    expect(numbers[2]).toBeGreaterThan(numbers[0])
  })
  it('numbers the opening pages i, ii, iii and starts Chapter One at 1, with no blank page between', async () => {
    const { xml } = await make()
    const formats = [...xml.matchAll(/<w:pgNumType [^>]*>/g)].map(m => m[0])
    expect(formats).toHaveLength(2)
    expect(formats[0]).toContain('w:fmt="lowerRoman"')
    expect(formats[1]).toContain('w:fmt="decimal"')
    expect(formats[1]).toContain('w:start="1"')
    // The paragraph that ends the opening section is not also preceded by a page break.
    const firstSection = xml.slice(0, xml.indexOf('<w:pgNumType'))
    expect(firstSection.slice(firstSection.lastIndexOf('TOC'))).not.toMatch(/<w:br w:type="page"\/>(?![\s\S]*<w:t[ >])/)
  })
  it('lists the figures and tables after the contents, and only the kinds it has', async () => {
    const text = async o => (await mammoth.extractRawText({ buffer: (await make(o)).buffer })).value
    expect(await text()).toContain('LIST OF FIGURES')
    expect(await text()).not.toContain('LIST OF TABLES')
    expect((await make()).xml).toContain('FigureTitle')
    // The contents page names the list too, so count the headings, not the words.
    const { value } = await mammoth.convertToHtml({ buffer: (await make({ front: [p('LIST OF FIGURES')] })).buffer })
    expect(value.match(/<h1>(?:<a[^>]*><\/a>)*LIST OF FIGURES/g)).toHaveLength(1)
    expect(await text({ cover: null })).not.toContain('LIST OF FIGURES')
  })
  it('reads its own front pages and appendices back, without the lists it makes itself', async () => {
    const { buffer } = await make({ appendices: [{ title: 'Appendix A: Questionnaire', blocks: [p('Question one')] }] })
    const prepared = await prepare(buffer)
    const { value } = await mammoth.convertToHtml({ buffer: Buffer.from(prepared.buffer) })
    const blocks = [...value.matchAll(/<(p|h\d)>(.*?)<\/\1>/gs)].map(m => p(m[2].replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '') || ' '))
    const { end } = splitProject(tidyBlocks(restore(blocks, prepared.extras), true))
    const front = end.front.map(n => (n.content ?? []).map(c => c.text).join(''))
    expect(front).toContain('DECLARATION')
    expect(front.join()).not.toContain('LIST OF')
    expect(frontForWord(end.front, cover).added).toEqual([])
    expect(end.appendices.map(a => a.title)).toEqual(['APPENDIX A: QUESTIONNAIRE'])
  })
  it('gives a chart back when it is imported again, with nothing about it in the picture’s description', async () => {
    const { buffer, xml } = await make()
    expect(xml).not.toContain('fypro-chart')
    expect(xml).not.toContain('&quot;rows&quot;')
    const { extras } = await prepare(buffer)
    expect(extras.find(e => e.ours).figure).toEqual(figure)
  })
  it('still reads charts from files made before', async () => {
    const zip = await JSZip.loadAsync((await make()).buffer)
    const old = (await zip.file('word/document.xml').async('string')).replace(/title="Traders who save[^"]*"/, `title="fypro-chart:${JSON.stringify(figure).replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`)
    zip.file('word/document.xml', old).remove('docProps/custom.xml')
    const { extras } = await prepare(await zip.generateAsync({ type: 'nodebuffer' }))
    expect(extras.find(e => e.ours).figure).toEqual(figure)
  })
  it('adds only the pages the student’s own file doesn’t have', async () => {
    const titles = pages => pages.filter(n => n.type === 'heading').map(n => n.content[0].text)
    expect(titles(frontForWord([], cover).added)).toEqual(['DECLARATION', 'CERTIFICATION', 'DEDICATION', 'ACKNOWLEDGEMENTS'])
    expect(titles(frontForWord([p('MY TITLE'), p('Approval Page'), p('Acknowledgment')], cover).added)).toEqual(['DECLARATION', 'DEDICATION'])
    const { value } = await mammoth.extractRawText({ buffer: (await make({ cover: null })).buffer })
    expect(value).not.toContain('CERTIFICATION')
    // Imported again, they count as the student's own.
    const { end } = splitProject(tidyBlocks([p('MOBILE MONEY'), ...frontForWord([], cover).added, p('CHAPTER ONE'), p('INTRODUCTION'), long], true))
    expect(frontForWord(end.front, cover).added).toEqual([])
  })
})

describe('how a whole project is laid out', () => {
  const sections = [
    { key: 'abstract', number: null, title: 'Abstract', content: { type: 'doc', content: [long] } },
    { key: 'chapter-1', number: 1, title: 'Introduction', content: { type: 'doc', content: [long, long] } },
  ]
  const cover = { topic: 'Mobile money', name: 'Ada Obi', department: 'Economics', university: 'UNILAG' }
  const make = page => toWord({ sections, label: () => '', references: [], page, cover })
  const xml = async (page, file = 'word/document.xml') => (await (await JSZip.loadAsync(await (await make(page)).arrayBuffer())).file(file).async('string'))
  // Where each run of page numbers starts, so we can tell which pages a heading is in.
  const numbering = doc => [...doc.matchAll(/<w:pgNumType [^>]*w:fmt="(\w+)"/g)].map(m => m[1])
  const sectionOfText = (doc, text) => doc.slice(0, doc.lastIndexOf(text)).split('<w:sectPr').length - 1

  it('numbers from Chapter One unless the student asks for the abstract', async () => {
    const usual = await xml(DEFAULT_PAGE)
    expect(numbering(usual)).toEqual(['lowerRoman', 'decimal'])
    expect(sectionOfText(usual, '>ABSTRACT<')).toBe(0)
    expect(sectionOfText(await xml({ ...DEFAULT_PAGE, start: 'abstract' }), '>ABSTRACT<')).toBe(1)
  })
  it('can put the abstract before the contents page', async () => {
    const doc = await xml({ ...DEFAULT_PAGE, abstract: 'before', start: 'abstract' })
    expect(doc.indexOf('>ABSTRACT<')).toBeLessThan(doc.indexOf('>TABLE OF CONTENTS<'))
    expect(sectionOfText(doc, '>ABSTRACT<')).toBe(0)
  })
  it('uses the margins and number position chosen', async () => {
    const doc = await xml({ ...DEFAULT_PAGE, left: 1.5, top: 0.75, number: 'top' })
    expect(doc).toMatch(/w:pgMar[^>]*w:left="2160"/)
    expect(doc).toMatch(/w:pgMar[^>]*w:top="1080"/)
    expect(doc).toContain('w:headerReference')
    expect(doc).not.toContain('w:footerReference')
  })
  it('puts no page break of its own after a list, which would leave a blank page when the list is full', async () => {
    for (const abstract of ['after', 'before']) {
      const doc = await xml({ ...DEFAULT_PAGE, abstract })
      expect(doc).not.toMatch(/<\/w:sdt><w:p><w:r><w:br w:type="page"\/>/)
      expect(doc).not.toContain('<w:p><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:sdtContent>')
      expect(doc).toContain('<w:fldChar w:fldCharType="end"/></w:r></w:p></w:sdtContent>')
    }
  })
  it('writes one set of brackets where two citations touch', async () => {
    const content = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'cite', attrs: { ids: 'a' } }, { type: 'text', text: ' ' }, { type: 'cite', attrs: { ids: 'b,a' } }] }] }
    const blob = await toWord({ sections: [{ key: 'chapter-1', number: 1, title: 'Introduction', content }], label: ids => `(${ids})`, references: [] })
    const { value } = await mammoth.convertToHtml({ buffer: Buffer.from(await blob.arrayBuffer()) })
    expect(value).toContain('(a,b)')
    expect(value).not.toContain(')(')
  })
  for (const abstract of ['after', 'before']) {
    it(`comes back into FYPro with the abstract ${abstract} the contents`, async () => {
      const buffer = Buffer.from(await (await make({ ...DEFAULT_PAGE, abstract })).arrayBuffer())
      const { value } = await mammoth.convertToHtml({ buffer })
      const blocks = [...value.matchAll(/<(p|h\d|li)[^>]*>(.*?)<\/\1>/gs)].map(([, tag, inner]) => {
        const text = inner.replace(/<br \/>/g, '\n').replace(/<[^>]+>/g, '')
        return /^h/.test(tag) ? { type: 'heading', attrs: { level: Number(tag[1]) }, content: [{ type: 'text', text }] } : p(text)
      })
      const { sections: found, end } = splitProject(blocks)
      expect(found.map(s => s.key)).toEqual(['abstract', 'chapter-1'])
      expect(countWords(found[0].content)).toBe(countWords(sections[0].content))
      expect(found[1].title.toLowerCase()).toBe('introduction')
      const front = JSON.stringify(end.front).toUpperCase()
      expect(front.match(/"DEDICATION"/g)).toHaveLength(1)
      expect(front).not.toContain('TABLE OF CONTENTS')
    })
  }
})
