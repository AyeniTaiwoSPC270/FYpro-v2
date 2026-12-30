// Turns the student's chapters into a Word file. Loaded only when they download.
import JSZip from 'jszip'
import {
  AlignmentType, BorderStyle, Document, ExternalHyperlink, FootnoteReferenceRun, HeadingLevel, ImageRun, ImportedXmlComponent,
  LevelFormat, LineRuleType, NumberFormat, Packer, PageBreak, PageNumber, Footer, Header, Paragraph, Tab, Table, TableCell, TableOfContents, StyleLevel, TableRow,
  TextRun, WidthType,
} from 'docx'
import { chartName, chartProperties, figureTable } from './chart.js'
import { captionLine, chapterLabel, DEFAULT_PAGE, docFigures, docHeadings, headingNumbers, inlineText, joinCites, numbering, PRELIM } from './doc.js'
import { frontForWord } from './endMatter.js'

export { DEFAULT_PAGE }

const ALIGN = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED }
const LETTERS = { a: LevelFormat.LOWER_LETTER, A: LevelFormat.UPPER_LETTER, i: LevelFormat.LOWER_ROMAN, I: LevelFormat.UPPER_ROMAN }
const LEVELS = { 2: HeadingLevel.HEADING_2, 3: HeadingLevel.HEADING_3, 4: HeadingLevel.HEADING_4 }

// The page is A4. Word measures in twentieths of a point, 1440 to the inch.
const marginsOf = page => Object.fromEntries(['top', 'bottom', 'left', 'right'].map(side => [side, Math.round((page[side] ?? DEFAULT_PAGE[side]) * 1440)]))
const textWidthOf = margin => 11906 - margin.left - margin.right
const TEXT_WIDTH = textWidthOf(marginsOf(DEFAULT_PAGE))
/** The most room a picture has, in pixels, at 15 of Word's units to a pixel. */
const roomFor = textWidth => ({ width: Math.floor(textWidth / 15), height: 860 })

/** A run of text. A typed tab becomes a real Word tab. */
function textRuns(text, style) {
  if (!text.includes('\t')) return [new TextRun({ text, ...style })]
  return text.split('\t').flatMap((part, i) => [...(i ? [new TextRun({ children: [new Tab()], ...style })] : []), ...(part ? [new TextRun({ text: part, ...style })] : [])])
}

/** The equation as Word wrote it, or its text if the saved copy can't be read. */
function equation({ xml, text }) {
  try {
    const found = ImportedXmlComponent.fromXmlString(xml).root[0]
    if (found?.rootKey === 'm:oMath') return found
  } catch { /* fall back to text */ }
  return new TextRun({ text, italics: true })
}

function runs(node, label, extra = {}, notes = []) {
  return joinCites(node.content).flatMap(child => {
    if (child.type === 'hardBreak') return [new TextRun({ break: 1 })]
    if (child.type === 'cite') return [new TextRun({ text: label(child.attrs.ids, Boolean(child.attrs.named)), ...extra })]
    if (child.type === 'equation') return [equation(child.attrs)]
    if (child.type === 'footnote') return [new FootnoteReferenceRun(notes.push(child.attrs.text))]
    if (child.type !== 'text') return []
    const marks = Object.fromEntries((child.marks ?? []).map(m => [m.type, m.attrs ?? {}]))
    const color = /^#([0-9a-f]{6})$/i.exec(marks.textStyle?.color ?? '')?.[1]
    const found = textRuns(child.text, {
      ...(marks.bold && { bold: true }), ...(marks.italic && { italics: true }), ...(marks.underline && { underline: {} }),
      ...(marks.strike && { strike: true }), ...(marks.highlight && { highlight: 'yellow' }), ...(color && { color }),
      ...(marks.superscript && { superScript: true }), ...(marks.subscript && { subScript: true }),
      ...extra,
    })
    const href = marks.link?.href
    return /^(https?:|mailto:)/i.test(href ?? '') ? [new ExternalHyperlink({ link: href, children: found })] : found
  })
}

// ── Pictures ──

const KINDS = { png: 'png', jpeg: 'jpg', jpg: 'jpg', gif: 'gif', bmp: 'bmp' }
const bytes = base64 => Uint8Array.from(atob(base64), c => c.charCodeAt(0))

/** Width and height written inside a PNG or JPEG, for a picture that didn't come with a size. */
function sizeOf(data) {
  const at = i => data[i] * 256 + data[i + 1]
  if (data[0] === 0x89 && data[1] === 0x50) return { width: at(18), height: at(22) }
  for (let i = 2; data[0] === 0xff && i + 9 < data.length; i += 2 + at(i + 2)) {
    if (data[i + 1] >= 0xc0 && data[i + 1] <= 0xc3) return { height: at(i + 5), width: at(i + 7) }
  }
  return { width: 400, height: 300 }
}

function picture(node, room) {
  const [, kind, base64] = /^data:image\/(\w+);base64,(.*)$/s.exec(node.attrs?.src ?? '') ?? []
  if (!KINDS[kind]) return []
  const data = bytes(base64)
  const own = node.attrs.width && node.attrs.height ? node.attrs : sizeOf(data)
  const scale = Math.min(1, room.width / own.width, room.height / own.height)
  return [new Paragraph({
    alignment: AlignmentType.CENTER, spacing: { line: 240, lineRule: LineRuleType.AUTO }, keepNext: node.attrs.caption != null,
    children: [new ImageRun({
      type: KINDS[kind], data, transformation: { width: Math.round(own.width * scale), height: Math.round(own.height * scale) },
      altText: { name: node.attrs.alt || 'Picture', title: node.attrs.alt || 'Picture', description: node.attrs.alt || '' },
    })],
  })]
}

// ── Tables ──

/** Column widths: the ones the file came with, or else shared by how much each column holds. */
export function columnWidths(table, total = TEXT_WIDTH) {
  const own = []
  const longest = []
  const taken = []
  ;(table.content ?? []).forEach((row, r) => {
    let column = 0
    for (const c of row.content ?? []) {
      while (taken[r]?.[column]) column++
      const { colspan = 1, rowspan = 1, colwidth } = c.attrs ?? {}
      const length = Math.max(0, ...(c.content ?? []).map(p => inlineText(p).length))
      for (let i = 0; i < colspan; i++) {
        if (colwidth?.[i]) own[column + i] = colwidth[i]
        longest[column + i] = Math.max(longest[column + i] ?? 0, Math.ceil(length / colspan))
      }
      for (let y = r + 1; y < r + rowspan; y++) for (let x = column; x < column + colspan; x++) (taken[y] ??= [])[x] = true
      column += colspan
    }
  })
  const columns = longest.length
  if (!columns) return []
  const imported = Array.from({ length: columns }, (_, i) => own[i]).every(Boolean)
  // Without them, a column gets room for its longest cell, within limits so none is squeezed out.
  const share = imported ? own.slice(0, columns) : Array.from(longest, n => Math.min(60, Math.max(5, n ?? 0)))
  const sum = share.reduce((a, b) => a + b, 0)
  return share.map(n => Math.floor((n / sum) * total))
}

const caption = (text, extra = {}) => new Paragraph({ alignment: AlignmentType.CENTER, ...extra, children: [new TextRun({ text, bold: true })] })
const line = { style: BorderStyle.SINGLE, size: 4, color: '000000' }
const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }

function figureBlocks(figure, numbers, picture, charts, room) {
  const out = []
  if (numbers.table) {
    const rows = figureTable(figure)
    out.push(caption(`Table ${numbers.table}: ${figure.title}`, { keepNext: true, style: 'TableTitle' }))
    out.push(new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: { top: line, bottom: line, left: none, right: none, insideHorizontal: none, insideVertical: none },
      rows: rows.map((cells, r) => new TableRow({
        cantSplit: true,
        children: cells.map((text, c) => new TableCell({
          margins: { top: 50, bottom: 50, left: 100, right: 100 },
          ...(r === 0 && { borders: { bottom: line } }),
          children: [new Paragraph({ alignment: c ? AlignmentType.RIGHT : AlignmentType.LEFT, spacing: { line: 240, after: 0 }, children: [new TextRun({ text, bold: r === 0 })] })],
        })),
      })),
    }), new Paragraph({ children: [] }))
  }
  if (numbers.chart && picture) {
    out.push(new Paragraph({
      alignment: AlignmentType.CENTER, keepNext: true, spacing: { line: 240, lineRule: LineRuleType.AUTO },
      children: [new ImageRun({ type: 'png', data: picture.data, transformation: fit(picture, room), altText: { name: chartName(charts.push(figure)), title: figure.title, description: figureTable(figure).map(r => r.join(', ')).join('; ') } })],
    }), caption(figure.caption || `Figure ${numbers.chart}: ${figure.title}`, { style: 'FigureTitle' }))
  }
  return out
}

const fit = ({ width, height }, room) => {
  const scale = Math.min(1, room.width / width, room.height / height)
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

/** A title above the chapters, such as Dedication, styled as a heading so the contents page lists it. */
const frontHeading = (children, extra = {}) => new Paragraph({ heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER, children, ...extra })

/**
 * Word blocks for one document. `lists` collects a numbering setup for every numbered list, so each
 * starts at 1, `notes` collects the footnotes and `charts` the charts. `front` is for the pages before Chapter One,
 * whose titles stay out of the contents list and aren't numbered.
 */
export function wordBlocks(doc, { number, label, lists, notes = [], charts = [], pictures = new Map(), pictureKey = number, front = false, textWidth = TEXT_WIDTH }) {
  const room = roomFor(textWidth)
  const figures = docFigures(doc)
  const named = numbering(doc, number)
  let f = 0
  // A caption the student typed beside a table or picture goes in the lists too.
  const typed = new Map()
  const beside = (list, i, step) => { let j = i + step; while (list[j]?.type === 'paragraph' && !list[j].content?.length) j += step; return list[j]?.type }
  const siblings = list => list.forEach((node, i) => {
    const found = node.type === 'paragraph' && /^(table|figure|fig\.?)\s*\d+([.-]\d+)*\s*[:.–-]/i.exec(inlineText(node).trim())
    if (!found || inlineText(node).length > 200) return
    const table = /^t/i.test(found[1])
    const want = table ? ['table'] : ['picture']
    if (want.includes(beside(list, i, 1)) || want.includes(beside(list, i, -1))) typed.set(node, table ? 'TypedTableTitle' : 'TypedFigureTitle')
  })
  siblings(doc?.content ?? [])
  const numbers = headingNumbers(docHeadings(doc), number)
  let h = 0
  const inline = (node, extra) => runs(node, label, extra, notes)
  // The title of a page before Chapter One: one we added, or one the student's own file had.
  const isTitle = node => (node.type === 'heading' && node.attrs?.newPage) || PRELIM.test(inlineText(node).trim())
  const turn = node => (node.attrs?.newPage ? { pageBreakBefore: true } : {})
  const block = (node, list, cell) => {
    switch (node.type) {
      case 'heading': {
        if (cell) return [new Paragraph({ children: inline(node, { bold: true }), spacing: { line: 240 } })]
        if (front && isTitle(node)) return [frontHeading(inline(node), turn(node))]
        if (front) return [new Paragraph({ children: inline(node, { bold: true }), alignment: ALIGN[node.attrs?.textAlign] ?? ALIGN.left, ...turn(node) })]
        const n = numbers[h++]
        if (!node.content?.length) return []
        return [new Paragraph({ heading: LEVELS[node.attrs?.level] ?? LEVELS[2], children: [...(n ? [new TextRun(`${n} `)] : []), ...inline(node)], ...turn(node) })]
      }
      case 'paragraph': {
        if (front && !list && !cell && isTitle(node)) return [frontHeading(inline(node), turn(node))]
        const alignment = ALIGN[node.attrs?.textAlign] ?? (list || cell ? ALIGN.left : ALIGN.justify)
        return [new Paragraph({ children: inline(node, cell?.head ? { bold: true } : {}), alignment, ...(typed.has(node) && { style: typed.get(node) }), ...(cell && { spacing: { line: 240 } }), ...turn(node), ...list })]
      }
      case 'bulletList':
      case 'orderedList': {
        const level = Math.min((list?.level ?? -1) + 1, 3)
        let reference = null
        if (node.type === 'orderedList') { reference = `list-${lists.length}`; lists.push({ reference, type: node.attrs?.type, start: node.attrs?.start }) }
        const props = reference ? { numbering: { reference, level }, level } : { bullet: { level }, level }
        return (node.content ?? []).flatMap(item => (item.content ?? []).flatMap((child, i) => {
          if (i > 0 && child.type === 'paragraph') return [new Paragraph({ children: inline(child), indent: { left: 720 * (level + 1) } })]
          return block(child, props, cell)
        }))
      }
      case 'blockquote':
        return (node.content ?? []).map(child => new Paragraph({ children: inline(child), indent: { left: 720, right: 720 } }))
      case 'table': {
        const widths = columnWidths(node, textWidth)
        const title = named.has(node) ? [caption(captionLine('Table', named.get(node).table, node.attrs.caption), { keepNext: true, style: 'OwnTableTitle' })] : []
        return [...title, new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          ...(widths.length && { columnWidths: widths }),
          rows: (node.content ?? []).map(row => new TableRow({
            children: (row.content ?? []).map(c => new TableCell({
              columnSpan: c.attrs?.colspan ?? 1, rowSpan: c.attrs?.rowspan ?? 1,
              margins: { top: 60, bottom: 60, left: 100, right: 100 },
              children: (c.content ?? []).flatMap(child => block(child, undefined, { head: c.type === 'tableHeader' })),
            })),
          })),
        }), new Paragraph({ children: [] })]
      }
      case 'picture': {
        const drawn = picture(node, room)
        if (!drawn.length || !named.has(node)) return drawn
        return [...drawn, caption(captionLine('Figure', named.get(node).chart, node.attrs.caption), { style: 'OwnFigureTitle' })]
      }
      case 'codeBlock':
        return inlineText(node).split('\n').map(line => new Paragraph({
          style: 'Code', alignment: AlignmentType.LEFT, spacing: { line: 240, lineRule: LineRuleType.AUTO, after: 0 },
          children: textRuns(line, { font: 'Courier New', size: 20 }),
        }))
      case 'figure':
        return named.has(node) ? figureBlocks(figures[f], named.get(node), pictures.get(`${pictureKey}:${f++}`), charts, room) : []
      default:
        return []
    }
  }
  return (doc?.content ?? []).flatMap(node => block(node))
}

const centred = (text, extra = {}) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 240, after: 240 }, ...extra, children: [new TextRun({ text, bold: true })] })
const pageBreaks = new WeakSet()
const newPage = () => {
  const paragraph = new Paragraph({ children: [new PageBreak()] })
  pageBreaks.add(paragraph)
  return paragraph
}

/**
 * The contents and the lists each end with an empty line that only closes them. When a list fills its page, that line starts a
 * blank one, so it moves into the last entry.
 */
async function closeLists(blob) {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  const xml = await zip.file('word/document.xml').async('string')
  const end = '<w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:sdtContent>'
  const joined = xml.replaceAll(`</w:p><w:p>${end}`, end)
  if (joined === xml) return blob
  zip.file('word/document.xml', joined)
  return zip.generateAsync({ type: 'blob', mimeType: blob.type, compression: 'DEFLATE' })
}

/** A run of pages with page numbers where the student wants them. Given a format, its numbering starts again from the first. */
function numberedSection(children, formatType, { margin, number }) {
  const at = new Paragraph({ alignment: number === 'centre' ? AlignmentType.CENTER : AlignmentType.RIGHT, children: [new TextRun({ children: [PageNumber.CURRENT] })] })
  return {
    properties: { page: { size: { width: 11906, height: 16838 }, margin, ...(formatType && { pageNumbers: { start: 1, formatType } }) } },
    ...(number === 'top' ? { headers: { default: new Header({ children: [at] }) } } : { footers: { default: new Footer({ children: [at] }) } }),
    children,
  }
}

function chapterTop(section, extra = {}) {
  const title = section.title.toUpperCase()
  const label = section.number ? `${chapterLabel(section.number).toUpperCase()}` : null
  return new Paragraph({
    heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER, ...extra,
    // The hidden mark keeps "CHAPTER ONE" and its title apart in the contents list, where the two lines become one.
    children: label ? [new TextRun(label), new TextRun({ text: title.includes(':') ? ' -' : ':', vanish: true }), new TextRun({ text: title, break: 1 })] : [new TextRun(title)],
  })
}

/**
 * Works out the page each heading falls on, so the contents page has numbers in every app. Word still counts them again when the
 * student lets it update. The file is large, so it loads only for a whole project, and without it Word fills the numbers in.
 */
async function pageCounter() {
  try { return (await import('docx/layout')).estimatePageNumbersWith({ guess: true }) } catch { return null }
}

/**
 * @param {object} o
 * @param {Array<{key, number, title, content}>} o.sections - in order, only the ones to include
 * @param {(ids: string, named: boolean) => string} o.label - what a citation says
 * @param {Array} o.references - from citer(): each a list of strings and { i: 'italics' }
 * @param {Array} [o.front]      - the pages before Chapter One, kept from an imported file
 * @param {Array} [o.appendices] - { title, blocks } kept from an imported file
 * @param {object} o.page       - { font, size, spacing }
 * @param {object|null} o.cover - { topic, name, department, university } for the whole project
 * @param {Function} [o.draw]  - turns a chart into a picture: (figure, font) => { data, width, height }
 * @returns {Promise<Blob>}
 */
export async function toWord({ sections, label, references, front = [], appendices = [], edited = {}, page: chosen = DEFAULT_PAGE, cover = null, draw = null }) {
  const page = { ...DEFAULT_PAGE, ...chosen }
  const margin = marginsOf(page)
  const textWidth = textWidthOf(margin)
  // In a whole project the abstract can sit with the pages numbered i, ii, iii, so that Chapter One is page 1.
  const summary = cover && sections.some(s => s.key !== 'abstract') ? sections.find(s => s.key === 'abstract') : null
  const summaryFirst = summary && page.abstract === 'before'
  const summaryInFront = summary && (summaryFirst || page.start === 'chapter')
  const body = summaryInFront ? sections.filter(s => s !== summary) : sections
  const before = cover ? frontForWord(front, cover, edited) : { cover: [], kept: front, added: [] }
  const pictures = new Map()
  const drawAll = async (key, content) => {
    for (const [i, figure] of docFigures(content).entries()) if (draw && figure.show !== 'table') pictures.set(`${key}:${i}`, await draw(figure, page.font))
  }
  for (const s of sections) await drawAll(s.number, s.content)
  await drawAll('cover', { type: 'doc', content: before.cover })
  await drawAll('kept', { type: 'doc', content: before.kept })
  await drawAll('added', { type: 'doc', content: before.added })
  for (const [i, { blocks }] of appendices.entries()) await drawAll(`appendix-${i}`, { type: 'doc', content: blocks })
  const pageNumbers = cover ? await pageCounter() : null
  const lists = []
  const gap = Math.round(240 * page.spacing)
  const children = []
  const opening = [] // the title page and the pages before Chapter One, which are numbered i, ii, iii

  const notes = []
  const charts = []
  const sectionBlocks = (section, top = {}) => {
    // A draft of the abstract comes with the heading "Abstract", which the page already has at the top.
    const [first, ...rest] = section.content?.content ?? []
    const twice = first?.type === 'heading' && inlineText(first).trim().toLowerCase() === section.title.trim().toLowerCase()
    return [chapterTop(section, top), ...wordBlocks(twice ? { ...section.content, content: rest } : section.content, { number: section.number, label, lists, notes, charts, pictures, textWidth })]
  }
  if (before.cover.length) opening.push(...wordBlocks({ type: 'doc', content: before.cover }, { number: null, label, lists, notes, charts, pictures, pictureKey: 'cover', front: true, textWidth }))
  if (before.kept.length) {
    // A page from an imported file usually starts a new page by itself.
    if (before.cover.length && !before.kept[0].attrs?.newPage) opening.push(newPage())
    opening.push(...wordBlocks({ type: 'doc', content: before.kept }, { number: null, label, lists, notes, charts, pictures, pictureKey: 'kept', front: true, textWidth }))
  }
  if (cover) {
    opening.push(...wordBlocks({ type: 'doc', content: before.added }, { number: null, label, lists, notes, charts, pictures, pictureKey: 'added', front: true, textWidth }))
    if (summaryFirst) opening.push(newPage(), ...sectionBlocks(summary))
    opening.push(newPage(), centred('TABLE OF CONTENTS'), new TableOfContents('Table of Contents', { hyperlink: true, headingStyleRange: '1-3' }))
    // Whatever follows a list starts its own page. A break of its own after a list that fills a page leaves a blank one.
    // Word fills these from the captions, the same way it fills the contents page.
    const numbered = sections.flatMap(s => [...numbering(s.content, s.number).values()])
    const typedCaption = word => sections.some(s => (s.content?.content ?? []).some(n => n.type === 'paragraph' && new RegExp(`^${word}\\s*\\d+([.-]\\d+)*\\s*[:.–-]`, 'i').test(inlineText(n).trim())))
    const has = name => front.some(node => inlineText(node).trim().toLowerCase() === name.toLowerCase())
    for (const [name, style, kind, word] of [['List of Tables', 'TableTitle', 'table', 'table'], ['List of Figures', 'FigureTitle', 'chart', 'fig(?:ure|\\.)']]) {
      const levels = [style, `Own${style}`, `Typed${style}`].map(id => new StyleLevel(id, 1))
      if ((numbered.some(n => n[kind]) || typedCaption(word)) && !has(name)) opening.push(frontHeading([new TextRun(name.toUpperCase())], { pageBreakBefore: true }), new TableOfContents(name, { hyperlink: true, stylesWithLevels: levels }))
    }
  }
  if (summaryInFront && !summaryFirst) opening.push(...sectionBlocks(summary, cover ? { pageBreakBefore: true } : {}))
  body.forEach((section, i) => {
    if (i > 0) children.push(newPage())
    children.push(...sectionBlocks(section))
  })
  if (references.length) {
    children.push(newPage(), new Paragraph({ heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER, children: [new TextRun('REFERENCES')] }))
    children.push(...references.map(pieces => new Paragraph({ indent: { left: 720, hanging: 720 }, children: pieces.filter(Boolean).map(p => (typeof p === 'string' ? new TextRun(p) : new TextRun({ text: p.i, italics: true }))) })))
  }
  for (const [i, { title, blocks }] of appendices.entries()) {
    children.push(newPage(), chapterTop({ number: null, title }), ...wordBlocks({ type: 'doc', content: blocks }, { number: null, label, lists, notes, charts, pictures, pictureKey: `appendix-${i}`, textWidth }))
  }

  const endsWithBreak = pageBreaks.has(opening.at(-1))
  const head = (size, extra = {}) => ({ run: { font: page.font, size: size * 2, bold: true, color: '000000' }, paragraph: { spacing: { before: 240, after: 120, line: gap }, keepNext: true, ...extra } })
  const file = new Document({
    creator: cover?.name || 'FYPro',
    title: cover?.topic || sections[0]?.title,
    customProperties: chartProperties(charts),
    ...(pageNumbers && { pageNumbers }),
    features: { updateFields: Boolean(cover) },
    styles: {
      paragraphStyles: ['TableTitle', 'FigureTitle', 'OwnTableTitle', 'OwnFigureTitle', 'TypedTableTitle', 'TypedFigureTitle', 'Code'].map(id => ({ id, name: id, basedOn: 'Normal', next: 'Normal' })),
      default: {
        document: { run: { font: page.font, size: page.size * 2 }, paragraph: { spacing: { line: gap, lineRule: LineRuleType.AUTO, after: 120 } } },
        heading1: head(page.size + 2), heading2: head(page.size), heading3: head(page.size), heading4: head(page.size),
      },
    },
    footnotes: Object.fromEntries(notes.map((text, i) => [i + 1, { children: [new Paragraph({ children: [new TextRun(text)], spacing: { line: 240, after: 0 } })] }])),
    numbering: {
      config: lists.map(({ reference, type, start }) => ({
        reference,
        levels: [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN, LevelFormat.DECIMAL].map((format, level) => ({
          level, format: level === 0 && LETTERS[type] ? LETTERS[type] : format, ...(level === 0 && start > 1 && { start }),
          text: `%${level + 1}.`, alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
        })),
      })),
    },
    // A new section starts its own page, so the last page break of the opening pages would leave a blank one.
    sections: [
      ...(opening.length ? [numberedSection(endsWithBreak ? opening.slice(0, -1) : opening, NumberFormat.LOWER_ROMAN, { margin, number: page.number })] : []),
      numberedSection(children, opening.length ? NumberFormat.DECIMAL : null, { margin, number: page.number }),
    ],
  })
  return closeLists(await Packer.toBlob(file))
}
