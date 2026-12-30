// Puts a figure on the page, or into a picture for Word and PowerPoint. The shapes come from chart.js.
import { chartShapes, figureTable } from './chart.js'

const SVG = 'http://www.w3.org/2000/svg'

function el(name, className, text) {
  const node = document.createElement(name)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

export function chartElement(figure, { font = 'inherit', width: room } = {}) {
  const { width, height, shapes } = chartShapes(figure, room)
  const svg = document.createElementNS(SVG, 'svg')
  const set = (node, attrs) => { for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v) }
  set(svg, { viewBox: `0 0 ${width} ${height}`, width, height, role: 'img', 'aria-label': `${figure.title}. ${figureTable(figure).slice(1).map(r => r.join(' ')).join(', ')}`, 'font-family': font })
  for (const [tag, attrs, text] of shapes) {
    const node = document.createElementNS(SVG, tag)
    set(node, attrs)
    if (text !== undefined) node.textContent = text
    svg.append(node)
  }
  return svg
}

export function tableElement(figure) {
  const table = el('table')
  figureTable(figure).forEach((cells, r) => {
    const row = el('tr')
    cells.forEach(text => row.append(el(r ? 'td' : 'th', '', text)))
    table.append(row)
  })
  return table
}

/** The table with its name above, then the chart with its name below, the way departments ask for them. */
export function figureElement(figure, { table, chart, width } = {}) {
  const box = el('div', 'fig')
  if (figure.show !== 'chart') {
    const scroll = el('div', 'fig__scroll')
    scroll.append(tableElement(figure))
    box.append(el('p', 'fig__name', figure.caption && figure.show === 'table' ? figure.caption : `Table${table ? ` ${table}` : ''}: ${figure.title}`), scroll)
  }
  if (figure.show !== 'table') box.append(chartElement(figure, { width }), el('p', 'fig__name', figure.caption || `Figure${chart ? ` ${chart}` : ''}: ${figure.title}`))
  return box
}

const SHARP = 3

/** @returns {Promise<{ data: Uint8Array, width: number, height: number }>} a PNG and the size to show it at */
export async function drawPicture(figure, font = 'Times New Roman', room = undefined) {
  const svg = chartElement(figure, { font: `'${font}', sans-serif`, width: room })
  const [width, height] = [Number(svg.getAttribute('width')), Number(svg.getAttribute('height'))]
  svg.setAttribute('width', width * SHARP)
  svg.setAttribute('height', height * SHARP)
  const image = new Image()
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`
  await image.decode()
  const canvas = Object.assign(document.createElement('canvas'), { width: width * SHARP, height: height * SHARP })
  const pen = canvas.getContext('2d')
  pen.fillStyle = 'white'
  pen.fillRect(0, 0, canvas.width, canvas.height)
  pen.drawImage(image, 0, 0)
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
  const shown = 540 / width
  return { data: new Uint8Array(await blob.arrayBuffer()), width: 540, height: Math.round(height * shown) }
}
