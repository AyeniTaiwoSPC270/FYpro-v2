import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { clearRoom, readRoom, saveRoom } from './savedRoom.js'

const store = new Map()
beforeEach(() => vi.stubGlobal('localStorage', { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) }))
afterEach(() => { store.clear(); vi.unstubAllGlobals(); vi.useRealTimers() })

const room = { talk: { sessionId: 's', said: ['q'], seal: 'x' }, turns: [], draft: 'half an answer' }

describe('the saved defence', () => {
  it('comes back only for the same student and project', () => {
    saveRoom('ada', 'p1', room)
    expect(readRoom('ada', 'p1')).toMatchObject({ draft: 'half an answer', talk: room.talk })
    expect(readRoom('obi', 'p1')).toBeNull()
    expect(readRoom('ada', 'p2')).toBeNull()
    expect(readRoom(undefined, 'p1')).toBeNull()
  })
  it('is dropped after a day, or when cleared', () => {
    vi.useFakeTimers()
    saveRoom('ada', 'p1', room)
    vi.advanceTimersByTime(25 * 60 * 60 * 1000)
    expect(readRoom('ada', 'p1')).toBeNull()
    saveRoom('ada', 'p1', room)
    clearRoom()
    expect(readRoom('ada', 'p1')).toBeNull()
  })
})
