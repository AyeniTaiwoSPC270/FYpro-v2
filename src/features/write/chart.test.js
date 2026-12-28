import { describe, it, expect } from 'vitest'
import { chartShapes, cleanFigure, countAnswers, EMPTY_FIGURE, figureNumbers, figureProblem, figureTable, figureText, parseTable, toNumber } from './chart.js'

const fig = (rows, extra = {}) => ({ ...EMPTY_FIGURE, percent: true, title: 'Age of respondents', rows: rows.map(([label, ...values]) => ({ label, values })), ...extra })
const five = fig([['Strongly agree', 40], ['Agree', 60], ['Undecided', 10], ['Disagree', 30], ['Strongly disagree', 10]])

describe('parseTable', () => {
  it('reads a copy from Excel with a header, and leaves out totals and percentages', () => {
    expect(parseTable('Age\tFrequency\tPercentage\n18-25\t45\t30%\n26-35\t1,050\t70%\nTotal\t1,095\t100%')).toEqual({
      first: 'Age', series: ['Frequency'], rows: [{ label: '18-25', values: [45] }, { label: '26-35', values: [1050] }],
    })
  })
  it('reads typed lines, CSV and more than one group', () => {
    expect(parseTable('Agree 45\nStrongly disagree: 12').rows).toEqual([{ label: 'Agree', values: [45] }, { label: 'Strongly disagree', values: [12] }])
    expect(parseTable('Market,Users,"Non, users"\nMushin,30,12\nOyingbo,20,25')).toMatchObject({ series: ['Users', 'Non, users'], rows: [{ label: 'Mushin', values: [30, 12] }, { values: [20, 25] }] })
    expect(parseTable('18-25 45\n26-35 10').rows[0]).toEqual({ label: '18-25', values: [45] })
  })
  it('says no when there are no numbers', () => {
    expect(parseTable('hello\nthere')).toBeNull()
    expect(parseTable('')).toBeNull()
    expect(toNumber('₦2,000')).toBe(2000)
    expect(toNumber('12-15')).toBeNull()
  })
})

describe('countAnswers', () => {
  it('counts whatever the case and keeps scales in order', () => {
    expect(countAnswers('Agree\nstrongly agree\nagree\n\nDisagree\nAgree ').map(r => [r.label, r.values[0]])).toEqual([['strongly agree', 1], ['Agree', 3], ['Disagree', 1]])
  })
  it('orders age groups by number and everything else by size', () => {
    expect(countAnswers('26-35\n18-25\n26-35').map(r => r.label)).toEqual(['18-25', '26-35'])
    expect(countAnswers('GTB\nOpay\nOpay').map(r => r.label)).toEqual(['Opay', 'GTB'])
  })
})

describe('figureTable and figureText', () => {
  it('adds no percentages unless the student asks, since counts need not add up to everyone', () => {
    const t = figureTable({ ...EMPTY_FIGURE, title: 'Tasks completed', rows: [{ label: 'Report a fault', values: [35] }, { label: 'Track it', values: [33] }] })
    expect(t).toEqual([['Response', 'Frequency'], ['Report a fault', '35'], ['Track it', '33']])
  })
  it('adds percentages and a total', () => {
    const t = figureTable(five)
    expect(t[0]).toEqual(['Response', 'Frequency', 'Percentage (%)'])
    expect(t[1]).toEqual(['Strongly agree', '40', '26.7'])
    expect(t.at(-1)).toEqual(['Total', '150', '100.0'])
  })
  it('names itself for the AI', () => {
    expect(figureText(five, { table: '4.1', chart: '4.2' })).toMatch(/^Table 4.1 and Figure 4.2: Age of respondents\nResponse \| Frequency/)
  })
})

it('figureProblem explains what is missing', () => {
  expect(figureProblem(five)).toBeNull()
  expect(figureProblem({ ...five, title: ' ' })).toMatch(/what it shows/)
  expect(figureProblem(fig([['a', 1]]))).toMatch(/two rows/)
  expect(figureProblem(fig(Array.from({ length: 8 }, (_, i) => [`r${i}`, 1]), { kind: 'pie' }))).toMatch(/hard to read/)
})

it('numbers tables and figures apart', () => {
  expect(figureNumbers([{ show: 'both' }, { show: 'table' }, { show: 'chart' }], 4)).toEqual([{ table: '4.1', chart: '4.1' }, { table: '4.2', chart: '' }, { table: '', chart: '4.2' }])
  expect(figureNumbers([{ show: 'both' }], null)).toEqual([{ table: '1', chart: '1' }])
})

it('cleanFigure repairs what it can and refuses the rest', () => {
  expect(cleanFigure(five)).toEqual(five)
  expect(cleanFigure({ rows: 'x' })).toBeNull()
  expect(cleanFigure({ kind: 'evil', series: ['a'], rows: [{ label: 5, values: ['7'] }, null] })).toMatchObject({ kind: 'bar', rows: [{ label: '5', values: [0] }, { label: '', values: [0] }] })
})

describe('chartShapes', () => {
  const cases = {
    columns: five,
    'long labels': fig([['I could not withdraw money when I needed it', 45], ['The charges are too high for small amounts', 80]]),
    groups: fig([['Mushin', 30, 12], ['Oyingbo', 20, 25]], { series: ['Users', 'Non-users'] }),
    pie: { ...five, kind: 'pie' },
    'pie of one': fig([['Yes', 10], ['No', 0]], { kind: 'pie' }),
    line: fig([['2019', 0.2], ['2020', 1.5], ['2021', 0]], { kind: 'line' }),
    'all zero': fig([['a', 0], ['b', 0]]),
    'many points': fig(Array.from({ length: 20 }, (_, i) => [`${2000 + i}`, i * 1000]), { kind: 'line' }),
  }
  for (const [name, figure] of Object.entries(cases)) {
    it.each([640, 380])(`draws ${name} inside its frame, %i wide`, W => {
      const { width, height, shapes } = chartShapes(figure, W)
      expect(JSON.stringify(shapes)).not.toMatch(/NaN|null|Infinity|undefined/)
      for (const [tag, a] of shapes) {
        if (tag !== 'text') continue
        expect(a.x).toBeGreaterThanOrEqual(0); expect(a.x).toBeLessThanOrEqual(width)
        expect(a.y).toBeGreaterThan(0); expect(a.y).toBeLessThan(height)
      }
    })
  }
  it('makes bars in proportion', () => {
    const heights = chartShapes(fig([['a', 50], ['b', 100]])).shapes.filter(([t, a]) => t === 'path' && a.fill === '#1556FF').map(([, a]) => Number(/v-([\d.]+)/.exec(a.d)[1]) + 4)
    expect(heights[1] / heights[0]).toBeCloseTo(2, 5)
  })
})
