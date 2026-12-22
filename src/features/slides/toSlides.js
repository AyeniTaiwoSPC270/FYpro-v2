// Makes the PowerPoint file. Loaded only when the student downloads.
import PptxGenJS from 'pptxgenjs'
import { figureTable } from '../write/chart.js'
import { bodyLayout, coverSize, pointSize, shownPoints, SLIDE, titleSize } from './deck.js'

// PowerPoint can't read the site's CSS variables. These match --ink, --ink-3 and white.
const INK = '0A1433'
const GREY = '5B6684'
const WHITE = 'FFFFFF'
const FONT = 'Arial'
const inches = points => points / 72

/**
 * @param {Array}    items - from cleanDeck()
 * @param {Function} [draw] - turns a chart into a picture: (figure, font) => { data, width, height }
 * @param {string}   type  - 'blob' in the browser, 'nodebuffer' in tests
 */
export async function toSlides(items, { draw = null, title = 'Defence slides', type = 'blob' } = {}) {
  const file = new PptxGenJS()
  file.layout = 'LAYOUT_WIDE' // 960 × 540 points
  file.title = title
  file.company = ''
  file.author = ''

  for (const [i, s] of items.entries()) {
    const slide = file.addSlide()
    const points = shownPoints(s)
    if (s.notes.trim()) slide.addNotes(s.notes.trim())

    if (s.cover) {
      slide.background = { color: INK }
      const size = coverSize(s.title)
      slide.addText(s.title || ' ', { x: inches(100), y: inches(130), w: inches(760), h: inches(170), fontSize: size, bold: true, color: WHITE, fontFace: FONT, align: 'center', valign: 'bottom', margin: 0 })
      if (points.length) slide.addText(points.map(text => ({ text, options: { breakLine: true } })), { x: inches(100), y: inches(322), w: inches(760), h: inches(150), fontSize: 20, color: WHITE, fontFace: FONT, align: 'center', valign: 'top', margin: 0, paraSpaceAfter: 6 })
      continue
    }

    const { points: text, figure } = bodyLayout(s)
    slide.addText(s.title || ' ', { x: inches(SLIDE.margin), y: inches(SLIDE.titleTop), w: inches(SLIDE.width - 2 * SLIDE.margin), h: inches(SLIDE.titleHeight), fontSize: titleSize(s.title), bold: true, color: INK, fontFace: FONT, valign: 'middle', margin: 0 })
    if (text && points.length) {
      const fontSize = pointSize(points, text.width)
      slide.addText(points.map(p => ({ text: p, options: { bullet: { indent: fontSize }, breakLine: true } })), { x: inches(text.left), y: inches(SLIDE.bodyTop), w: inches(text.width), h: inches(SLIDE.bodyHeight), fontSize, color: INK, fontFace: FONT, valign: 'top', margin: 0, paraSpaceAfter: fontSize * 0.5 })
    }
    if (figure && s.figure.show === 'table') {
      const rows = figureTable(s.figure)
      const line = { type: 'solid', pt: 1, color: INK }
      const none = { type: 'none' }
      const fontSize = rows.length > 9 ? 12 : 16
      slide.addTable(rows.map((cells, r) => cells.map((cell, c) => ({ text: cell, options: { bold: r === 0, align: c ? 'right' : 'left', border: [r ? none : line, none, r === 0 || r === rows.length - 1 ? line : none, none] } }))), { x: inches(figure.left), y: inches(SLIDE.bodyTop), w: inches(figure.width), fontSize, color: INK, fontFace: FONT, rowH: Math.min(0.42, inches(SLIDE.bodyHeight) / rows.length) })
    } else if (figure && draw) {
      const picture = await draw(s.figure, FONT, Math.max(420, figure.width))
      const scale = Math.min(figure.width / picture.width, SLIDE.bodyHeight / picture.height)
      const [w, h] = [picture.width * scale, picture.height * scale]
      slide.addImage({ data: `image/png;base64,${toBase64(picture.data)}`, x: inches(figure.left + (figure.width - w) / 2), y: inches(SLIDE.bodyTop + (SLIDE.bodyHeight - h) / 2), w: inches(w), h: inches(h), altText: `${s.figure.title}. ${figureTable(s.figure).map(r => r.join(', ')).join('; ')}` })
    }
    slide.addText(String(i + 1), { x: inches(SLIDE.width - 116), y: inches(500), w: inches(60), h: inches(20), fontSize: 12, color: GREY, fontFace: FONT, align: 'right', margin: 0 })
  }
  return file.write({ outputType: type })
}

function toBase64(bytes) {
  let text = ''
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(text)
}
