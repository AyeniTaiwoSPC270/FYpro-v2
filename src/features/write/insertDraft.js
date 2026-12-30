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
  editor.chain().insertContentAt({ from: start, to: at(to) }, [...draftSection(heading, blocks, ids, place, options.lines), ...kept]).run()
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

export function scrollToPos(editor, pos) {
  const at = editor.view.domAtPos(Math.min(pos + 1, editor.state.doc.content.size))
  const el = at.node.nodeType === 1 ? at.node : at.node.parentElement
  el?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
}
