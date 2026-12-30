// The progress report. Real text in a PDF, so it stays small enough to send on
// WhatsApp, prints sharply and can be copied from. Loaded only when someone asks
// for the download: import it with import(), never at the top of a page.
import { jsPDF } from 'jspdf'
import { STEPS } from '../data/steps'
import { scoreBand } from '../data/defence'
import { isMust } from '../../api/_lib/ready.js'
import {
  addOnest, cleanText, drawLogo,
  AMBER, AMBER_WASH, BLUE, BLUE_DARK, BLUE_WASH, GREEN, GREEN_WASH, INK, INK_2, INK_3, RED, RED_WASH, RULE, WHITE,
} from '../../api/_lib/pdf-brand.js'

const PAGE = { width: 210, height: 297, side: 20, top: 20, bottom: 24 }
const WIDTH = PAGE.width - PAGE.side * 2
const PT = 0.3528 // one point in mm
const LINE = 1.45

const TONES = { good: [GREEN, GREEN_WASH], mid: [AMBER, AMBER_WASH], bad: [RED, RED_WASH], blue: [BLUE_DARK, BLUE_WASH] }
const VERDICT_TONES = { 'Researchable': 'good', 'Needs Refinement': 'mid' }
const GRADE_TONES = { Distinction: 'good', Merit: 'good', Pass: 'mid' }

const list = value => (Array.isArray(value) ? value.filter(Boolean) : [])
const today = () => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

// Keeps a running position on the page and starts a new page when something does not fit.
function writer(doc, font) {
  let y = PAGE.top
  const clean = value => cleanText(value, font)
  const room = height => { if (y + height > PAGE.height - PAGE.bottom) { doc.addPage(); y = PAGE.top } }

  function split(value, { size = 10.5, weight = 'normal', width = WIDTH } = {}) {
    doc.setFont(font, weight)
    doc.setFontSize(size)
    return { rows: doc.splitTextToSize(clean(value), width), step: size * PT * LINE, size, weight }
  }
  // Draws the lines of one block. They may run over to the next page.
  function draw({ rows, step, size, weight }, x, colour) {
    for (const row of rows) {
      room(step)
      doc.setFont(font, weight)
      doc.setFontSize(size)
      doc.setTextColor(colour)
      doc.text(row, x, y + size * PT)
      y += step
    }
  }

  const out = {
    clean,
    gap(mm) { if (y > PAGE.top) y += mm },
    advance(mm) { y += mm },
    y: () => y,
    room,
    text(value, { x = PAGE.side, width = PAGE.width - PAGE.side - x, colour = INK_2, after = 2, ...style } = {}) {
      if (!clean(value)) return
      draw(split(value, { ...style, width }), x, colour)
      y += after
    },
    // A small heading inside a step. It never sits alone at the foot of a page.
    label(value) {
      room(16)
      out.gap(2.5)
      out.text(value, { size: 10.5, weight: 'bold', colour: INK, after: 0.8 })
    },
    // Leaves enough space for the title, a small heading and its first lines.
    step(number, title, badge) {
      room(46)
      out.gap(9)
      doc.setDrawColor(RULE)
      doc.setLineWidth(0.4)
      if (y > PAGE.top) { doc.line(PAGE.side, y, PAGE.width - PAGE.side, y); y += 8 }
      if (number) {
        doc.setFillColor(BLUE)
        doc.circle(PAGE.side + 4, y + 3.2, 4, 'F')
        doc.setFont(font, 'bold'); doc.setFontSize(11); doc.setTextColor(WHITE)
        doc.text(String(number), PAGE.side + 4, y + 4.6, { align: 'center' })
      }
      doc.setFont(font, 'bold'); doc.setFontSize(16); doc.setTextColor(INK)
      doc.text(title, PAGE.side + (number ? 12 : 0), y + 5.2)
      if (badge && clean(badge.text)) {
        const [ink, wash] = TONES[badge.tone]
        doc.setFontSize(9)
        const width = doc.getTextWidth(clean(badge.text)) + 7
        doc.setFillColor(wash)
        doc.roundedRect(PAGE.width - PAGE.side - width, y - 0.3, width, 7, 3.5, 3.5, 'F')
        doc.setTextColor(ink)
        doc.text(clean(badge.text), PAGE.width - PAGE.side - width / 2, y + 4.3, { align: 'center' })
      }
      y += 12
    },
    // A title with an explanation under it, marked with a coloured dot.
    point(title, details = [], colour = BLUE) {
      const lines = [title, ...details].filter(value => clean(value))
      if (!lines.length) return
      room(11)
      doc.setFillColor(colour)
      doc.circle(PAGE.side + 1.6, y + 2.5, 0.9, 'F')
      lines.forEach((value, i) => out.text(value, { x: PAGE.side + 6, weight: i === 0 && lines.length > 1 ? 'bold' : 'normal', colour: i === 0 && lines.length > 1 ? INK : INK_2, after: 0 }))
      y += 1.8
    },
    note(title, value, tone = 'blue') {
      if (!clean(value)) return
      const [ink, wash] = TONES[tone]
      const block = split(value, { width: WIDTH - 12 })
      const height = block.rows.length * block.step + 14.5
      if (height > PAGE.height - PAGE.top - PAGE.bottom) { out.label(title); out.text(value); return }
      out.gap(2)
      room(height)
      doc.setFillColor(wash)
      doc.roundedRect(PAGE.side, y, WIDTH, height, 3, 3, 'F')
      y += 4.5
      out.text(title, { x: PAGE.side + 6, size: 10, weight: 'bold', colour: ink, after: 0.5 })
      draw(block, PAGE.side + 6, INK)
      y += 4.6
    },
    row(left, middle, right) {
      const block = split(middle, { width: WIDTH - 52 })
      const height = block.rows.length * block.step + 3.4
      room(height)
      const top = y
      y += 1.7
      doc.setFont(font, 'bold'); doc.setFontSize(10.5); doc.setTextColor(BLUE_DARK)
      doc.text(clean(left), PAGE.side, y + 3.7)
      doc.setFont(font, 'normal'); doc.setTextColor(INK_3)
      doc.text(clean(right), PAGE.width - PAGE.side, y + 3.7, { align: 'right' })
      draw(block, PAGE.side + 24, INK)
      y = top + height
      doc.setDrawColor(RULE); doc.setLineWidth(0.25)
      doc.line(PAGE.side, y, PAGE.width - PAGE.side, y)
    },
  }
  return out
}

function heading(doc, w, font, state) {
  const done = STEPS.map((_, i) => Boolean(state.stepsCompleted?.[i] && !state.stepsSkipped?.[i]))
  drawLogo(doc, PAGE.side, w.y(), 11)
  doc.setFont(font, 'normal'); doc.setFontSize(10); doc.setTextColor(INK_3)
  doc.text(today(), PAGE.width - PAGE.side, w.y() + 6.8, { align: 'right' })
  w.advance(24)
  w.text('Progress report', { size: 11, weight: 'bold', colour: BLUE_DARK, after: 1.5 })
  w.text(state.validatedTopic || state.roughTopic || 'Final year project', { size: 21, weight: 'bold', colour: INK, after: 3 })
  w.text([state.name, state.department, state.level && `${String(state.level).replace(/\s*(L|level)$/i, '')} level`, state.university].filter(Boolean).join(', '), { size: 10.5, colour: INK_2, after: 6 })

  const gap = 2, width = (WIDTH - gap * (STEPS.length - 1)) / STEPS.length
  w.text(`${done.filter(Boolean).length} of ${STEPS.length} steps done`, { size: 10.5, weight: 'bold', colour: INK, after: 1.5 })
  STEPS.forEach((step, i) => {
    const x = PAGE.side + i * (width + gap)
    doc.setFillColor(done[i] ? BLUE : RULE)
    doc.roundedRect(x, w.y(), width, 2.6, 1.3, 1.3, 'F')
    doc.setFont(font, 'normal'); doc.setFontSize(8); doc.setTextColor(done[i] ? INK : INK_3)
    doc.text(step.name, x, w.y() + 7)
  })
  w.advance(8)
}

function topicStep(w, state) {
  const check = state.topicValidation
  // When the student took the suggested topic, the verdict was about the idea before it.
  const changed = check?.refined_topic && check.refined_topic === state.validatedTopic && check.verdict !== 'Researchable'
  if (changed) {
    w.step(1, STEPS[0].name, { text: 'Topic improved', tone: 'good' })
    w.label('Why the first idea changed')
    w.text(check.verdict_reason)
    return
  }
  w.step(1, STEPS[0].name, check?.verdict && { text: check.verdict, tone: VERDICT_TONES[check.verdict] ?? 'bad' })
  w.text(check?.verdict_reason)
  if (check?.refined_topic && check.refined_topic !== state.validatedTopic) w.note('Suggested topic', check.refined_topic)
}

function chapterStep(w, { chapterStructure: plan }) {
  const chapters = list(plan.chapters)
  const total = Number(plan.total_word_count) || 0
  w.step(2, STEPS[1].name, { text: `${plan.total_chapters || chapters.length} chapters${total ? `, ${total.toLocaleString('en-GB')} words` : ''}`, tone: 'blue' })
  w.text(plan.structure_note)
  chapters.forEach((chapter, i) => {
    const words = Number(chapter.word_count_target)
    w.row(`Chapter ${chapter.number ?? i + 1}`, chapter.title, words ? `${words.toLocaleString('en-GB')} words` : '')
  })
}

function literature(w, { literatureMap: map }) {
  const papers = list(map.papers)
  w.step(null, 'Literature', papers.length > 0 && { text: `${papers.length} ${papers.length === 1 ? 'paper' : 'papers'}`, tone: 'blue' })
  const themes = list(map.thematic_areas)
  if (themes.length) w.label('Themes for Chapter Two')
  themes.forEach(theme => w.point(theme.theme, [list(theme.search_terms).length && `Search for: ${list(theme.search_terms).join(', ')}`]))
  if (map.synthesis_guide) { w.label('How to put them together'); w.text(map.synthesis_guide) }
  if (papers.length) w.label('Papers')
  papers.forEach(paper => {
    const authors = list(paper.authors)
    const by = authors.slice(0, 3).join(', ') + (authors.length > 3 ? ' et al.' : '')
    w.point(paper.title, [[by, paper.year, paper.doi && `doi.org/${String(paper.doi).replace(/^https?:\/\/(dx\.)?doi\.org\//, '')}`].filter(Boolean).join(', ')])
  })
}

function methodStep(w, { methodology, chosenMethodology }) {
  w.step(3, STEPS[2].name, chosenMethodology && { text: chosenMethodology, tone: 'blue' })
  w.text(methodology?.recommended_reason)
  const collection = list(list(methodology?.options).find(o => o.methodology === chosenMethodology)?.data_collection)
  if (collection.length) w.label('How the data will be collected')
  collection.forEach(way => w.point(way))
  w.note('Your examiner may ask', methodology?.watch_out, 'mid')
}

function reviewStep(w, review, fileName) {
  w.step(4, STEPS[3].name, review?.grade && { text: `Likely grade: ${review.grade}`, tone: GRADE_TONES[review.grade] ?? 'bad' })
  if (fileName) w.text(`File: ${fileName}`, { colour: INK_3 })
  w.text(review?.grade_justification)
  if (review?.grade) w.text('This is FYPro’s estimate. Your department gives the real grade.', { size: 9, colour: INK_3 })
  const fixes = list(review?.weaknesses).filter(isMust)
  if (fixes.length) w.label('Must fix')
  fixes.forEach(item => w.point(item.title, [item.detail, item.fix && `What to do: ${item.fix}`], AMBER))
  const could = list(review?.weaknesses).filter(item => !isMust(item))
  if (could.length) w.label('Could improve')
  could.forEach(item => w.point(item.title, [item.detail, item.fix && `What to do: ${item.fix}`], AMBER))
  const missing = list(review?.missing_parts).filter(part => typeof part === 'string')
  if (missing.length) { w.label('Parts we could not find'); missing.forEach(part => w.text(part)) }
  const strengths = list(review?.strengths)
  if (strengths.length) w.label('What is working')
  strengths.forEach(item => w.point(item.title, [item.detail], GREEN))
  const questions = list(review?.examiner_questions)
  if (questions.length) w.label('Questions your panel could ask')
  questions.forEach(q => w.point(q.question, [q.target]))
}

function defenceStep(w, summary, flags) {
  const score = summary?.panel_score
  const band = typeof score === 'number' && scoreBand(score)
  w.step(5, STEPS[4].name, band && { text: `${score}/10, ${band.label}`, tone: band.tone })
  w.text(summary?.panel_verdict)
  if (flags.length) w.label('What they will go for')
  flags.forEach(flag => w.point(flag.title, [flag.description, flag.advice && `Prepare: ${flag.advice}`], RED))
  const gaps = list(summary?.gaps)
  if (gaps.length) w.label('Work on these')
  gaps.forEach(gap => w.point(gap, [], AMBER))
  const strengths = list(summary?.strengths)
  if (strengths.length) w.label('What you did well')
  strengths.forEach(item => w.point(item, [], GREEN))
  w.note('Before the real day', summary?.final_advice)
}

function footers(doc, font) {
  const pages = doc.getNumberOfPages()
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page)
    doc.setFont(font, 'normal'); doc.setFontSize(8.5); doc.setTextColor(INK_3)
    doc.text('Made with FYPro, www.fypro.com.ng', PAGE.side, PAGE.height - 12)
    doc.text(`Page ${page} of ${pages}`, PAGE.width - PAGE.side, PAGE.height - 12, { align: 'right' })
  }
}

// Fonts are base64 TTF files. Without them the report uses Helvetica.
export function buildReport(state, fonts = {}, doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })) {
  const font = addOnest(doc, fonts.regular, fonts.bold)
  const w = writer(doc, font)
  const done = (state.stepsCompleted || []).map((d, i) => d && !state.stepsSkipped?.[i])
  const review = state.uploadedProject?.reviewData ?? (state.uploadedProject?.grade ? state.uploadedProject : null)
  // Older projects saved the weak spots inside an object.
  const flags = list(Array.isArray(state.redFlags) ? state.redFlags : state.redFlags?.flags)
  doc.setProperties({ title: 'FYPro progress report', author: 'FYPro' })

  heading(doc, w, font, state)
  if (!done.some(Boolean)) w.text('Nothing to show yet. Check your topic first, then download this again.')
  if (done[0]) topicStep(w, state)
  if (done[1] && state.chapterStructure) chapterStep(w, state)
  if (state.literatureMap) literature(w, state)
  if (state.stepsCompleted?.[2] && (state.methodology || state.chosenMethodology)) methodStep(w, state)
  if (review || (done[3] && state.uploadedProject?.fileName)) reviewStep(w, review, state.uploadedProject?.fileName)
  if (state.defenseSummary || flags.length) defenceStep(w, state.defenseSummary, flags)
  footers(doc, font)
  return doc
}

async function loadFont(name) {
  const res = await fetch(`/fonts/${name}`)
  if (!res.ok) throw new Error(`Font ${name}: ${res.status}`)
  const bytes = new Uint8Array(await res.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(binary)
}

export async function downloadProgressReport(state) {
  const [regular, bold] = await Promise.all([loadFont('Onest-Regular.ttf'), loadFont('Onest-Bold.ttf')]).catch(() => [])
  const slug = cleanText(state.validatedTopic || state.roughTopic || '', 'helvetica').replace(/[^a-zA-Z0-9]+/g, '-').slice(0, 40).replace(/^-|-$/g, '') || 'project'
  buildReport(state, { regular, bold }).save(`FYPro-Progress-Report-${slug}.pdf`)
}
