import { describe, it, expect } from 'vitest'
import { cleanText } from './pdf-brand.js'
import { buildCertificatePDF } from './certificate-pdf.js'

describe('cleanText', () => {
  it('keeps Nigerian names as they are written', () => {
    expect(cleanText('Olúwáṣeun Adébáyọ̀, Ngọzi Ụzọma, Ɓala Ƙofa')).toBe('Olúwáṣeun Adébáyọ̀, Ngọzi Ụzọma, Ɓala Ƙofa'.normalize('NFC'))
  })
  it('spells out what the font does not have and drops the rest', () => {
    expect(cleanText('₦8,000 and α ≥ 0.7 🎓 done\n now')).toBe('N8,000 and alpha ≥ 0.7 done now')
    expect(cleanText('“Ẹ kú” – ≥ 5', 'helvetica')).toBe('"E ku" - >= 5')
  })
  it('gives nothing for nothing', () => expect(cleanText(null)).toBe(''))
})

describe('buildCertificatePDF', () => {
  const cert = { recipientName: 'Jane Doe', faculty: '', department: '', topicTitle: 'A topic', score: 7.4, certNumber: 'FYP-2026-000001', issuedAt: '2026-12-23' }
  const long = { ...cert, recipientName: 'A very long name '.repeat(8), faculty: 'F'.repeat(120), department: 'Planning', topicTitle: 'word '.repeat(200) }
  for (const style of ['modern', 'prestige', 'dark', 'unknown']) {
    it(`draws ${style} on one small page, both ways round`, async () => {
      for (const orientation of ['portrait', 'landscape']) {
        for (const data of [cert, long]) {
          const pdf = await buildCertificatePDF({ ...data, style, orientation })
          expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
          expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1)
          expect(pdf.length).toBeLessThan(100_000)
        }
      }
    })
  }
})
