import { beforeEach, describe, expect, it, vi } from 'vitest'
import { helperCode, helperCodeFromLink, keepHelperCode, tidyCode } from './helperCode'

beforeEach(() => {
  const kept = new Map()
  vi.stubGlobal('localStorage', { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: k => kept.delete(k) })
  vi.useRealTimers()
})

describe('helper code on the device', () => {
  it('tidies what is typed', () => { expect(tidyCode(' to-bi 7!')).toBe('TOBI7') })
  it('takes the code from a helper link', () => { helperCodeFromLink('?utm_source=x&ref=tobi'); expect(helperCode()).toBe('TOBI') })
  it('keeps the code it has when a page has no link code', () => { keepHelperCode('TOBI'); helperCodeFromLink(''); expect(helperCode()).toBe('TOBI') })
  it('forgets it when cleared, and after 30 days', () => {
    keepHelperCode('TOBI'); keepHelperCode(''); expect(helperCode()).toBe('')
    keepHelperCode('TOBI'); vi.useFakeTimers({ now: Date.now() + 31 * 864e5 }); expect(helperCode()).toBe('')
  })
  it('survives a private window', () => { vi.stubGlobal('localStorage', undefined); keepHelperCode('TOBI'); expect(helperCode()).toBe('') })
})
