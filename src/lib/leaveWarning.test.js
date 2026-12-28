import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { warnOnLeave } from './leaveWarning.js'

const listening = new Set()
beforeEach(() => vi.stubGlobal('window', { addEventListener: (_, f) => listening.add(f), removeEventListener: (_, f) => listening.delete(f) }))
afterEach(() => vi.unstubAllGlobals())

describe('warnOnLeave', () => {
  it('warns until the last request finishes, even a failed one', async () => {
    const gates = []
    const slow = warnOnLeave(() => new Promise((resolve, reject) => gates.push({ resolve, reject })))
    const one = slow(), two = slow()
    expect(listening.size).toBe(1)
    gates[0].reject(new Error('no'))
    await expect(one).rejects.toThrow('no')
    expect(listening.size).toBe(1)
    gates[1].resolve('done')
    await expect(two).resolves.toBe('done')
    expect(listening.size).toBe(0)
  })
})
