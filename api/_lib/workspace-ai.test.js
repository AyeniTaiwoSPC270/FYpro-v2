import { describe, it, expect, beforeEach, vi } from 'vitest'

const h = vi.hoisted(() => ({ claims: [], inside: {}, ent: null, claude: null, papers: [], run: null, synced: null }))
vi.mock('./supabase-admin.js', () => ({ supabaseAdmin: {
  auth: { getUser: async t => t === 'good' ? { data: { user: { id: 'user-1' } }, error: null } : { data: {}, error: { message: 'bad' } } },
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: h.ent, error: null }) }) }) }),
} }))
vi.mock('./rate-limit.js', () => ({ rateLimitCheck: async () => ({ allowed: true }) }))
vi.mock('./usage-tracker.js', () => ({ checkDailyCap: async () => ({ allowed: true, spent: 0, cap: 10 }), checkUserCap: async () => ({ allowed: true }) }))
vi.mock('./run-reservation.js', () => ({ reserveRun: (...a) => h.run(...a), syncRunCount: async a => { h.synced = a } }))
vi.mock('./telegram.js', () => ({ sendTelegramAlert: async () => {}, sendTelegramAlertOnce: async () => {} }))
vi.mock('./anthropic-proxy.js', () => ({ callAnthropic: (...a) => h.claude(...a) }))
vi.mock('./generation-failure.js', () => ({ logServerGenerationFailure: async () => {} }))
vi.mock('./papers.js', () => ({ topicParts: () => [], completeReference: async p => p, fetchPapersForClaim: async () => h.claims, fetchPapersForValidation: async () => ({ papers: [] }), fetchPapersForLitMap: async () => ({ papers: h.papers }) }))
vi.mock('./paper-text.js', () => ({ readPapers: async papers => papers.map(p => ({ ...p, passages: h.inside[p.title] ?? [] })) }))

const { handleWorkspace, dropNotStudied, dropSpill, cleanReview, cleanNumbers, ADD_FIGURE, cleanCitations, cleanDraft, cleanSlides, citablePapers, otherChapters, workspaceLimit, ADD_SOURCE } = await import('./workspace-ai.js')
const { chapterKind, getWorkspaceSystemPrompt } = await import('./ai-prompts.js')

const words = n => Array.from({ length: n }, (_, i) => `word${i}`).join(' ')
const paper = (n, extra) => ({ title: `Paper ${n}`, authors: ['Ada Obi'], year: 2020 + n, abstract: 'Savings rose.', doi: `10.1/${n}`, url: null, citationCount: 5, ...extra })
const reply = json => ({ response: { ok: true, status: 200 }, data: { content: [{ type: 'text', text: JSON.stringify(json) }] } })

function call(body, token = 'good') {
  const res = { code: 0, out: null, setHeader() {}, status(c) { this.code = c; return this }, json(o) { this.out = o; return this } }
  return handleWorkspace({ headers: { authorization: `Bearer ${token}` }, body }, res).then(() => res)
}
const review = { mode: 'review', section: 'chapter-1', title: 'Introduction', text: `Many traders do not save. ${words(60)}` }
const draft  = { mode: 'draft', section: 'chapter-2', title: 'Literature Review', text: '', heading: 'Trust', length: 500, student: { topic: 'Mobile money and savings' } }

beforeEach(() => {
  h.ent = { paid_features: [], run_counts: {} }
  h.papers = []
  h.inside = {}
  h.claims = []
  h.synced = null
  h.refund = vi.fn(async () => {})
  h.run = vi.fn(async () => ({ allowed: true, reservedCount: 1, refund: h.refund }))
})

describe('AI Supervisor', () => {
  it('returns comments whose quotes are in the chapter and drops the rest', async () => {
    h.claude = vi.fn(async () => reply({ summary: 'Good start.', comments: [
      { quote: 'Many traders do not save', kind: 'source', title: 'Needs a source', body: 'How many?', fix: 'Find a figure.' },
      { quote: 'Nobody in Lagos saves money', kind: 'problem', title: 'Made up', body: 'x', fix: 'y' },
    ] }))
    const res = await call(review)
    expect(res.code).toBe(200)
    expect(res.out.comments.map(c => c.title)).toEqual(['Needs a source'])
    expect(h.synced).toMatchObject({ dbKey: 'chapter_check', newCount: 1 })
  })

  it('gives the run back when the answer is unusable or the call fails', async () => {
    h.claude = vi.fn(async () => ({ response: { ok: true }, data: { content: [{ text: 'sorry' }] } }))
    expect((await call(review)).code).toBe(422)
    h.claude = vi.fn(async () => { throw Object.assign(new Error('slow'), { name: 'TimeoutError' }) })
    expect((await call(review)).code).toBe(504)
    h.claude = vi.fn(async () => ({ response: { ok: false, status: 529 }, data: { error: { message: 'org_123 overloaded' } } }))
    const res = await call(review)
    expect(res.code).toBe(503)
    expect(JSON.stringify(res.out)).not.toContain('org_123')
    expect(h.refund).toHaveBeenCalledTimes(3)
    expect(h.synced).toBeNull()
  })

  it('refuses short text, unknown sections and bad logins before spending anything', async () => {
    h.claude = vi.fn()
    expect((await call({ ...review, text: 'Too short.' })).code).toBe(400)
    expect((await call({ ...review, section: '../etc' })).code).toBe(400)
    expect((await call(review, 'bad')).code).toBe(401)
    expect(h.claude).not.toHaveBeenCalled()
  })

  it('stops at the plan limit, and has none on the Defence Plan', async () => {
    h.claude = vi.fn(async () => reply({ summary: 'ok', comments: [] }))
    h.run = vi.fn(async () => ({ allowed: false, reservedCount: 3, refund: h.refund }))
    const res = await call(review)
    expect(res.code).toBe(429)
    expect(res.out.code).toBe('LIMIT')
    h.ent = { paid_features: ['defense_pack'], run_counts: { chapter_check: 90 } }
    const paid = await call(review)
    expect(paid.code).toBe(200)
    expect(paid.out.runsUsed).toBe(91)
  })
})

describe('section drafts', () => {
  it('returns only the papers it cited, renumbered, and passes them with their abstracts', async () => {
    h.papers = [paper(1), paper(2), paper(3)]
    h.claude = vi.fn(async () => reply({ blocks: [{ type: 'paragraph', text: 'Trust matters [P3]. It grows [P1, P3, P9].' }], check: ['Read them'] }))
    const res = await call(draft)
    expect(res.out.blocks[0].text).toBe('Trust matters [P1]. It grows [P2][P1].')
    expect(res.out.sources.map(s => s.title)).toEqual(['Paper 3', 'Paper 1'])
    expect(h.claude.mock.calls[0][0].messages[0].content).toContain('[P3] Paper 3 (2023)')
  })

  it('gives the AI passages from inside a paper, and says which papers it read', async () => {
    h.papers = [paper(1, { fullText: ['https://a.example/1.pdf'] }), paper(2)]
    h.inside = { 'Paper 1': ['We surveyed 300 traders in Kano.'] }
    h.claude = vi.fn(async () => reply({ blocks: [{ type: 'paragraph', text: 'One [P2]. Two [P1].' }], check: [] }))
    const res = await call(draft)
    expect(h.claude.mock.calls[0][0].messages[0].content).toContain('"We surveyed 300 traders in Kano."')
    expect(res.out.readInside).toEqual([false, true])
    expect(JSON.stringify(res.out.sources)).not.toMatch(/passages|fullText|surveyed/)
  })

  it('keeps the results the student gave and takes out any others', async () => {
    h.papers = [paper(1, { abstract: 'In Kano, 71% saved.' })]
    h.claude = vi.fn(async () => reply({ blocks: [
      { type: 'paragraph', text: 'Of the 1,200 respondents, 65% used mobile money, as Table 4.1 shows. The mean was 3.72 and 48% saved.' },
      { type: 'paragraph', text: 'This is close to the 71% found in Kano [P1].' },
      { type: 'paragraph', text: 'Overall 71% agreed.' },
    ], check: [] }))
    const results = { ...draft, section: 'chapter-4', title: 'Results and Discussion', heading: 'Use of mobile money', notes: '1200 people answered. 65% use it. Mean 3.72' }
    const { out } = await call(results)
    expect(h.claude.mock.calls[0][0].system).toContain('Use every figure they gave')
    expect(out.blocks.map(b => b.text)).toEqual([
      `Of the 1,200 respondents, 65% used mobile money, as Table 4.1 shows. The mean was 3.72 and ${ADD_FIGURE} saved.`,
      'This is close to the 71% found in Kano [P1].',
      `Overall ${ADD_FIGURE} agreed.`,
    ])
  })

  it('keeps to its own section', async () => {
    h.claude = vi.fn(async () => reply({ blocks: [
      { type: 'paragraph', text: 'Ash builds up.' },
      { type: 'heading', text: 'Scope of the Problem' }, { type: 'paragraph', text: 'Only the wall.' },
      { type: 'heading', text: 'Why it matters' }, { type: 'paragraph', text: 'Walls crack.' },
      { type: 'heading', text: 'Research Objectives' }, { type: 'list', items: ['Model it'] },
    ], check: [] }))
    const res = await call({ ...draft, section: 'chapter-1', title: 'Introduction', heading: 'Statement of the Problem', sections: ['Aim and Objectives', 'Scope and Limitations'] })
    expect(res.out.blocks.map(b => b.text)).toEqual(['Ash builds up.', 'Why it matters', 'Walls crack.'])
    expect(h.claude.mock.calls[0][0].messages[0].content).toContain('- Scope and Limitations')
  })

  it('never drops a whole draft, or a part no other section covers', () => {
    const scope = [{ type: 'heading', text: 'Scope' }, { type: 'paragraph', text: 'x' }]
    expect(dropSpill(scope, 'Problem', ['Scope of the Study'])).toEqual(scope)
    expect(dropSpill([{ type: 'paragraph', text: 'a' }, ...scope], 'Problem', [])).toHaveLength(3)
    expect(dropSpill([{ type: 'paragraph', text: 'a' }, ...scope], 'Scope and Limitations', ['Scope'])).toHaveLength(3)
  })

  it('needs a section name', async () => {
    h.claude = vi.fn()
    expect((await call({ ...draft, heading: ' ' })).code).toBe(400)
  })
})

describe('claims without a source', () => {
  const text = 'Hardness rises with ageing [P1]. Scrap costs less than new metal [add a source: cost of aluminium scrap]. Cast engines crack early [add a source]. Fuel use falls when cars are lighter [P1]. The alloy is cast in sand.'
  const writer = claims => vi.fn(async a => reply(a.feature === 'claim-check' ? { claims } : { blocks: [{ type: 'paragraph', text }], check: [] }))
  beforeEach(() => {
    h.papers = [paper(1)]
    h.claims = [paper(2, { title: 'Scrap prices', abstract: 'We find that scrap aluminium costs 40% less than primary metal in Lagos.' })]
  })

  it('cites a paper that says it, and cuts a claim that none does', async () => {
    h.claude = writer([
      { n: 1, paper: 2, quote: 'scrap aluminium costs 40% less than primary metal', text: 'Scrap costs 40% less than new metal [P2].' },
      { n: 2, paper: null },
    ])
    const { out } = await call(draft)
    expect(out.blocks[0].text).toBe('Hardness rises with ageing [P1]. Scrap costs 40% less than new metal [P2]. Fuel use falls when cars are lighter [P1]. The alloy is cast in sand.')
    expect(out.sources.map(s => s.title)).toEqual(['Paper 1', 'Scrap prices'])
    expect(out.leftOut).toEqual(['Cast engines crack early.'])
    expect(h.claude).toHaveBeenCalledTimes(2)
  })

  it('does not trust a quote that is not in the paper, or a paper from another claim', async () => {
    h.claude = writer([{ n: 1, paper: 2, quote: 'scrap is cheap everywhere now', text: 'Scrap is cheap [P2].' }, { n: 2, paper: 1, quote: 'Savings rose.', text: 'Engines crack [P1].' }])
    const { out } = await call(draft)
    expect(out.blocks[0].text).not.toMatch(/crap|crack/)
    expect(out.leftOut).toHaveLength(2)
  })

  it('leaves the gaps when the search is down or the check fails', async () => {
    h.claude = writer([])
    h.claims = null
    expect((await call(draft)).out.blocks[0].text.match(/\[add a source\]/g)).toHaveLength(2)
    h.claims = [paper(2)]
    h.claude = vi.fn(async a => a.feature === 'claim-check' ? Promise.reject(new Error('slow')) : reply({ blocks: [{ type: 'paragraph', text }], check: [] }))
    const { out } = await call(draft)
    expect(out.blocks[0].text.match(/\[add a source\]/g)).toHaveLength(2)
    expect(out.leftOut).toEqual([])
  })

  it('does not cut a draft down to nothing', async () => {
    h.claude = vi.fn(async a => reply(a.feature === 'claim-check' ? { claims: [] } : { blocks: [{ type: 'paragraph', text: 'All engines crack [add a source: engine cracks].' }], check: [] }))
    expect((await call(draft)).out.blocks[0].text).toBe('All engines crack [add a source].')
  })

  it('takes out claims that nobody has studied it, unless the section is about the gap', () => {
    const blocks = [{ type: 'paragraph', text: 'Ageing hardens it [P1]. The effect on corrosion has not been documented in the literature reviewed. It is cast.' }]
    expect(dropNotStudied(blocks, 'Background to the Study')).toEqual({ blocks: [{ type: 'paragraph', text: 'Ageing hardens it [P1]. It is cast.' }], check: false })
    expect(dropNotStudied(blocks, 'Statement of the Problem')).toEqual({ blocks, check: true })
    const fine = [{ type: 'paragraph', text: 'Few studies have been reported on it [P2]. Traders under 18 were not studied.' }]
    expect(dropNotStudied(fine, 'Background')).toEqual({ blocks: fine, check: false })
  })

  it('tells the AI what the draft replaces, without its old paper numbers', async () => {
    h.claude = writer([])
    await call({ ...draft, text: 'It softened (P13).', replacing: 'Old text with 14 samples.' })
    expect(h.claude.mock.calls[0][0].messages[0].content).not.toContain('P13')
    expect(h.claude.mock.calls[0][0].messages[0].content).toContain('Old text with 14 samples.')
  })
})

describe('fixes for comments', () => {
  const fix = { ...review, mode: 'fix', text: 'Most traders save (Bello, 2018). They use 3 banks.', passage: 'Most traders save [S1].', cited: ['(Obi, 2021)'], student: { topic: 'Savings' }, comment: { kind: 'problem', title: 'Vague', body: 'How many is most?' } }

  it('returns new wording that keeps their sources and adds real ones', async () => {
    h.papers = [paper(1, { abstract: 'In Kano 71% saved.' })]
    h.claude = vi.fn(async () => reply({ text: 'In Kano, 71% of traders save [P1][S1] [S9], as others say (Bello, 2018).', note: 'Gave the figure.' }))
    const { out } = await call(fix)
    expect(out).toMatchObject({ text: 'In Kano, 71% of traders save [P1][S1], as others say (Bello, 2018).', note: 'Gave the figure.', runsUsed: 1 })
    expect(out.sources.map(s => s.title)).toEqual(['Paper 1'])
    expect(h.synced.dbKey).toBe('comment_fix')
  })

  it('leaves a gap for a number nobody gave', async () => {
    h.claude = vi.fn(async () => reply({ text: 'Of 480 traders, most save [S1].', note: '' }))
    expect((await call(fix)).out.text).toBe(`Of ${ADD_FIGURE} traders, most save [S1].`)
  })

  it('does not count when there is nothing to use', async () => {
    for (const answer of [{ text: '', note: 'Write the section first.' }, { text: fix.passage, note: '' }, { text: 'All traders save [add a source: traders].', note: '' }]) {
      h.claude = vi.fn(async a => reply(a.feature === 'claim-check' ? { claims: [] } : answer))
      const { code, out } = await call(fix)
      expect([code, out.text, out.runsUsed]).toEqual([200, '', 0])
      expect(out.note).toBeTruthy()
    }
    expect(h.refund).toHaveBeenCalledTimes(3)
    expect(h.synced).toBeNull()
  })

  it('needs a passage and a comment', async () => {
    h.claude = vi.fn()
    expect((await call({ ...fix, passage: ' ' })).code).toBe(400)
    expect((await call({ ...fix, comment: undefined })).code).toBe(400)
  })
})

describe('defence slides', () => {
  const slides = { mode: 'slides', section: 'slides', title: 'Defence slides', text: '', minutes: 10, others: [{ title: 'Chapter One', text: words(250) }], figures: ['Table: Age'], student: { topic: 'Savings' }, plan: { method: 'Survey' } }
  const made = n => ({ slides: Array.from({ length: n }, (_, i) => ({ title: `Slide ${i}`, points: ['One'], notes: 'Say it.', figure: i ? null : 1 })) })

  it('sends the chapters and charts, and counts one run', async () => {
    h.claude = vi.fn(async () => reply(made(4)))
    const res = await call(slides)
    expect(res.code).toBe(200)
    expect(res.out.slides).toHaveLength(4)
    expect(res.out.slides[0].figure).toBe(0)
    expect(h.synced).toMatchObject({ dbKey: 'project_slides' })
    const sent = h.claude.mock.calls[0][0]
    expect(sent.system).toContain('slides')
    expect(sent.messages[0].content).toContain('word249')
    expect(sent.messages[0].content).toContain('[1] Table: Age')
  })

  it('needs some writing and a length, and gives the run back for a useless answer', async () => {
    h.claude = vi.fn(async () => reply(made(1)))
    expect((await call({ ...slides, others: [{ title: 'One', text: 'Too short.' }] })).code).toBe(400)
    expect((await call({ ...slides, minutes: undefined })).code).toBe(400)
    expect(h.claude).not.toHaveBeenCalled()
    expect((await call(slides)).code).toBe(422)
    expect(h.refund).toHaveBeenCalledTimes(1)
  })
})

describe('cleanCitations', () => {
  const clean = t => cleanCitations(t, 2).text
  it('removes citations written from memory', () => {
    expect(clean('Savings fell (Adeyemi & Musa, 2019).')).toBe(`Savings fell ${ADD_SOURCE}.`)
    expect(clean('Savings fell (World Bank, 2020; Bello, 2018).')).toBe(`Savings fell ${ADD_SOURCE}.`)
    expect(clean('Bello et al. (2018) found this.')).toBe(`One study ${ADD_SOURCE} found this.`)
    expect(clean('According to Davis (1989), trust matters.')).toBe(`According to one study ${ADD_SOURCE}, trust matters.`)
  })
  it('replaces paper numbers that do not exist', () => {
    expect(clean('Trust matters [P7].')).toBe(`Trust matters ${ADD_SOURCE}.`)
  })
  it('reads paper numbers in round brackets too', () => {
    expect(clean('It softened (P2). It rose (P1, P2), then fell (see P1 and P2).')).toBe('It softened [P2]. It rose [P1][P2], then fell [P1][P2].')
    expect(clean('It softened (P13).')).toBe(`It softened ${ADD_SOURCE}.`)
    expect(cleanCitations('It softened (P2).', 2, 'It softened (P2).').text).toBe('It softened (P2).')
  })
  it('leaves dates, laws and gaps alone', () => {
    for (const t of ['Data was collected (January to April 2025).', 'The Pension Reform Act (2004) applies.', '[your figure: number of traders] traders (N = 150).']) expect(clean(t)).toBe(t)
  })
})

describe('cleanNumbers', () => {
  it('leaves labels, years, names, small counts and gaps alone', () => {
    const text = 'Tables 4.1 and 4.2 answer objective 2 and H1. In 2024, three of 5 groups named COVID-19 [your figure: 12 of 30].'
    expect(cleanNumbers(text, '')).toBe(text)
  })
  it('takes out amounts, percentages and decimals nobody gave', () => {
    expect(cleanNumbers('₦5,000 or N7,500 for 5% (r = 0.62) of 18-25', '18 to 25, N7500')).toBe(`${ADD_FIGURE} or N7,500 for ${ADD_FIGURE} (r = ${ADD_FIGURE}) of 18-25`)
    expect(cleanNumbers('45.0% of 120.', '45% of 120')).toBe('45.0% of 120.')
  })
})

describe('helpers', () => {
  it('cleanReview caps, de-duplicates and repairs kinds', () => {
    const text = words(80)
    const comments = Array.from({ length: 12 }, (_, i) => ({ quote: `word${i} word${i + 1}`, kind: 'odd', title: 'T', body: 'B' }))
    const out = cleanReview({ comments: [comments[0], ...comments] }, text)
    expect(out.comments).toHaveLength(8)
    expect(out.comments[0].kind).toBe('problem')
  })
  it('cleanDraft survives junk', () => {
    expect(cleanDraft({ blocks: [null, { type: 'list' }, { type: 'heading', text: '2.1 Trust' }] }, []).blocks).toEqual([{ type: 'heading', text: 'Trust' }])
    expect(cleanDraft(null, []).blocks).toEqual([])
  })
  it('puts theses after papers', () => {
    expect(citablePapers([paper(1, { type: 'thesis' }), paper(2)]).map(p => p.title)).toEqual(['Paper 2', 'Paper 1'])
  })
  it('citablePapers needs an abstract, an author and a year', () => {
    expect(citablePapers([paper(1), paper(1), paper(2, { abstract: null }), paper(3, { authors: [] }), paper(4, { year: null })])).toHaveLength(1)
  })
  it('otherChapters shares the space out', () => {
    const out = otherChapters([{ title: 'One', text: 'a'.repeat(500) }, { title: 'Two', text: 'b'.repeat(500) }], 200)
    expect(out).toContain(`\n${'a'.repeat(100)}\n`)
    expect(out).toContain(`\n${'b'.repeat(100)}\n`)
    expect(otherChapters([])).toBe('None written yet.')
  })
  it('past Express Defence buyers are not limited', () => {
    expect(workspaceLimit('chapter_check', ['express_defense'])).toBeNull()
    expect(workspaceLimit('chapter_check', ['student_pack'])).toBe(40)
    expect(workspaceLimit('chapter_draft', [])).toBe(3)
  })
  it('knows which chapter it is reading', () => {
    const kinds = ['Introduction', 'Literature Review', 'Research Methodology', 'Results and Discussion', 'Summary, Conclusion and Recommendations'].map((t, i) => chapterKind(`chapter-${i + 1}`, t))
    expect(kinds).toEqual(['introduction', 'literature', 'method', 'results', 'conclusion'])
    expect(chapterKind('chapter-3', 'System Design')).toBe('method')
    expect(chapterKind('abstract', 'Abstract')).toBe('abstract')
    expect(new Set(kinds.map(k => getWorkspaceSystemPrompt('review', k))).size).toBe(5)
  })
})

describe('cleanSlides', () => {
  const slide = extra => ({ title: 'Problem', points: ['- One', 'Two [3]'], notes: 'Say it.', figure: null, ...extra });
  it('tidies points, keeps each chart once and drops empty slides', () => {
    const { slides } = cleanSlides({ slides: [slide(), slide({ points: [], figure: 1 }), slide({ points: [], figure: 1 }), slide({ figure: 9 }), { title: '' }] }, 10, 1);
    expect(slides.map(s => [s.points, s.figure])).toEqual([[['One', 'Two'], null], [[], 0], [['One', 'Two'], null]]);
  });
  it('never makes more slides than the time allows', () => {
    expect(cleanSlides({ slides: Array(30).fill(slide()) }, 5, 0).slides).toHaveLength(6);
    expect(cleanSlides(null, 5, 0).slides).toEqual([]);
  });
});
