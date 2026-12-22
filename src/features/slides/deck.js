// The student's defence slides as plain data, and the sums for fitting text on a slide.
//   { minutes, items: [{ id, cover, title, points: [], notes, figure }] }
import { cleanFigure } from '../write/chart.js'

export const MINUTES = [5, 10, 15]
export const MAX_SLIDES = 25
const WORDS_A_MINUTE = 130

const OUTLINE = ['Background', 'Statement of the problem', 'Aim and objectives', 'Research questions', 'What others have found', 'Methodology', 'Results', 'Discussion', 'Conclusion', 'Recommendations']

export const newSlide = (extra = {}) => ({ id: crypto.randomUUID(), cover: false, title: '', points: [], notes: '', figure: null, ...extra })

const cover = ({ topic, name, department, university }) => newSlide({
  cover: true, title: topic || 'Your project title',
  points: [name && `By ${name}`, [department && `Department of ${department}`, university].filter(Boolean).join(', '), 'Supervisor: '].filter(Boolean),
  notes: 'Good morning. Greet the panel, say your name and read out your topic.',
})
const last = () => newSlide({ cover: true, title: 'Thank you', points: ['I am ready for your questions.'] })

/** A deck from the server's slides. `figures` are the charts we told it about, in the same order. */
export function buildDeck(slides, figures, project, minutes) {
  return { minutes, items: [cover(project), ...slides.map(s => newSlide({ title: s.title, points: s.points, notes: s.notes, figure: figures[s.figure] ?? null })), last()] }
}

export const blankDeck = project => ({ minutes: null, items: [cover(project), ...OUTLINE.map(title => newSlide({ title })), last()] })

/** What is saved, in the right shape, or null when there are no slides yet. */
export function cleanDeck(raw) {
  if (!Array.isArray(raw?.items) || !raw.items.length) return null
  return {
    minutes: MINUTES.includes(raw.minutes) ? raw.minutes : null,
    items: raw.items.slice(0, MAX_SLIDES).map((s, i) => ({
      id: String(s?.id ?? i), cover: Boolean(s?.cover), title: String(s?.title ?? ''), notes: String(s?.notes ?? ''),
      points: (Array.isArray(s?.points) ? s.points : []).map(String), figure: cleanFigure(s?.figure),
    })),
  }
}

/** Points as shown: typed blank lines are kept while editing but never drawn. */
export const shownPoints = slide => slide.points.map(p => p.trim()).filter(Boolean)

/** Roughly how long the notes take to say, in minutes. */
export function talkingTime(items) {
  const words = items.reduce((n, s) => n + s.notes.split(/\s+/).filter(Boolean).length, 0)
  return words / WORDS_A_MINUTE
}

export function move(items, index, by) {
  const to = index + by
  if (to < 0 || to >= items.length) return items
  const next = [...items]
  ;[next[index], next[to]] = [next[to], next[index]]
  return next
}

const GAP = /\[your [^\]]+\]/gi
export const gapsIn = items => items.reduce((n, s) => n + ([s.title, ...s.points, s.notes].join(' ').match(GAP) ?? []).length, 0)

// ── Fitting ──────────────────────────────────────────────────────────────────
// A slide is 960 × 540 points. The page and the PowerPoint file both use these sizes.

export const SLIDE = { width: 960, height: 540, margin: 56, titleTop: 40, titleHeight: 92, bodyTop: 146, bodyHeight: 340 }

const linesAt = (text, size, width) => Math.ceil((text.length * size * 0.52) / width) || 1

/** The biggest text size that still fits the points in the space they have. */
export function pointSize(points, width) {
  const fits = size => points.reduce((sum, p) => sum + linesAt(p, size, width - size * 1.2) * size * 1.25 + size * 0.5, 0) <= SLIDE.bodyHeight
  return [28, 26, 24, 22, 20, 18, 16, 14].find(fits) ?? 12
}

export const titleSize = title => [36, 32, 28, 24].find(size => linesAt(title, size, SLIDE.width - 2 * SLIDE.margin) * size * 1.15 <= SLIDE.titleHeight) ?? 20

export const coverSize = title => [44, 38, 32, 28].find(size => linesAt(title, size, 760) <= 3) ?? 24

/** Where the points and the chart go: side by side, or whichever one there is across the slide. */
export function bodyLayout(slide) {
  const { width, margin } = SLIDE
  const full = width - 2 * margin
  if (!slide.figure) return { points: { left: margin, width: full }, figure: null }
  if (!shownPoints(slide).length) return { points: null, figure: { left: margin + 90, width: full - 180 } }
  return { points: { left: margin, width: 350 }, figure: { left: margin + 380, width: full - 380 } }
}
