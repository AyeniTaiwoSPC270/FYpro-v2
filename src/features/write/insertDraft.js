import { draftInline, draftPlace, draftSection, isOwnFigure } from './doc.js'
import { passageAt } from './extensions'

/** Adds a drafted section to the open chapter, as one step the student can undo. */
export function insertDraft(editor, { heading, blocks, ids, ...options }) {
  const { doc } = editor.state
  const list = []
  doc.forEach((node, pos) => list.push({ type: node.type.name, level: node.attrs.level, text: node.textContent, pos }))
  const at = i => list[i]?.pos ?? doc.content.size
  const place = draftPlace(list, heading, options)
  const { from, to } = place
  const start = at(from)
  const kept = list.slice(from, to).filter(b => isOwnFigure(b.type)).map(b => doc.nodeAt(b.pos).toJSON())
  editor.chain().insertContentAt({ from: start, to: at(to) }, [...draftSection(heading, blocks, ids, place, options.lines, options.flags), ...kept]).run()
  scrollToPos(editor, start)
}

/** Puts new wording in place of the passage it was written for. False if the student has changed that passage since. */
export function putFix(editor, { quote, passage, text, lines = [] }, ids, label) {
  const now = passageAt(editor.state.doc, quote, label)
  if (now?.text !== passage) return false
  editor.chain().insertContentAt({ from: now.from, to: now.to }, draftInline(text, ids, now.cites, [...lines])).run()
  scrollToPos(editor, now.from - 1)
  return true
}

/** Takes one top-level paragraph out. False if it no longer reads the way the student saw it. */
export function removeParagraph(editor, index, text) {
  const { doc } = editor.state
  const node = index < doc.childCount ? doc.child(index) : null
  if (node?.type.name !== 'paragraph' || node.textContent !== text) return false
  let from = 0
  for (let i = 0; i < index; i++) from += doc.child(i).nodeSize
  editor.chain().deleteRange({ from, to: from + node.nodeSize }).run()
  scrollToPos(editor, Math.min(from, editor.state.doc.content.size - 1))
  return true
}

/** The editor's own places for the sentences openDoubts lists, in the same order. */
function doubtPlaces(doc) {
  const found = []
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true
    let last = null
    node.forEach((child, offset) => {
      const why = child.marks.find(m => m.type.name === 'doubt')?.attrs.why
      if (why === undefined) { last = null; return }
      const from = pos + 1 + offset
      if (last?.why === why) last.to = from + child.nodeSize
      else found.push(last = { why, from, to: from + child.nodeSize })
    })
    return false
  })
  return found
}

/** Deals with the first highlighted sentence: 'show', 'keep' or 'remove'. */
export function decide(editor, what) {
  const place = doubtPlaces(editor.state.doc)[0]
  if (!place) return
  if (what === 'show') { scrollToPos(editor, place.from - 1); return }
  if (what === 'keep') { editor.chain().command(({ tr, state }) => { tr.removeMark(place.from, place.to, state.schema.marks.doubt); return true }).run(); return }
  const { doc } = editor.state
  const at = doc.resolve(place.from)
  const spaceAfter = doc.textBetween(place.to, Math.min(place.to + 1, at.end())) === ' '
  const rest = doc.textBetween(at.start(), place.from) + doc.textBetween(place.to, at.end(), ' ', ' ')
  // A paragraph or list item that held only this goes with it.
  let depth = at.depth
  while (depth > 1 && at.node(depth - 1).childCount === 1) depth--
  if (rest.trim()) editor.chain().deleteRange({ from: place.from, to: place.to + (spaceAfter ? 1 : 0) }).run()
  else editor.chain().deleteRange({ from: at.before(depth), to: at.after(depth) }).run()
}

export function scrollToPos(editor, pos) {
  const at = editor.view.domAtPos(Math.min(pos + 1, editor.state.doc.content.size))
  const el = at.node.nodeType === 1 ? at.node : at.node.parentElement
  el?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
}
