import { describe, it, expect } from 'vitest'
import { startLines, suggestStarts, splitAt, shareComments, joinOn } from './splitChapter.js'

const p = (text, bold) => ({ type: 'paragraph', content: [{ type: 'text', text, ...(bold && { marks: [{ type: 'bold' }] }) }] })
const h = (text, level = 2) => ({ type: 'heading', attrs: { level }, content: [{ type: 'text', text }] })
const doc = (...content) => ({ type: 'doc', content })
const text = node => (node.content ?? []).map(c => c.text ?? text(c)).join('')
const all = d => d.content.map(text)

const everything = doc(
  h('Background to the Study'),
  p('Pipelines carry oil and gas together and the flow takes different shapes.'),
  h('LITERATURE REVIEW'),
  h('Flow regimes', 3),
  p('Several authors have described slug flow in a riser.'),
  p('METHODOLOGY', true),
  p('The data was collected from a test rig over three weeks.'),
  h('REFERENCES'),
  p('Taitel, Y. and Dukler, A. E. (1976). A model for predicting flow regime transitions.'),
)

describe('startLines', () => {
  it('offers headings and short bold or capital lines, not sentences', () => {
    expect(startLines(everything).map(l => l.text)).toEqual(['Background to the Study', 'LITERATURE REVIEW', 'Flow regimes', 'METHODOLOGY', 'REFERENCES'])
  })
})

describe('suggestStarts', () => {
  it('finds the later chapters and the references by their usual names', () => {
    expect(suggestStarts(startLines(everything), 1)).toEqual({ 2: 2, 3: 5, references: 7 })
  })
  it('only suggests chapters after this one', () => {
    expect(suggestStarts(startLines(everything), 2)).toEqual({ 3: 5, references: 7 })
  })
  it('reads CHAPTER lines and leaves a contents list at the top alone', () => {
    const lines = startLines(doc(p('CHAPTER TWO', true), p('CHAPTER TWO', true), p('words here.')))
    expect(suggestStarts(lines, 1)).toEqual({ 2: 1 })
  })
})

describe('splitAt', () => {
  const out = splitAt(everything, { 2: 2, 3: 5, references: 7 })

  it('leaves what is before the first start', () => {
    expect(all(out.stay)).toEqual(['Background to the Study', 'Pipelines carry oil and gas together and the flow takes different shapes.'])
  })
  it('makes each chapter without its title line, with its headings moved up a level', () => {
    expect(out.chapters.map(c => [c.key, c.title])).toEqual([['chapter-2', 'LITERATURE REVIEW'], ['chapter-3', 'METHODOLOGY']])
    expect(out.chapters[0].content.content[0]).toEqual(h('Flow regimes'))
    expect(all(out.chapters[1].content)).toEqual(['The data was collected from a test rig over three weeks.'])
  })
  it('keeps the references without their heading', () => {
    expect(out.references).toHaveLength(1)
  })
  it('loses no words', () => {
    const words = blocks => blocks.map(text).join(' ')
    const moved = words([...out.stay.content, ...out.chapters.flatMap(c => c.content.content), ...out.references])
    for (const block of everything.content.filter(b => ![2, 5, 7].includes(everything.content.indexOf(b)))) expect(moved).toContain(text(block))
  })
  it('takes a CHAPTER line above the chosen heading along with it', () => {
    const d = doc(p('intro words.'), p('CHAPTER TWO', true), h('Literature Review'), p('review words.'))
    const split = splitAt(d, { 2: 2 })
    expect(all(split.stay)).toEqual(['intro words.'])
    expect(split.chapters[0].title).toBe('Literature Review')
  })
  it('takes the title under a bare CHAPTER line', () => {
    const d = doc(p('intro words.'), p('CHAPTER TWO', true), h('Literature Review'), p('review words.'))
    const split = splitAt(d, { 2: 1 })
    expect(split.chapters[0].title).toBe('Literature Review')
    expect(all(split.chapters[0].content)).toEqual(['review words.'])
  })
  it('keeps appendices with their own titles', () => {
    const d = doc(p('intro words.'), h('APPENDIX A: DATA'), p('a table.'))
    expect(splitAt(d, { appendices: 1 }).appendices).toEqual([{ title: 'APPENDIX A: DATA', blocks: [p('a table.')] }])
  })
})

describe('a title page above Chapter One', () => {
  const d = doc(h('UNIVERSITY OF EXAMPLE'), p('FINAL YEAR PROJECT'), p(' INTRODUCTION'), p('intro words.'), p('2.0 LITERATURE REVIEW'), p('review words.'))

  it('is suggested when the lines above look like a title page', () => {
    expect(suggestStarts(startLines(d), 1)).toEqual({ front: 2, 2: 4 })
  })
  it('is not suggested for an Introduction with ordinary writing above it', () => {
    const plain = doc(p('Pipelines carry oil.'), h('Introduction'), p('words.'))
    expect(suggestStarts(startLines(plain), 1)).toEqual({})
  })
  it('moves to the front pages and drops the chapter title line', () => {
    const out = splitAt(d, { front: 2, 2: 4 })
    expect(all(out.front)).toEqual(['UNIVERSITY OF EXAMPLE', 'FINAL YEAR PROJECT'])
    expect(out.front.content[0]).toEqual({ type: 'paragraph', attrs: { textAlign: 'center' }, content: [{ type: 'text', text: 'UNIVERSITY OF EXAMPLE', marks: [{ type: 'bold' }] }] })
    expect(all(out.stay)).toEqual(['intro words.'])
    expect(out.chapters.map(c => c.key)).toEqual(['chapter-2'])
  })
  it('can be moved without any later chapter', () => {
    const out = splitAt(d, { front: 2 })
    expect(all(out.front)).toHaveLength(2)
    expect(all(out.stay)).toEqual(['intro words.', '2.0 LITERATURE REVIEW', 'review words.'])
  })
})

describe('faults found on the live site', () => {
  it('starts a chapter at its title, not at a later heading with the same name', () => {
    const d = doc(p('words.'), p('4.0 RESULTS AND DISCUSSION'), p('results.'), h('SUMMARY, CONCLUSION AND RECOMMENDATIONS'), h('Summary'), p('summary.'), h('Recommendations'))
    expect(suggestStarts(startLines(d), 1)).toEqual({ 4: 1, 5: 3 })
    const mixed = doc(p('words.'), h('Literature Review'), p('a.'), h('Methodology'), p('b.'), h('Summary, Conclusion and Recommendations'), h('Conclusion'), p('c.'))
    expect(suggestStarts(startLines(mixed), 1)).toEqual({ 2: 1, 3: 3, 5: 5 })
  })
  it('still skips a contents list above the chapters', () => {
    const d = doc(p('LITERATURE REVIEW'), p('METHODOLOGY'), p('LITERATURE REVIEW'), p('a.'), p('METHODOLOGY'), p('b.'))
    expect(suggestStarts(startLines(d), 1)).toEqual({ 2: 2, 3: 4 })
  })
  it('keeps a typed contents list off the front pages and gives the abstract its own place', () => {
    const d = doc(h('UNIVERSITY OF EXAMPLE'), p('DEDICATION', true), p('To my family.'), p('TABLE OF CONTENTS', true), p('Introduction ........ 1'), p('ABSTRACT', true), p('the abstract.'), p('INTRODUCTION', true), p('intro words.'))
    const out = splitAt(d, { front: 7 })
    expect(all(out.front)).toEqual(['UNIVERSITY OF EXAMPLE', 'DEDICATION', 'To my family.'])
    expect(out.chapters.map(c => [c.key, all(c.content)])).toEqual([['abstract', ['the abstract.']]])
    expect(all(out.stay)).toEqual(['intro words.'])
  })
})

describe('shareComments', () => {
  const comments = { seen: ['x'], items: [{ id: 'a', quote: 'slug flow in a riser' }, { id: 'b', quote: 'Pipelines carry oil' }, { id: 'c', quote: '' }] }
  const { chapters } = splitAt(everything, { 2: 2, 3: 5, references: 7 })
  const shared = shareComments(comments, chapters)

  it('moves a comment with the line it is about and keeps the rest', () => {
    expect(shared.moved['chapter-2'].map(c => c.id)).toEqual(['a'])
    expect(shared.stay.items.map(c => c.id)).toEqual(['b', 'c'])
    expect(shared.stay.seen).toEqual(['x'])
  })
})

describe('joinOn', () => {
  it('replaces a chapter that only has starter headings', () => {
    expect(joinOn(doc(h('Introduction'), { type: 'paragraph' }), doc(p('new.')))).toEqual(doc(p('new.')))
  })
  it('adds below writing that is already there', () => {
    expect(all(joinOn(doc(p('old.')), doc(p('new.'))))).toEqual(['old.', 'new.'])
  })
})
