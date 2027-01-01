import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { guideFor, guidePart } from './guideFor.js'
import { FACULTY_GUIDES, GUIDES } from './guides.js'
import { AGREES, chiSquare, CROSSED, meanScore, SAVES, total } from './chapterGuides.js'
import { yamane } from './questions.js'

describe('guideFor', () => {
  it.each([
    ['Faculty of Science', 'Computer Science', 'computing'],
    ['Faculty of Engineering', 'Metallurgical & Materials Engineering', 'science-and-engineering'],
    ['Faculty of Science', 'Microbiology', 'science-and-engineering'],
    ['Faculty of Social Sciences', 'Economics', 'social-and-management-sciences'],
    ['Faculty of Management Sciences', 'Accounting', 'social-and-management-sciences'],
    ['Faculty of Agriculture', 'Agricultural Economics & Extension', 'social-and-management-sciences'],
    ['Faculty of Education', 'Science Education', 'education'],
    ['Faculty of Education', 'Guidance and Counselling', 'education'],
    ['Faculty of Clinical Sciences', 'Nursing Science', 'health-sciences'],
    ['Faculty of Basic Medical Sciences', 'Physiology', 'health-sciences'],
    ['Faculty of Pharmacy', 'Pharmacy', 'health-sciences'],
    ['College of Medicine', 'Public Health', 'health-sciences'],
    ['Faculty of Science', 'Biochemistry', 'science-and-engineering'],
    ['Faculty of Science', 'Animal and Environmental Biology', 'science-and-engineering'],
    ['Faculty of Agriculture', 'Crop Science', 'agriculture'],
    ['Faculty of Agriculture', 'Soil Science & Land Management', 'agriculture'],
    ['Faculty of Agriculture', 'Agricultural Economics & Farm Management', 'social-and-management-sciences'],
    ['Faculty of Agriculture', 'Animal Science', 'agriculture'],
    ['Faculty of Engineering', 'Agricultural Engineering', 'science-and-engineering'],
    ['Faculty of Arts', 'English', 'arts-and-humanities'],
    ['Faculty of Arts', 'History and Strategic Studies', 'arts-and-humanities'],
    ['Faculty of Arts', 'Communication and Language Arts', 'social-and-management-sciences'],
    ['Faculty of Science', 'Marine Sciences', 'science-and-engineering'],
    ['Faculty of Law', 'Law', null],
    ['Faculty of Arts', 'Philosophy', 'arts-and-humanities'],
    ['Faculty of Environmental Sciences', 'Architecture', null],
  ])('%s, %s', (faculty, department, slug) => expect(guideFor({ faculty, department })).toBe(slug))

  it('copes with nothing filled in', () => expect(guideFor({ faculty: null, department: undefined })).toBeNull())
  it('only points at guides and parts that exist', () => {
    const slugs = GUIDES.map(g => g.slug)
    expect(slugs).toEqual(expect.arrayContaining(['computing', 'social-and-management-sciences', 'science-and-engineering', 'education', 'health-sciences', 'agriculture', 'arts-and-humanities']))
    for (const g of GUIDES) {
      const ids = g.parts.map(p => p.id)
      expect(new Set(ids).size).toBe(ids.length)
      expect(g.related.filter(slug => !slugs.includes(slug) || slug === g.slug)).toEqual([])
    }
    for (const g of FACULTY_GUIDES) {
      const ids = g.parts.map(p => p.id)
      for (const title of ['Introduction', 'Literature Review', 'Research Methodology', 'Results and Discussion', 'Summary and Conclusion']) expect(ids).toContain(guidePart(title))
    }
  })
  it('works out sample sizes as the guide says', () => {
    expect([yamane(240, 0.05), yamane(800, 0.05), yamane(100, 0.1)]).toEqual([150, 267, 50])
  })
  it('lists every guide in the sitemap and the file for AI assistants', () => {
    for (const file of ['sitemap.xml', 'llms.txt']) {
      const text = readFileSync(`public/${file}`, 'utf8')
      for (const g of GUIDES) expect(text).toContain(`https://www.fypro.com.ng/guides/${g.slug}`)
    }
  })
  it('keeps the made-up Chapter Four numbers in step with each other', () => {
    expect([total(SAVES), total(AGREES), CROSSED.flat().reduce((a, b) => a + b)]).toEqual([267, 267, 267])
    expect(CROSSED[0][0] + CROSSED[1][0]).toBe(SAVES[0][1] + SAVES[1][1])
    expect(meanScore(AGREES)).toBeCloseTo(3.80, 2)
    expect(chiSquare(CROSSED)).toBeCloseTo(9.40, 2)
  })
  it('gives every guide a short answer, dates and a title that fits in search results', () => {
    const sitemap = readFileSync('public/sitemap.xml', 'utf8')
    const forAssistants = readFileSync('public/llms.txt', 'utf8')
    for (const g of GUIDES) {
      const words = g.answer.split(/\s+/).length
      expect(words, g.slug).toBeGreaterThanOrEqual(38)
      expect(words, g.slug).toBeLessThanOrEqual(66)
      expect(`${g.title ?? g.name} | FYPro`.length, g.slug).toBeLessThanOrEqual(62)
      expect(g.updated >= g.published, g.slug).toBe(true)
      expect(sitemap).toContain(`/guides/${g.slug}</loc>\n    <lastmod>${g.updated}<`)
      expect(forAssistants).toContain(g.answer)
    }
  })
  it('keeps to the house style', () => {
    expect(JSON.stringify(GUIDES)).not.toMatch(/[—!]/)
  })
  it('links to real guides from the home page', () => {
    const links = [...readFileSync('src/pages/LandingPage.jsx', 'utf8').matchAll(/^ {2}\['([a-z-]+)', '/gm)].map(m => m[1])
    expect(links.length).toBeGreaterThan(3)
    for (const slug of links) expect(GUIDES.map(g => g.slug)).toContain(slug)
  })
})
