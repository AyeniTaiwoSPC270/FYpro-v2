import { describe, it, expect } from 'vitest'
import { openDoubts, usualHeadings, sectionList, headingNumbers, headingsDoc, docText, countWords, isEmpty, draftToNodes, hasDraft, citedIds, heading, paragraph, addDraft, draftInline, leftToDo, missingSections, removalWarning, repeatedBlocks, sectionOf, withoutSection, EMPTY_DOC } from './doc.js'

const doc = (...content) => ({ type: 'doc', content })

describe('sectionList', () => {
  it('uses the usual five chapters when there is no plan', () => {
    expect(sectionList(null).map(s => s.key)).toEqual(['abstract', 'chapter-1', 'chapter-2', 'chapter-3', 'chapter-4', 'chapter-5'])
  })
  it('follows the plan but never hides a chapter with writing in it', () => {
    const docs = { 'chapter-6': { title: 'Extra', content: doc(paragraph('Some words')) }, 'chapter-7': { title: 'Blank', content: doc(paragraph('')) }, sources: { content: {} } }
    const list = sectionList([{ title: 'One', word_count_target: 900 }], docs)
    expect(list.map(s => s.title)).toEqual(['Abstract', 'One', 'Extra'])
    expect(list[2].number).toBe(6)
  })
})

describe('headingNumbers', () => {
  it('numbers by level and restarts inside each section', () => {
    const levels = [2, 3, 3, 2, 3, 4].map(level => ({ level, text: 'x' }))
    expect(headingNumbers(levels, 3)).toEqual(['3.1', '3.1.1', '3.1.2', '3.2', '3.2.1', '3.2.1.1'])
  })
  it('leaves typed numbers, empty headings and the abstract alone', () => {
    expect(headingNumbers([{ level: 2, text: '1.1 Background' }, { level: 2, text: ' ' }, { level: 2, text: 'Problem' }], 1)).toEqual([null, null, '1.2'])
    expect(headingNumbers([{ level: 2, text: 'x' }], null)).toEqual([null])
  })
  it('does not mistake a year or a count for a number', () => {
    expect(headingNumbers([{ level: 2, text: '2023 Policy' }, { level: 2, text: '5 themes' }], 2)).toEqual(['2.1', '2.2'])
  })
})

describe('reading a document', () => {
  const d = doc(
    heading('Background'),
    { type: 'paragraph', content: [{ type: 'text', text: 'Traders save ' }, { type: 'cite', attrs: { ids: 'a' } }, { type: 'text', text: '.' }] },
    { type: 'orderedList', attrs: { start: 1 }, content: [{ type: 'listItem', content: [paragraph('First aim')] }, { type: 'listItem', content: [paragraph('Second aim')] }] },
    { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [paragraph('Yes')] }, { type: 'tableCell', content: [paragraph('40')] }] }] },
  )
  it('turns it into text with numbers, lists, tables and citations', () => {
    expect(docText(d, { number: 1, label: () => '(Obi, 2021)' })).toBe('1.1 Background\n\nTraders save (Obi, 2021).\n\n1. First aim\n2. Second aim\n\nYes | 40')
  })
  it('counts written words, not headings', () => {
    expect(countWords(d)).toBe(9)
    expect(countWords(headingsDoc('Introduction'))).toBe(0)
    expect(isEmpty(doc({ type: 'paragraph' }))).toBe(true)
    expect(isEmpty(undefined)).toBe(true)
    expect(isEmpty(headingsDoc('Introduction'))).toBe(false)
  })
})

describe('draftToNodes', () => {
  const nodes = draftToNodes([
    { type: 'heading', text: 'Trust' },
    { type: 'paragraph', text: 'Trust grows [P2][P1]. It is high [add a source] at [your figure: percent] percent [P9].' },
    { type: 'list', ordered: true, items: ['One [P1]'] },
  ], ['a', 'b'])
  it('marks every block as a draft', () => {
    expect(nodes.every(n => n.attrs.draft)).toBe(true)
    expect(hasDraft(doc(...nodes))).toBe(true)
  })
  it('makes one citation from neighbours, highlights gaps and drops unknown papers', () => {
    const p = nodes[1].content
    expect(p[1]).toEqual({ type: 'cite', attrs: { ids: 'b,a' } })
    expect(p.filter(n => n.marks).map(n => n.text)).toEqual(['[add a source]', '[your figure: percent]'])
    expect(JSON.stringify(nodes)).not.toContain('P9')
    expect(citedIds(doc(...nodes))).toEqual(['b', 'a'])
  })
})

describe('usualHeadings', () => {
  it('gives a project that builds something no questionnaire headings', () => {
    expect(usualHeadings('System Analysis, Design and Methodology')).toContain('System Architecture')
    expect(usualHeadings('Implementation, Results and Discussion')).toContain('System Implementation')
    expect(usualHeadings('Materials and Methods')).toContain('Sample Preparation')
    expect(usualHeadings('Research Methodology')).toContain('Instrument for Data Collection')
    expect(usualHeadings('Results and Discussion')).toContain('Presentation of Data')
    expect(usualHeadings('Literature Review on Hospital System Design')).toContain('Conceptual Review')
  })
})

describe('where a heading of their own goes', () => {
  const put = (title, name) => addDraft(headingsDoc(title), name, [{ type: 'paragraph', text: 'Drafted.' }], [], { order: usualHeadings(title) }).content
    .flatMap(n => (n.type === 'heading' ? [`h${n.attrs.level} ${n.content[0].text}`] : n.content ? ['x'] : []))
  it('puts a concept inside the Conceptual Review, and a theory inside the framework', () => {
    expect(put('Literature Review', 'Mobile Money')).toEqual(['h2 Introduction', 'h2 Conceptual Review', 'h3 Mobile Money', 'x', 'h2 Theoretical Framework', 'h2 Empirical Review', 'h2 Gap in the Literature'])
    expect(put('Literature Review', 'Health Belief Model').slice(2, 4)).toEqual(['h2 Theoretical Framework', 'h3 Health Belief Model'])
    expect(put('Literature Review', 'Conceptual Framework').slice(-3)).toEqual(['h2 Conceptual Framework', 'x', 'h2 Gap in the Literature'])
    expect(put('Literature Review', 'Summary of the Chapter').slice(-2)).toEqual(['h2 Summary of the Chapter', 'x'])
  })
  it('puts anything else before the parts that close the chapter', () => {
    expect(put('Introduction', 'Research Hypotheses').slice(3, 6)).toEqual(['h2 Research Questions', 'h2 Research Hypotheses', 'x'])
    expect(put('Research Methodology', 'Study Area').slice(-3)).toEqual(['h2 Study Area', 'x', 'h2 Ethical Considerations'])
    expect(put('Results and Discussion', 'Test of Hypotheses').slice(-3)).toEqual(['h2 Test of Hypotheses', 'x', 'h2 Discussion of Findings'])
    expect(put('Introduction', 'Organisation of the Study').slice(-2)).toEqual(['h2 Organisation of the Study', 'x'])
  })
})

describe('addDraft', () => {
  it('treats an abstract as one piece, so a new one can take its place', () => {
    const old = { type: 'doc', content: [paragraph('Old abstract.')] }
    const put = (d, options) => addDraft(d, 'Abstract', [{ type: 'paragraph', text: 'New.' }], [], options).content.map(n => n.content?.[0].text)
    expect(sectionOf(old, 'Abstract').words).toBe(2)
    expect(sectionOf(undefined, 'Abstract')).toMatchObject({ words: 0, parts: 0 })
    expect(put(undefined)).toEqual(['New.'])
    expect(put(old, { replace: true })).toEqual(['New.'])
    expect(put(EMPTY_DOC)).toEqual(['New.'])
  })
  const blocks = [{ type: 'heading', text: 'Inner' }, { type: 'paragraph', text: 'Drafted.' }]
  const shape = d => d.content.map(n => (n.type === 'heading' ? `h${n.attrs.level} ` : '') + (n.content?.[0].text ?? '_'))
  it('goes under its own heading, over the blank line, before the next one', () => {
    const d = doc(heading('Background'), paragraph('Mine.'), paragraph(''), heading('Problem'), paragraph(''))
    expect(shape(addDraft(d, 'Background', blocks, []))).toEqual(['h2 Background', 'Mine.', 'h3 Inner', 'Drafted.', 'h2 Problem', '_'])
    expect(shape(addDraft(d, '1.2 problem', blocks, []))).toEqual(['h2 Background', 'Mine.', '_', 'h2 Problem', 'h3 Inner', 'Drafted.'])
  })
  it('stays inside a subheading', () => {
    const d = doc(heading('Theory'), heading('Trust', 3), heading('Risk', 3))
    expect(shape(addDraft(d, 'Trust', blocks, []))).toEqual(['h2 Theory', 'h3 Trust', 'h4 Inner', 'Drafted.', 'h3 Risk'])
  })
  it('adds the heading when the chapter does not have it', () => {
    expect(shape(addDraft(EMPTY_DOC, 'Scope', blocks, []))).toEqual(['h2 Scope', 'h3 Inner', 'Drafted.'])
    expect(shape(addDraft(null, 'Scope', blocks, []))).toEqual(['h2 Scope', 'h3 Inner', 'Drafted.'])
  })
})

it('leftToDo names drafts, missing sources and gaps', () => {
  const d = doc(...draftToNodes([{ type: 'paragraph', text: 'A [add a source] and [add a source] and [your figure: x].' }], []))
  expect(leftToDo(d, 'Chapter One')).toEqual(['Chapter One: an AI draft you have not checked yet', 'Chapter One: 2 places need a source', 'Chapter One: 1 gap to fill in yourself'])
  expect(leftToDo(doc(paragraph('Fine.')), 'x')).toEqual([])
})

it('counts and highlights every kind of gap, but not citations or words added to a quote', () => {
  const gaps = ['[your figure: x]', '[state the analysis method you will use, e.g. XRF]', '[confirm the laboratory equipment available]', '[If already measured: Cu __ wt%, Si __ wt%]']
  const not = 'See [1] and [2, 3]. "[the economy] fell [sic]" in the [state] capital.'
  expect(leftToDo(doc(paragraph(`${gaps.join(' and ')}. ${not}`)), 'One')).toEqual(['One: 4 gaps to fill in yourself'])
  const marked = draftInline(`${gaps.join(' and ')} [add a source: cost]. ${not}`, []).filter(n => n.marks).map(n => n.text)
  expect(marked).toEqual([...gaps, '[add a source: cost]'])
})

describe('drafting a section that has writing', () => {
  const d = doc(heading('Background'), paragraph('Old words here.'), heading('Alloys', 3), paragraph('More.'), { type: 'figure', attrs: { figure: {} } }, heading('Scope of the Study'), paragraph('Lagos only.'))
  const text = x => x.content.map(n => n.content?.[0]?.text ?? n.type)
  const draft = [{ type: 'paragraph', text: 'New.' }]

  it('replaces it, sub-sections and all, but keeps their chart', () => {
    expect(text(addDraft(d, 'background', draft, [], { replace: true }))).toEqual(['Background', 'New.', 'figure', 'Scope of the Study', 'Lagos only.'])
  })
  it('adds below it when asked', () => {
    expect(text(addDraft(d, 'Background', draft, [], { replace: false }))).toEqual(['Background', 'Old words here.', 'Alloys', 'More.', 'figure', 'New.', 'Scope of the Study', 'Lagos only.'])
  })
  it('puts a new part where it usually goes', () => {
    const order = ['Background to the Study', 'Statement of the Problem', 'Scope of the Study']
    expect(text(addDraft(d, 'Statement of the Problem', draft, [], { order })).slice(5)).toEqual(['Statement of the Problem', 'New.', 'Scope of the Study', 'Lagos only.'])
    expect(text(addDraft(d, 'Ethics', draft, [], { order })).slice(-2)).toEqual(['Ethics', 'New.'])
  })
  it('says how much is there, and can leave it out', () => {
    expect(sectionOf(d, 'Background')).toMatchObject({ words: 4, parts: 1 })
    expect(sectionOf(d, 'Nothing').words).toBe(0)
    expect(text(withoutSection(d, 'Background'))).toEqual(['Background', 'Scope of the Study', 'Lagos only.'])
  })
})

it('missingSections knows other names and empty headings', () => {
  const d = doc(heading('1.1 Background'), paragraph('Words.'), heading('Problem Statement'), paragraph('Words.'), heading('Scope of the Study'), paragraph(''))
  expect(missingSections(d, 'Introduction')).toEqual(['Aim and Objectives', 'Significance of the Study', 'Scope of the Study'])
  expect(missingSections(d, 'My own chapter')).toEqual([])
  expect(leftToDo(d, 'Chapter One', 'Introduction')).toEqual(['Chapter One: nothing yet for Aim and Objectives, Significance of the Study, Scope of the Study'])
})

it('counts and highlights a gap that says what the source is for', () => {
  const nodes = draftToNodes([{ type: 'paragraph', text: 'It rusts [add a source on corrosion of alloys].' }], [])
  expect(nodes[0].content[1]).toEqual({ type: 'text', text: '[add a source on corrosion of alloys]', marks: [{ type: 'highlight' }] })
  expect(leftToDo(doc(nodes[0]), 'X')).toContain('X: 1 place needs a source')
})

it('finds a paragraph that is there twice, and says so before download', () => {
  const twice = paragraph('Scrap engines are a cheap source of aluminium for local foundries, but the mix that goes into the furnace changes from day to day and nobody checks what is in it.')
  const d = doc(heading('Background'), twice, paragraph('Something else.'), twice)
  expect(repeatedBlocks(d)).toEqual([{ first: 1, second: 3 }])
  expect(leftToDo(d, 'X')).toEqual(['X: 1 paragraph says something you have already said'])
  expect(leftToDo(d, 'X', '', 2)).toEqual(['X: 3 paragraphs say something you have already said'])
})

it('counts a paper number an older draft left behind', () => {
  expect(leftToDo(doc(paragraph('It softened (P13). Hardness fell (P9, P14).')), 'X')).toEqual(['X: 2 places need a source'])
})

it('new wording puts their own citations back', () => {
  expect(draftInline('Rose [S1] and [P1].', ['new'], [{ ids: 'old', named: true }]).filter(n => n.type === 'cite').map(n => n.attrs)).toEqual([{ ids: 'old', named: true }, { ids: 'new' }])
})

describe('removalWarning', () => {
  const doc = (...blocks) => ({ type: 'doc', content: blocks.map(b => (b.startsWith('#') ? heading(b.slice(1)) : paragraph(b))) })
  it('warns when a heading would be left empty', () => {
    expect(removalWarning(doc('#Cost', 'Cement is dear.', '', '#Waste', 'Peel.'), 1)).toContain('only paragraph under “Cost”')
  })
  it('warns when what follows points back to it', () => {
    expect(removalWarning(doc('#Cost', 'Cement is dear.', 'The cost problem is linked to emissions.'), 1)).toContain('This opens “Cost”')
    expect(removalWarning(doc('#Cost', 'One.', 'Two.', 'This is why.'), 2)).toContain('The next paragraph starts with “This is why.')
  })
  it('says nothing when nothing breaks', () => {
    expect(removalWarning(doc('#Cost', 'One.', 'Lime is cheap.'), 1)).toBeNull()
    expect(removalWarning(doc('#Cost', 'One.', 'The cost problem is old.', 'Two.'), 1)).not.toBeNull()
    expect(removalWarning(doc('#Cost', 'One.', 'Two.', 'The cost problem is old.'), 2)).toBeNull()
    expect(removalWarning(doc('One.'), 4)).toBeNull()
  })
})

it('writes a paper that is the subject of its sentence by name', () => {
  const named = text => draftInline(text, ['a', 'b']).filter(n => n.type === 'cite').map(n => Boolean(n.attrs.named))
  expect(named('Cement is dear, and [P1] estimates that it will rise.')).toEqual([true])
  expect(named('[P1] found this. It was seen by [P2].')).toEqual([true, true])
  expect(named('Prices rose [P1]. They fell again [P2] and stayed low.')).toEqual([false, false])
  expect(named('Tests on blocks [P1] showed little.')).toEqual([false])
})

it('leftToDo names any heading with nothing under it', () => {
  const d = doc(heading('Conclusion'), paragraph('Words.'), heading('Suggestions for Further Study'), paragraph(''))
  expect(leftToDo(d, 'X')).toEqual(['X: nothing yet for Suggestions for Further Study'])
})

describe('the paper’s words behind a citation', () => {
  const [a, b, c] = ['one', 'two', 'three'].map(quote => ({ quote, inside: true }))
  const cites = nodes => JSON.stringify(nodes).match(/"type":"cite","attrs":\{.*?\}(?=\}[,\]])/g).map(t => JSON.parse(`{${t}}`).attrs)
  it('go with the right citation, across paragraphs and lists', () => {
    const nodes = draftToNodes([{ type: 'heading', text: 'H' }, { type: 'paragraph', text: 'X [P1][P2]. Y [P1].' }, { type: 'list', items: ['Z [P2].'] }], ['p', 'q'], 3, [a, null, b, c])
    expect(cites(nodes)).toEqual([{ ids: 'p,q', lines: { p: a } }, { ids: 'p', lines: { p: b } }, { ids: 'q', lines: { q: c } }])
  })
  it('are not needed', () => {
    expect(cites(draftToNodes([{ type: 'paragraph', text: 'X [P1].' }], ['p']))).toEqual([{ ids: 'p' }])
  })
})

it('writes the author into the sentence before any past-tense verb', () => {
  const named = text => draftInline(text, ['a']).filter(n => n.type === 'cite').map(n => Boolean(n.attrs.named))
  expect(named('[P1] surveyed 400 adults.')).toEqual([true])
  expect(named('In Ilorin, [P1] interviewed residents.')).toEqual([true])
  expect(named('Electric shock is common [P1] and dangerous.')).toEqual([false])
})

describe('lines to decide on', () => {
  const blocks = [{ type: 'paragraph', text: 'Trust grew [P1]. Costs may fall [P2]. The end.' }, { type: 'list', items: ['Cheap.', 'Fast.'] }]
  const nodes = draftToNodes(blocks, ['a', 'b'], 3, [null, null], [{ quote: 'Costs may fall [P2].', why: 'Not said.' }, { quote: 'Fast.', why: 'Says who?' }])
  it('marks the whole sentence, its citation too, and nothing else', () => {
    const marked = nodes[0].content.filter(n => n.marks?.some(m => m.type === 'doubt'))
    expect(marked.map(n => n.text ?? n.attrs.ids)).toEqual(['Costs may fall ', 'b', '.'])
    expect(marked[0].marks).toEqual([{ type: 'doubt', attrs: { why: 'Not said.' } }])
  })
  it('lists what is still open, one for each sentence', () => {
    expect(openDoubts(doc(...nodes)).map(d => d.why)).toEqual(['Not said.', 'Says who?'])
    expect(openDoubts(doc(...draftToNodes(blocks, ['a', 'b'])))).toEqual([])
    expect(openDoubts(undefined)).toEqual([])
    expect(openDoubts(doc(...nodes))[0].text).toBe('Costs may fall.')
  })
  it('reads the same as a draft with no doubts', () => {
    expect(docText(doc(...nodes))).toBe(docText(doc(...draftToNodes(blocks, ['a', 'b']))))
  })
  it('stay with a draft written while another chapter was open', () => {
    expect(openDoubts(addDraft(null, 'Trust', blocks, ['a', 'b'], { flags: [{ quote: 'Fast.', why: 'Says who?' }] }))).toHaveLength(1)
  })
  it('stay on the to-do list before a download', () => {
    expect(leftToDo(doc(...nodes), 'Two')).toContain('Two: 2 highlighted lines to decide on')
  })
})
