import { describe, it, expect } from 'vitest'
import { blankDeck, bodyLayout, buildDeck, cleanDeck, gapsIn, move, pointSize, shownPoints, SLIDE, talkingTime, titleSize } from './deck.js'

const project = { topic: 'Mobile money and savings', name: 'Ada Obi', department: 'Economics', university: 'UNILAG' }
const figure = { kind: 'bar', show: 'both', title: 'Age', first: 'Age', series: ['Frequency'], percent: true, rows: [{ label: '18-25', values: [4] }, { label: '26-35', values: [6] }] }

describe('decks', () => {
  it('puts a title slide first, a last slide last and charts where they belong', () => {
    const { items } = buildDeck([{ title: 'Problem', points: ['One'], notes: 'Say this.', figure: null }, { title: 'Most are young', points: [], notes: '', figure: 0 }], [figure], project, 10)
    expect(items.map(s => s.title)).toEqual(['Mobile money and savings', 'Problem', 'Most are young', 'Thank you'])
    expect(items[0].points).toEqual(['By Ada Obi', 'Department of Economics, UNILAG', 'Supervisor: '])
    expect(items[2].figure).toEqual(figure)
    expect(new Set(items.map(s => s.id)).size).toBe(4)
  })
  it('survives being saved and read back', () => {
    const deck = blankDeck(project)
    expect(cleanDeck(JSON.parse(JSON.stringify(deck)))).toEqual(deck)
    expect(cleanDeck({})).toBeNull()
    expect(cleanDeck(undefined)).toBeNull()
    expect(cleanDeck({ items: [{ points: 'x', figure: { rows: 1 } }] }).items[0]).toMatchObject({ title: '', points: [], figure: null })
  })
  it('moves slides without going off the end', () => {
    expect(move(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c'])
    expect(move(['a', 'b'], 1, 1)).toEqual(['a', 'b'])
  })
  it('counts gaps and talking time, and ignores blank lines', () => {
    const s = { title: 'x', points: ['a', ' ', 'n = [your figure: sample size]'], notes: 'word '.repeat(130) }
    expect(gapsIn([s])).toBe(1)
    expect(talkingTime([s])).toBe(1)
    expect(shownPoints(s)).toHaveLength(2)
  })
})

describe('fitting', () => {
  it('shrinks text as there is more of it', () => {
    expect(pointSize(['Short', 'Also short'], 848)).toBe(28)
    expect(pointSize(Array(5).fill('A line of about fourteen words that says what the study set out to do'), 350)).toBeLessThan(22)
    expect(titleSize('Background')).toBe(36)
    expect(titleSize('word '.repeat(30))).toBeLessThan(30)
  })
  it('keeps everything on the slide', () => {
    for (const s of [{ figure: null, points: ['a'] }, { figure, points: [] }, { figure, points: ['a'] }]) {
      for (const box of Object.values(bodyLayout(s)).filter(Boolean)) expect(box.left + box.width).toBeLessThanOrEqual(SLIDE.width - SLIDE.margin)
    }
  })
})

describe('the PowerPoint file', () => {
  it('has every slide, the notes and the words', async () => {
    const { toSlides } = await import('./toSlides.js')
    const { default: JSZip } = await import('jszip')
    const { items } = buildDeck([{ title: 'Findings & limits', points: ['Six of ten save'], notes: 'Say this.', figure: 0 }], [{ ...figure, show: 'table' }], project, 5)
    const zip = await JSZip.loadAsync(await toSlides(items, { type: 'nodebuffer' }))
    expect(Object.keys(zip.files).filter(f => /slides\/slide\d+\.xml$/.test(f))).toHaveLength(3)
    const page = await zip.file('ppt/slides/slide2.xml').async('string')
    expect(page).toContain('Findings &amp; limits')
    expect(page).toContain('Six of ten save')
    expect(page).toContain('26-35')
    expect(await zip.file('ppt/notesSlides/notesSlide2.xml').async('string')).toContain('Say this.')
  })
})
