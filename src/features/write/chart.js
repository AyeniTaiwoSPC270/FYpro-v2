// Charts and frequency tables made from the student's own numbers.
// A figure is plain data; this file turns it into rows, percentages and shapes to draw.
//   { kind: 'bar' | 'pie' | 'line', show: 'both' | 'chart' | 'table', title, first,
//     series: ['Frequency'], rows: [{ label, values: [12] }], percent: true }

// A downloaded Word file keeps each chart's numbers in its own properties, under the name its picture has, so importing the
// file again gives back the chart. Nothing about it shows in the document. Word cuts a long property short, so they are in pieces.
export const OURS = 'fypro-chart:' // files made before December 2026 had it all in the picture's title
export const chartName = n => `FYPro chart ${n}`
const PIECE = 200
export const chartProperties = figures => figures.flatMap((figure, i) => JSON.stringify(figure).match(new RegExp(`.{1,${PIECE}}`, 'gsu'))
  .map((value, k) => ({ name: `${chartName(i + 1)}.${k + 1}`, value })))

/** The chart saved under this picture's name, as JSON, or '' when there is none. `properties` is a Map of name to value. */
export function chartIn(properties, name) {
  let json = ''
  for (let k = 1; /^FYPro chart \d+$/.test(name ?? '') && properties.has(`${name}.${k}`); k++) json += properties.get(`${name}.${k}`)
  return json
}
export const MAX_ROWS = 20
export const MAX_SERIES = 3
export const MAX_SLICES = 6

// Checked for colour blindness and for black and white printing. Charts are also drawn
// into Word files, where the page's CSS variables don't exist, so the colours live here.
const SERIES = ['#1556FF', '#F47230', '#00B894']
const SLICES = ['#0B2A80', '#1556FF', '#5B8AFF', '#93B1FF', '#BFD0FF', '#DFE8FF']
const INK = '#0A1433'
const MUTED = '#4A5578'
const GRID = '#DDE3F0'
const PAPER = '#FFFFFF'

export const EMPTY_FIGURE = { kind: 'bar', show: 'both', title: '', first: 'Response', series: ['Frequency'], rows: [], percent: false }

const oneOf = (value, list) => (list.includes(value) ? value : list[0])
const words = (value, max) => String(value ?? '').slice(0, max)

/** A figure in the right shape whatever was pasted or saved, or null when it isn't one. */
export function cleanFigure(raw) {
  if (!raw || !Array.isArray(raw.rows) || !Array.isArray(raw.series)) return null
  const series = raw.series.slice(0, MAX_SERIES).map(s => words(s, 80))
  if (!series.length) return null
  return {
    kind: oneOf(raw.kind, ['bar', 'pie', 'line']), show: oneOf(raw.show, ['both', 'chart', 'table']),
    title: words(raw.title, 200), ...(raw.caption && { caption: words(raw.caption, 300) }), first: words(raw.first, 80), series, percent: Boolean(raw.percent),
    rows: raw.rows.slice(0, MAX_ROWS).map(r => ({ label: words(r?.label, 120), values: series.map((_, s) => (Number.isFinite(r?.values?.[s]) ? r.values[s] : 0)) })),
  }
}

/** "Table 4.1" and "Figure 4.2" for each figure in a chapter, in order. */
export function figureNumbers(figures, chapter) {
  const count = { table: 0, chart: 0 }
  const next = what => [chapter, ++count[what]].filter(Boolean).join('.')
  return figures.map(f => ({ table: f.show === 'chart' ? '' : next('table'), chart: f.show === 'table' ? '' : next('chart') }))
}

// ── Reading what the student pasted or typed ─────────────────────────────────

/** "1,250", "45%" and "₦2,000" are numbers. Anything else is null. */
export function toNumber(text) {
  const clean = String(text ?? '').replace(/[\s,₦%]/g, '')
  return /^-?\d*\.?\d+$/.test(clean) ? Number(clean) : null
}

function splitCsv(line) {
  const cells = []
  let cell = ''
  let quoted = false
  for (const c of line) {
    if (c === '"') quoted = !quoted
    else if (c === ',' && !quoted) { cells.push(cell); cell = '' }
    else cell += c
  }
  return [...cells, cell].map(c => c.trim())
}

/**
 * Reads a table copied from Excel, Word or Google Sheets (tabs), a CSV, or lines like "Agree 45".
 * @returns {{ first: string|null, series: string[]|null, rows: Array }|null} null when there are no numbers in it
 */
export function parseTable(text) {
  const lines = String(text ?? '').split(/\r?\n/).filter(l => l.trim())
  let cells = lines.map(l => {
    if (l.includes('\t')) return l.split('\t').map(c => c.trim())
    const spaced = /^(.*\S)[\s:=-]+(-?[\d.,]*\d%?)$/.exec(l.trim())
    if (spaced && !/[,"]\s*-?[\d.]+%?$/.test(l)) return [spaced[1].replace(/[\s:=-]+$/, ''), spaced[2]]
    return splitCsv(l)
  })
  let header = null
  if (cells.length > 1 && cells[0].slice(1).every(c => toNumber(c) === null)) { header = cells[0]; cells = cells.slice(1) }
  cells = cells.filter(c => c.length > 1 && c.slice(1).some(v => toNumber(v) !== null) && !/^(grand )?total$/i.test(c[0]))
  if (!cells.length) return null

  // A percentage column would be drawn as if it were another group. Ours are worked out from the counts.
  const width = Math.min(Math.max(...cells.map(c => c.length)), MAX_SERIES + 3)
  const keep = []
  for (let col = 1; col < width; col++) {
    const isPercent = /percent|%/i.test(header?.[col] ?? '') || cells.every(c => /%$/.test(c[col] ?? ''))
    if (!(isPercent && keep.length) && keep.length < MAX_SERIES) keep.push(col)
  }
  return {
    first: header?.[0] || null,
    series: header ? keep.map(col => header[col] || `Group ${col}`) : null,
    rows: cells.slice(0, MAX_ROWS).map(c => ({ label: c[0], values: keep.map(col => toNumber(c[col]) ?? 0) })),
  }
}

const SCALES = [
  ['strongly agree', 'agree', 'undecided', 'neutral', 'not sure', 'disagree', 'strongly disagree'],
  ['very satisfied', 'satisfied', 'neutral', 'dissatisfied', 'very dissatisfied'],
  ['always', 'often', 'sometimes', 'rarely', 'never'],
  ['daily', 'weekly', 'monthly', 'yearly', 'never'],
  ['yes', 'no', 'maybe', 'not sure', 'i don\u2019t know', 'i don\'t know'],
]

/** Counts one column of answers, as copied from a Google Forms sheet. Scales keep their usual order. */
export function countAnswers(text) {
  const counts = new Map()
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const answer = line.replace(/^"|"$/g, '').replace(/\s+/g, ' ').trim()
    if (!answer) continue
    const key = answer.toLowerCase()
    const seen = counts.get(key)
    if (seen) seen.values[0]++
    else counts.set(key, { label: answer, values: [1] })
  }
  const keys = [...counts.keys()]
  const scale = SCALES.find(s => keys.every(k => s.includes(k)))
  const number = k => /\d/.test(k) ? Number(/\d+/.exec(k)[0]) : null
  if (scale) keys.sort((a, b) => scale.indexOf(a) - scale.indexOf(b))
  else if (keys.every(k => number(k) !== null)) keys.sort((a, b) => number(a) - number(b)) // age groups
  else keys.sort((a, b) => counts.get(b).values[0] - counts.get(a).values[0])
  return keys.map(k => counts.get(k))
}

// ── Numbers ──────────────────────────────────────────────────────────────────

export const total = (figure, s = 0) => figure.rows.reduce((sum, r) => sum + (r.values[s] || 0), 0)
const tidy = n => Number(n.toFixed(2)).toLocaleString('en-GB', { maximumFractionDigits: 2 })
const percentOf = (n, all) => (all ? (n / all) * 100 : 0)
const showsPercent = f => Boolean(f.percent) && f.series.length === 1 && f.rows.every(r => r.values[0] >= 0) && total(f) > 0

/** The table under or instead of a chart, as rows of text. The last row is the total. */
export function figureTable(figure) {
  const percent = showsPercent(figure)
  const head = [figure.first || 'Response', ...figure.series, ...(percent ? ['Percentage (%)'] : [])]
  const rows = figure.rows.map(r => [r.label, ...figure.series.map((_, s) => tidy(r.values[s] ?? 0)), ...(percent ? [percentOf(r.values[0], total(figure)).toFixed(1)] : [])])
  if (figure.kind !== 'line' && figure.percent) rows.push(['Total', ...figure.series.map((_, s) => tidy(total(figure, s))), ...(percent ? ['100.0'] : [])])
  return [head, ...rows]
}

/** Why a figure can't be used yet, in words for the student, or null. */
export function figureProblem(figure) {
  if (!figure.title.trim()) return 'Say what it shows.'
  if (figure.rows.length < 2) return 'Add at least two rows.'
  if (figure.rows.some(r => !r.label.trim())) return 'Give every row a name.'
  if (!figure.rows.some(r => r.values.some(v => v))) return 'Add your numbers.'
  if (figure.show !== 'table' && figure.rows.some(r => r.values.some(v => v < 0))) return 'Charts here start at zero, so numbers below zero can only go in a table.'
  if (figure.kind === 'pie' && figure.show !== 'table') {
    if (figure.series.length > 1) return 'A pie shows one group. Use bars for two or more.'
    if (figure.rows.length > MAX_SLICES) return `A pie with more than ${MAX_SLICES} slices is hard to read. Use bars.`
  }
  return null
}

/** The figure as text for the AI Supervisor, the reviewer and the examiners. */
export function figureText(figure, { table, chart } = {}) {
  const names = [figure.show !== 'chart' && `Table${table ? ` ${table}` : ''}`, figure.show !== 'table' && `Figure${chart ? ` ${chart}` : ''}`].filter(Boolean).join(' and ')
  return [`${names}: ${figure.title}`, ...figureTable(figure).map(r => r.join(' | '))].join('\n')
}

// ── Drawing ──────────────────────────────────────────────────────────────────

function steps(max) {
  const rough = max / 4
  const size = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map(m => m * size).find(s => s >= rough && (Number.isInteger(s) || max < 4))
  return Array.from({ length: Math.ceil(max / step - 1e-9) + 1 }, (_, i) => i * step)
}

const textWidth = (text, size) => String(text).length * size * 0.52

/** Breaks a label over at most two lines. */
function wrap(text, room, size) {
  if (textWidth(text, size) <= room) return [text]
  const words = text.split(' ')
  let first = words.shift()
  while (words.length && textWidth(`${first} ${words[0]}`, size) <= room) first += ` ${words.shift()}`
  let rest = words.join(' ')
  const fits = Math.floor(room / (size * 0.52))
  if (first.length > fits) first = `${first.slice(0, fits - 1)}…`
  if (rest.length > fits) rest = `${rest.slice(0, fits - 1)}…`
  return rest ? [first, rest] : [first]
}

// A column with a rounded top, or a row with a rounded end, square at the baseline.
function barPath(x, y, w, h, flat) {
  const r = Math.min(4, w / 2, h / 2)
  return flat
    ? `M${x} ${y}h${w - r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 -${r} ${r}h-${w - r}z`
    : `M${x} ${y + h}v-${h - r}a${r} ${r} 0 0 1 ${r} -${r}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - r}z`
}

/**
 * @param {object} figure
 * @param {number} W - width to draw at. The text stays the same size, so use a small one for a phone.
 * @returns {{ width: number, height: number, shapes: Array<[tag: string, attrs: object, text?: string]> }}
 */
export function chartShapes(figure, W = 640) {
  const size = 14
  const { rows, series } = figure
  const shapes = []
  const add = (tag, attrs, text) => shapes.push(text === undefined ? [tag, attrs] : [tag, attrs, String(text)])
  const label = (x, y, text, extra = {}) => add('text', { x, y, 'font-size': size, fill: INK, ...extra }, text)
  let top = 14

  if (figure.kind === 'pie') {
    const all = total(figure)
    const H = Math.max(260, rows.length * 34 + 40)
    const r = Math.min(112, W * 0.2)
    const [cx, cy] = [r + W * 0.06, H / 2]
    const key = cx + r + W * 0.08
    let angle = -Math.PI / 2
    const point = a => `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`
    rows.forEach((row, i) => {
      const part = percentOf(row.values[0], all) / 100
      if (part > 0.9999) add('circle', { cx, cy, r, fill: SLICES[i] })
      else if (part > 0) {
        const next = angle + part * Math.PI * 2
        add('path', { d: `M${cx} ${cy}L${point(angle)}A${r} ${r} 0 ${part > 0.5 ? 1 : 0} 1 ${point(next)}z`, fill: SLICES[i], stroke: PAPER, 'stroke-width': 2, 'stroke-linejoin': 'round' })
        angle = next
      }
      const y = cy - ((rows.length - 1) * 34) / 2 + i * 34
      add('rect', { x: key, y: y - 8, width: 16, height: 16, rx: 4, fill: SLICES[i] })
      label(key + 26, y + 5, wrap(row.label, W - key - 100, size)[0])
      label(W - 20, y + 5, `${percentOf(row.values[0], all).toFixed(1)}%`, { 'text-anchor': 'end', 'font-weight': 600 })
    })
    return { width: W, height: H, shapes }
  }

  if (series.length > 1) {
    let x = 20
    series.forEach((name, s) => {
      const text = wrap(name, 170, size)[0]
      add('rect', { x, y: top, width: 14, height: 14, rx: 4, fill: SERIES[s] })
      label(x + 21, top + 12, text)
      x += textWidth(text, size) + 50
    })
    top += 34
  }

  const values = rows.flatMap(r => series.map((_, s) => r.values[s] ?? 0))
  const ticks = steps(Math.max(...values, 1))
  const max = ticks.at(-1)
  const short = rows.length <= 7 && rows.every(r => wrap(r.label, (W - 100) / rows.length - 8, size).every(l => !l.endsWith('…')))

  if (figure.kind === 'bar' && !short) {
    const left = Math.min(W * 0.36, Math.max(...rows.map(r => textWidth(r.label, size))) + 24)
    const right = W - 60
    const thick = series.length === 1 ? 22 : 16
    const band = series.length * (thick + 2) + 18
    rows.forEach((row, i) => {
      const y = top + i * band
      const middle = y + (series.length * (thick + 2)) / 2
      const lines = wrap(row.label, left - 16, size)
      lines.forEach((l, n) => label(left - 10, middle + 4 + (n - (lines.length - 1) / 2) * 16, l, { 'text-anchor': 'end' }))
      series.forEach((_, s) => {
        const v = Math.max(row.values[s] ?? 0, 0)
        const w = ((right - left) * v) / max
        if (w > 0) add('path', { d: barPath(left, y + s * (thick + 2), Math.max(w, 1), thick, true), fill: SERIES[s] })
        label(left + w + 8, y + s * (thick + 2) + thick / 2 + 5, tidy(row.values[s] ?? 0), { fill: MUTED })
      })
    })
    const H = top + rows.length * band
    add('line', { x1: left, x2: left, y1: top - 6, y2: H - 10, stroke: MUTED, 'stroke-width': 1 })
    return { width: W, height: H, shapes }
  }

  // Columns and lines share the same frame.
  const left = 24 + Math.max(...ticks.map(t => textWidth(tidy(t), 13)))
  const right = W - 20
  const base = top + 240
  const y = v => base - ((base - top - 14) * Math.max(v, 0)) / max
  ticks.forEach(t => {
    add('line', { x1: left, x2: right, y1: y(t), y2: y(t), stroke: t === 0 ? MUTED : GRID, 'stroke-width': 1 })
    label(left - 8, y(t) + 4, tidy(t), { 'text-anchor': 'end', 'font-size': 13, fill: MUTED })
  })
  const slot = (right - left) / rows.length
  const middle = i => left + slot * (i + 0.5)
  let deepest = 1
  rows.forEach((row, i) => {
    const lines = wrap(row.label, slot - 8, size)
    deepest = Math.max(deepest, lines.length)
    // With many points on a line, every label would run into the next one.
    if (figure.kind === 'line' && rows.length > 8 && i % Math.ceil(rows.length / 8)) return
    lines.forEach((l, n) => label(middle(i), base + 22 + n * 17, l, { 'text-anchor': 'middle' }))
  })

  if (figure.kind === 'line') {
    series.forEach((_, s) => {
      const points = rows.map((r, i) => [middle(i), y(r.values[s] ?? 0)])
      add('path', { d: `M${points.map(p => p.map(n => n.toFixed(1)).join(' ')).join('L')}`, fill: 'none', stroke: SERIES[s], 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' })
      points.forEach(([cx, cy]) => add('circle', { cx, cy, r: 4.5, fill: SERIES[s], stroke: PAPER, 'stroke-width': 2 }))
    })
    if (series.length === 1) label(middle(rows.length - 1), y(rows.at(-1).values[0]) - 12, tidy(rows.at(-1).values[0]), { 'text-anchor': 'middle' })
  } else {
    const thick = Math.min(series.length === 1 ? 46 : 28, (slot * 0.72) / series.length - 2)
    rows.forEach((row, i) => series.forEach((_, s) => {
      const v = row.values[s] ?? 0
      const x = middle(i) - (series.length * (thick + 2) - 2) / 2 + s * (thick + 2)
      if (y(0) - y(v) > 0) add('path', { d: barPath(x, y(v), thick, Math.max(y(0) - y(v), 1), false), fill: SERIES[s] })
      if (thick >= 18) label(x + thick / 2, y(v) - 7, tidy(v), { 'text-anchor': 'middle', fill: MUTED, 'font-size': 13 })
    }))
  }
  return { width: W, height: base + 14 + deepest * 17 + 8, shapes }
}
