// The Word reader (mammoth) only understands plain writing. Before it reads a file, this goes
// through the file's XML and leaves a small marker wherever something would be lost: centred
// text, colour, page breaks, tabs, column widths, list lettering, equations, footnotes, Word
// charts and SmartArt. restore() turns the markers back into the real thing afterwards.
import JSZip from 'jszip'
import { chartIn, cleanFigure, MAX_ROWS, MAX_SERIES, MAX_SLICES, OURS } from './chart.js'

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const OPEN = '\uE000'
const CLOSE = '\uE001'
const TOKEN = /\uE000([a-z]+)(?::([^\uE001]*))?\uE001/g
const mark = (kind, value = '') => `${OPEN}${kind}${value === '' ? '' : `:${value}`}${CLOSE}`

const all = (node, name) => (node ? Array.from(node.getElementsByTagName(name)) : [])
const first = (node, name) => all(node, name)[0]
const kids = (node, name) => Array.from(node?.childNodes ?? []).filter(c => c.nodeType === 1 && (!name || c.nodeName === name))
const kid = (node, name) => kids(node, name)[0]
const val = node => node?.getAttribute('w:val') ?? ''

function textRun(doc, text) {
  const run = doc.createElementNS(W, 'w:r')
  run.appendChild(textNode(doc, text))
  return run
}
function textNode(doc, text) {
  const t = doc.createElementNS(W, 'w:t')
  t.setAttribute('xml:space', 'preserve')
  t.appendChild(doc.createTextNode(text))
  return t
}
/** Puts a marker at the start of a paragraph. */
function tag(doc, p, text) {
  const pPr = kid(p, 'w:pPr')
  p.insertBefore(textRun(doc, text), pPr ? pPr.nextSibling : p.firstChild)
}

// ── Equations ────────────────────────────────────────────────────────────────

/** An equation as one line of text, for the screen and for the tools that read it. */
export function mathText(node) {
  const of = name => mathText(kid(node, name))
  const chr = (props, name, otherwise) => kid(kid(node, props), name)?.getAttribute('m:val') ?? otherwise
  const wrap = text => (text.length > 1 ? `(${text})` : text)
  if (!node) return ''
  if (node.nodeName === 'm:t') return node.textContent
  if (node.nodeName === 'm:f') return `${wrap(of('m:num'))}/${wrap(of('m:den'))}`
  if (node.nodeName === 'm:sSup') return `${of('m:e')}^${wrap(of('m:sup'))}`
  if (node.nodeName === 'm:sSub') return `${of('m:e')}_${wrap(of('m:sub'))}`
  if (node.nodeName === 'm:sSubSup') return `${of('m:e')}_${wrap(of('m:sub'))}^${wrap(of('m:sup'))}`
  if (node.nodeName === 'm:rad') return `${of('m:deg')}√${wrap(of('m:e'))}`
  if (node.nodeName === 'm:d') return `${chr('m:dPr', 'm:begChr', '(')}${kids(node, 'm:e').map(mathText).join(', ')}${chr('m:dPr', 'm:endChr', ')')}`
  if (node.nodeName === 'm:nary') return `${chr('m:naryPr', 'm:chr', '∫')}${of('m:sub') && `_${wrap(of('m:sub'))}`}${of('m:sup') && `^${wrap(of('m:sup'))}`} ${of('m:e')}`
  if (/Pr$/.test(node.nodeName)) return ''
  return kids(node).map(mathText).join('')
}

// ── Word charts and SmartArt ─────────────────────────────────────────────────

const points = node => {
  const out = []
  for (const pt of all(node, 'c:pt')) out[Number(pt.getAttribute('idx'))] = first(pt, 'c:v')?.textContent ?? ''
  if (!out.length && first(node, 'c:v')) out.push(first(node, 'c:v').textContent)
  return Array.from(out, v => v ?? '')
}

/** A Word chart as the editor's own figure, or as a table when the figure can't hold all of it. */
export function readChart(xml) {
  const series = all(xml, 'c:ser').map((ser, i) => {
    const percent = /%/.test(first(kid(ser, 'c:val'), 'c:formatCode')?.textContent ?? '')
    return {
      name: points(kid(ser, 'c:tx'))[0] || (i ? `Series ${i + 1}` : 'Value'),
      labels: points(kid(ser, 'c:cat') ?? kid(ser, 'c:xVal')),
      values: points(kid(ser, 'c:val') ?? kid(ser, 'c:yVal')).map(v => (v === '' ? 0 : Math.round(Number(v) * (percent ? 100 : 1) * 100) / 100 || 0)),
    }
  })
  if (!series.length) return null
  const count = Math.max(...series.map(s => Math.max(s.labels.length, s.values.length)))
  const labels = Array.from({ length: count }, (_, r) => series.map(s => s.labels[r]).find(Boolean) ?? String(r + 1))
  const title = all(first(xml, 'c:title'), 'a:t').map(t => t.textContent).join('')
  const kind = first(xml, 'c:pieChart') || first(xml, 'c:pie3DChart') || first(xml, 'c:doughnutChart') ? 'pie'
    : first(xml, 'c:lineChart') || first(xml, 'c:areaChart') ? 'line'
    : first(xml, 'c:barChart') || first(xml, 'c:bar3DChart') ? 'bar' : null
  const fits = kind && count <= (kind === 'pie' ? MAX_SLICES : MAX_ROWS) && series.length <= (kind === 'pie' ? 1 : MAX_SERIES)
  if (fits) {
    return { figure: cleanFigure({ kind, show: 'chart', title, first: 'Response', series: series.map(s => s.name), percent: kind === 'pie', rows: labels.map((label, r) => ({ label, values: series.map(s => s.values[r] ?? 0) })) }) }
  }
  return { title, table: [['', ...series.map(s => s.name)], ...labels.map((label, r) => [label, ...series.map(s => String(s.values[r] ?? ''))])] }
}

// A chart FYPro drew, as it was saved inside the picture.
function ourFigure(json) {
  try { return cleanFigure(JSON.parse(json)) } catch { return null }
}

// ── Reading the file ─────────────────────────────────────────────────────────

/**
 * @param {ArrayBuffer|Uint8Array} buffer - the .docx
 * @returns {Promise<{ buffer: ArrayBuffer, extras: Array }>} the marked file, and what the markers stand for
 */
export async function prepare(buffer) {
  const zip = await JSZip.loadAsync(buffer)
  const parser = new DOMParser()
  const read = async path => (zip.file(path) ? parser.parseFromString(await zip.file(path).async('string'), 'application/xml') : null)
  const extras = []
  const keep = item => extras.push(item) - 1

  const styles = await read('word/styles.xml')
  const styled = new Map(all(styles, 'w:style').map(s => [s.getAttribute('w:styleId'), { jc: val(kid(kid(s, 'w:pPr'), 'w:jc')), base: val(kid(s, 'w:basedOn')) }]))
  const styleJc = (id, seen = 0) => (!id || seen > 8 ? '' : styled.get(id)?.jc || styleJc(styled.get(id)?.base, seen + 1))

  const numbering = await read('word/numbering.xml')
  const abstracts = new Map(all(numbering, 'w:abstractNum').map(a => [a.getAttribute('w:abstractNumId'), a]))
  const nums = new Map(all(numbering, 'w:num').map(n => [n.getAttribute('w:numId'), abstracts.get(val(kid(n, 'w:abstractNumId')))]))
  const listType = numPr => {
    const level = kids(nums.get(val(kid(numPr, 'w:numId'))), 'w:lvl').find(l => l.getAttribute('w:ilvl') === (val(kid(numPr, 'w:ilvl')) || '0'))
    return { lowerLetter: 'a', upperLetter: 'A', lowerRoman: 'i', upperRoman: 'I' }[val(kid(level, 'w:numFmt'))]
  }

  const notes = async (path, name) => new Map(all(await read(path), name).map(n => [n.getAttribute('w:id'), all(n, 'w:p').map(p => all(p, 'w:t').map(t => t.textContent).join('')).join(' ').trim()]))
  const footnotes = await notes('word/footnotes.xml', 'w:footnote')
  const endnotes = await notes('word/endnotes.xml', 'w:endnote')

  const rels = new Map(all(await read('word/_rels/document.xml.rels'), 'Relationship').map(r => [r.getAttribute('Id'), `word/${r.getAttribute('Target')}`.replace(/^word\/\//, '')]))

  const doc = await read('word/document.xml')
  if (!doc) return { buffer, extras }

  // The contents list is made again on download, so the old one (with its old page numbers) goes.
  for (const sdt of all(doc, 'w:sdt')) if (/table of contents/i.test(val(first(sdt, 'w:docPartGallery')))) sdt.parentNode?.removeChild(sdt)
  for (const p of all(doc, 'w:p')) if (/^TOC(\d|Heading)/i.test(val(first(p, 'w:pStyle')))) p.parentNode?.removeChild(p)

  // Page breaks move to the paragraph that starts the new page.
  let broken = false
  for (const p of all(doc, 'w:p')) {
    const pPr = kid(p, 'w:pPr')
    const breaks = all(p, 'w:br').filter(b => b.getAttribute('w:type') === 'page')
    const has = all(p, 'w:t').some(t => t.textContent.trim())
    const before = kid(pPr, 'w:pageBreakBefore') || (breaks.length && has)
    breaks.forEach(b => b.parentNode.removeChild(b))
    if (before || (broken && has)) tag(doc, p, mark('pb'))
    if (broken && has) broken = false
    if ((breaks.length && !has) || (kid(pPr, 'w:sectPr') && val(kid(kid(pPr, 'w:sectPr'), 'w:type')) !== 'continuous')) broken = true
  }

  const properties = new Map(all(await read('docProps/custom.xml'), 'property').map(p => [p.getAttribute('name'), p.textContent]))

  // Charts and SmartArt are drawings the reader skips. Text boxes and pictures it handles.
  for (const drawing of all(doc, 'w:drawing')) {
    const chart = first(drawing, 'c:chart')
    const smart = first(drawing, 'dgm:relIds')
    const run = drawing.parentNode
    if (chart) {
      const xml = await read(rels.get(chart.getAttribute('r:id')))
      const found = xml && readChart(xml)
      if (found) run.appendChild(textNode(doc, mark('chart', keep(found))))
    } else if (smart) {
      const data = await read(rels.get(smart.getAttribute('r:dm')))
      const lines = all(data, 'dgm:pt').map(pt => all(pt, 'a:t').map(t => t.textContent).join('').trim()).filter(Boolean)
      if (lines.length) run.appendChild(textNode(doc, mark('smart', keep({ lines }))))
    } else {
      const size = first(drawing, 'wp:extent')
      const props = first(drawing, 'wp:docPr')
      const old = props?.getAttribute('title') ?? ''
      const ours = ourFigure(old.startsWith(OURS) ? old.slice(OURS.length) : chartIn(properties, props?.getAttribute('name')))
      if (ours) {
        run.appendChild(textNode(doc, mark('chart', keep({ figure: ours, ours: true }))))
        run.removeChild(drawing)
      } else if (size && props) {
        const px = a => Math.round(Number(size.getAttribute(a)) / 9525)
        props.setAttribute('descr', `${mark('size', `${px('cx')},${px('cy')}`)}${props.getAttribute('descr') ?? ''}`)
        props.removeAttribute('title')
      }
    }
  }

  // Equations: the original is kept, so the download has a real Word equation again.
  const serializer = new XMLSerializer()
  for (const name of ['m:oMathPara', 'm:oMath']) {
    for (const math of all(doc, name)) {
      const inner = name === 'm:oMathPara' ? all(math, 'm:oMath') : [math]
      const items = inner.map(m => textRun(doc, mark('eq', keep({ xml: serializer.serializeToString(m), text: mathText(m) }))))
      items.forEach(run => math.parentNode.insertBefore(run, math))
      math.parentNode.removeChild(math)
    }
  }

  for (const [name, list] of [['w:footnoteReference', footnotes], ['w:endnoteReference', endnotes]]) {
    for (const ref of all(doc, name)) {
      const text = list.get(ref.getAttribute('w:id'))
      if (text) ref.parentNode.insertBefore(textNode(doc, mark('foot', keep({ text }))), ref)
      ref.parentNode.removeChild(ref)
    }
  }

  for (const run of all(doc, 'w:r')) {
    for (const tab of kids(run, 'w:tab')) run.replaceChild(textNode(doc, mark('tab')), tab)
    const colour = val(kid(kid(run, 'w:rPr'), 'w:color'))
    const texts = kids(run, 'w:t')
    if (/^[0-9a-f]{6}$/i.test(colour) && colour !== '000000' && texts.length) {
      run.insertBefore(textNode(doc, mark('colour', colour)), texts[0])
      run.appendChild(textNode(doc, mark('endcolour')))
    }
  }

  for (const p of all(doc, 'w:p')) {
    const pPr = kid(p, 'w:pPr')
    const jc = val(kid(pPr, 'w:jc')) || styleJc(val(kid(pPr, 'w:pStyle')))
    const align = { center: 'center', right: 'right', end: 'right', left: 'left', start: 'left' }[jc]
    const type = kid(pPr, 'w:numPr') && listType(kid(pPr, 'w:numPr'))
    const style = val(kid(pPr, 'w:pStyle'))
    if (style === 'Code') {
      // Indents are lost when spaces are read as web page text, so they travel as solid spaces.
      for (const t of all(p, 'w:t')) t.textContent = t.textContent.replace(/ /g, '\u00a0')
      tag(doc, p, mark('code'))
    }
    if (style === 'OwnTableTitle' || style === 'OwnFigureTitle') tag(doc, p, mark('cap', style === 'OwnTableTitle' ? 'table' : 'picture'))
    if (align && !kid(pPr, 'w:numPr')) tag(doc, p, mark('al', align))
    if (type) tag(doc, p, mark('nf', type))
  }

  for (const table of all(doc, 'w:tbl')) {
    const widths = kids(kid(table, 'w:tblGrid'), 'w:gridCol').map(c => Math.round(Number(c.getAttribute('w:w')) / 15))
    const p = first(table, 'w:p')
    if (p && widths.length > 1 && widths.every(w => w > 0)) tag(doc, p, mark('widths', widths.join(',')))
  }

  zip.file('word/document.xml', serializer.serializeToString(doc))
  return { buffer: await zip.generateAsync({ type: 'arraybuffer' }), extras }
}

// ── Putting it back ──────────────────────────────────────────────────────────

const inline = nodes => (nodes ?? []).map(n => (n.type === 'text' ? n.text : n.type === 'equation' ? n.attrs.text : inline(n.content))).join('')
const paragraph = text => ({ type: 'paragraph', ...(text && { content: [{ type: 'text', text }] }) })
const cell = (text, head) => ({ type: head ? 'tableHeader' : 'tableCell', content: [paragraph(text)] })
const table = rows => ({ type: 'table', content: rows.map((r, i) => ({ type: 'tableRow', content: r.map(text => cell(text, i === 0)) })) })

/** One text block: markers out, what they stood for in. Returns the new blocks and what applies above. */
function textBlock(node, extras) {
  const content = []
  const blocks = []
  const above = {}
  const attrs = {}
  let colour = null
  const push = text => {
    if (!text) return
    const last = content.at(-1)
    const marks = [...(current.marks ?? []), ...(colour ? [{ type: 'textStyle', attrs: { color: `#${colour}` } }] : [])]
    const next = { type: 'text', text, ...(marks.length && { marks }) }
    if (last?.type === 'text' && JSON.stringify(last.marks) === JSON.stringify(next.marks)) last.text += text
    else content.push(next)
  }
  let current = null
  for (const child of node.content ?? []) {
    if (child.type !== 'text') { content.push(child); continue }
    current = child
    let from = 0
    for (const m of child.text.matchAll(TOKEN)) {
      push(child.text.slice(from, m.index))
      from = m.index + m[0].length
      const [, kind, value] = m
      const item = extras[Number(value)]
      if (kind === 'al') attrs.textAlign = value
      else if (kind === 'pb') attrs.newPage = true
      else if (kind === 'nf') above.listType = value
      else if (kind === 'widths') above.widths = value.split(',').map(Number)
      else if (kind === 'colour') colour = value
      else if (kind === 'endcolour') colour = null
      else if (kind === 'tab') push('\t')
      else if (kind === 'code') above.code = true
      else if (kind === 'cap') above.caption = value
      else if (kind === 'eq') content.push({ type: 'equation', attrs: { xml: item.xml, text: item.text } })
      else if (kind === 'foot') content.push({ type: 'footnote', attrs: { text: item.text } })
      else if (kind === 'smart') blocks.push({ type: 'bulletList', content: item.lines.map(line => ({ type: 'listItem', content: [paragraph(line)] })) })
      else if (kind === 'chart') blocks.push(item.figure ? { type: 'figure', attrs: { figure: item.figure }, ...(item.ours && { ours: true }) } : table(item.table))
    }
    push(child.text.slice(from))
  }
  const own = { ...node, ...((node.attrs || Object.keys(attrs).length) && { attrs: { ...node.attrs, ...attrs } }) }
  if (content.length) own.content = content
  else delete own.content
  // Kept on the block itself until ownWriting() uses it.
  if (above.code) own.code = true
  if (above.caption) own.captionFor = above.caption
  delete above.code
  delete above.caption
  // A paragraph that only held a chart is replaced by it.
  return { blocks: !content.length && blocks.length ? blocks : [own, ...blocks], above }
}

function walk(node, extras) {
  if (node.type === 'paragraph' || node.type === 'heading') return textBlock(node, extras)
  if (node.type === 'picture') {
    const size = /\uE000size:(\d+),(\d+)\uE001/.exec(node.attrs.alt ?? '')
    return { blocks: [{ ...node, attrs: { ...node.attrs, alt: (node.attrs.alt ?? '').replace(TOKEN, ''), ...(size && { width: Number(size[1]), height: Number(size[2]) }) } }], above: {} }
  }
  if (!node.content) return { blocks: [node], above: {} }
  const above = {}
  const content = node.content.flatMap(child => {
    const out = walk(child, extras)
    for (const [key, value] of Object.entries(out.above)) above[key] ??= value
    return out.blocks
  })
  const own = { ...node, content }
  if (node.type === 'orderedList' && above.listType) {
    own.attrs = { ...node.attrs, type: above.listType }
    delete above.listType
  }
  if (node.type === 'table' && above.widths) {
    setWidths(own, above.widths)
    delete above.widths
  }
  return { blocks: [own], above }
}

/** Gives each cell the width of the columns it covers. */
function setWidths(node, widths) {
  const taken = []
  node.content = node.content.map((row, r) => {
    let column = 0
    return {
      ...row,
      content: (row.content ?? []).map(c => {
        while (taken[r]?.[column]) column++
        const { colspan = 1, rowspan = 1 } = c.attrs ?? {}
        const colwidth = widths.slice(column, column + colspan)
        for (let y = r + 1; y < r + rowspan; y++) for (let x = column; x < column + colspan; x++) (taken[y] ??= [])[x] = true
        column += colspan
        return colwidth.length === colspan ? { ...c, attrs: { ...c.attrs, colspan, rowspan, colwidth } } : c
      }),
    }
  })
}

const CAPTION = /^(?:figure|fig\.?|chart)\s*\d+(?:[.-]\d+)*\s*[:.–-]?\s*/i

/** A chart keeps the caption the student typed under or above it, so it isn't numbered twice. */
function captions(blocks) {
  const used = new Set()
  return blocks.map((node, i) => {
    if (node.type !== 'figure' || node.ours) return node
    const at = [i + 1, i - 1].find(j => !used.has(j) && blocks[j]?.type === 'paragraph' && CAPTION.test(inline(blocks[j].content).trim()))
    if (at === undefined) return node
    used.add(at)
    const caption = inline(blocks[at].content).trim()
    return { ...node, attrs: { figure: cleanFigure({ ...node.attrs.figure, title: caption.replace(CAPTION, '') || node.attrs.figure.title, caption }) } }
  }).filter((_, i) => !used.has(i))
}

/** Takes away the caption and table that came down with a chart FYPro drew, because the editor makes them again. */
function ownParts(blocks) {
  const drop = new Set()
  const says = (i, word) => blocks[i]?.type === 'paragraph' && new RegExp(`^${word} [\\d.]+: `).test(inline(blocks[i].content).trim())
  const empty = i => blocks[i]?.type === 'paragraph' && !blocks[i].content?.length
  blocks.forEach((node, i) => {
    if (!node.ours) return
    let after = i + 1
    while (empty(after)) after++
    if (says(after, 'Figure')) drop.add(after)
    if (node.attrs.figure.show !== 'both') return
    let before = i - 1
    while (empty(before)) before--
    if (blocks[before]?.type === 'table' && says(before - 1, 'Table')) for (let j = before - 1; j < i; j++) drop.add(j)
  })
  const kept = blocks.filter((_, i) => !drop.has(i))
  kept.forEach(node => delete node.ours)
  return kept
}

/** Lines of code become one block again, and a caption goes back onto its table or picture. */
function ownWriting(blocks) {
  const out = []
  let code = null
  for (const node of blocks) {
    if (node.code) {
      const line = inline(node.content).replace(/\u00a0/g, ' ')
      if (code) code.push(line)
      else out.push({ codeLines: (code = [line]) })
    } else {
      code = null
      out.push(node)
    }
  }
  const drop = new Set()
  const empty = node => node?.type === 'paragraph' && !node.content?.length
  out.forEach((node, i) => {
    if (!node.captionFor) return
    // A picture's caption comes after it, a table's before it.
    const step = node.captionFor === 'picture' ? -1 : 1
    let at = i + step
    while (empty(out[at])) at += step
    if (out[at]?.type !== node.captionFor) return
    out[at] = { ...out[at], attrs: { ...out[at].attrs, caption: inline(node.content).trim().replace(/^(?:table|figure)\s+[\d.]+(?::\s*)?/i, '') } }
    drop.add(i)
  })
  return out.filter((_, i) => !drop.has(i)).map(node => {
    if (node.codeLines) {
      const text = node.codeLines.join('\n')
      return { type: 'codeBlock', ...(text && { content: [{ type: 'text', text }] }) }
    }
    const { captionFor: _, ...rest } = node
    return rest
  })
}

/** The editor's blocks with every marker turned back into what it stood for. */
export function restore(blocks, extras) {
  return ownWriting(ownParts(captions(blocks.flatMap(node => walk(node, extras).blocks))))
}
