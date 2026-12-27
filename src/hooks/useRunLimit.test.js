// Tests for resolveLimit — the client mirror of server-side run caps.
//
// resolveLimit is a pure function but lives in a module with React + supabase
// top-level side effects (an onAuthStateChange subscription registered at import).
// We stub those deps so the module imports cleanly, then exercise the pure logic.
//
// What must not regress: past Express Defence buyers keep paid access.

import { describe, it, expect, vi } from 'vitest'

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: { onAuthStateChange: () => ({ data: { subscription: {} } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: null, error: null }) }) }) }),
  },
}))
vi.mock('../lib/entitlements-cache', () => ({
  getCachedEntitlements: vi.fn().mockResolvedValue(null),
  invalidateCachedEntitlements: vi.fn(),
}))
vi.mock('./useUser', () => ({ useUser: () => ({ user: null }) }))

const { resolveLimit } = await import('./useRunLimit')

describe('resolveLimit — past Express Defence buyers', () => {
  it('get the same limits as the Defence Pack', () => {
    for (const key of ['project_reviewer', 'defense_simulator', 'red_flag_detector', 'topic_validator']) {
      expect(resolveLimit(key, ['express_defense'])).toBe(resolveLimit(key, ['defense_pack']))
    }
  })
})

describe('resolveLimit — existing tiers unchanged', () => {
  it('free users get the free per-step limits', () => {
    expect(resolveLimit('topic_validator', [])).toBe(3)
    expect(resolveLimit('chapter_architect', [])).toBe(3)
    expect(resolveLimit('project_reviewer', [])).toBe(1)
  })

  it('student pack raises the standard limits', () => {
    expect(resolveLimit('topic_validator', ['student_pack'])).toBe(20)
    expect(resolveLimit('project_reviewer', ['student_pack'])).toBe(10)
  })

  it('defense pack caps the simulator and red flag detector', () => {
    // 5 a day, counted on the server. A limit here would be 5 for good.
    expect(resolveLimit('defense_simulator', ['defense_pack'])).toBeNull()
    expect(resolveLimit('project_reviewer', ['defense_pack'])).toBeNull()
  })
})
