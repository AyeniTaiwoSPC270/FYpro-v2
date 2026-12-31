import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams, useLocation } from 'react-router-dom'
import { generateJSON } from '@tiptap/react'
import { useApp } from '../context/AppContext'
import { useUser } from '../hooks/useUser'
import { useProjectState } from '../hooks/useProjectState'
import { usePaidFeatures } from '../hooks/usePaidFeatures'
import { resolveLimit, useRunLimit } from '../hooks/useRunLimit'
import { showToast } from '../components/Toast'
import FullPageLoadError from '../components/FullPageLoadError'
import { AppShellSkeleton } from '../components/skeletons/PageSkeletons'
import { useWriting } from '../features/write/useWriting'
import { STATUS } from '../features/write/status'
import ChapterEditor from '../features/write/ChapterEditor'
import Toolbar from '../features/write/Toolbar'
import SupervisorPanel from '../features/write/SupervisorPanel'
import DraftPanel from '../features/write/DraftPanel'
import PlanPanel from '../features/write/PlanPanel'
import SourcesPanel from '../features/write/SourcesPanel'
import { CorrectionsDialog } from '../features/write/Corrections'
import { isCorrection, placeCorrections } from '../features/write/corrections'
import { afterCheck, afterImport, closeComment, withReviewPoint } from '../features/write/memory'
import { askWorkspace } from '../features/write/ai'
import { trackEvent } from '../lib/analytics'
import { allReferences, appendixDoc, END_KEY, END_PAGES, endWords, FRONT_PAGES, inImport, isPageKey, movePage, nextPageKey, ownPages, pageContent, splitAppendices, stillFromFile, typedReferences } from '../features/write/endMatter'
import FigureDialog from '../features/write/FigureDialog'
import { drawPicture } from '../features/write/drawFigure'
import { CaptionDialog, EquationDialog } from '../features/write/InputDialogs'
import { hasRoom, pictureFromFile } from '../features/write/pictures'
import { toOmml } from '../features/write/equation'
import { ConflictDialog, DownloadDialog, AddSectionDialog, ChapterDialog, ImportDialog, OwnPageDialog, RemoveSectionDialog, PageDialog, RepeatDialog, SplitDialog } from '../features/write/dialogs'
import { extensions, locate, paragraphOf, passageAt } from '../features/write/extensions'
import { decide, insertDraft, putFix, removeParagraph, scrollToPos } from '../features/write/insertDraft'
import { addChapter, addDraft, chapterLabel, citedIds, countWords, DEFAULT_PAGE, docHeadings, docText, EMPTY_DOC, hasDraft, headingNumbers, headingSections, headingsDoc, inlineText, isEmpty, leftToDo, MAX_CHAPTERS, missingSections, moveChapter, openDoubts, placeImport, removalWarning, removeChapter, renameChapter, repeatedBlocks, restoreChapter, sectionList, sectionOf, usualHeadings, withoutSection } from '../features/write/doc'
import { joinOn, shareComments, startLines, suggestStarts } from '../features/write/splitChapter'
import { addSources, citer, plainReference } from '../features/write/sources'

const PANELS = [['comments', 'Supervisor'], ['draft', 'Draft'], ['sources', 'Sources'], ['plan', 'Plan']]
const NO_SOURCES = []
const NO_REVIEW = {}

const nameOf = s => (s.number ? chapterLabel(s.number) : s.title)
// The two paragraphs a repeat is about, earlier one first. Null once either has gone.
function twoParagraphs(doc, { other, quote }, label) {
  const [a, b] = [paragraphOf(doc, other, label), paragraphOf(doc, quote, label)]
  return a === null || b === null || a === b ? null : { first: Math.min(a, b), second: Math.max(a, b) }
}
const PAGE_HINTS = {
  abbreviations: 'One on each line, such as GDP: Gross Domestic Product.',
  appendices: 'Start each one with a heading such as Appendix A: Questionnaire.',
}
const asPage = page => ({ ...page, number: null, target: 0, question: '', points: [] })
const BEFORE = FRONT_PAGES.map(asPage)
const AFTER = END_PAGES.map(asPage)
const lastKey = projectId => `fypro_write_last:${projectId}`

// Where the table around the cursor starts.
function tableAt(editor) {
  const { $from } = editor.state.selection
  for (let depth = $from.depth; depth > 0; depth--) if ($from.node(depth).type.name === 'table') return $from.before(depth)
  return undefined
}

export default function Write() {
  const navigate = useNavigate()
  const { state, navigateStep, isOnboarded, onboardingResolved } = useApp()
  const { user } = useUser()
  const { projectId, isLoading, loadError, retryLoad } = useProjectState()
  const { features, loading: featuresLoading } = usePaidFeatures()
  const { isOverLimit, getRemainingRuns } = useRunLimit(features, featuresLoading)
  const { store, docs, revs, conflicts, status, ready } = useWriting(projectId, user?.id)

  const [editor, setEditor] = useState(null)
  const [params, setParams] = useSearchParams()
  // Setup sends students here with ?start=writing or ?start=corrections. Both begin with their Word file.
  const [dialog, setDialog] = useState(params.has('start') ? 'import' : null) // download | import | corrections | page | equation | { figure, pos } | { shot } | { caption }
  const [correctNext, setCorrectNext] = useState(params.get('start') === 'corrections') // paste them once the file is in
  const handOver = useRef(null) // passes on what was typed in the last moment
  const editorReady = useCallback((next, flush) => {
    if (next) {
      next.storage.figure.onEdit = (pos, figure) => setDialog({ figure, pos })
      next.storage.figure.onCaption = pos => setDialog({ caption: pos })
      next.storage.figure.onPicture = async file => {
        const src = await pictureFromFile(file)
        if (!src) { showToast('That picture couldn’t be read. Try a JPG or PNG.'); return }
        if (!hasRoom(next.getJSON(), src)) { showToast('This chapter has no room for more pictures'); return }
        setDialog({ shot: src })
      }
    }
    setEditor(next)
    handOver.current = flush ?? null
  }, [])
  const [panel, setPanel] = useState('comments')
  const [sheetOpen, setSheetOpen] = useState(false) // on a phone the panel slides up over the text
  const [activeComment, setActiveComment] = useState(null)

  // ── Which chapter ──
  const planned = state.chapterStructure?.chapters
  const sections = useMemo(() => sectionList(planned, docs), [planned, docs])
  const wanted = params.get('section') ?? localStorage.getItem(lastKey(projectId))
  // The pages around the chapters open here too. Checks and drafts only ever see `sections`.
  const before = useMemo(() => [...BEFORE, ...ownPages(docs).map(asPage)], [docs])
  const everything = useMemo(() => [...before, ...sections, ...AFTER], [before, sections])
  const section = everything.find(s => s.key === wanted) ?? sections[1]
  const key = section.key
  const doc = docs[key]
  const isPage = isPageKey(key)
  const own = key.startsWith('front-')
  const cover = { topic: state.validatedTopic || state.roughTopic || 'Project title', name: state.name || 'Your name', department: state.department, university: state.university }
  const doubts = useMemo(() => openDoubts(doc?.content), [doc?.content])
  const holds = k => {
    if (!isPageKey(k)) return docs[k]?.content
    const content = pageContent(k, docs, docs[END_KEY]?.content, cover)
    return content.length ? { type: 'doc', content } : EMPTY_DOC
  }
  const shown = holds(key)

  function open(next) {
    if (next === key) return
    try { localStorage.setItem(lastKey(projectId), next) } catch { /* only remembers the place */ }
    setActiveComment(null)
    setParams({ section: next }, { replace: true })
  }

  // ── Shared across chapters ──
  const sources = docs.sources?.content?.items ?? NO_SOURCES
  const page = { ...DEFAULT_PAGE, ...docs.settings?.content?.page }
  const style = docs.settings?.content?.citation ?? 'apa'
  const cited = sections.flatMap(s => citedIds(docs[s.key]?.content)).join()
  const { label } = useMemo(() => citer(sources, cited.split(','), style), [sources, cited, style])
  const textOf = (s, content) => docText(content, { number: s.number, label })
  const current = () => editor?.getJSON() ?? doc?.content

  // ── AI Supervisor ──
  const review = doc?.comments?.summary || doc?.comments?.items?.length ? doc.comments : NO_REVIEW
  const comments = review.items ?? NO_SOURCES
  const openComments = useMemo(() => comments.filter(c => !c.done), [comments])
  const [keptBoth, setKeptBoth] = useState([]) // pairs they have looked at and want
  const stale = useMemo(
    () => new Set(editor && !editor.isDestroyed ? comments.filter(c => (!locate(editor.state.doc, c.quote, label) && !(isCorrection(c) && !c.quote)) || (c.kind === 'repeat' && !twoParagraphs(editor.state.doc, c, label))).map(c => c.id) : []),
    [editor, comments, label, doc?.content], // eslint-disable-line react-hooks/exhaustive-deps -- content stands in for editor.state
  )
  const written = doc?.content
  const copies = useMemo(() => {
    const read = i => inlineText(written.content[i], label)
    return repeatedBlocks(written, label).map(({ first, second }) => ({ id: `${read(first)}\n${read(second)}`, first, second, start: `“${read(second).split(/\s+/).slice(0, 14).join(' ')}…”` })).filter(c => !keptBoth.includes(c.id))
  }, [written, label, keptBoth])

  // Both paragraphs are read from the page as it is now, and checked again before one is removed.
  function compare(c) {
    if (!editor || editor.isDestroyed) return
    handOver.current?.()
    const now = editor.state.doc
    const pair = c.kind === 'repeat' ? twoParagraphs(now, c, label) : { first: c.first, second: c.second }
    const side = i => { const node = i < now.childCount ? now.child(i) : null; return node && { index: i, raw: node.textContent, text: inlineText(node.toJSON(), label), warning: removalWarning(now.toJSON(), i) } }
    const [first, second] = pair ? [side(pair.first), side(pair.second)] : []
    if (!first || !second) return
    setDialog({ twice: { first, second, why: c.kind === 'repeat' ? c.body : '', comment: c.kind === 'repeat' ? c.id : null, copy: c.kind === 'repeat' ? null : c.id } })
  }
  function keepOne({ first, second, comment }, side) {
    const gone = side === 'first' ? second : first
    setDialog(null)
    if (!removeParagraph(editor, gone.index, gone.raw)) { showToast('That paragraph has changed since, so nothing was removed'); return }
    if (comment) setComment(comment, null)
    setSheetOpen(false)
    showToast('Removed. Undo brings it back')
  }
  function keepBoth({ comment, copy }) {
    if (comment) setComment(comment, null)
    if (copy) setKeptBoth(all => [...all, copy])
    setDialog(null)
  }

  const request = (replacing = null) => ({
    section: key,
    title: section.title,
    text: textOf(section, replacing ? withoutSection(current(), replacing) : current()),
    ...(replacing && { replacing: textOf({}, sectionOf(current(), replacing).doc) }),
    others: sections.filter(s => s.key !== key && docs[s.key]?.content).map(s => ({ title: [s.number && nameOf(s), s.title].filter(Boolean).join(': '), text: textOf(s, docs[s.key].content) })).filter(o => o.text),
    student: { topic: state.validatedTopic || state.roughTopic, department: state.department, faculty: state.faculty, level: String(state.level ?? '') },
    plan: { method: state.chosenMethodology, question: section.question, points: section.points },
    // So a check can tell which citations the student typed themselves.
    known: citer(sources, sources.map(s => s.id), style).references.map(r => plainReference(r).slice(0, 1000)).slice(0, 400),
    references: typedReferences(docs[END_KEY]?.content).map(r => r.slice(0, 1000)).slice(0, 400),
  })
  const setReview = next => store.update(key, { title: section.title, comments: next })
  // A check can take half a minute, so what is there now is read when it lands.
  const newReview = next => setReview(afterCheck(store.docs[key]?.comments, next))
  // Reads the latest, because several fixes can be on their way at once.
  const setComment = (id, change) => {
    const now = store.docs[key]?.comments
    if (now?.items) setReview(change ? { ...now, items: now.items.map(c => (c.id === id ? { ...c, ...change } : c)) } : closeComment(now, id))
  }
  const passageFor = c => {
    const found = editor && !editor.isDestroyed ? passageAt(editor.state.doc, c.quote, label) : null
    return found && { passage: found.text, shown: found.shown, cites: found.cites, cited: found.cites.map(a => label(a.ids, a.named)) }
  }
  // "Fix this" in the Project Reviewer opens the chapter with that point beside it.
  const location = useLocation()
  const [fromReview, setFromReview] = useState(null) // id of the point they came to fix
  const reviewPoint = location.state?.reviewPoint
  useEffect(() => {
    if (!reviewPoint || !ready || !editor || params.get('section') !== key) return
    const added = withReviewPoint(store.docs[key]?.comments, reviewPoint, crypto.randomUUID())
    store.update(key, { title: section.title, comments: added.comments })
    setParams({ section: key }, { replace: true, state: null })
    requestAnimationFrame(() => {
      setFromReview(added.id)
      setActiveComment(added.id)
      setPanel('comments')
      setSheetOpen(true)
      requestAnimationFrame(() => document.getElementById(`comment-${added.id}`)?.scrollIntoView({ block: 'start' }))
    })
  }, [reviewPoint, ready, editor]) // eslint-disable-line react-hooks/exhaustive-deps -- once, when the chapter is on the page
  // The new wording as it will read on the page, and the papers it would add.
  function previewFix({ text, sources: papers, cites, lines = [] }) {
    const order = [...text.matchAll(/\[P(\d+)\]/g)].map(m => Number(m[1]))
    const { items, ids } = addSources(sources, papers)
    const next = citer(items, [...cited.split(',').filter(Boolean), ...ids], style)
    return {
      text: text.replace(/(?:\[P\d+\]\s*)+/g, group => `${next.label([...group.matchAll(/\d+/g)].map(m => ids[m[0] - 1]).join(','))}${/\s$/.test(group) ? ' ' : ''}`)
        .replace(/\[S(\d+)\]/g, (_, n) => (cites[n - 1] ? next.label(cites[n - 1].ids, cites[n - 1].named) : '')),
      papers: papers.map((p, i) => ({ title: p.title, line: lines[order.indexOf(i + 1)]?.quote, reference: plainReference(citer(items, [addSources([], [p]).ids[0]], style).references[0]), url: p.doi ? `https://doi.org/${p.doi}` : p.url })),
    }
  }
  function acceptFix(c) {
    if (!editor || editor.isDestroyed) return
    const { items, ids } = addSources(store.docs.sources?.content?.items ?? [], c.proposal.sources)
    if (!putFix(editor, { quote: c.quote, ...c.proposal }, ids, label)) {
      setComment(c.id, { proposal: undefined })
      showToast('You have changed that line since, so nothing was replaced')
      return
    }
    if (c.proposal.sources.length) saveSources(items)
    setComment(c.id, isCorrection(c) ? { proposal: undefined, done: true } : null)
    setSheetOpen(false)
    showToast('Changed. Undo brings your wording back')
  }
  function pickComment(id) {
    setActiveComment(id)
    setPanel('comments')
    const c = comments.find(x => x.id === id)
    const range = c && editor && locate(editor.state.doc, c.quote, label)
    if (range) { setSheetOpen(false); scrollToPos(editor, range.from) }
  }
  function pickFromText(id) {
    setActiveComment(id)
    setPanel('comments')
    setSheetOpen(true)
    requestAnimationFrame(() => document.getElementById(`comment-${id}`)?.scrollIntoView({ block: 'nearest' }))
  }

  const [pickedCite, setPickedCite] = useState(null)
  function pickCite(cite) {
    if (!cite) return
    setPickedCite({ ...cite, key })
    setPanel('sources')
    setSheetOpen(true)
    requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById('this-citation')?.scrollIntoView({ block: 'start' })))
  }

  // ── Corrections from their own supervisor ──
  async function sendCorrections(text) {
    handOver.current?.()
    const chapters = sections.map(s => ({ key: s.key, title: [s.number && nameOf(s), s.title].filter(Boolean).join(': '), text: textOf(s, store.docs[s.key]?.content) })).filter(c => c.text)
    const { student, plan } = request()
    const out = await askWorkspace({ mode: 'corrections', section: key, title: section.title, text: '', chapters, corrections: text, student, plan: { method: plan.method } })
    const placed = placeCorrections(out.corrections, k => store.docs[k]?.comments)
    const at = k => sections.find(s => s.key === k)
    placed.forEach(p => store.update(p.key, { title: at(p.key)?.title ?? '', comments: p.comments }))
    const total = placed.reduce((sum, p) => sum + p.added, 0)
    trackEvent('corrections_added', { corrections: total })
    if (total) showToast(total === 1 ? 'One correction added' : `${total} corrections added`)
    const order = sections.map(s => s.key)
    return { total, ignored: out.ignored, places: placed.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key)).map(p => [nameOf(at(p.key)), p.added]) }
  }
  function showCorrections() {
    const has = k => (store.docs[k]?.comments?.items ?? []).some(c => isCorrection(c) && !c.done)
    const first = has(key) ? key : sections.find(s => has(s.key))?.key
    if (first) open(first)
    setDialog(null)
    setPanel('comments')
    setSheetOpen(true)
  }

  // ── Drafts ──
  function putDraft(heading, { blocks, sources: papers, lines, flags }, replace) {
    const options = { replace, lines, flags, order: usualHeadings(section.title) }
    const { items, ids } = addSources(store.docs.sources?.content?.items ?? [], papers)
    if (papers.length) store.update('sources', { content: { ...store.docs.sources?.content, items } })
    if (editor && !editor.isDestroyed) { insertDraft(editor, { heading, blocks, ids, ...options }); return }
    // They moved to another chapter while it was being written.
    store.update(key, { title: section.title, content: addDraft(store.docs[key]?.content, heading, blocks, ids, options) }, { outside: true })
    showToast(`Your draft is ready in ${nameOf(section)}`)
  }

  // ── Sources ──
  const saveSources = items => store.update('sources', { content: { ...store.docs.sources?.content, items } })
  function addPaper(paper) {
    const { items, ids } = addSources(store.docs.sources?.content?.items ?? [], [paper])
    saveSources(items)
    return ids[0]
  }
  function cite(id) {
    if (!editor || editor.isDestroyed) return
    // The cursor starts at the very top, which is never where a citation goes.
    if (editor.state.selection.to <= 1) { setSheetOpen(false); showToast('First click the place in your chapter where it goes'); return }
    editor.commands.addCitation(id)
    trackEvent('citation_added')
    setSheetOpen(false)
    scrollToPos(editor, editor.state.selection.$from.before())
  }

  // ── Word ──
  const fileName = what => `${(what === 'all' ? state.validatedTopic || 'My project' : nameOf(section)).replace(/[^\w\s-]/g, '').trim().replace(/^(.{1,80})(?:\s.*)?$/s, '$1')}.docx`
  async function download(what) {
    handOver.current?.()
    const list = (what === 'all' ? sections : [section]).map(s => ({ ...s, content: isPageKey(s.key) ? holds(s.key) : store.docs[s.key]?.content })).filter(s => what !== 'all' || !isEmpty(s.content))
    // Numbered and lettered from what is in this file, so one chapter's references start at 1.
    const ids = [...list, ...(what === 'all' ? [...before, ...AFTER].map(s => ({ content: store.docs[s.key]?.content })) : [])].flatMap(s => citedIds(s.content))
    const words = citer(sources, ids, style)
    const end = what === 'all' ? store.docs[END_KEY]?.content : null
    const { toWord } = await import('../features/write/toWord')
    const blob = await toWord({
      sections: list, label: words.label, page, draw: drawPicture,
      references: allReferences(end, words.references, sources.filter(s => ids.includes(s.id)), style), front: end?.front ?? [], edited: store.docs,
      appendices: what !== 'all' ? [] : store.docs.appendices?.content ? splitAppendices(store.docs.appendices.content) : end?.appendices ?? [],
      cover: what === 'all' ? cover : null,
    })
    const url = URL.createObjectURL(blob)
    Object.assign(document.createElement('a'), { href: url, download: fileName(what) }).click()
    setTimeout(() => URL.revokeObjectURL(url), 10000)
    trackEvent('word_downloaded', { what: what === 'all' ? 'project' : 'chapter' })
  }
  async function readWord(file) {
    const { fromWord } = await import('../features/write/fromWord')
    const out = await fromWord(file, html => generateJSON(html, extensions()))
    const placed = placeImport(out.sections, sections, store.docs)
    return { ...out, sections: placed.parts, settings: placed.settings }
  }
  function importParts(parts, end, settings) {
    if (settings) saveChapters(settings)
    if (endWords(end)) {
      store.update(END_KEY, { title: 'References and appendices', content: end }, { outside: true })
      // A page they had typed on gives way to the one in the file they just brought in, like a chapter does.
      for (const page of [...BEFORE, ...AFTER]) {
        if (store.docs[page.key] && inImport(page.key, end)) store.update(page.key, { title: page.title, content: { type: 'doc', content: pageContent(page.key, {}, end, cover) } }, { outside: true })
      }
    }
    parts.forEach(p => store.update(p.key, { title: sections.find(s => s.key === p.key)?.title ?? p.title, content: p.content, comments: afterImport(store.docs[p.key]?.comments) }, { outside: true }))
    trackEvent('word_imported', { sections: parts.length })
    if (!parts.some(p => p.key === key)) open(parts[0].key)
    showToast(parts.length === 1 ? 'Imported' : `${parts.length} sections imported`)
  }

  // ── Splitting a chapter that holds more than itself ──
  const misplaced = section.number > 0 && section.number < 5 && Object.keys(suggestStarts(startLines(doc?.content), section.number)).some(what => Number(what) > 0)
  function splitChapter(out) {
    const coming = out.chapters.map(c => ({ key: c.key, title: c.title, content: c.content }))
    const { parts, settings } = placeImport(coming, sections, store.docs)
    if (parts.length < coming.length) { showToast('There is no room for another chapter, so nothing was moved'); return }
    const { stay, moved } = shareComments(store.docs[key]?.comments, parts, label)
    if (settings) saveChapters(settings)
    // Where it is going is saved first, so nothing is ever only on its way.
    for (const p of parts) {
      const there = store.docs[p.key]
      const comments = moved[p.key] ? { ...there?.comments, items: [...(there?.comments?.items ?? []), ...moved[p.key]] } : there?.comments ?? {}
      store.update(p.key, { title: sections.find(s => s.key === p.key)?.title ?? p.title, content: joinOn(there?.content, p.content), comments }, { outside: true })
    }
    const end = store.docs[END_KEY]?.content ?? { front: [], references: [], appendices: [] }
    // An Appendices page they have typed on is the one that gets downloaded.
    const page = store.docs.appendices?.content
    if (out.appendices.length && page) store.update('appendices', { title: 'Appendices', content: joinOn(page, appendixDoc(out.appendices)) }, { outside: true })
    const front = out.front.content
    if (front.length || out.references.length || (out.appendices.length && !page)) {
      store.update(END_KEY, { title: 'References and appendices', content: { ...end, front: [...(end.front ?? []), ...front], references: [...(end.references ?? []), ...out.references], appendices: [...(end.appendices ?? []), ...(page ? [] : out.appendices)] } }, { outside: true })
    }
    store.update(key, { title: section.title, content: out.stay, comments: stay }, { outside: true })
    setDialog(null)
    showToast('Moved. Check each chapter from the list')
  }

  // ── Chapters and sections ──
  const saveChapters = ({ chapters, removed }) => store.update('settings', { content: { ...store.docs.settings?.content, chapters, removed } })
  function changeChapters(next, to) {
    setDialog(null)
    if (!next) return
    saveChapters(next)
    if (to ?? next.key) open(to ?? next.key)
  }
  // What each "Move" button does, or nothing when there is nowhere to go.
  const chapterMove = by => { const next = moveChapter(sections, docs, key, by); return next && (() => saveChapters(next)) }
  const pageMove = by => { const order = movePage(docs, key, by); return order && (() => store.update('settings', { content: { ...store.docs.settings?.content, pageOrder: order } })) }
  function addSection(title) {
    setDialog(null)
    if (!editor || editor.isDestroyed) return
    const at = editor.state.doc.content.size
    editor.chain().insertContentAt(at, [{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: title }] }, { type: 'paragraph' }]).focus('end').scrollIntoView().run()
  }
  function removeSection({ start, end }) {
    setDialog(null)
    if (!editor || editor.isDestroyed) return
    const positions = []
    editor.state.doc.forEach((_, pos) => positions.push(pos))
    editor.commands.deleteRange({ from: positions[start], to: positions[end] ?? editor.state.doc.content.size })
    showToast('Removed. Undo brings it back')
  }

  // On a phone, stop the page behind the panel from scrolling.
  useEffect(() => {
    if (!sheetOpen) return
    const close = e => { if (e.key === 'Escape') setSheetOpen(false) }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [sheetOpen])

  if (loadError) return <FullPageLoadError onRetry={retryLoad} stepName="write" />
  if (isLoading || !onboardingResolved) return <AppShellSkeleton />
  if (!isOnboarded) return <Navigate to="/start" replace />
  if (!projectId) return <Navigate to="/dashboard" replace />
  if (!ready) return <AppShellSkeleton />

  const openStep = index => {
    sessionStorage.setItem('intentional_app_entry', 'true')
    navigateStep(index)
    navigate('/app')
  }
  function closeImport(imported) {
    setDialog(imported && correctNext ? 'corrections' : null)
    setCorrectNext(false)
    if (params.has('start')) setParams({}, { replace: true })
  }
  const runs = stepKey => ({ over: isOverLimit(stepKey), left: getRemainingRuns(stepKey), limit: resolveLimit(stepKey, features) })
  const words = countWords(shown)
  const headings = docHeadings(shown)
  const numbers = headingNumbers(headings, section.number)
  const sectionNames = [...new Set([...headings.map(h => h.text.trim()), ...usualHeadings(section.title)])].filter(Boolean)
  const missing = missingSections(shown, section.title)
  const clash = Object.keys(conflicts)[0]

  const goToHeading = index => {
    let seen = -1
    editor?.state.doc.forEach((node, pos) => { if (node.type.name === 'heading' && ++seen === index) scrollToPos(editor, pos) })
  }

  return (
    <div className="wr" style={{ '--page-font': `'${page.font}', 'Tinos', serif`, '--page-size': `${page.size / 12 * 1.0625}rem`, '--page-line': 1.15 + (page.spacing - 1) * 0.75 }}>
      <a href="#chapter" className="skip-to-content">Skip to your writing</a>
      <header className="wr-head">
        <Link to="/dashboard" className="wr-head__back" aria-label="Back to my project">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4l-6 6 6 6" /></svg>
          <span>My project</span>
        </Link>
        <p className="wr-head__topic">{state.validatedTopic || state.roughTopic || 'Your project'}</p>
        <p className={`wr-status is-${status}`} role="status"><span>{STATUS[status]}</span></p>
        <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={() => setDialog('import')}>Import</button>
        <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={() => { handOver.current?.(); setDialog('download') }}>Download</button>
      </header>

      <div className="wr-body">
        <nav className="wr-nav" aria-label="Chapters">
          <ol>
            {everything.map(s => {
              const count = countWords(holds(s.key))
              const group = s.key === before[0].key ? 'Before Chapter One' : s.key === 'abstract' ? 'Your project' : s.key === AFTER[0].key ? 'After the references' : null
              return (
                <Fragment key={s.key}>
                {s.key === 'abstract' && <li><button type="button" className="wr-nav__add" onClick={() => setDialog('newPage')}>+ Add a page</button></li>}
                {group && <li className="wr-nav__group">{group}</li>}
                <li>
                  <button type="button" aria-current={s.key === key ? 'page' : undefined} onClick={() => open(s.key)}>
                    <b>{s.number ? `${s.number}. ${s.title}` : s.title}</b>
                    <span>{stillFromFile(s.key, docs, docs[END_KEY]?.content) ? 'From your file' : count === 0 ? 'Not started' : isPageKey(s.key) && !docs[s.key]?.content ? 'Ready to fill in' : s.target ? `${count.toLocaleString()} of ${s.target.toLocaleString()} words` : `${count.toLocaleString()} words`}</span>
                    {s.target > 0 && count > 0 && <i style={{ transform: `scaleX(${Math.min(1, count / s.target)})` }} />}
                  </button>
                  {s.key === key && headings.some(h => h.text.trim()) && (
                    <ul>{headings.map((h, i) => h.text.trim() && <li key={i} className={`is-l${h.level}`}><button type="button" onClick={() => goToHeading(i)}>{numbers[i] ? `${numbers[i]} ` : ''}{h.text}</button></li>)}</ul>
                  )}
                </li>
                {s.number === sections.length - 1 && s.number < MAX_CHAPTERS && <li><button type="button" className="wr-nav__add" onClick={() => setDialog('newChapter')}>+ Add a chapter</button></li>}
                </Fragment>
              )
            })}
          </ol>
        </nav>

        <main className="wr-main" id="chapter">
          <div className="wr-pick">
            <label className="sr-only" htmlFor="chapter-pick">Chapter</label>
            <select id="chapter-pick" value={key} onChange={e => (e.target.value === 'add' ? setDialog('newPage') : e.target.value === 'addChapter' ? setDialog('newChapter') : open(e.target.value))}>
              {everything.map(s => <option key={s.key} value={s.key}>{s.number ? `${s.number}. ${s.title}` : s.title}</option>)}
              <option value="add">+ Add a page</option>
              {sections.length - 1 < MAX_CHAPTERS && <option value="addChapter">+ Add a chapter</option>}
            </select>
          </div>
          {editor && !editor.isDestroyed && (
            <Toolbar
              editor={editor} onChart={() => setDialog({ figure: null, pos: null })} onPage={() => setDialog('page')}
              onPicture={file => editor.storage.figure.onPicture(file)} onEquation={() => setDialog('equation')}
              onCaption={() => setDialog({ caption: tableAt(editor) })}
            />
          )}
          <div className="wr-scroll">
            {status === 'device' && <p className="fy-note wr-warn wr-bar">Your writing is saved in this browser, not in your account yet. Download a copy before you change device or clear your browser.</p>}
            {hasDraft(doc?.content) && editor && (
              <div className="fy-note wr-bar wr-bar--draft">
                <p><b>The shaded text is an AI draft.</b> Click a citation to see what its paper says, check the facts, and put it in your own words.</p>
                <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={() => editor.commands.removeDrafts()}>Remove it</button>
                <button type="button" className="fy-btn fy-btn--blue fy-btn--small" disabled={doubts.length > 0} aria-describedby={doubts.length > 0 ? 'wr-doubt' : undefined} onClick={() => editor.commands.acceptDrafts()}>I have checked it</button>
              </div>
            )}
            {doubts.length > 0 && editor && (
              <div className="fy-note wr-bar wr-warn wr-doubt" id="wr-doubt" role="group" aria-label="Highlighted lines">
                <p><b>{doubts.length === 1 ? 'One highlighted line for you to decide on' : `${doubts.length} highlighted lines for you to decide on`}</b></p>
                <p className="wr-doubt__line">{doubts[0].text}</p>
                <p>{doubts[0].why}</p>
                <div>
                  <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={() => decide(editor, 'show')}>Show it</button>
                  <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={() => decide(editor, 'keep')}>Keep it</button>
                  <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={() => decide(editor, 'remove')}>Remove it</button>
                </div>
                <p className="fy-small">You can also change the line yourself, then choose Keep it.</p>
              </div>
            )}
            {own && <p className="wr-own"><button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={() => setDialog('ownPage')}>Rename, move or remove this page</button></p>}
            <article className="wr-page">
              {key !== 'titlepage' && <h1>{section.number && <span>{chapterLabel(section.number)}</span>}{section.title}</h1>}
              {!isPage && isEmpty(doc?.content) && (
                <div className="wr-start">
                  {usualHeadings(section.title).length > 0 && <button type="button" className="fy-btn fy-btn--blue fy-btn--small" onClick={() => store.update(key, { title: section.title, content: headingsDoc(section.title) }, { outside: true })}>Start with the usual headings</button>}
                  <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={() => setDialog('import')}>Bring in my Word file</button>
                </div>
              )}
              <ChapterEditor
                key={`${key}:${revs[key] ?? 0}:${isPage && !doc?.content ? revs[END_KEY] ?? 0 : ''}`}
                section={section} content={isPage ? shown : doc?.content} label={label}
                comments={openComments} activeComment={activeComment} onPickComment={pickFromText} onPickCite={pickCite}
                onChange={content => store.update(key, { title: section.title, content })} onReady={editorReady}
              />
            </article>
            {misplaced && <p className="wr-own fy-small fy-muted">It looks like a later chapter is in here too. Use “Split into chapters” below.</p>}
            {section.number && (
              <div className="wr-edit">
                {section.number < 5 && words > 0 && <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={() => { handOver.current?.(); setDialog({ toSplit: current() }) }}>Split into chapters</button>}
                <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={() => setDialog('addSection')}>Add a section</button>
                {headings.length > 0 && <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={() => { handOver.current?.(); setDialog({ cut: headingSections(current()) }) }}>Delete a section</button>}
                <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={() => setDialog('chapter')}>Rename, move or delete chapter</button>
              </div>
            )}
            <p className="wr-count">{isPage
              ? `${PAGE_HINTS[key] ?? 'Change anything you like.'} It goes into your whole project download. Clear the page to leave it out.`
              : `${words.toLocaleString()} ${words === 1 ? 'word' : 'words'}${section.target ? `, aim for about ${section.target.toLocaleString()}` : ''}`}</p>
          </div>
        </main>

        {sheetOpen && <div className="wr-shade" onClick={() => setSheetOpen(false)} aria-hidden="true" />}
        <aside className={`wr-side${sheetOpen ? ' is-open' : ''}`} aria-label="Help with this chapter">
          <div className="wr-tabs" role="group" aria-label="Help">
            {PANELS.map(([id, name]) => (
              <button key={id} type="button" aria-pressed={panel === id} onClick={() => { setSheetOpen(!(sheetOpen && panel === id)); setPanel(id) }}>
                {name}{id === 'comments' && openComments.length + copies.length > 0 && <span>{openComments.length + copies.length}</span>}
              </button>
            ))}
          </div>
          <div className="wr-side__body">
            {/* Kept in place while hidden, so a check or a draft in progress isn't lost. */}
            {isPage && panel !== 'sources' && <p className="fy-small fy-muted">The Supervisor, drafts and plan work on your abstract and chapters. This page is yours to write.</p>}
            <div hidden={isPage || panel !== 'comments'}><SupervisorPanel key={key} words={words} review={review} stale={stale} active={activeComment} onPick={pickComment} onReview={newReview} onPaste={() => setDialog('corrections')} onDraft={() => setPanel('draft')} request={request} runs={runs('chapter_check')} fixRuns={runs('comment_fix')} features={features} passageFor={passageFor} onComment={setComment} previewFix={previewFix} onAccept={acceptFix} copies={copies} onCompare={compare} fixNow={fromReview} onBackToReview={fromReview ? () => { handOver.current?.(); openStep(3) } : null} /></div>
            <div hidden={isPage || panel !== 'draft'}><DraftPanel key={key} headings={sectionNames} chapter={{ words, target: section.target }} missing={missing} inSection={heading => sectionOf(doc?.content, heading)} results={/result|finding|discussion|presentation|testing/i.test(section.title)} onDraft={putDraft} request={request} runs={runs('chapter_draft')} features={features} /></div>
            <div hidden={panel !== 'sources'}><SourcesPanel picked={pickedCite?.key === key ? pickedCite : null} onUnpick={() => setPickedCite(null)} sources={sources} style={style} cited={cited} found={state.literatureMap?.papers} onStyle={citation => store.update('settings', { content: { ...docs.settings?.content, citation } })} onCite={cite} onAdd={addPaper} onChange={saveSources} /></div>
            <div hidden={isPage || panel !== 'plan'}><PlanPanel section={section} student={{ faculty: state.faculty, department: state.department }} hasPlan={Boolean(planned?.length)} method={{ chosen: state.chosenMethodology, watchOut: state.methodology?.watch_out }} themes={state.literatureMap?.thematic_areas?.map(t => t.theme)} onOpenStep={openStep} /></div>
          </div>
        </aside>
      </div>

      {dialog?.toSplit && <SplitDialog doc={dialog.toSplit} current={section.number} nameAt={chapterLabel} hasWriting={n => countWords(docs[n ? sections.find(s => s.number === n)?.key : 'abstract']?.content) > 0} onSplit={splitChapter} onClose={() => setDialog(null)} />}
      {dialog === 'download' && <DownloadDialog kept={endWords(docs[END_KEY]?.content)} section={section} warnings={Object.fromEntries([...[...before, ...AFTER].map(s => [s.key, leftToDo(holds(s.key), s.title)]), ...sections.map(s => [s.key, leftToDo(docs[s.key]?.content, nameOf(s), s.title, (docs[s.key]?.comments?.items ?? NO_SOURCES).filter(c => c.kind === 'repeat' && !(s.key === key && stale.has(c.id))).length, (docs[s.key]?.comments?.items ?? NO_SOURCES).filter(c => isCorrection(c) && !c.done).length)])])} onDownload={download} onClose={() => setDialog(null)} />}
      {dialog === 'import' && <ImportDialog section={section} docs={docs} onRead={readWord} onImport={importParts} onClose={closeImport} />}
      {dialog === 'corrections' && <CorrectionsDialog hasWriting={sections.some(s => countWords(docs[s.key]?.content) > 0)} onSend={sendCorrections} onImport={() => { setCorrectNext(true); setDialog('import') }} onShow={showCorrections} onClose={() => setDialog(null)} runs={runs('supervisor_corrections')} features={features} />}
      {dialog?.twice && <RepeatDialog first={dialog.twice.first} second={dialog.twice.second} why={dialog.twice.why} onKeep={side => keepOne(dialog.twice, side)} onBoth={() => keepBoth(dialog.twice)} onClose={() => setDialog(null)} />}
      {dialog === 'newPage' && <OwnPageDialog onClose={() => setDialog(null)} onSave={title => {
        const next = nextPageKey(store.docs)
        setDialog(null)
        if (!next) { showToast('That is as many pages as a project can have'); return }
        store.update(next, { title, content: EMPTY_DOC, comments: {} }, { outside: true })
        open(next)
      }} />}
      {dialog === 'ownPage' && own && <OwnPageDialog page={section} onUp={pageMove(-1)} onDown={pageMove(1)} onClose={() => setDialog(null)}
        onSave={title => { store.update(key, { title, content: shown }); setDialog(null) }}
        onRemove={() => { setDialog(null); open('abstract'); store.update(key, { title: '', content: EMPTY_DOC }, { outside: true }) }} />}
      {dialog === 'newChapter' && <ChapterDialog removed={docs.settings?.content?.removed} onClose={() => setDialog(null)}
        onSave={title => changeChapters(addChapter(sections, store.docs, title))}
        onRestore={n => changeChapters(restoreChapter(sections, store.docs, n))} />}
      {dialog === 'chapter' && section.number && <ChapterDialog chapter={section} last={sections.length <= 2} onUp={chapterMove(-1)} onDown={chapterMove(1)} onClose={() => setDialog(null)}
        onSave={title => { changeChapters(renameChapter(sections, store.docs, key, title)); if (store.docs[key]) store.update(key, { title }) }}
        onDelete={() => changeChapters(removeChapter(sections, store.docs, key), 'abstract')} />}
      {dialog === 'addSection' && <AddSectionDialog onSave={addSection} onClose={() => setDialog(null)} />}
      {dialog?.cut && <RemoveSectionDialog sections={dialog.cut} onRemove={removeSection} onClose={() => setDialog(null)} />}
      {dialog === 'page' && <PageDialog page={page} onSave={next => store.update('settings', { content: { ...docs.settings?.content, page: next } })} onClose={() => setDialog(null)} />}
      {dialog?.shot && <CaptionDialog kind="Figure" src={dialog.shot} onClose={() => setDialog(null)} onSave={caption => { trackEvent('picture_added'); editor?.commands.putBlock({ type: 'picture', attrs: { src: dialog.shot, alt: caption, caption } }); setDialog(null) }} />}
      {dialog?.caption !== undefined && editor?.state.doc.nodeAt(dialog.caption) && (() => {
        const node = editor.state.doc.nodeAt(dialog.caption)
        const table = node.type.name === 'table'
        const save = caption => { editor.commands.command(({ tr }) => { tr.setNodeAttribute(dialog.caption, 'caption', caption); return true }); setDialog(null) }
        const remove = () => {
          if (table) return save(null)
          editor.commands.deleteRange({ from: dialog.caption, to: dialog.caption + node.nodeSize })
          setDialog(null)
        }
        return <CaptionDialog kind={table ? 'Table' : 'Figure'} value={node.attrs.caption} onSave={save} onRemove={!table || node.attrs.caption != null ? remove : undefined} onClose={() => setDialog(null)} />
      })()}
      {dialog === 'equation' && <EquationDialog onClose={() => setDialog(null)} onSave={text => { editor?.chain().focus().insertContent({ type: 'equation', attrs: { xml: toOmml(text), text } }).run(); setDialog(null) }} />}
      {dialog?.figure !== undefined && (
        <FigureDialog
          figure={dialog.figure} onClose={() => setDialog(null)}
          onSave={figure => { if (!dialog.figure) trackEvent('figure_added'); editor?.commands.putFigure(figure, dialog.pos) }}
          onDelete={() => editor?.commands.deleteRange({ from: dialog.pos, to: dialog.pos + 1 })}
        />
      )}
      {clash && <ConflictDialog section={everything.find(s => s.key === clash) ?? { key: clash, title: 'This section' }} mine={docs[clash]} theirs={conflicts[clash]} onChoose={choice => store.resolve(clash, choice)} />}
    </div>
  )
}
