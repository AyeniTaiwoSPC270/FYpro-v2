// Turns the student's chapters into a Word file. Loaded only when they download.
import {
  AlignmentType, BorderStyle, Document, HeadingLevel, ImageRun, LevelFormat, LineRuleType, Packer, PageBreak, PageNumber, Footer,
  Paragraph, Table, TableCell, TableOfContents, TableRow, TextRun, WidthType,
} from 'docx'
import { figureNumbers, figureTable } from './chart.js'
import { chapterLabel, docFigures, docHeadings, headingNumbers, inlineText } from './doc.js'

export const DEFAULT_PAGE = { font: 'Times New Roman', size: 12, spacing: 2 }

const ALIGN = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED }
const LEVELS = { 2: HeadingLevel.HEADING_2, 3: HeadingLevel.HEADING_3, 4: HeadingLevel.HEADING_4 }

function runs(node, label, extra = {}) {
  return (node.content ?? []).flatMap(child => {
    if (child.type === 'hardBreak') return [new TextRun({ break: 1 })]
    if (child.type === 'cite') return [new TextRun({ text: label(child.attrs.ids, Boolean(child.attrs.named)), ...extra })]
    if (child.type !== 'text') return []
    const marks = Object.fromEntries((child.marks ?? []).map(m => [m.type, m.attrs ?? {}]))
    const color = /^#([0-9a-f]{6})$/i.exec(marks.textStyle?.color ?? '')?.[1]
    return [new TextRun({
      text: child.text,
      ...(marks.bold && { bold: true }), ...(marks.italic && { italics: true }), ...(marks.underline && { underline: {} }),
      ...(marks.strike && { strike: true }), ...(marks.highlight && { highlight: 'yellow' }), ...(color && { color }),
      ...extra,
    })]
  })
}

const caption = (text, extra = {}) => new Paragraph({ alignment: AlignmentType.CENTER, ...extra, children: [new TextRun({ text, bold: true })] })
const line = { style: BorderStyle.SINGLE, size: 4, color: '000000' }
const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }

function figureBlocks(figure, numbers, picture) {
  const out = []
  if (numbers.table) {
    const rows = figureTable(figure)
    out.push(caption(`Table ${numbers.table}: ${figure.title}`, { keepNext: true }))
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
      children: [new ImageRun({ type: 'png', data: picture.data, transformation: { width: picture.width, height: picture.height }, altText: { name: figure.title, title: figure.title, description: figureTable(figure).map(r => r.join(', ')).join('; ') } })],
    }), caption(`Figure ${numbers.chart}: ${figure.title}`))
  }
  return out
}

/** Word blocks for one document. `lists` collects a numbering setup for every numbered list, so each starts at 1. */
export function wordBlocks(doc, { number, label, lists, pictures = new Map() }) {
  const figures = docFigures(doc)
  const named = figureNumbers(figures, number)
  let f = 0
  const numbers = headingNumbers(docHeadings(doc), number)
  let h = 0
  const block = (node, list) => {
    switch (node.type) {
      case 'heading': {
        const n = numbers[h++]
        if (!node.content?.length) return []
        return [new Paragraph({ heading: LEVELS[node.attrs?.level] ?? LEVELS[2], children: [...(n ? [new TextRun(`${n} `)] : []), ...runs(node, label)] })]
      }
      case 'paragraph':
        return [new Paragraph({ children: runs(node, label), alignment: ALIGN[node.attrs?.textAlign] ?? (list ? ALIGN.left : ALIGN.justify), ...list })]
      case 'bulletList':
      case 'orderedList': {
        const level = Math.min((list?.level ?? -1) + 1, 3)
        let reference = null
        if (node.type === 'orderedList') { reference = `list-${lists.length}`; lists.push(reference) }
        const props = reference ? { numbering: { reference, level }, level } : { bullet: { level }, level }
        return (node.content ?? []).flatMap(item => (item.content ?? []).flatMap((child, i) => {
          if (i > 0 && child.type === 'paragraph') return [new Paragraph({ children: runs(child, label), indent: { left: 720 * (level + 1) } })]
          return block(child, props)
        }))
      }
      case 'blockquote':
        return (node.content ?? []).map(child => new Paragraph({ children: runs(child, label), indent: { left: 720, right: 720 } }))
      case 'table':
        return [new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: (node.content ?? []).map(row => new TableRow({
            children: (row.content ?? []).map(cell => new TableCell({
              columnSpan: cell.attrs?.colspan ?? 1, rowSpan: cell.attrs?.rowspan ?? 1,
              margins: { top: 60, bottom: 60, left: 100, right: 100 },
              children: (cell.content ?? []).map(p => new Paragraph({ children: runs(p, label, cell.type === 'tableHeader' ? { bold: true } : {}), spacing: { line: 240 } })),
            })),
          })),
        }), new Paragraph({ children: [] })]
      case 'figure':
        return figures[f] ? figureBlocks(figures[f], named[f], pictures.get(`${number}:${f++}`)) : []
      default:
        return []
    }
  }
  return (doc?.content ?? []).flatMap(node => block(node))
}

const centred = (text, extra = {}) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 240, after: 240 }, ...extra, children: [new TextRun({ text, bold: true })] })
const newPage = () => new Paragraph({ children: [new PageBreak()] })

function chapterTop(section) {
  const title = section.title.toUpperCase()
  const label = section.number ? `${chapterLabel(section.number).toUpperCase()}` : null
  return new Paragraph({
    heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER,
    children: label ? [new TextRun(label), new TextRun({ text: title, break: 1 })] : [new TextRun(title)],
  })
}

/**
 * @param {object} o
 * @param {Array<{key, number, title, content}>} o.sections - in order, only the ones to include
 * @param {(ids: string, named: boolean) => string} o.label - what a citation says
 * @param {Array} o.references - from citer(): each a list of strings and { i: 'italics' }
 * @param {Array} [o.appendices] - { title, blocks } kept from an imported file
 * @param {object} o.page       - { font, size, spacing }
 * @param {object|null} o.cover - { topic, name, department, university } for the whole project
 * @param {Function} [o.draw]  - turns a chart into a picture: (figure, font) => { data, width, height }
 * @returns {Promise<Blob>}
 */
export async function toWord({ sections, label, references, appendices = [], page = DEFAULT_PAGE, cover = null, draw = null }) {
  const pictures = new Map()
  for (const s of draw ? sections : []) {
    for (const [i, figure] of docFigures(s.content).entries()) if (figure.show !== 'table') pictures.set(`${s.number}:${i}`, await draw(figure, page.font))
  }
  const lists = []
  const gap = Math.round(240 * page.spacing)
  const children = []

  if (cover) {
    children.push(centred(cover.topic.toUpperCase(), { spacing: { before: 2400, after: 900 } }), centred('BY'), centred(cover.name.toUpperCase()), centred('MATRIC NUMBER: ....................'))
    children.push(centred([cover.department && `DEPARTMENT OF ${cover.department.toUpperCase()}`, cover.university?.toUpperCase()].filter(Boolean).join(', '), { spacing: { before: 1800 } }))
    children.push(centred(new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }).toUpperCase()), newPage())
    children.push(centred('TABLE OF CONTENTS'), new TableOfContents('Table of Contents', { hyperlink: true, headingStyleRange: '1-3' }), newPage())
  }
  sections.forEach((section, i) => {
    if (i > 0) children.push(newPage())
    // A draft of the abstract comes with the heading "Abstract", which the page already has at the top.
    const [first, ...rest] = section.content?.content ?? []
    const twice = first?.type === 'heading' && inlineText(first).trim().toLowerCase() === section.title.trim().toLowerCase()
    children.push(chapterTop(section), ...wordBlocks(twice ? { ...section.content, content: rest } : section.content, { number: section.number, label, lists, pictures }))
  })
  if (references.length) {
    children.push(newPage(), new Paragraph({ heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER, children: [new TextRun('REFERENCES')] }))
    children.push(...references.map(pieces => new Paragraph({ indent: { left: 720, hanging: 720 }, children: pieces.filter(Boolean).map(p => (typeof p === 'string' ? new TextRun(p) : new TextRun({ text: p.i, italics: true }))) })))
  }
  for (const { title, blocks } of appendices) {
    children.push(newPage(), chapterTop({ number: null, title }), ...wordBlocks({ type: 'doc', content: blocks }, { number: null, label, lists }))
  }

  const head = (size, extra = {}) => ({ run: { font: page.font, size: size * 2, bold: true, color: '000000' }, paragraph: { spacing: { before: 240, after: 120, line: gap }, keepNext: true, ...extra } })
  const file = new Document({
    creator: cover?.name || 'FYPro',
    title: cover?.topic || sections[0]?.title,
    features: { updateFields: Boolean(cover) },
    styles: {
      default: {
        document: { run: { font: page.font, size: page.size * 2 }, paragraph: { spacing: { line: gap, lineRule: LineRuleType.AUTO, after: 120 } } },
        heading1: head(page.size + 2), heading2: head(page.size), heading3: head(page.size), heading4: head(page.size),
      },
    },
    numbering: {
      config: lists.map(reference => ({
        reference,
        levels: [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN, LevelFormat.DECIMAL].map((format, level) => ({
          level, format, text: `%${level + 1}.`, alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
        })),
      })),
    },
    sections: [{
      properties: { page: { margin: { top: 1440, bottom: 1440, right: 1440, left: 1800 } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT] })] })] }) },
      children,
    }],
  })
  return Packer.toBlob(file)
}
