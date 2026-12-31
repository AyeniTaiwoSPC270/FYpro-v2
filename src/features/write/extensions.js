// What the editor understands, beyond ordinary text: section numbers, citations,
// AI-draft marking and the Supervisor's highlights.
import { Extension, Mark, Node, mergeAttributes } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import StarterKit from '@tiptap/starter-kit'
import TextAlign from '@tiptap/extension-text-align'
import Highlight from '@tiptap/extension-highlight'
import { TextStyle, Color } from '@tiptap/extension-text-style'
import { TableKit } from '@tiptap/extension-table'
import { Placeholder } from '@tiptap/extensions'
import { findQuote, sentenceRange } from '../../../api/_lib/quote.js'
import { cleanFigure, EMPTY_FIGURE } from './chart.js'
import { captionLine, numbered } from './doc.js'
import { headingNumbers } from './doc.js'
import { figureElement } from './drawFigure.js'

// ── Citations ────────────────────────────────────────────────────────────────
// Only the paper ids are stored. The words come from the source list, so changing
// style or fixing a source updates every place it is cited.
// `lines` keeps the paper's own words behind a citation FYPro made: { [id]: { quote, inside } }.

const readLines = el => { try { return JSON.parse(el.dataset.lines) } catch { return null } }

export const Cite = Node.create({
  name: 'cite',
  group: 'inline',
  inline: true,
  atom: true,
  addStorage: () => ({ label: () => '', views: new Set(), onPick: () => {} }),
  addAttributes: () => ({
    ids: { default: '', parseHTML: el => el.dataset.cite, renderHTML: a => ({ 'data-cite': a.ids }) },
    lines: { default: null, parseHTML: readLines, renderHTML: a => (a.lines ? { 'data-lines': JSON.stringify(a.lines) } : {}) },
    named: { default: false, parseHTML: el => el.hasAttribute('data-named'), renderHTML: a => (a.named ? { 'data-named': '' } : {}) }, // Obi (2021), not (Obi, 2021)
  }),
  parseHTML: () => [{ tag: 'span[data-cite]' }],
  renderHTML({ node, HTMLAttributes }) {
    return ['span', mergeAttributes({ class: 'wr-cite' }, HTMLAttributes), this.storage.label(node.attrs.ids, node.attrs.named)]
  },
  renderText({ node }) { return this.storage.label(node.attrs.ids, node.attrs.named) },
  addNodeView() {
    return ({ node, getPos }) => {
      const dom = document.createElement('span')
      dom.className = 'wr-cite'
      dom.onclick = e => { e.stopPropagation(); this.storage.onPick(getPos()) } // not the comment it may sit in
      let { ids, named } = node.attrs
      const draw = () => { dom.textContent = this.storage.label(ids, named) }
      draw()
      this.storage.views.add(draw)
      return {
        dom,
        update: next => { if (next.type.name !== 'cite') return false; ({ ids, named } = next.attrs); draw(); return true },
        destroy: () => this.storage.views.delete(draw),
      }
    }
  },
  addKeyboardShortcuts() {
    return { Enter: () => { const { node, from } = this.editor.state.selection; if (node?.type.name !== 'cite') return false; this.storage.onPick(from); return true } }
  },
  addCommands: () => ({
    // Next to another citation, join it: "(Obi, 2021; Musa, 2020)".
    addCitation: id => ({ state, chain }) => {
      const { selection } = state
      const chosen = selection.node?.type.name === 'cite'
      const before = chosen ? selection.node : selection.$from.nodeBefore
      if (before?.type.name === 'cite') {
        const ids = before.attrs.ids.split(',')
        if (ids.includes(id)) return true
        const pos = selection.from - (chosen ? 0 : 1)
        return chain().command(({ tr }) => { tr.setNodeAttribute(pos, 'ids', [...ids, id].join(',')); return true }).run()
      }
      const gap = before?.isText && !/\s$/.test(before.text) ? [{ type: 'text', text: ' ' }] : []
      const after = /^\w/.test(selection.$to.nodeAfter?.text ?? '') ? [{ type: 'text', text: ' ' }] : []
      return chain().focus().insertContent([...gap, { type: 'cite', attrs: { ids: id } }, ...after]).run()
    },
  }),
})

export function setCiteLabel(editor, label) {
  editor.storage.cite.label = label
  editor.storage.cite.views.forEach(draw => draw())
}

export function setCitePick(editor, onPick) {
  editor.storage.cite.onPick = onPick
}

// ── Charts and tables of figures ──────────────────────────────────────────────
// Only the student's numbers are stored. The drawing, percentages and "Table 4.1" are worked out.

const readFigure = el => { try { return cleanFigure(JSON.parse(el.dataset.figure)) ?? EMPTY_FIGURE } catch { return EMPTY_FIGURE } }

// After the paragraph the cursor is in, or at the end if they haven't clicked anywhere.
function after({ selection: { $to, to }, doc }) {
  return to <= 1 ? doc.content.size : $to.depth ? $to.after(1) : to
}

export const Figure = Node.create({
  name: 'figure',
  group: 'block',
  atom: true,
  addOptions: () => ({ chapter: null }),
  // The page sets these: a chart or a caption to edit, or a picture pasted in.
  addStorage: () => ({ onEdit: () => {}, onCaption: () => {}, onPicture: () => {} }),
  addAttributes: () => ({ figure: { default: EMPTY_FIGURE, parseHTML: readFigure, renderHTML: a => ({ 'data-figure': JSON.stringify(a.figure) }) } }),
  parseHTML: () => [{ tag: 'div[data-figure]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', HTMLAttributes],
  addNodeView() {
    return ({ node, decorations, getPos }) => {
      const dom = document.createElement('div')
      dom.className = 'wr-figure'
      const edit = Object.assign(document.createElement('button'), { type: 'button', className: 'fy-btn fy-btn--line fy-btn--small', textContent: 'Edit' })
      let figure = null
      let shown = ''
      const draw = (next, decos) => {
        figure = cleanFigure(next.attrs.figure) ?? EMPTY_FIGURE
        const { table, chart } = decos.find(d => d.spec.figure)?.spec ?? {}
        // Drawing again while the button is pressed would lose the click.
        const now = JSON.stringify([figure, table, chart])
        if (now === shown) return
        shown = now
        dom.replaceChildren(figureElement(figure, { table, chart, width: innerWidth < 860 ? 400 : undefined }), edit)
      }
      edit.onclick = () => this.storage.onEdit(getPos(), figure)
      draw(node, decorations)
      return { dom, stopEvent: e => e.target === edit, ignoreMutation: () => true, update: (next, decos) => { if (next.type.name !== 'figure') return false; draw(next, decos); return true } }
    }
  },
  addProseMirrorPlugins() {
    const key = new PluginKey('figureNumbers')
    const storage = this.storage
    // Charts, captioned pictures and captioned tables share one set of numbers.
    const number = doc => {
      const list = numbered(doc, this.options.chapter)
      const found = []
      let i = 0
      doc.descendants((node, pos) => {
        if (node !== list[i]?.node) return
        const { table, chart } = list[i++]
        if (node.type.name !== 'table') { found.push(Decoration.node(pos, pos + node.nodeSize, {}, { figure: true, table, chart })); return }
        const text = captionLine('Table', table, node.attrs.caption)
        found.push(Decoration.widget(pos, (view, getPos) => {
          const button = Object.assign(document.createElement('button'), { type: 'button', className: 'wr-caption', textContent: text, title: 'Change this caption', contentEditable: 'false' })
          button.onclick = () => storage.onCaption(getPos())
          return button
        }, { side: -1, key: `caption-${pos}-${text}`, stopEvent: () => true }))
      })
      return DecorationSet.create(doc, found)
    }
    return [new Plugin({
      key,
      state: { init: (_, state) => number(state.doc), apply: (tr, old) => (tr.docChanged ? number(tr.doc) : old) },
      props: { decorations: state => key.getState(state) },
    })]
  },
  addCommands: () => ({
    putFigure: (figure, pos = null) => ({ state, tr, chain }) => {
      if (pos !== null) { tr.setNodeAttribute(pos, 'figure', figure); return true }
      return chain().insertContentAt(after(state), { type: 'figure', attrs: { figure } }).run()
    },
    putBlock: node => ({ state, chain }) => chain().insertContentAt(after(state), node).run(),
  }),
})

// ── What an imported Word file can hold ───────────────────────────────────────
// Kept so that a chapter comes back out of the editor the way it went in.

const raised = (name, tag, find, other) => Mark.create({
  name,
  excludes: `${name} ${other}`,
  parseHTML: () => [{ tag: find }],
  renderHTML: ({ HTMLAttributes }) => [tag, HTMLAttributes, 0],
})
export const Superscript = raised('superscript', 'sup', 'sup:not([data-footnote])', 'subscript')
export const Subscript = raised('subscript', 'sub', 'sub', 'superscript')

const held = (name, fallback) => ({ default: fallback, parseHTML: el => el.getAttribute(`data-${name}`) ?? fallback, renderHTML: a => ({ [`data-${name}`]: a[name] }) })

// An empty caption still counts: the picture is numbered. No caption at all is left alone.
const caption = { default: null, parseHTML: el => el.getAttribute('data-caption'), renderHTML: a => (a.caption == null ? {} : { 'data-caption': a.caption }) }

export const TableCaption = Extension.create({
  name: 'tableCaption',
  addGlobalAttributes: () => [{ types: ['table'], attributes: { caption } }],
})

const images = list => [...(list ?? [])].filter(f => f.type.startsWith('image/'))

export const Picture = Node.create({
  name: 'picture',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ src: { default: '' }, alt: { default: '' }, width: { default: null }, height: { default: null }, caption }),
  // Only pictures held in the chapter itself. A pasted web address would call another site every time it is opened.
  parseHTML: () => [{ tag: 'img[src^="data:image/"]' }],
  renderHTML: ({ HTMLAttributes }) => ['img', mergeAttributes({ class: 'wr-picture' }, HTMLAttributes)],
  addNodeView() {
    return ({ node, decorations, getPos, editor }) => {
      const dom = document.createElement('div')
      dom.className = 'wr-shot'
      const img = Object.assign(document.createElement('img'), { className: 'wr-picture' })
      const button = Object.assign(document.createElement('button'), { type: 'button' })
      button.onclick = () => editor.storage.figure.onCaption(getPos())
      const draw = (next, decos) => {
        const number = decos.find(d => d.spec.figure)?.spec.chart
        img.src = next.attrs.src
        img.alt = next.attrs.alt || next.attrs.caption || ''
        button.className = number ? 'wr-caption' : 'wr-caption wr-caption--add'
        button.textContent = number ? captionLine('Figure', number, next.attrs.caption) : 'Add a caption'
      }
      draw(node, decorations)
      dom.append(img, button)
      return { dom, stopEvent: e => e.target === button, ignoreMutation: () => true, update: (next, decos) => { if (next.type.name !== 'picture') return false; draw(next, decos); return true } }
    }
  },
  // A screenshot pasted or dropped in goes through the same steps as one picked from the phone.
  addProseMirrorPlugins() {
    const take = (event, data) => {
      const [file] = images(data?.files)
      // Text copied from Word carries a picture of itself, which isn't wanted.
      if (!file || data.getData('text/plain')) return false
      event.preventDefault()
      this.editor.storage.figure.onPicture(file)
      return true
    }
    return [new Plugin({ props: { handlePaste: (view, event) => take(event, event.clipboardData), handleDrop: (view, event) => take(event, event.dataTransfer) } })]
  },
})

export const Equation = Node.create({
  name: 'equation',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({ xml: held('xml', ''), text: held('text', '') }),
  parseHTML: () => [{ tag: 'span[data-text][data-xml]' }],
  renderHTML: ({ node, HTMLAttributes }) => ['span', mergeAttributes({ class: 'wr-equation' }, HTMLAttributes), node.attrs.text],
  renderText: ({ node }) => node.attrs.text,
})

export const Footnote = Node.create({
  name: 'footnote',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({ text: held('footnote', '') }),
  parseHTML: () => [{ tag: 'sup[data-footnote]' }],
  renderHTML: ({ node, HTMLAttributes }) => ['sup', mergeAttributes({ class: 'wr-footnote', title: node.attrs.text }, HTMLAttributes)],
})

// A list lettered a, b, c or i, ii, iii says so in a second attribute, because CSS
// can't tell type="a" from type="A".
export const ListLetters = Extension.create({
  name: 'listLetters',
  addGlobalAttributes: () => [{ types: ['orderedList'], attributes: { letters: { default: null, renderHTML: a => (a.type ? { 'data-list': a.type } : {}) } } }],
})

export const NewPage = Extension.create({
  name: 'newPage',
  addGlobalAttributes: () => [{
    types: ['paragraph', 'heading'],
    attributes: { newPage: { default: false, keepOnSplit: false, parseHTML: el => el.hasAttribute('data-newpage'), renderHTML: a => (a.newPage ? { 'data-newpage': '' } : {}) } },
  }],
})

// ── AI drafts ────────────────────────────────────────────────────────────────
// Drafted blocks carry a mark until the student says they have checked them.

const DRAFTABLE = ['paragraph', 'heading', 'bulletList', 'orderedList']

export const DraftMark = Extension.create({
  name: 'draftMark',
  addGlobalAttributes: () => [{
    types: DRAFTABLE,
    attributes: {
      draft: { default: false, keepOnSplit: false, parseHTML: el => el.hasAttribute('data-draft'), renderHTML: a => (a.draft ? { 'data-draft': '' } : {}) },
    },
  }],
  addCommands: () => ({
    acceptDrafts: () => ({ tr, state, dispatch }) => {
      state.doc.descendants((node, pos) => { if (node.attrs.draft) tr.setNodeAttribute(pos, 'draft', false) })
      if (dispatch) dispatch(tr)
      return true
    },
    removeDrafts: () => ({ tr, state, dispatch }) => {
      const found = []
      state.doc.forEach((node, pos) => { if (node.attrs.draft) found.push([pos, pos + node.nodeSize]) })
      found.reverse().forEach(([from, to]) => tr.delete(from, to))
      if (dispatch) dispatch(tr)
      return true
    },
  }),
})

// A drafted sentence the student has to decide on: keep it, change it or take it out. `why` says what is wrong.
export const Doubt = Mark.create({
  name: 'doubt',
  inclusive: false,
  excludes: '',
  addAttributes: () => ({ why: { default: '', parseHTML: el => el.dataset.doubt, renderHTML: a => ({ 'data-doubt': a.why }) } }),
  parseHTML: () => [{ tag: 'span[data-doubt]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', HTMLAttributes, 0],
})

// ── Section numbers ──────────────────────────────────────────────────────────

export const SectionNumbers = Extension.create({
  name: 'sectionNumbers',
  addOptions: () => ({ chapter: null }),
  addProseMirrorPlugins() {
    const draw = doc => {
      const headings = []
      doc.forEach((node, pos) => { if (node.type.name === 'heading') headings.push({ level: node.attrs.level, text: node.textContent, pos, size: node.nodeSize }) })
      const numbers = headingNumbers(headings, this.options.chapter)
      return DecorationSet.create(doc, headings.flatMap((h, i) => numbers[i] ? [Decoration.node(h.pos, h.pos + h.size, { 'data-number': numbers[i] })] : []))
    }
    const key = new PluginKey('sectionNumbers')
    return [new Plugin({
      key,
      state: { init: (_, state) => draw(state.doc), apply: (tr, old) => (tr.docChanged ? draw(tr.doc) : old) },
      props: { decorations: state => key.getState(state) },
    })]
  },
})

// ── Supervisor comments ──────────────────────────────────────────────────────

// Finds the paragraph holding a quote. `at` says where each character of its text sits in the document.
function findBlock(doc, quote, label) {
  let found = null
  doc.descendants((node, pos) => {
    if (found) return false
    if (!node.isTextblock) return true
    let text = ''
    const at = []
    node.forEach((child, offset) => {
      const start = pos + 1 + offset
      const piece = child.isText ? child.text : child.type.name === 'cite' ? label(child.attrs.ids, child.attrs.named) : '\n'
      for (let i = 0; i < piece.length; i++) at.push(child.isText ? start + i : start)
      text += piece
    })
    const range = findQuote(text, quote)
    if (range) found = { node, pos, text, at, range }
    return false
  })
  return found
}

/** The top-level paragraph holding a quote, by its index. Null when it isn't a plain paragraph. */
export function paragraphOf(doc, quote, label) {
  const found = findBlock(doc, quote, label)
  if (!found) return null
  const place = doc.resolve(found.pos)
  return place.depth === 0 && found.node.type.name === 'paragraph' ? place.index() : null
}

/** Where a comment's quote sits in the document, or null once that passage has been changed. */
export function locate(doc, quote, label) {
  const found = findBlock(doc, quote, label)
  if (!found) return null
  const { at, range } = found
  return { from: at[range.from], to: Math.max(at[range.to - 1], at[range.from]) + 1 }
}

/**
 * The whole sentences around a comment's quote, for rewriting. Citations become [S1], [S2] so they can be put back.
 * @returns {{ from: number, to: number, text: string, shown: string, cites: object[] } | null}
 */
export function passageAt(doc, quote, label) {
  const found = findBlock(doc, quote, label)
  if (!found) return null
  const { node, pos, at } = found
  const range = sentenceRange(found.text, found.range)
  const from = at[range.from]
  const to = at[range.to - 1] + 1
  const cites = []
  let text = ''
  node.forEach((child, offset) => {
    const start = pos + 1 + offset
    if (start >= to || start + child.nodeSize <= from) return
    if (child.isText) text += child.text.slice(Math.max(0, from - start), to - start)
    else if (child.type.name === 'cite') text += `[S${cites.push(child.attrs)}]`
    else if (child.type.name === 'footnote' || child.type.name === 'equation') text += `[S${cites.push({ node: child.toJSON() })}]`
    else text += ' '
  })
  return { from, to, text, shown: found.text.slice(range.from, range.to), cites }
}

/** A citation, with the sentence it stands in as the student sees it. */
export function citationAt(doc, pos, label) {
  const node = doc.nodeAt(pos)
  if (node?.type.name !== 'cite') return null
  let text = ''
  let range = null
  const place = doc.resolve(pos)
  place.parent.forEach((child, offset) => {
    const piece = child.isText ? child.text : child.type.name === 'cite' ? label(child.attrs.ids, child.attrs.named) : ' '
    if (offset === place.parentOffset) range = { from: text.length, to: text.length + piece.length }
    text += piece
  })
  const { from, to } = sentenceRange(text, range)
  return { ids: node.attrs.ids.split(',').filter(Boolean), lines: node.attrs.lines ?? {}, said: text.slice(from, to).trim() }
}

const commentsKey = new PluginKey('supervisorComments')

export const SupervisorComments = Extension.create({
  name: 'supervisorComments',
  addProseMirrorPlugins() {
    const draw = (doc, comments, active) => DecorationSet.create(doc, comments.flatMap(c => {
      const range = locate(doc, c.quote, this.editor.storage.cite.label)
      return range ? [Decoration.inline(range.from, range.to, { class: `wr-mark is-${c.kind}${c.id === active ? ' is-active' : ''}`, 'data-comment': c.id })] : []
    }))
    return [new Plugin({
      key: commentsKey,
      state: {
        init: () => ({ comments: [], active: null, set: DecorationSet.empty }),
        apply(tr, old) {
          const next = tr.getMeta(commentsKey)
          if (next) return { ...next, set: draw(tr.doc, next.comments, next.active) }
          return tr.docChanged ? { ...old, set: old.set.map(tr.mapping, tr.doc) } : old
        },
      },
      props: { decorations: state => commentsKey.getState(state).set },
    })]
  },
})

export function showComments(editor, comments, active) {
  editor.view.dispatch(editor.state.tr.setMeta(commentsKey, { comments, active }).setMeta('addToHistory', false))
}

// ── Everything together ──────────────────────────────────────────────────────

export function extensions(chapter = null) {
  return [
    StarterKit.configure({ heading: { levels: [2, 3, 4] }, codeBlock: { enableTabIndentation: true }, code: false, link: { openOnClick: false, autolink: false }, horizontalRule: false }),
    TextAlign.configure({ types: ['heading', 'paragraph'], alignments: ['left', 'center', 'right', 'justify'] }),
    Highlight, TextStyle, Color, TableKit.configure({ table: { resizable: false } }), TableCaption,
    Placeholder.configure({ placeholder: ({ node }) => (node.type.name === 'heading' ? 'Heading' : 'Write here') }),
    Cite, DraftMark, Doubt,
    Superscript, Subscript, Picture, Equation, Footnote, NewPage, ListLetters,
    Figure.configure({ chapter }),
    SectionNumbers.configure({ chapter }),
    SupervisorComments,
  ]
}
