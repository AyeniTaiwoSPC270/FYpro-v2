import { describe, it, expect, beforeEach, vi } from 'vitest'

const h = vi.hoisted(() => ({ searched: [], claims: [], inside: {}, ent: null, claude: null, papers: [], run: null, synced: null }))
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
vi.mock('./papers.js', () => ({ topicParts: () => [], completeReference: async p => p, fetchPapersForClaim: async words => { h.searched.push(words); return h.claims }, fetchPapersForValidation: async () => ({ papers: [] }), referenceExists: async () => null, fetchPapersForLitMap: async () => ({ papers: h.papers }) }))
vi.mock('./paper-text.js', () => ({ readPapers: async papers => papers.map(p => ({ ...p, passages: h.inside[p.title] ?? [] })) }))

const { handleWorkspace, aroundPassage, dropRestated, dropCopies, secondRead, placeFlags, plainNotes, dropNotStudied, dropSpill, cleanReview, cleanCorrections, whole, cleanNumbers, ADD_FIGURE, cleanCitations, cleanDraft, cleanSlides, citablePapers, otherChapters, workspaceLimit, ADD_SOURCE } = await import('./workspace-ai.js')
const { chapterKind, getWorkspaceSystemPrompt } = await import('./ai-prompts.js')

// What the main call was sent. The papers are chosen before it.
const sentDraft = () => h.claude.mock.calls.map(c => c[0]).find(c => !['search-words', 'paper-choice'].includes(c.feature))
const words = n => Array.from({ length: n }, (_, i) => `word${i}`).join(' ')
const paper = (n, extra) => ({ title: `Paper ${n}`, authors: ['Ada Obi'], year: 2020 + n, abstract: 'Savings rose.', doi: `10.1/${n}`, url: null, venue: 'Journal', citationCount: 5, ...extra })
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
  h.searched = []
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

  it('asks once more when a long answer comes back broken', async () => {
    let n = 0
    h.claude = vi.fn(async o => (o.feature === 'ai-supervisor' && n++ === 0 ? { response: { ok: true }, data: { content: [{ text: '{"summary":"cut' }] } } : reply({ summary: 'Good chapter.', comments: [] })))
    const res = await call(review)
    expect(res.code).toBe(200)
    expect(res.out.summary).toBe('Good chapter.')
    expect(h.claude.mock.calls.filter(([o]) => o.feature === 'ai-supervisor')).toHaveLength(2)
    expect(h.refund).not.toHaveBeenCalled()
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
    expect(sentDraft().messages[0].content).toContain('[P3] Paper 3 (2023)')
  })

  it('gives the AI passages from inside a paper, and says which papers it read', async () => {
    h.papers = [paper(1, { fullText: ['https://a.example/1.pdf'] }), paper(2)]
    h.inside = { 'Paper 1': ['We surveyed 300 traders in Kano.'] }
    h.claude = vi.fn(async () => reply({ blocks: [{ type: 'paragraph', text: 'One [P2]. Two [P1].' }], check: [] }))
    const res = await call(draft)
    expect(sentDraft().messages[0].content).toContain('"We surveyed 300 traders in Kano."')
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
    expect(sentDraft().system).toContain('Use every figure they gave')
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
    expect(sentDraft().messages[0].content).toContain('- Scope and Limitations')
  })

  it('never drops a whole draft, or a part no other section covers', () => {
    const scope = [{ type: 'heading', text: 'Scope' }, { type: 'paragraph', text: 'x' }]
    expect(dropSpill(scope, 'Problem', ['Scope of the Study'])).toEqual(scope)
    expect(dropSpill([{ type: 'paragraph', text: 'a' }, ...scope], 'Problem', [])).toHaveLength(3)
    expect(dropSpill([{ type: 'paragraph', text: 'a' }, ...scope], 'Scope and Limitations', ['Scope'])).toHaveLength(3)
  })

  it('leaves out a second copy of a paragraph and of the section heading', () => {
    const aim = { type: 'paragraph', text: 'The aim of this study is to determine how mobile money changes the weekly savings of market traders in Ibadan over one year of steady trading.' }
    const more = { type: 'paragraph', text: 'It has four objectives.' }
    expect(dropCopies([{ type: 'heading', text: 'Aim and Objectives of the Study' }, aim, { type: 'heading', text: 'Aim' }, aim, more], '', 'Aim and Objectives')).toEqual([aim, { type: 'heading', text: 'Aim' }, more])
    expect(dropCopies([aim, more], `Old.\n\n${aim.text}`, 'Scope')).toEqual([more])
    expect(dropCopies([aim], aim.text, 'Scope')).toEqual([aim])
  })

  it('says when a section leans on one paper, has a paper with no journal, or still needs research questions', async () => {
    h.papers = [paper(1, { venue: null }), paper(2)]
    h.claude = vi.fn(async () => reply({ blocks: [{ type: 'paragraph', text: 'A rose [P1]. B rose [P1]. C rose [P1]. D rose [P1]. E rose [P2].' }], check: [] }))
    const { out } = await call({ ...draft, section: 'chapter-1', title: 'Introduction', heading: 'Aim and Objectives' })
    const said = out.check.join(' ')
    expect(said).toContain('Most of this section rests on Obi (2021)')
    expect(said).toContain('We could not find the journal for Obi (2021).')
    expect(said).toContain('no research questions yet')
  })

  it('keeps notes to the student out of the chapter', () => {
    expect(cleanDraft({ blocks: [{ type: 'paragraph', text: 'One paper used 700 °C, which should be checked against the original paper [P1].' }] }, [paper(1)]).blocks[0].text).toBe('One paper used 700 °C [P1].')
  })

  it('keeps paper numbers and notes out of the gaps', () => {
    const text = t => cleanDraft({ blocks: [{ type: 'paragraph', text: t }] }, [paper(1)]).blocks[0].text
    expect(text('It was C25 [your confirmation: the grade in P2].')).toBe('It was C25.')
    expect(text('It was [your grade, as in P2].')).toBe('It was [your grade, as in that paper].')
  })

  it('never mentions our list of papers to the student', () => {
    expect(plainNotes(['Chapter One uses studies that are not in the PAPERS list.', 'Confirm the grade.'], [], [{ type: 'paragraph', text: 'A.' }])).toEqual(['Confirm the grade.'])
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
    expect(h.claude).toHaveBeenCalledTimes(6) // the searches, the papers, the draft, the claims, the second read, the exact lines
    // Nobody found lines for Paper 1, but the words that proved the claim are kept.
    expect(out.lines).toEqual([null, { quote: 'scrap aluminium costs 40% less than primary metal', inside: false }, null])
    expect(out.check.join(' ')).not.toContain('exact line')
  })

  it('sends the paper’s own words with each citation, and flags a sentence it found none for', async () => {
    h.claude = vi.fn(async a => reply(a.feature === 'exact-lines' ? { lines: [{ n: 1, paper: 1, quote: 'Hardness rose from 60 to 95 HV' }, { n: 2, paper: 1, quote: 'made up words that are not in it' }] } : { blocks: [{ type: 'paragraph', text: 'Hardness rises with ageing [P1]. Fuel use falls when cars are lighter [P1].' }], check: [] }))
    h.papers = [paper(1, { abstract: 'Hardness rose from 60 to 95 HV after ageing.' })]
    const { out } = await call(draft)
    expect(out.lines).toEqual([{ quote: 'Hardness rose from 60 to 95 HV', inside: false }, null])
    expect(out.flags).toEqual([{ quote: 'Fuel use falls when cars are lighter [P1].', why: 'We could not find a line in Obi (2021) that says this. Open the paper and check.' }])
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

  it('keeps a claim as a gap when the next sentence points back at it', async () => {
    const said = 'Shops are a large part of the city economy [add a source]. Evidence suggests that this sector pays little [P1]. Savings rose [P1]. Records were kept by hand in most of the shops that were visited. Cast engines crack early [add a source].'
    h.claude = vi.fn(async a => reply(a.feature === 'claim-check' ? { claims: [] } : { blocks: [{ type: 'paragraph', text: said }], check: [] }))
    const { out } = await call(draft)
    expect(out.blocks[0].text).toBe('Shops are a large part of the city economy [add a source]. Evidence suggests that this sector pays little [P1]. Savings rose [P1]. Records were kept by hand in most of the shops that were visited.')
    expect(out.leftOut).toEqual(['Cast engines crack early.'])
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
    expect(sentDraft().messages[0].content).not.toContain('P13')
    expect(sentDraft().messages[0].content).toContain('Old text with 14 samples.')
  })
})

describe('the second read', () => {
  const papers = [paper(1, { abstract: 'Blistering was seen at 490 °C. Hardness rose.' }), paper(2)]
  const lines = ['Blistering was seen at 490 °C [P1].', 'The safe range therefore starts at 490 °C.', 'Savings rose in every town [P2].', 'Engines are made of aluminium.', 'More work follows in the next section of this study.']
  const blocks = [{ type: 'heading', text: 'Limits' }, { type: 'paragraph', text: lines.join(' ') }]
  const read = (problems, timeLeft = 30000) => secondRead(blocks, papers, 'Topic: engines', { ask: async m => { read.asked = m; return problems }, timeLeft: () => timeLeft })

  it('corrects a sure mistake, cuts one that cannot be saved, and passes on a doubt', async () => {
    const out = await read([
      { n: 2, why: 'Something went wrong at 490 °C.', sure: true, text: 'The safe range therefore lies below 490 °C.' },
      { n: 3, why: 'The paper does not name towns.', sure: true, text: '' },
      { n: 4, why: 'Some are cast iron.', sure: false, text: 'Some engines are aluminium.' },
    ])
    expect(out.blocks[1].text).toBe(`${lines[0]} The safe range therefore lies below 490 °C. ${lines[3]} ${lines[4]}`)
    expect(out.corrected).toEqual(['Something went wrong at 490 °C.', 'The paper does not name towns.'])
    expect(out.doubts).toEqual([{ line: lines[3], why: 'Some are cast iron.' }])
    expect(read.asked).toContain('2. The safe range therefore starts at 490 °C.')
  })
  it('never lets a correction bring in a number, a paper or a gap of its own', async () => {
    for (const text of ['The safe range ends at 455 °C.', 'The safe range is lower [P9].', 'The safe range is lower (Bello, 2019).']) {
      const out = await read([{ n: 2, why: 'Wrong.', sure: true, text }])
      expect(out.blocks).toEqual(blocks)
      expect(out.doubts).toHaveLength(1)
    }
  })
  it('leaves the draft alone when it runs out of time, fails, or would lose most of it', async () => {
    expect(await read([], 2000)).toMatchObject({ blocks, read: false })
    expect(await read(null)).toMatchObject({ blocks, read: false })
    const out = await read([1, 2, 3, 5].map(n => ({ n, why: `Wrong ${n}.`, sure: true, text: '' })))
    expect(out).toMatchObject({ blocks, corrected: [] })
    expect(out.doubts).toHaveLength(4)
  })
  it('cuts a fact that nothing backs, even when it is not sure, and says what it cut', async () => {
    const out = await read([{ n: 4, why: 'No source says this.', sure: false, unbacked: true }])
    expect(out.blocks[1].text).not.toContain('Engines are made')
    expect(out.cut).toEqual(['Engines are made of aluminium.'])
    expect(out.doubts).toEqual([])
  })
  it('only doubts it when a citation has its line in the paper, or the next sentence leans on it', async () => {
    const found = [{ said: lines[2], title: 'Paper 2', quote: 'Savings rose.' }]
    const kept = await secondRead(blocks, papers, '', { ask: async () => [{ n: 3, why: 'Not said.', unbacked: true }], timeLeft: () => 30000, lines: found })
    expect([kept.blocks, kept.cut, kept.doubts.length]).toEqual([blocks, [], 1])
    const leaning = [{ type: 'paragraph', text: 'Income is irregular. This makes saving hard. Traders were asked about it. They answered in Yoruba.' }]
    const out = await secondRead(leaning, papers, '', { ask: async () => [{ n: 1, why: 'Not said.', unbacked: true }], timeLeft: () => 30000 })
    expect([out.blocks, out.doubts.length]).toEqual([leaning, 1])
  })
  it('does not cut a fact that a later part of the next sentence points back to, even in a new paragraph', async () => {
    const cut = async (first, second) => secondRead([{ type: 'paragraph', text: first }, { type: 'paragraph', text: second }], papers, '', { ask: async () => [{ n: 2, why: 'Not said.', unbacked: true }], timeLeft: () => 30000 })
    const leaning = await cut('Tax is collected by the state. Small shops are a large part of the economy.', 'Evidence suggests that this sector pays little. Income is irregular. Records are few.')
    expect([leaning.cut, leaning.doubts.length]).toEqual([[], 1])
    for (const next of ['Evidence for this study comes from traders.', 'Costs such as these vary.'.replace('these', 'rent')]) {
      expect((await cut('Tax is collected by the state. Small shops are a large part of the economy.', `${next} Income is irregular. Records are few.`)).cut).toHaveLength(1)
    }
  })
  it('keeps a fact when the sentence after it is only reworded to point back', async () => {
    const out = await secondRead([{ type: 'paragraph', text: 'Small shops are many. Owners pay little. Income is irregular. Records are few. Sales are cash.' }], papers, '', { ask: async () => [{ n: 1, why: 'Not said.', unbacked: true }, { n: 2, why: 'Too strong.', sure: true, text: 'These shops may pay little.' }], timeLeft: () => 30000 })
    expect(out.cut).toEqual([])
    expect(out.blocks[0].text).toContain('Small shops are many. These shops may pay little.')
  })
  it('is part of every draft, and says so when it could not happen', async () => {
    h.papers = papers
    h.claude = vi.fn(async ({ feature }) => (feature === 'second-read' ? reply({ problems: [{ n: 1, why: 'P1 says otherwise.', sure: true, text: 'Hardness rose [P1].' }] }) : reply({ blocks: [{ type: 'paragraph', text: 'Hardness fell [P1]. It was measured twice.' }], check: [] })))
    const res = await call(draft)
    expect(res.out.blocks[0].text).toBe('Hardness rose [P1]. It was measured twice.')
    expect(res.out.corrected).toEqual(['Obi (2021) says otherwise.'])
    expect(res.out.check).toEqual([])
    h.claude = vi.fn(async ({ feature }) => { if (feature === 'second-read') throw new Error('slow'); return reply({ blocks: [{ type: 'paragraph', text: 'Hardness fell [P1].' }] }) })
    expect((await call(draft)).out.check[0]).toMatch(/second time/)
  })
  it('puts notes in the student\'s terms', () => {
    const used = [{ type: 'paragraph', text: 'Hardness rose [P1].' }]
    expect(plainNotes(['The paper P1 is old.', 'P2 was left out.', 'Replace each [add a source] gap.', 'Sentence 3 clashes.'], papers, used)).toEqual(['Obi (2021) is old.', 'An earlier line clashes.'])
  })
})

describe('lines to decide on', () => {
  const blocks = [{ type: 'paragraph', text: 'Hardness rose [P1]. Engines vary.' }, { type: 'list', items: ['Cost is low.', 'Supply is good [P2].'] }]
  it('points at the sentence as it reads now, whatever its citations are numbered', () => {
    expect(placeFlags(blocks, [{ line: 'Supply is good [P9].', why: 'Not said.' }, { line: 'Gone now.', why: 'x' }])).toEqual({ flags: [{ quote: 'Supply is good [P2].', why: 'Not said.' }], lost: [{ line: 'Gone now.', why: 'x' }] })
  })
  it('gives one flag to a sentence with two doubts', () => {
    expect(placeFlags(blocks, [{ line: 'Engines vary.', why: 'First.' }, { line: 'Engines vary.', why: 'Second.' }]).flags).toEqual([{ quote: 'Engines vary.', why: 'First.' }])
  })
  it('comes with the draft, for a doubt and for a citation with no line in its paper', async () => {
    h.papers = [paper(1), paper(2)]
    h.claude = vi.fn(async ({ feature }) => reply(
      feature === 'second-read' ? { problems: [{ n: 3, why: 'It may not.', sure: false }] }
        : feature === 'exact-lines' ? { lines: [{ n: 1, paper: 1, quote: null }] }
          : { blocks: [{ type: 'paragraph', text: 'Trust grew [P1]. The study is small. Costs may fall.' }], check: [] }))
    const { out } = await call(draft)
    expect(out.flags.map(f => f.quote)).toEqual(['Trust grew [P1].', 'Costs may fall.'])
    expect(out.flags[0].why).toMatch(/Obi \(2021\)/)
    expect(out.check.join(' ')).not.toMatch(/It may not/)
  })
})

describe('choosing the papers', () => {
  const choosing = (papers, searches = []) => vi.fn(async ({ feature }) => reply(
    feature === 'search-words' ? { searches } : feature === 'paper-choice' ? { papers } : { blocks: [{ type: 'paragraph', text: 'Savings rose [P1].' }], check: [] }))
  it('never shows the writer a paper that does not help, and puts the closest first', async () => {
    h.papers = [1, 2, 3, 4, 5, 6].map(n => paper(n))
    h.claude = choosing(['1 no', '2 support', '3 direct', '4 direct', '5 direct', '6 direct'])
    const { out } = await call(draft)
    const sent = sentDraft().messages[0].content
    expect(sent).not.toContain('Paper 1 ')
    expect(sent).toContain('[P1] Paper 3')
    expect(sent).toContain('[P5] Paper 2')
    expect(out.check.join(' ')).not.toMatch(/close enough/)
  })
  it('asks for a shorter section and tells the student when little is left', async () => {
    h.papers = [1, 2, 3].map(n => paper(n))
    h.claude = choosing(['1 no', '2 no', '3 direct'])
    const { out } = await call(draft)
    expect(sentDraft().messages[0].content).toMatch(/shorter/)
    expect(out.check[0]).toMatch(/only 1 paper close enough/)
  })
  it('keeps every paper when the choice could not be made', async () => {
    h.papers = [paper(1), paper(2)]
    h.claude = choosing(null)
    await call(draft)
    expect(sentDraft().messages[0].content).toContain('[P2] Paper 2')
  })
  it('searches for each idea, in a few words, and ignores anything odd', async () => {
    h.claude = choosing([], ['saving behaviour traders', 'one two three four five six seven', 7, 'x', 'informal savings groups'])
    await call(draft)
    expect(h.searched.slice(0, 2)).toEqual(['saving behaviour traders', 'informal savings groups'])
    expect(h.searched).not.toContain('x')
  })
})

describe('reasoning and repeats', () => {
  const text = 'Blistering began at 490 °C in the first test. The safe range therefore starts at 490 °C.\n\nScrap engines are cheap and easy to find.\n\nOld engines cost little and are found everywhere.'
  it('puts a wrong conclusion first and drops another comment on the same line', () => {
    const c = q => ({ quote: q, kind: 'source', title: `On ${q.slice(0, 5)}`, body: 'b', fix: 'f' })
    const out = cleanReview({ comments: [c('starts at 490 °C'), c('Scrap engines are cheap')] }, text, [{ ...c('The safe range therefore starts'), title: 'Wrong range' }])
    expect(out.comments.map(x => [x.kind, x.title])).toEqual([['problem', 'Wrong range'], ['source', 'On Scrap']])
  })
  it('never tells the student about our instructions', () => {
    const { comments } = cleanReview({ comments: [{ quote: 'Traders save.', title: 'No scope', body: 'The brief requires a place and a date.', fix: 'Add the details required by the brief.' }] }, 'Traders save.')
    expect([comments[0].body, comments[0].fix]).toEqual(['This chapter needs a place and a date.', 'Add the details needed here.'])
  })
  it('keeps a repeat only when both quotes are there, in different paragraphs', () => {
    const repeats = [
      { first: 'Scrap engines are cheap', second: 'Old engines cost little', why: 'Both say scrap is cheap.' },
      { first: 'Blistering began at 490 °C', second: 'The safe range therefore starts', why: 'Same paragraph.' },
      { first: 'Not in the chapter', second: 'found everywhere', why: 'Made up.' },
    ]
    expect(cleanReview({ comments: [], repeats }, text).comments).toEqual([{ quote: 'Old engines cost little', other: 'Scrap engines are cheap', kind: 'repeat', level: 'could', title: 'Says the same thing twice', body: 'Both say scrap is cheap.', fix: '' }])
  })
  it('still returns the comments when the reasoning check fails', async () => {
    h.claude = vi.fn(async ({ feature }) => { if (feature === 'reasoning-check') throw new Error('slow'); return reply({ summary: 'Fine.', comments: [] }) })
    expect((await call(review)).out.summary).toBe('Fine.')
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

  it('shows the AI the rest of the paragraph, and cuts a sentence that says it again', async () => {
    const before = 'One study of grade 20 blocks tested shell ash from 5% to 25% and found 10% best (Obi, 2021). Another found blocks at 5% and 10% reached 95% and 90% of the control (Bello, 2018).'
    const body = { ...fix, text: `Intro.\n\n${before} The best level is between 5% and 20% (Obi, 2021). More work is needed.`, passage: 'The best level is between 5% and 20% [S1].' }
    expect(aroundPassage(body)).toEqual({ before, after: 'More work is needed.' })
    h.claude = vi.fn(async () => reply({ text: 'The best level is between 5% and 10% [S1]. Another study found blocks at 5% and 10% reached 95% and 90% of the control. The 20% level has no support.', note: 'Smaller claim.' }))
    expect((await call(body)).out.text).toBe('The best level is between 5% and 10% [S1]. The 20% level has no support.')
    expect(sentDraft().messages[0].content).toContain(`<before>\n${before}\n</before>`)
  })
  it('leaves a fix alone when nothing in it is said beside it', () => {
    const text = 'Of 120 traders, 71% save weekly. The rest save monthly.'
    expect(dropRestated(text, 'Most save.', { before: 'Traders in Kano sell cloth.', after: '' })).toBe(text)
    expect(dropRestated('Of 120 traders, 71% save.', 'Most save.', { before: 'Of 120 traders, 71% save.', after: '' })).toBe('Of 120 traders, 71% save.')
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
    const sent = sentDraft()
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
    expect(out.comments).toHaveLength(10)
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

describe('cleanCorrections', () => {
  const chapters = [
    { key: 'chapter-1', text: '1.1 Background\n\nMany traders save with mobile money every single day.' },
    { key: 'chapter-2', text: '2.1 Theory\n\nThe model explains why people accept a new tool.' },
  ]
  const one = over => ({ original: 'Cite this claim about traders', chapter: 'chapter-1', quote: 'traders save with mobile money', title: 'Add a source', meaning: 'It needs evidence.', todo: 'Find a paper.', yours: '', ...over })
  const pasted = 'Good effort.\nCite this claim about traders\nChapter 2:\nDefine your theory properly before you use it'

  it('keeps the supervisor’s words and the line it is about', () => {
    const out = cleanCorrections({ corrections: [one(), one({ original: 'Define your theory properly before you use it', chapter: 'chapter-2', quote: '' })], not_corrections: ['Good effort.'] }, pasted, chapters, 'chapter-1')
    expect(out.corrections.map(c => [c.chapter, c.quote])).toEqual([['chapter-1', 'traders save with mobile money'], ['chapter-2', '']])
    expect(out.ignored).toEqual(['Good effort.'])
  })

  it('never loses one the model left out', () => {
    const out = cleanCorrections({ corrections: [one()], not_corrections: ['Good effort.'] }, pasted, chapters, 'chapter-1')
    expect(out.corrections.at(-1)).toMatchObject({ original: 'Define your theory properly before you use it', quote: '' })
    expect(out.corrections).toHaveLength(2)
  })

  it('drops one the supervisor never made, and a line that is not in the chapter', () => {
    const out = cleanCorrections({ corrections: [one({ original: 'Add ten more pages' }), one({ quote: 'words that are not there' })] }, 'Cite this claim about traders', chapters, 'chapter-1')
    expect(out.corrections).toHaveLength(1)
    expect(out.corrections[0].quote).toBe('')
  })

  it('moves one to the chapter its line is really in, and uses the open chapter when nobody can tell', () => {
    const out = cleanCorrections({ corrections: [one({ chapter: 'chapter-2' }), one({ chapter: 'chapter-9', quote: '' })] }, 'Cite this claim about traders', chapters, 'chapter-2')
    expect(out.corrections.map(c => c.chapter)).toEqual(['chapter-1', 'chapter-2'])
  })
})

describe('whole', () => {
  it('drops the last sentence rather than stopping inside a word', () => {
    expect(whole('I changed the range. The other citation is a steel recycling paper.', 40)).toBe('I changed the range.')
    expect(whole('one very long sentence with no end', 12)).toBe('one very…')
    expect(whole(' Short. ', 40)).toBe('Short.')
    expect(whole(undefined, 40)).toBe('')
  })
})
