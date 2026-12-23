import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { jsPDF } from 'jspdf'

const h = vi.hoisted(() => ({ store: new Map(), address: '93.184.216.34' }))
vi.mock('./cache.js', () => ({ getCached: async k => h.store.get(k) ?? null, setCached: async (k, v) => { h.store.set(k, v) } }))
vi.mock('dns/promises', () => ({ lookup: async () => [{ address: h.address }] }))
const { isPrivateAddress, isSafeLink, pickPassages, readPapers, tidyText, xmlText } = await import('./paper-text.js')

const filler = Array.from({ length: 60 }, (_, i) => `Sentence ${i} is about weather and roads.`).join(' ')
const xml = `<article><body><sec><title>Results</title><p>${filler} We found that trust raised savings among traders by 14%.</p></sec></body><back><ref-list>Old papers</ref-list></back></article>`
const answer = (body, init) => new Response(body, init)

beforeEach(() => { h.store.clear(); h.address = '93.184.216.34' })
afterEach(() => vi.unstubAllGlobals())

describe('links from outside', () => {
  it('knows private addresses', () => {
    for (const ip of ['10.0.0.1', '127.0.0.1', '169.254.169.254', '172.20.1.1', '192.168.1.1', '::1', 'fd00::1', '::ffff:10.0.0.1']) expect(isPrivateAddress(ip)).toBe(true)
    for (const ip of ['8.8.8.8', '172.32.0.1', '2606:4700::1111']) expect(isPrivateAddress(ip)).toBe(false)
  })
  it('only opens https links to public places', async () => {
    const to = address => async () => [{ address }]
    expect(await isSafeLink('https://journal.example/a.pdf', to('8.8.8.8'))).toBe(true)
    expect(await isSafeLink('https://journal.example/a.pdf', to('10.0.0.5'))).toBe(false)
    for (const bad of ['http://a.com/x', 'https://127.0.0.1/x', 'https://[::1]/x', 'https://localhost/x', 'https://a.com:8080/x', 'https://u:p@a.com/x', 'file:///etc/passwd', 'nonsense']) {
      expect(await isSafeLink(bad, to('8.8.8.8'))).toBe(false)
    }
  })
  it('checks where a redirect goes', async () => {
    const fetch = vi.fn(async () => answer(null, { status: 302, headers: { location: 'http://169.254.169.254/latest' } }))
    vi.stubGlobal('fetch', fetch)
    const [paper] = await readPapers([{ fullText: ['https://journal.example/a'] }], 'trust savings')
    expect(paper.passages).toEqual([])
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})

describe('reading a paper', () => {
  it('reads XML, keeps the answer and does not fetch it twice', async () => {
    const fetch = vi.fn(async () => answer(xml))
    vi.stubGlobal('fetch', fetch)
    const papers = [{ title: 'A', fullText: ['https://journal.example/a'] }, { title: 'B' }]
    const [a, b] = await readPapers(papers, 'Trust and savings')
    expect(a.passages.join(' ')).toContain('trust raised savings among traders by 14%')
    expect(b.passages).toEqual([])
    await readPapers(papers, 'Trust and savings')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('reads a PDF', async () => {
    const pdf = new jsPDF()
    pdf.setFontSize(8)
    pdf.text(pdf.splitTextToSize(`${filler} Trust raised savings among traders.`, 180), 15, 15)
    const bytes = pdf.output('arraybuffer')
    vi.stubGlobal('fetch', async () => answer(bytes))
    const [paper] = await readPapers([{ fullText: ['https://journal.example/a.pdf'] }], 'trust savings')
    expect(paper.passages.join(' ')).toContain('Trust raised savings')
  })
  it('falls back to the summary when nothing opens, and remembers', async () => {
    const fetch = vi.fn(async () => answer('<html>Are you a robot?</html>'))
    vi.stubGlobal('fetch', fetch)
    const papers = [{ fullText: ['https://journal.example/a'] }]
    expect((await readPapers(papers, 'trust'))[0].passages).toEqual([])
    await readPapers(papers, 'trust')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('stops when time runs out, and tries that paper again next time', async () => {
    vi.stubGlobal('fetch', (_url, { signal }) => new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason))))
    const started = Date.now()
    expect((await readPapers([{ fullText: ['https://journal.example/a'] }], 'trust', { ms: 50 }))[0].passages).toEqual([])
    expect(Date.now() - started).toBeLessThan(1000)
    await new Promise(r => setTimeout(r, 20))
    expect(h.store.size).toBe(0)
  })
})

describe('text', () => {
  it('drops the reference list and joins broken words', () => {
    const out = tidyText(`Mobile pay-\nment grew.\n${filler}\nReferences\nObi, A. (2019). A paper.`)
    expect(out).toContain('Mobile payment grew')
    expect(out).not.toContain('Obi')
  })
  it('reads the body of an XML paper only', () => {
    expect(xmlText('<a><front>no</front><body><p>Tom &amp; Ada&#8217;s</p><table-wrap><td>9</td></table-wrap></body></a>').trim()).toBe('Tom & Ada’s')
  })
  it('prefers what the paper found over what it quotes', () => {
    const text = `${filler} Trust matters for savings (Obi, 2019; Bello, 2020) and trust grows savings (Ade, 2018). ${filler} Our results show that trust matters for savings. ${filler}`
    expect(pickPassages(text, 'trust savings', 1, 120)[0]).toContain('Our results show')
    expect(pickPassages(text, 'the and')).toEqual([])
  })
})
