import { describe, expect, it } from 'vitest'
import { appendixDoc, END_PAGES, FRONT_PAGES, frontForWord, inImport, isPageKey, nextPageKey, ownPages, pageContent, splitAppendices, PAGE_KEYS, movePage } from './endMatter.js'
import { addChapter, headingSections, placeImport, moveChapter, removeChapter, renameChapter, restoreChapter, sectionList } from './doc.js'
import { inlineText } from './doc.js'

const p = text => ({ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] })
const h = text => ({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text }] })
const doc = (...content) => ({ content: { type: 'doc', content } })
const cover = { topic: 'Market traders', name: 'Ada Obi', department: 'Economics', university: 'University of Lagos' }
const words = blocks => blocks.map(n => inlineText(n)).filter(Boolean)
const titles = blocks => words(blocks).filter(t => /^[A-Z ]+$/.test(t))
const imported = { front: [p('MY STUDY'), p('BY ADA'), p('APPROVAL PAGE'), p('Approved by Dr Bello.'), p('DEDICATION'), p('To my mother.')], appendices: [{ title: 'APPENDIX A', blocks: [h('Section A'), p('Question 1')] }] }

describe('pages around the chapters', () => {
  it('are kept apart from the chapters, so no check or draft reads them', () => {
    const keys = sectionList(null, {}).map(s => s.key)
    for (const page of [...FRONT_PAGES, ...END_PAGES]) expect(keys).not.toContain(page.key)
  })
  it('have keys the database accepts', () => {
    for (const page of [...FRONT_PAGES, ...END_PAGES]) expect(page.key).toMatch(/^[a-z]{2,20}$/)
  })
  it('start with wording to fill in', () => {
    expect(words(pageContent('certification', {}, null, cover))[0]).toContain('Market traders')
    expect(words(pageContent('declaration', {}, null, cover))[0]).toContain('[')
    expect(words(pageContent('abbreviations', {}, null, cover))).toEqual([])
  })
  it('show what an imported file had, without repeating its title', () => {
    expect(words(pageContent('certification', {}, imported, cover))).toEqual(['Approved by Dr Bello.'])
    expect(words(pageContent('dedication', {}, imported, cover))).toEqual(['To my mother.'])
  })
  it('show what the student typed over both', () => {
    expect(words(pageContent('dedication', { dedication: doc(p('To my father.')) }, imported, cover))).toEqual(['To my father.'])
  })
})

describe('front pages in the Word file', () => {
  it('adds the four usual pages to a project that has none', () => {
    expect(titles(frontForWord([], cover, {}).added)).toEqual(['DECLARATION', 'CERTIFICATION', 'DEDICATION', 'ACKNOWLEDGEMENTS'])
  })
  it('leaves an imported file as it was when nothing is changed', () => {
    const out = frontForWord(imported.front, cover, {})
    expect(words([...out.cover, ...out.kept])).toEqual(words(imported.front))
    expect(titles(frontForWord(imported.front, cover, {}).added)).toEqual(['DECLARATION', 'ACKNOWLEDGEMENTS'])
  })
  it('puts an edited page where the imported one was, under its own title', () => {
    const out = frontForWord(imported.front, cover, { certification: doc(p('Signed by Dr Ade.')) })
    expect(words(out.kept)).toEqual(['APPROVAL PAGE', 'Signed by Dr Ade.', 'DEDICATION', 'To my mother.'])
  })
  it('leaves out a page the student cleared', () => {
    const out = frontForWord(imported.front, cover, { dedication: doc(p('')), declaration: doc(p('')) })
    expect(words(out.kept)).not.toContain('DEDICATION')
    expect(titles(out.added)).toEqual(['ACKNOWLEDGEMENTS'])
  })
  it('adds the abbreviations only once something is listed', () => {
    expect(titles(frontForWord([], cover, { abbreviations: doc(p('GDP: Gross Domestic Product')) }).added)).toContain('LIST OF ABBREVIATIONS')
  })
})

describe('the title page', () => {
  it('is made from the project when there is no file', () => {
    expect(words(pageContent('titlepage', {}, null, cover))).toContain('ADA OBI')
    expect(words(frontForWord([], cover, {}).cover)).toContain('MARKET TRADERS')
  })
  it('is the imported one until it is edited, and the edit wins', () => {
    expect(words(pageContent('titlepage', {}, imported, cover))).toEqual(['MY STUDY', 'BY ADA'])
    expect(words(frontForWord(imported.front, cover, { titlepage: doc(p('A NEW TITLE')) }).cover)).toEqual(['A NEW TITLE'])
    expect(inImport('titlepage', imported)).toBe(true)
    expect(inImport('titlepage', { front: [p('DEDICATION')] })).toBe(false)
  })
})

describe('pages the student adds', () => {
  const docs = { 'front-2': { title: 'Approval Page', ...doc(p('Approved.')) }, 'front-1': { title: '', ...doc(p('removed')) } }
  it('are listed by name, and a removed one is not', () => {
    expect(ownPages(docs)).toEqual([{ key: 'front-2', title: 'Approval Page' }])
    expect(nextPageKey(docs)).toBe('front-1')
  })
  it('are never read as the student’s chapters', () => {
    expect(isPageKey('front-2')).toBe(true)
    expect(isPageKey('chapter-2')).toBe(false)
  })
  it('go into the Word file before Chapter One under their names', () => {
    expect(words(frontForWord([], cover, docs).added)).toContain('APPROVAL PAGE')
    expect(words(frontForWord([], cover, docs).added)).not.toContain('removed')
  })
})

describe('appendices', () => {
  it('shows imported appendices as one page', () => {
    expect(words(appendixDoc(imported.appendices).content)).toEqual(['APPENDIX A', 'Section A', 'Question 1'])
  })
  it('splits them again at each Appendix heading only', () => {
    const out = splitAppendices(appendixDoc([...imported.appendices, { title: 'APPENDIX B', blocks: [p('Table')] }]))
    expect(out.map(a => a.title)).toEqual(['APPENDIX A', 'APPENDIX B'])
    expect(words(out[0].blocks)).toEqual(['Section A', 'Question 1'])
  })
  it('keeps writing that has no Appendix heading, and nothing for an empty page', () => {
    expect(splitAppendices({ type: 'doc', content: [p('My questionnaire')] })).toEqual([{ title: 'Appendix', blocks: [p('My questionnaire')] }])
    expect(splitAppendices({ type: 'doc', content: [p('')] })).toEqual([])
  })
})

describe('the student’s own chapters', () => {
  const written = text => doc(p(text))
  const docs = { 'chapter-2': { title: 'Literature Review', ...written('Their review.') } }
  const titles = list => list.slice(1).map(s => `${s.number} ${s.title}`)
  const after = (settings, rows = docs) => ({ ...rows, settings: { content: settings } })

  it('deleting one renumbers the rest and keeps its writing to bring back', () => {
    const gone = after(removeChapter(sectionList(null, docs), docs, 'chapter-2'))
    expect(titles(sectionList(null, gone))).toEqual(['1 Introduction', '2 Research Methodology', '3 Results and Discussion', '4 Summary, Conclusion and Recommendations'])
    expect(sectionList(null, gone)[2].key).toBe('chapter-3')
    const back = after(restoreChapter(sectionList(null, gone), gone, 2), gone)
    expect(titles(sectionList(null, back))[1]).toBe('2 Literature Review')
  })
  it('a new one never takes over a deleted chapter’s writing', () => {
    const gone = after(removeChapter(sectionList(null, docs), docs, 'chapter-2'))
    const added = addChapter(sectionList(null, gone), gone, 'Discussion')
    expect(added.key).toBe('chapter-6')
    expect(titles(sectionList(null, after(added, gone))).at(-1)).toBe('5 Discussion')
  })
  it('can be renamed, and the last one can’t be deleted', () => {
    expect(renameChapter(sectionList(null, {}), {}, 'chapter-1', 'Background').chapters[0]).toEqual({ n: 1, title: 'Background' })
    expect(removeChapter(sectionList([{ title: 'Only' }], {}), {}, 'chapter-1')).toBeNull()
  })
  it('takes an imported "Chapter Two" as whichever is second now', () => {
    const gone = after(removeChapter(sectionList(null, docs), docs, 'chapter-2'))
    const placed = placeImport([{ key: 'chapter-2', title: 'Methods' }, { key: 'chapter-6', title: 'Extra' }], sectionList(null, gone), gone)
    expect(placed.parts.map(x => [x.key, x.number])).toEqual([['chapter-3', 2], ['chapter-6', 5]])
    expect(placed.settings.chapters.at(-1)).toEqual({ n: 6, title: 'Extra' })
  })
})

describe('sections inside a chapter', () => {
  it('run to the next heading of the same size or bigger', () => {
    const h = (level, text) => ({ type: 'heading', attrs: { level }, content: [{ type: 'text', text }] })
    const found = headingSections(doc(h(2, 'One'), p('a b'), h(3, 'Inside'), p('c'), h(2, 'Two'), p('d')).content)
    expect(found.map(s => [s.title, s.start, s.end, s.words])).toEqual([['One', 0, 4, 3], ['Inside', 2, 4, 1], ['Two', 4, 6, 1]])
  })
})

describe('the database takes every part the editor saves', () => {
  it('has a rule that matches each key', async () => {
    const fs = await import('fs')
    const files = fs.readdirSync('migrations').filter(f => f.endsWith('.sql')).sort()
    const rules = files.flatMap(f => [...fs.readFileSync(`migrations/${f}`, 'utf8').matchAll(/CHECK \(section_key ~ '([^']+)'\)/g)].map(m => m[1]))
    const rule = new RegExp(rules.at(-1))
    const keys = [...PAGE_KEYS, 'front-1', 'front-99', 'abstract', 'chapter-1', 'chapter-12', 'settings', 'sources', 'slides', 'endmatter']
    expect(keys.filter(k => !rule.test(k))).toEqual([])
    expect(rule.test('front-0') || rule.test('anything')).toBe(false)
  })
})

describe('moving', () => {
  it('a chapter takes its writing with it and numbers follow', () => {
    const docs = { 'chapter-2': { title: 'Literature Review', ...doc(p('Their review.')) } }
    const next = moveChapter(sectionList(null, docs), docs, 'chapter-2', -1)
    const list = sectionList(null, { ...docs, settings: { content: next } })
    expect(list.slice(1, 3).map(s => [s.number, s.key])).toEqual([[1, 'chapter-2'], [2, 'chapter-1']])
    expect(moveChapter(sectionList(null, {}), {}, 'chapter-1', -1)).toBeNull()
  })
  it('a page of their own keeps its new place, in the editor and the Word file', () => {
    const docs = { 'front-1': { title: 'First', ...doc(p('a')) }, 'front-2': { title: 'Second', ...doc(p('b')) } }
    const order = movePage(docs, 'front-2', -1)
    const moved = { ...docs, settings: { content: { pageOrder: order } } }
    expect(ownPages(moved).map(x => x.title)).toEqual(['Second', 'First'])
    const out = words(frontForWord([], cover, moved).added)
    expect(out.indexOf('SECOND')).toBeLessThan(out.indexOf('FIRST'))
    expect(movePage(docs, 'front-1', -1)).toBeNull()
  })
})
