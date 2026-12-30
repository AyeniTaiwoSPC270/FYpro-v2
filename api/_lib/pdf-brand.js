// What our two PDFs share: colours, logo, font and text clean-up. The certificate
// is drawn on the server and the progress report in the browser, so this file must
// not import anything that only works in one of them.

export const INK = '#0A1433', INK_2 = '#3A4568', INK_3 = '#5A6484'
export const WHITE = '#FFFFFF', RULE = '#E1E7F5'
export const BLUE = '#1556FF', BLUE_DARK = '#0E41CC', BLUE_WASH = '#EAF0FF', BLUE_ON_NAVY = '#9DB4FF'
export const NAVY = '#0A1433', NAVY_2 = '#1B2959', NAVY_TEXT = '#B5C0E4'
export const GREEN = '#0A7A4F', GREEN_WASH = '#E3F7EE'
export const AMBER = '#A35200', AMBER_WASH = '#FFF2DD'
export const RED = '#D0283A', RED_WASH = '#FFEDEF'

// Same drawing as src/components/FyproLogo.jsx, on its 98 x 32 grid. The word is an
// outline, so the logo is right even when the font does not load.
export const SHIELD = 'M12.5 3.6L23.2 7.1L23.2 16C23.2 22.5 18.8 27.1 12.5 29.2C6.2 27.1 1.8 22.5 1.8 16L1.8 7.1Z'
export const STAR = 'M12.5 9.6L14.33 13.44L18.55 13.97L15.45 16.87L16.26 21.04L12.5 19L8.74 21.04L9.55 16.87L6.45 13.97L10.67 13.44Z'
export const WORD = 'M32.53 23.4L32.53 8.18L43.56 8.18L43.56 11.4L36.01 11.4L36.01 14.78L42.33 14.78L42.33 17.96L36.01 17.96L36.01 23.4ZM49.21 23.4L49.21 17.75L43.47 8.18L47.49 8.18L50.98 14.54L54.54 8.18L58.5 8.18L52.72 17.72L52.72 23.4ZM59.47 23.4L59.47 8.18L65.64 8.18C66.82 8.18 67.84 8.35 68.73 8.69C69.61 9.04 70.3 9.6 70.79 10.37C71.28 11.14 71.53 12.19 71.53 13.51C71.53 14.73 71.27 15.75 70.74 16.56C70.21 17.38 69.48 17.99 68.56 18.38C67.65 18.77 66.6 18.97 65.43 18.97L62.95 18.97L62.95 23.4ZM62.95 15.88L65.43 15.88C66.24 15.88 66.89 15.67 67.37 15.27C67.85 14.87 68.09 14.28 68.09 13.51C68.09 12.82 67.89 12.3 67.48 11.94C67.07 11.58 66.4 11.4 65.47 11.4L62.95 11.4ZM72.65 23.4L72.65 12.07L75.66 12.07L75.9 13.27C76.18 12.86 76.5 12.55 76.85 12.35C77.21 12.15 77.56 12.02 77.93 11.95C78.3 11.89 78.65 11.85 78.99 11.85C79.21 11.85 79.41 11.86 79.59 11.87C79.76 11.87 79.88 11.88 79.94 11.9L79.94 15.17L79.23 15.17C78.63 15.17 78.09 15.26 77.61 15.45C77.13 15.63 76.75 15.94 76.48 16.37C76.21 16.8 76.07 17.4 76.07 18.18L76.07 23.4ZM86.05 23.57C84.92 23.57 83.91 23.34 83.03 22.88C82.15 22.43 81.45 21.76 80.95 20.9C80.45 20.03 80.2 18.99 80.2 17.77C80.2 16.52 80.45 15.46 80.96 14.57C81.47 13.69 82.16 13.02 83.04 12.55C83.91 12.09 84.9 11.85 86.01 11.85C87.12 11.85 88.11 12.09 88.97 12.57C89.83 13.05 90.51 13.74 91.01 14.62C91.52 15.5 91.77 16.56 91.77 17.81C91.77 19.03 91.53 20.07 91.05 20.93C90.57 21.79 89.9 22.44 89.04 22.89C88.18 23.35 87.18 23.57 86.05 23.57ZM85.98 20.41C86.59 20.41 87.07 20.28 87.42 20.02C87.78 19.77 88.04 19.44 88.19 19.04C88.34 18.63 88.41 18.22 88.41 17.79C88.41 17.36 88.34 16.93 88.19 16.5C88.04 16.07 87.79 15.71 87.43 15.43C87.08 15.15 86.6 15.01 85.98 15.01C85.38 15.01 84.9 15.15 84.54 15.43C84.18 15.71 83.93 16.06 83.77 16.49C83.61 16.91 83.53 17.34 83.53 17.79C83.53 18.22 83.61 18.64 83.78 19.05C83.94 19.45 84.2 19.78 84.55 20.04C84.9 20.29 85.38 20.41 85.98 20.41Z'

const LOGO_TOP = 3.6, LOGO_LEFT = 1.8, LOGO_HEIGHT = 25.6

function fillPath(doc, path, colour, x, y, scale) {
  doc.setFillColor(colour)
  for (const [, op, rest] of path.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
    const p = rest.trim().split(/\s+/).map((n, i) => (i % 2 ? y + (n - LOGO_TOP) * scale : x + (n - LOGO_LEFT) * scale))
    if (op === 'M') doc.moveTo(p[0], p[1])
    else if (op === 'L') doc.lineTo(p[0], p[1])
    else if (op === 'C') doc.curveTo(...p)
    else doc.close()
  }
  doc.fill()
}

// x, y is the top left of the shield. `height` is the shield's height in mm.
export function drawShield(doc, x, y, height, { mark = BLUE, star = WHITE } = {}) {
  fillPath(doc, SHIELD, mark, x, y, height / LOGO_HEIGHT)
  if (star) fillPath(doc, STAR, star, x, y, height / LOGO_HEIGHT)
}

export function drawLogo(doc, x, y, height, { mark = BLUE, star = WHITE, word = INK } = {}) {
  drawShield(doc, x, y, height, { mark, star })
  fillPath(doc, WORD, word, x, y, height / LOGO_HEIGHT)
}

export const logoWidth = height => (91.8 - LOGO_LEFT) * height / LOGO_HEIGHT
export const shieldWidth = height => (23.2 - LOGO_LEFT) * height / LOGO_HEIGHT

// `regular` and `bold` are base64 TTF files. Returns the font name to use.
export function addOnest(doc, regular, bold) {
  if (!regular || !bold) return 'helvetica'
  doc.addFileToVFS('Onest-Regular.ttf', regular)
  doc.addFont('Onest-Regular.ttf', 'Onest', 'normal')
  doc.addFileToVFS('Onest-Bold.ttf', bold)
  doc.addFont('Onest-Bold.ttf', 'Onest', 'bold')
  return 'Onest'
}

// Letters Onest does not have, as people write them without a special keyboard.
const SPELLED = { '₦': 'N', 'α': 'alpha', 'β': 'beta', 'χ': 'chi', 'σ': 'sigma', 'μ': 'mu', '\u00A0': ' ', '\u200B': '', '\u2009': ' ', '\u202F': ' ', '−': '-' }
const PLAIN = { '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-', '…': '...', '•': '-', '→': '->', '≤': '<=', '≥': '>=' }

// A PDF shows a box or nothing for a letter its font does not have.
export function cleanText(value, font = 'Onest') {
  let text = String(value ?? '').normalize('NFC').replace(/[₦αβχσμ\u00A0\u200B\u2009\u202F−]/g, c => SPELLED[c]).replace(/\s+/g, ' ').trim()
  if (font !== 'Onest') text = text.replace(/[‘’“”–—…•→≤≥]/g, c => PLAIN[c]).normalize('NFD').replace(/[\u0300-\u036F]/g, '')
  const allowed = font === 'Onest'
    ? /[^\u0300-\u0304\u0308\u030C\u0323\u0327\u0020-\u007E\u00A0-\u024F\u0251-\u0263\u0268\u0272\u0289\u028B\u02BC\u1E00-\u1EFF\u2010-\u2026\u2030-\u2033\u2039\u203A\u20AC\u2122\u2190-\u2193\u2248\u2260\u2264\u2265]/gu
    : /[^\u0020-\u007E\u00A1-\u00FF]/gu
  return text.replace(allowed, '').replace(/ {2,}/g, ' ').trim()
}
