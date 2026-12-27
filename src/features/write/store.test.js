import { describe, it, expect, beforeEach } from 'vitest'
import { WritingStore, sameJson } from './store.js'

const text = t => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] })
const read = d => d.content.content.map(b => b.content.map(c => c.text).join('')).join(' | ')

function memoryStorage() {
  const map = new Map()
  return { get length() { return map.size }, key: i => [...map.keys()][i] ?? null, getItem: k => map.get(k) ?? null, setItem(k, v) { if (this.full) throw new Error('full'); map.set(k, v) }, removeItem: k => map.delete(k) }
}

// Behaves like the table: one row per key, saves need the right version.
function fakeDb() {
  const rows = {}
  return {
    rows, down: false, missing: false, saves: 0,
    async list() { if (this.down) throw new Error('offline'); return this.missing ? null : Object.values(rows).map(r => structuredClone(r)) },
    async save(key, doc, version) {
      if (this.down) throw new Error('offline')
      this.saves++
      if ((rows[key]?.version ?? null) !== version) return { conflict: structuredClone(rows[key]) }
      rows[key] = structuredClone({ section_key: key, title: doc.title, content: doc.content, comments: doc.comments, words: doc.words, version: (version ?? 0) + 1 })
      if (this.loseAnswer) { this.loseAnswer = false; throw new Error('connection reset') }
      return { version: rows[key].version }
    },
  }
}

let db, storage
const open = async () => { const s = new WritingStore({ db, storage, prefix: 'w:u:p', saveDelay: 1e6, retryDelay: 1e6 }); await s.load(); return s }
beforeEach(() => { db = fakeDb(); storage = memoryStorage() })

describe('WritingStore', () => {
  it('saves to the database and then clears the device copy', async () => {
    const s = await open()
    s.update('chapter-1', { content: text('Hello there') })
    expect(storage.length).toBe(1)
    expect(s.status()).toBe('saving')
    await s.flush()
    expect(s.status()).toBe('saved')
    expect(storage.length).toBe(0)
    expect(db.rows['chapter-1']).toMatchObject({ version: 1, words: 2 })
  })

  it('brings back writing from a tab that closed before saving', async () => {
    const s = await open()
    s.update('chapter-1', { content: text('Unsaved') })
    const again = await open()
    expect(read(again.docs['chapter-1'])).toBe('Unsaved')
    await again.flush()
    expect(db.rows['chapter-1'].version).toBe(1)
  })

  it('keeps working offline and sends everything later', async () => {
    const s = await open()
    db.down = true
    s.update('chapter-1', { content: text('One') })
    s.update('chapter-2', { content: text('Two') })
    await s.flush()
    expect(s.status()).toBe('waiting')
    expect(storage.length).toBe(2)
    db.down = false
    await s.flush()
    expect(s.status()).toBe('saved')
    expect(Object.keys(db.rows)).toEqual(['chapter-1', 'chapter-2'])
  })

  it('opened offline, it shows the device copy and does not clash with itself later', async () => {
    const s = await open()
    s.update('chapter-1', { content: text('v1') }); await s.flush()
    db.down = true
    s.update('chapter-1', { content: text('v2') }); await s.flush()
    const offline = await open()
    expect(read(offline.docs['chapter-1'])).toBe('v2')
    db.down = false
    await offline.flush()
    expect(offline.status()).toBe('saved')
    expect(read(db.rows['chapter-1'])).toBe('v2')
  })

  it('typing during a save is not lost', async () => {
    const s = await open()
    s.update('chapter-1', { content: text('First') })
    const saving = s.flush()
    s.update('chapter-1', { content: text('First and more') })
    await saving
    expect(s.status()).toBe('saving')
    expect(storage.length).toBe(1)
    await s.flush()
    expect(read(db.rows['chapter-1'])).toBe('First and more')
    expect(storage.length).toBe(0)
  })

  it('a save whose answer got lost is not a conflict', async () => {
    const s = await open()
    db.loseAnswer = true
    s.update('chapter-1', { content: text('Sent') })
    await s.flush()
    expect(s.status()).toBe('waiting')
    await s.flush()
    expect(s.status()).toBe('saved')
    db.loseAnswer = true
    s.update('chapter-1', { content: text('Sent again') }); await s.flush()
    expect((await open()).status()).toBe('saved')
  })

  it('works on this device only while the table is missing', async () => {
    db.missing = true
    const s = await open()
    s.update('chapter-1', { content: text('Local') })
    expect(s.status()).toBe('device')
    expect(read((await open()).docs['chapter-1'])).toBe('Local')
    db.missing = false
    const live = await open()
    await live.flush()
    expect(read(db.rows['chapter-1'])).toBe('Local')
  })

  it('says so when nothing could keep the text', async () => {
    const s = await open()
    storage.full = true
    db.down = true
    s.update('chapter-1', { content: text('x') })
    await s.flush()
    expect(s.status()).toBe('unsafe')
    db.down = false
    await s.flush()
    expect(s.status()).toBe('saved')
  })
})

describe('two devices', () => {
  async function clash() {
    const a = await open()
    a.update('chapter-1', { content: text('Start') }); await a.flush()
    const otherStorage = memoryStorage()
    const b = new WritingStore({ db, storage: otherStorage, prefix: 'w:u:p', saveDelay: 1e6, retryDelay: 1e6 })
    await b.load()
    b.update('chapter-1', { content: text('Theirs') }); await b.flush()
    a.update('chapter-1', { content: text('Mine') }); await a.flush()
    return a
  }
  it('never overwrites the other device, and lets the student choose', async () => {
    const s = await clash()
    expect(s.status()).toBe('conflict')
    expect(read(db.rows['chapter-1'])).toBe('Theirs')
    s.resolve('chapter-1', 'mine'); await s.flush()
    expect(read(db.rows['chapter-1'])).toBe('Mine')
    expect(s.status()).toBe('saved')
  })
  it('can take the other one, or keep both', async () => {
    const s = await clash()
    s.resolve('chapter-1', 'theirs')
    expect(read(s.docs['chapter-1'])).toBe('Theirs')
    expect(s.revs['chapter-1']).toBe(1)
    expect(s.status()).toBe('saved')
    db = fakeDb(); storage = memoryStorage()
    const t = await clash()
    t.resolve('chapter-1', 'both'); await t.flush()
    expect(read(db.rows['chapter-1'])).toBe('Mine | From your other device | Theirs')
  })
  it('asks again if the tab was closed on a conflict', async () => {
    await clash()
    expect((await open()).status()).toBe('conflict')
  })
  it('merges the source list without asking', async () => {
    const a = await open()
    a.update('sources', { content: { items: [{ id: 'a' }] } }); await a.flush()
    const b = new WritingStore({ db, storage: memoryStorage(), prefix: 'w:u:p', saveDelay: 1e6, retryDelay: 1e6 })
    await b.load()
    b.update('sources', { content: { items: [{ id: 'a' }, { id: 'b' }] } }); await b.flush()
    a.update('sources', { content: { items: [{ id: 'a' }, { id: 'c' }] } }); await a.flush(); await a.flush()
    expect(db.rows.sources.content.items.map(i => i.id).sort()).toEqual(['a', 'b', 'c'])
  })
})

it('sameJson ignores key order', () => {
  expect(sameJson({ a: 1, b: [{ c: 2, d: null }] }, { b: [{ d: null, c: 2 }], a: 1 })).toBe(true)
  expect(sameJson([1, 2], [2, 1])).toBe(false)
  expect(sameJson({ a: undefined }, {})).toBe(true)
})

describe('one part that will not save', () => {
  it('does not hold back the others', async () => {
    const saved = []
    const db = { list: async () => [], save: async key => { if (key === 'dedication') throw new Error('refused'); saved.push(key); return { version: 1 } } }
    const kept = new Map()
    const storage = { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: k => kept.delete(k), key: i => [...kept.keys()][i] ?? null, get length() { return kept.size } }
    const store = new WritingStore({ db, storage, prefix: 't', saveDelay: 1e6, retryDelay: 1e6 })
    await store.load()
    store.update('dedication', { content: { type: 'doc', content: [] } })
    store.update('chapter-1', { content: { type: 'doc', content: [] } })
    await store.flush()
    expect(saved).toEqual(['chapter-1'])
    expect(store.status()).toBe('waiting')
    expect([...kept.keys()]).toEqual(['t:dedication'])
    store.close()
  })
})
