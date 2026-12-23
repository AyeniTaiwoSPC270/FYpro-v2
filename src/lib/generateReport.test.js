import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { jsPDF } from 'jspdf'
import { buildReport } from './generateReport'

const font = name => readFileSync(`public/fonts/${name}`).toString('base64')
const fonts = { regular: font('Onest-Regular.ttf'), bold: font('Onest-Bold.ttf') }

const state = {
  name: 'Temi Bello', department: 'Computer Science', level: '400L', university: 'UNILAG',
  roughTopic: 'Banking apps', validatedTopic: 'Banking app use in Mushin Market', stepsCompleted: [true, true, true, true, true],
  topicValidation: { verdict: 'Researchable', verdict_reason: 'You can collect this in two weeks.' },
  chapterStructure: { total_chapters: 5, total_word_count: 12500, structure_note: 'Five chapters.', chapters: [{ number: 1, title: 'Introduction', word_count_target: 1500 }] },
  literatureMap: { thematic_areas: [{ theme: 'Trust', search_terms: ['bank trust'] }], synthesis_guide: 'Start with trust.', papers: [{ title: 'Mobile payments', authors: ['A', 'B', 'C', 'D'], year: 2023, doi: 'https://doi.org/10.1/x' }] },
  chosenMethodology: 'Quantitative',
  methodology: { recommended_reason: 'You need numbers.', watch_out: 'They will ask about 150.', options: [{ methodology: 'Quantitative', data_collection: ['Questionnaire'] }, { methodology: 'Qualitative', data_collection: ['Interviews'] }] },
  uploadedProject: { fileName: 'draft.pdf', reviewData: { grade: 'Merit', grade_justification: 'Clear problem.', strengths: [{ title: 'Local problem', detail: 'It matters.' }], weaknesses: [{ title: 'Sample size', detail: 'Not explained.', fix: 'Show the formula.' }], examiner_questions: [{ question: 'Why 150?', target: 'Section 3.4' }] } },
  redFlags: [{ title: 'Thin sampling', description: 'No working shown.', advice: 'Learn the formula.' }],
  defenseSummary: { panel_score: 8, panel_verdict: 'Good grip.', strengths: ['Knew the theory'], gaps: ['Sampling'], final_advice: 'Practise out loud.' },
}

// Builds the report and returns every piece of text put on the page.
function build(changes = {}, withFonts = fonts) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const seen = []
  const write = doc.text.bind(doc)
  doc.text = (value, x, y, options) => {
    seen.push({ value: String(value), y, page: doc.getCurrentPageInfo().pageNumber })
    return write(value, x, y, options)
  }
  buildReport({ ...state, ...changes }, withFonts, doc)
  return { doc, seen, text: seen.map(s => s.value).join(' ') }
}

describe('buildReport', () => {
  it('has something from every step', () => {
    const { text } = build()
    for (const part of [
      'Banking app use in Mushin Market', 'Temi Bello, Computer Science, 400 level, UNILAG', '5 of 5 steps done',
      'Researchable', 'You can collect this in two weeks.', '5 chapters, 12,500 words', 'Introduction', '1,500 words',
      'Trust', 'Start with trust.', 'Mobile payments', 'A, B, C et al., 2023, doi.org/10.1/x',
      'Quantitative', 'Questionnaire', 'They will ask about 150.', 'Likely grade: Merit', 'draft.pdf', 'What to do: Show the formula.', 'Why 150?',
      '8/10, Merit', 'Good grip.', 'Practise out loud.',
    ]) expect(text).toContain(part)
    expect(text).not.toContain('Interviews')
  })

  it('stays far below a size that is hard to send', () => {
    expect(build().doc.output('arraybuffer').byteLength).toBeLessThan(150_000)
  })

  it('shows weak spots saved as a list, and the older kind saved in an object', () => {
    expect(build().text).toContain('Thin sampling')
    expect(build({ redFlags: { flags: state.redFlags } }).text).toContain('Thin sampling')
  })

  it('leaves out steps that are not done', () => {
    const { text } = build({ stepsCompleted: [true], chapterStructure: null, literatureMap: null, uploadedProject: null, redFlags: null, defenseSummary: null })
    expect(text).toContain('1 of 5 steps done')
    expect(text).not.toContain('Likely grade')
    expect(text).not.toContain('You need numbers.')
  })

  it('says so when there is nothing yet', () => {
    expect(build({ stepsCompleted: [], chapterStructure: null, literatureMap: null, uploadedProject: null, redFlags: null, defenseSummary: null }).text).toContain('Nothing to show yet')
  })

  it('does not call the final topic weak when the student took our suggestion', () => {
    const { text } = build({ topicValidation: { verdict: 'Needs Refinement', verdict_reason: 'Too wide.', refined_topic: state.validatedTopic } })
    expect(text).toContain('Topic improved')
    expect(text).not.toContain('Needs Refinement')
  })

  it('keeps long reports inside the page', () => {
    const papers = Array.from({ length: 60 }, (_, i) => ({ title: `Paper ${i} ${'on banking habits '.repeat(12)}`, authors: ['A'], year: 2020 }))
    const { doc, seen } = build({ literatureMap: { ...state.literatureMap, papers }, methodology: { ...state.methodology, watch_out: 'Sampling. '.repeat(900) } })
    expect(doc.getNumberOfPages()).toBeGreaterThan(5)
    expect(Math.max(...seen.map(s => s.y))).toBeLessThan(290)
    expect(seen.filter(s => s.y > 275).every(s => s.value.startsWith('Made with FYPro') || s.value.startsWith('Page '))).toBe(true)
  })

  it('still works when the font does not load', () => {
    expect(build({ name: 'Ọláyẹmí “Yemi” Ṣọlá' }, {}).text).toContain('Olayemi "Yemi" Sola')
  })

  it('copes with missing pieces in saved results', () => {
    expect(() => build({ topicValidation: null, chapterStructure: {}, literatureMap: {}, methodology: null, uploadedProject: { fileName: 'x.pdf' }, defenseSummary: {}, redFlags: 'none' })).not.toThrow()
  })
})
