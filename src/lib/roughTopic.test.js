import { beforeEach, expect, it } from 'vitest'
import { saveRoughTopic, readRoughTopic } from './roughTopic'

const store = new Map()
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) }
beforeEach(() => store.clear())

it('gives a typed topic back to the project it was typed for, and no other', () => {
  saveRoughTopic('one', 'Hostel repairs')
  expect(readRoughTopic('one')).toBe('Hostel repairs')
  expect(readRoughTopic('two')).toBe('')
})

it('keeps a topic typed before there was a project for the first one to load', () => {
  saveRoughTopic(null, 'Hostel repairs')
  expect(readRoughTopic('one', { orUnclaimed: true })).toBe('Hostel repairs')
  expect(readRoughTopic('one')).toBe('')
})
