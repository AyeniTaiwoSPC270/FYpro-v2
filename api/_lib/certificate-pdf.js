// Draws the defence certificate. Three designs, upright or sideways, all vector,
// so the file is small and prints sharply at any size.
import { Buffer } from 'buffer'
import fs from 'fs'
import path from 'path'
import { jsPDF } from 'jspdf'
import QRCode from 'qrcode'
import {
  addOnest, cleanText, drawLogo, drawShield, logoWidth, shieldWidth,
  BLUE, BLUE_DARK, BLUE_ON_NAVY, BLUE_WASH, INK, INK_2, INK_3, NAVY, NAVY_2, NAVY_TEXT, RULE, WHITE,
} from './pdf-brand.js'

const TITLE = 'Defence Readiness Certificate'
const REASON = 'for a practice defence in front of three AI examiners on FYPro, on the project'
const SMALL_PRINT = 'This is for a practice defence. It does not replace the school’s own defence.'
const PT = 0.3528 // one point in mm

const LOOKS = {
  modern: { page: WHITE, band: BLUE, shape: BLUE_DARK, title: WHITE, logo: { mark: WHITE, star: BLUE, word: WHITE }, name: INK, body: INK_2, quiet: INK_3, box: BLUE_WASH, score: BLUE_DARK },
  dark:   { page: NAVY, band: null, shape: NAVY_2, title: WHITE, logo: { mark: BLUE, star: WHITE, word: WHITE }, name: WHITE, body: NAVY_TEXT, quiet: NAVY_TEXT, box: NAVY_2, score: BLUE_ON_NAVY },
}

// The certificate still works in Helvetica when a file is missing. vercel.json
// sends public/fonts along with api/certificate.js.
const readFont = name => {
  try { return fs.readFileSync(path.join(process.cwd(), 'public', 'fonts', name)).toString('base64') }
  catch { return null }
}
const regular = readFont('Onest-Regular.ttf')
const bold = readFont('Onest-Bold.ttf')

export async function buildCertificatePDF({ recipientName, faculty, department, topicTitle, score, certNumber, issuedAt, style = 'modern', orientation = 'portrait' }) {
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4', compress: true })
  const font = addOnest(doc, regular, bold)
  const [W, H] = orientation === 'landscape' ? [297, 210] : [210, 297]
  const clean = value => cleanText(value, font)
  const number = Number(score)
  const cert = {
    name: clean(recipientName),
    school: [department, faculty].map(clean).filter(Boolean).join(', '),
    topic: clean(topicTitle),
    score: Number.isInteger(number) ? `${number}` : number.toFixed(1),
    date: new Date(issuedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
    number: certNumber,
    qr: await QRCode.toDataURL(`https://www.fypro.com.ng/verify/${certNumber}`, { width: 480, margin: 2, color: { dark: INK, light: WHITE } }),
  }
  doc.setProperties({ title: `FYPro certificate ${certNumber}`, author: 'FYPro' })

  // Writes text at the biggest size, up to `size`, that fits. Returns the y below it.
  function put(value, x, y, { size, min = size, width, lines = 1, weight = 'normal', colour, align = 'left', leading = 1.25 }) {
    doc.setFont(font, weight)
    let rows
    for (let pt = size; ; pt -= 1) {
      doc.setFontSize(pt)
      rows = width ? doc.splitTextToSize(value, width) : [value]
      if (rows.length <= lines || pt - 1 < min) { size = pt; break }
    }
    if (rows.length > lines) rows = [...rows.slice(0, lines - 1), `${rows[lines - 1]}…`]
    doc.setTextColor(colour)
    rows.forEach((row, i) => doc.text(row, x, y + size * PT * (0.8 + i * leading), { align }))
    return y + size * PT * (0.8 + (rows.length - 1) * leading)
  }
  const box = (colour, x, y, w, h, radius) => { doc.setFillColor(colour); doc.roundedRect(x, y, w, h, radius, radius, 'F') }
  function qr(x, y, size) { box(WHITE, x, y, size, size, 2); doc.addImage(cert.qr, 'PNG', x + 0.5, y + 0.5, size - 1, size - 1) }

  if (style === 'prestige') drawClassic()
  else drawLeft(LOOKS[style] ?? LOOKS.modern)
  return Buffer.from(doc.output('arraybuffer'))

  function drawLeft(look) {
    const wide = W > H
    // The coloured part: across the top when upright, down the side when sideways.
    const band = wide ? { w: 104, h: H } : { w: W, h: 116 }
    const pad = wide ? 16 : 20
    // Rectangles run past the page edge, or some PDF readers leave a hairline there.
    const fill = (colour, x, y, w, h) => { doc.setFillColor(colour); doc.rect(x, y, w, h, 'F') }
    const shield = (x, y, height) => drawShield(doc, x, y, height, { mark: look.shape, star: null })
    fill(look.page, -2, -2, W + 4, H + 4)
    if (!look.band) {
      if (wide) shield(-34, 104, 150)
      else shield(128, 14, 150)
    } else if (wide) {
      fill(look.band, -2, -2, band.w + 2, H + 4)
      shield(34, 96, 150)
      fill(look.page, band.w, -2, W, H + 80)
    } else {
      fill(look.band, -2, -2, W + 4, band.h + 2)
      shield(118, 18, 140)
      fill(look.page, -2, band.h, W + 40, H)
    }

    drawLogo(doc, pad, pad, 13, look.logo)
    if (wide) put(TITLE, pad, 52, { size: 31, width: 80, lines: 3, weight: 'bold', colour: look.title, leading: 1.15 })
    else put(TITLE, pad, 62, { size: 40, width: 150, lines: 2, weight: 'bold', colour: look.title, leading: 1.15 })

    const x = wide ? band.w + 18 : pad
    const width = W - x - pad
    let y = wide ? 24 : band.h + 17
    y = put('Awarded to', x, y, { size: 12, colour: look.quiet }) + 5
    y = put(cert.name, x, y, { size: 32, min: 20, width, lines: 2, weight: 'bold', colour: look.name, leading: 1.15 }) + 4.5
    if (cert.school) y = put(cert.school, x, y, { size: 12, min: 10, width, lines: 2, colour: look.body }) + 4
    y = put(REASON, x, y + (wide ? 5 : 9), { size: 12, width, lines: 2, colour: look.quiet, leading: 1.4 }) + 5
    put(cert.topic, x, y, { size: 17, min: 11, width, lines: 4, weight: 'bold', colour: look.name, leading: 1.35 })

    const size = 36
    const base = H - pad - 10 - size
    box(look.box, x, base, 52, size, 5)
    put(`${cert.score}/10`, x + 7, base + 8, { size: 32, weight: 'bold', colour: look.score })
    put('Practice defence score', x + 7, base + 25, { size: 9, colour: look.body })
    put('Awarded on', x + 60, base + 3, { size: 9, colour: look.quiet })
    put(cert.date, x + 60, base + 8, { size: 12, weight: 'bold', colour: look.name })
    put('Certificate number', x + 60, base + 21, { size: 9, colour: look.quiet })
    put(cert.number, x + 60, base + 26, { size: 12, weight: 'bold', colour: look.name })
    qr(W - pad - size, base, size)
    put(SMALL_PRINT, x, H - pad - 3, { size: 8, colour: look.quiet })
    put('fypro.com.ng/verify', W - pad, H - pad - 3, { size: 8, weight: 'bold', colour: look.score, align: 'right' })
  }

  function drawClassic() {
    const wide = W > H
    const cx = W / 2
    const width = W - (wide ? 90 : 56)
    const centre = { align: 'center', width }
    doc.setDrawColor(NAVY); doc.setLineWidth(1.4); doc.rect(9, 9, W - 18, H - 18)
    doc.setDrawColor(BLUE); doc.setLineWidth(0.35); doc.rect(12.5, 12.5, W - 25, H - 25)

    let y = wide ? 23 : 42
    const mark = wide ? 14 : 22
    if (wide) drawLogo(doc, cx - logoWidth(mark) / 2, y, mark)
    else drawShield(doc, cx - shieldWidth(mark) / 2, y, mark)
    y += mark + (wide ? 8 : 12)
    y = put(TITLE, cx, y, { ...centre, size: wide ? 26 : 27, weight: 'bold', colour: INK }) + (wide ? 5.5 : 8)
    doc.setDrawColor(BLUE); doc.setLineWidth(0.9); doc.line(cx - 12, y, cx + 12, y)
    y = put('Awarded to', cx, y + (wide ? 6 : 14), { size: 12, colour: INK_3, align: 'center' }) + (wide ? 4 : 6)
    y = put(cert.name, cx, y, { ...centre, size: wide ? 28 : 30, min: 18, lines: wide ? 1 : 2, weight: 'bold', colour: BLUE_DARK, leading: 1.15 }) + 4.5
    if (cert.school) y = put(cert.school, cx, y, { ...centre, size: 12, min: 9, lines: wide ? 1 : 2, colour: INK_2 }) + 3
    y = put(REASON, cx, y + (wide ? 3 : 9), { ...centre, size: wide ? 11 : 12, lines: 2, colour: INK_3, leading: 1.4 }) + (wide ? 4 : 6)
    put(cert.topic, cx, y, { ...centre, size: wide ? 14 : 16, min: 10, lines: wide ? 3 : 4, weight: 'bold', colour: INK, leading: 1.35 })

    const size = wide ? 30 : 34
    const base = H - 27 - size
    const [left, right] = [cx - (wide ? 72 : 54), cx + (wide ? 72 : 54)]
    qr(cx - size / 2, base, size)
    doc.setDrawColor(RULE); doc.setLineWidth(0.3)
    for (const [at, big, small] of [[left, `${cert.score}/10`, 'Practice defence score'], [right, cert.date, 'Awarded on']]) {
      put(big, at, base + (big === cert.date ? 11 : 7), { size: big === cert.date ? 13 : 24, weight: 'bold', colour: INK, align: 'center' })
      doc.line(at - 24, base + 18.5, at + 24, base + 18.5)
      put(small, at, base + 21.5, { size: 9, colour: INK_3, align: 'center' })
    }
    put(`${cert.number}, check it at fypro.com.ng/verify`, cx, H - 25, { size: 9, weight: 'bold', colour: INK_2, align: 'center' })
    put(SMALL_PRINT, cx, H - 20, { size: 8, colour: INK_3, align: 'center' })
  }
}
