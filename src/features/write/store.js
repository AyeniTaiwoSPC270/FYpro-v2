// Keeps a student's writing safe. Every change goes to this device first and to
// the database a moment later. The device copy is deleted only after the database
// has the same text, so closing the tab, losing signal or a failed save loses nothing.
//
// Status, worst first:
//   unsafe    neither the database nor this device could keep it
//   conflict  another device saved this section too; the student has to choose
//   waiting   on this device, will be sent when the connection is back
//   device    on this device only: the database table isn't there yet
//   saving / saved

import { countWords } from './doc.js'
import { END_KEY } from './endMatter.js'

const SAVE_DELAY = 1500
const RETRY_DELAY = 15000

/** Compares JSON by value. Postgres hands objects back with their keys in another order. */
export function sameJson(a, b) {
  if (a === b) return true
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a).filter(k => a[k] !== undefined)
  return keys.length === Object.keys(b).filter(k => b[k] !== undefined).length && keys.every(k => sameJson(a[k], b[k]))
}

export function joinBoth(mine, theirs) {
  const divider = { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'From your other device' }] }
  return { type: 'doc', content: [...(mine?.content ?? []), divider, ...(theirs?.content ?? [])] }
}

function mergeSources(mine, theirs) {
  const items = [...(mine?.items ?? [])]
  for (const s of theirs?.items ?? []) if (!items.some(i => i.id === s.id)) items.push(s)
  return { ...theirs, ...mine, items }
}

export class WritingStore {
  /**
   * @param {object} o
   * @param {{ list(): Promise<Array|null>, save(key, doc, version): Promise<{version?: number, conflict?: object|true}> }} o.db
   *        list() gives null when the table doesn't exist
   * @param {Storage} o.storage
   * @param {string}  o.prefix - storage key prefix, unique to the user and project
   */
  constructor({ db, storage, prefix, saveDelay = SAVE_DELAY, retryDelay = RETRY_DELAY }) {
    Object.assign(this, { db, storage, prefix, saveDelay, retryDelay })
    this.docs = {}
    this.revs = {}        // goes up when a document changed from outside the editor
    this.conflicts = {}
    this.dirty = new Set()
    this.failed = false
    this.unsafe = false
    this.deviceOnly = false
    this.ready = false
    this.listeners = new Set()
    this.snapshot = null
  }

  // ── For useSyncExternalStore ──
  subscribe = fn => { this.listeners.add(fn); return () => this.listeners.delete(fn) }
  getSnapshot = () => this.snapshot
  changed() {
    this.snapshot = { docs: { ...this.docs }, revs: { ...this.revs }, conflicts: { ...this.conflicts }, status: this.status(), ready: this.ready }
    this.listeners.forEach(fn => fn())
  }

  status() {
    if (this.unsafe) return 'unsafe'
    if (Object.keys(this.conflicts).length) return 'conflict'
    if (this.deviceOnly) return 'device'
    if (this.failed) return 'waiting'
    return this.dirty.size || this.working ? 'saving' : 'saved'
  }

  // ── Device copies ──
  backupKey = key => `${this.prefix}:${key}`
  backUp(key) {
    const { title, content, comments, version } = this.docs[key]
    try {
      this.storage.setItem(this.backupKey(key), JSON.stringify({ title, content, comments, base: version ?? null }))
      return true
    } catch {
      return false // storage full or blocked
    }
  }
  readBackups() {
    const found = {}
    for (let i = 0; i < this.storage.length; i++) {
      const name = this.storage.key(i)
      if (!name?.startsWith(`${this.prefix}:`)) continue
      try { found[name.slice(this.prefix.length + 1)] = JSON.parse(this.storage.getItem(name)) } catch { /* unreadable copy: leave it alone */ }
    }
    return found
  }

  // ── Load ──
  async load() {
    let rows = null
    let failed = false
    try { rows = await this.db.list() } catch { failed = true }
    this.deviceOnly = !failed && rows === null
    this.failed = failed
    for (const row of rows ?? []) this.docs[row.section_key] = fromRow(row)

    for (const [key, copy] of Object.entries(this.readBackups())) {
      const saved = this.docs[key]
      const mine = { title: copy.title, content: copy.content, comments: copy.comments ?? {}, version: saved?.version ?? (failed ? copy.base : null) }
      if (saved && sameJson(saved.content, copy.content) && sameJson(saved.comments, mine.comments)) {
        this.storage.removeItem(this.backupKey(key))
        continue
      }
      this.docs[key] = mine
      this.dirty.add(key)
      if (saved && saved.version !== copy.base) this.clash(key, saved)
    }
    this.ready = true
    this.changed()
    this.schedule(0)
  }

  // ── Change ──
  update(key, patch, { outside = false } = {}) {
    const before = this.docs[key] ?? { title: '', content: null, comments: {}, version: null }
    this.docs[key] = { ...before, ...patch }
    if (outside) this.revs[key] = (this.revs[key] ?? 0) + 1
    this.dirty.add(key)
    const kept = this.backUp(key)
    this.unsafe = !kept && (this.deviceOnly || this.failed)
    this.changed()
    this.schedule(this.saveDelay)
  }

  // ── Save ──
  schedule(delay) {
    clearTimeout(this.timer)
    if (this.dirty.size && !this.deviceOnly) this.timer = setTimeout(() => this.flush(), delay)
  }

  /** Sends everything that is waiting. One save runs at a time. */
  async flush() {
    if (this.working) return this.working
    this.working = this.saveAll().finally(() => {
      this.working = null
      this.changed()
      this.schedule(this.failed ? this.retryDelay : this.saveDelay)
    })
    this.changed()
    return this.working
  }

  async saveAll() {
    if (this.deviceOnly) return
    let failed = false
    for (const key of [...this.dirty]) {
      if (this.conflicts[key]) continue
      const doc = this.docs[key]
      try {
        const result = await this.db.save(key, { ...doc, words: countWords(doc.content) }, doc.version ?? null)
        if (!failed) { this.failed = false; this.unsafe = false }
        if (result.conflict) {
          const theirs = fromRow(result.conflict)
          // Our own save got through but its answer was lost on the way back.
          if (sameJson(theirs.content, doc.content) && sameJson(theirs.comments, doc.comments)) this.settled(key, doc, theirs.version)
          else this.clash(key, theirs)
        } else {
          this.settled(key, doc, result.version)
        }
      } catch {
        // One part that won't save must not hold back the others.
        failed = this.failed = true
        if (!this.backUp(key)) this.unsafe = true
      }
    }
  }

  settled(key, sent, version) {
    const typedSince = this.docs[key] !== sent
    this.docs[key] = { ...this.docs[key], version }
    if (typedSince) { this.backUp(key); return }
    this.dirty.delete(key)
    this.storage.removeItem(this.backupKey(key))
  }

  // ── Two devices ──
  clash(key, theirs) {
    if (key === 'sources' || key === 'settings' || key === END_KEY) {
      const mine = this.docs[key]
      this.docs[key] = { ...mine, version: theirs.version, content: key === 'sources' ? mergeSources(mine.content, theirs.content) : mine.content }
      return
    }
    this.conflicts[key] = theirs
  }

  resolve(key, choice) {
    const theirs = this.conflicts[key]
    if (!theirs) return
    delete this.conflicts[key]
    const mine = this.docs[key]
    if (choice === 'theirs') {
      this.docs[key] = theirs
      this.dirty.delete(key)
      this.storage.removeItem(this.backupKey(key))
      this.revs[key] = (this.revs[key] ?? 0) + 1
      this.changed()
      return
    }
    this.docs[key] = { ...mine, version: theirs.version }
    this.update(key, choice === 'both' ? { content: joinBoth(mine.content, theirs.content), comments: {} } : {}, { outside: choice === 'both' })
  }

  close() {
    clearTimeout(this.timer)
    this.listeners.clear()
  }
}

const fromRow = row => ({ title: row.title ?? '', content: row.content, comments: row.comments ?? {}, version: row.version })
