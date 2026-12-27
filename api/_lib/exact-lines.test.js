import { describe, it, expect, vi } from 'vitest'
import { exactLines, lineIn, placeLines } from './exact-lines.js'

const papers = [
  { title: 'Traders', abstract: 'Traders who used mobile money saved more each week.', passages: ['We surveyed 120 traders.\nThose who used mobile  money saved 14% more each week than the rest.'] },
  { title: 'Banks', abstract: 'Bank branches closed in rural areas after 2019.' },
]
const blocks = [
  { type: 'heading', text: 'Saving' },
  { type: 'paragraph', text: 'Mobile money users saved 14% more [P1]. Branches in rural areas have closed since 2019 [P2]. This is my own view.' },
  { type: 'list', items: ['Traders saved more each week with mobile money [P1][P2].'] },
]
const run = (answers, timeLeft = 20000) => { const ask = vi.fn(async () => answers); return exactLines(blocks, papers, { ask, timeLeft: () => timeLeft, show: p => p.title }).then(out => ({ out, ask })) }

describe('lineIn', () => {
  it('copies the words from the paper, and says where they were', () => {
    expect(lineIn(papers[0], 'those who used mobile money saved 14% more')).toEqual({ quote: 'Those who used mobile money saved 14% more', inside: true })
    expect(lineIn(papers[0], 'Traders who used mobile money saved more')).toMatchObject({ inside: false })
  })
  it('refuses words that are not there, too short, or missing', () => {
    for (const q of ['those who used mobile money saved 41% more', 'saved more', null, undefined]) expect(lineIn(papers[0], q)).toBeNull()
  })
})

describe('exactLines', () => {
  it('asks only about sentences that cite, and keeps only real lines from the paper cited', async () => {
    const { out, ask } = await run([
      { n: 1, paper: 'P1', quote: 'Those who used mobile money saved 14% more each week' },
      { n: 2, paper: 2, quote: 'Bank branches closed everywhere in the country' },
      { n: 2, paper: 1, quote: 'Those who used mobile money saved 14% more each week' },
      { n: 9, paper: 1, quote: 'We surveyed 120 traders.' }, null,
    ])
    expect(ask.mock.calls[0][0]).not.toContain('my own view')
    expect(out.map(l => [l.title, l.quote])).toEqual([['Traders', 'Those who used mobile money saved 14% more each week'], ['Banks', null], ['Traders', null], ['Banks', null]])
  })
  it('says nobody looked when there is no time or no answer', async () => {
    expect((await run([], 1000)).out).toBeNull()
    expect((await run(null)).out).toBeNull()
  })
})

describe('placeLines', () => {
  it('gives every citation its line in reading order, even after a small correction', () => {
    const found = [
      { said: 'Mobile money users saved 15% more [P4].', title: 'Traders', quote: 'q1', inside: true },
      { said: 'Traders saved more each week with mobile money [P4][P9].', title: 'Traders', quote: null }, // must not borrow q1
      { said: 'Traders saved more each week with mobile money [P4][P9].', title: 'Banks', quote: 'q2', inside: false },
    ]
    expect(placeLines(blocks, papers, found)).toEqual([{ quote: 'q1', inside: true }, null, null, { quote: 'q2', inside: false }])
  })
})
