import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { guideFor, guidePart } from './guideFor.js'
import { FACULTY_GUIDES, GUIDES } from './guides.js'
import { yamane } from './questions.js'

describe('guideFor', () => {
  it.each([
    ['Faculty of Science', 'Computer Science', 'computing'],
    ['Faculty of Engineering', 'Metallurgical & Materials Engineering', 'science-and-engineering'],
    ['Faculty of Science', 'Microbiology', 'science-and-engineering'],
    ['Faculty of Social Sciences', 'Economics', 'social-and-management-sciences'],
    ['Faculty of Management Sciences', 'Accounting', 'social-and-management-sciences'],
    ['Faculty of Agriculture', 'Agricultural Economics & Extension', 'social-and-management-sciences'],
    ['Faculty of Education', 'Science Education', 'social-and-management-sciences'],
    ['Faculty of Science', 'Marine Sciences', 'science-and-engineering'],
    ['Faculty of Law', 'Law', null],
    ['Faculty of Arts', 'Philosophy', null],
    ['Faculty of Environmental Sciences', 'Architecture', null],
  ])('%s, %s', (faculty, department, slug) => expect(guideFor({ faculty, department })).toBe(slug))

  it('copes with nothing filled in', () => expect(guideFor({ faculty: null, department: undefined })).toBeNull())
  it('only points at guides and parts that exist', () => {
    const slugs = GUIDES.map(g => g.slug)
    expect(slugs).toEqual(expect.arrayContaining(['computing', 'social-and-management-sciences', 'science-and-engineering']))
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
})
