import { draftPlace, draftSection } from './doc.js'

/** Adds a drafted section to the open chapter, as one step the student can undo. */
export function insertDraft(editor, { heading, blocks, ids }) {
  const { doc } = editor.state
  const list = []
  doc.forEach((node, pos) => list.push({ type: node.type.name, level: node.attrs.level, text: node.textContent, pos }))
  const at = i => list[i]?.pos ?? doc.content.size
  const { from, to, level } = draftPlace(list, heading)
  const start = at(from)
  editor.chain().insertContentAt({ from: start, to: at(to) }, draftSection(heading, blocks, ids, level)).run()
  scrollToPos(editor, start)
}

export function scrollToPos(editor, pos) {
  const at = editor.view.domAtPos(Math.min(pos + 1, editor.state.doc.content.size))
  const el = at.node.nodeType === 1 ? at.node : at.node.parentElement
  el?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
}
