import { describe, it, expect } from 'vitest'
import { citeFounders, clearFounders } from './founders.js'

const p = text => ({ type: 'paragraph', text })

describe('where a theory comes from', () => {
  it('cites the original after the name, the first time only', () => {
    const { blocks, sources, names } = citeFounders([
      { type: 'heading', text: 'Technology Acceptance Model' },
      p('This study uses the Technology Acceptance Model (TAM). It was tested in Nigeria [P1].'),
      p('The Technology Acceptance Model has two beliefs.'),
    ], [{ title: 'A study' }])
    expect(blocks[1].text).toBe('This study uses the Technology Acceptance Model (TAM) [P2]. It was tested in Nigeria [P1].')
    expect(blocks[2].text).toBe('The Technology Acceptance Model has two beliefs.')
    expect(sources[1]).toMatchObject({ authors: ['Fred D. Davis'], year: 1989, doi: '10.2307/249008' })
    expect(names).toEqual(['Technology Acceptance Model'])
  })
  it('does not cite it again when the chapter or the draft already has it', () => {
    expect(citeFounders([p('Cronbach’s alpha was 0.81.')], [], 'Reliability used Cronbach’s alpha.').sources).toEqual([])
    const davis = citeFounders([p('The Technology Acceptance Model.')], []).sources[0]
    expect(citeFounders([p('The Technology Acceptance Model.')], [davis]).sources).toHaveLength(1)
    expect(citeFounders([p('Nothing here.')], []).names).toEqual([])
  })
  it('puts it after a formula or scale by name', () => {
    expect(citeFounders([p("The sample came from the Taro Yamane formula."), p("Cronbach's alpha was 0.8.")], []).blocks.map(b => b.text))
      .toEqual(['The sample came from the Taro Yamane formula [P1].', "Cronbach's alpha [P2] was 0.8."])
  })
  it('takes out what the model remembered about them, and nothing else', () => {
    expect(clearFounders('The Technology Acceptance Model (Davis, 1989) has two beliefs.')).toBe('The Technology Acceptance Model has two beliefs.')
    expect(clearFounders('Yamane (1967) gives the sample.')).toBe('Yamane gives the sample.')
    expect(clearFounders('The Health Belief Model [add a source: Rosenstock health belief] is used.')).toBe('The Health Belief Model is used.')
    expect(clearFounders('The Health Belief Model is used in clinics [add a source: net use Lagos].')).toContain('[add a source: net use Lagos]')
    expect(clearFounders('Bello (2019) found this.')).toBe('Bello (2019) found this.')
  })
})
