import { describe, expect, it, vi } from 'vitest'

vi.mock('../lib/supabase', () => ({ supabase: { auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }), getSession: async () => ({ data: {} }) } } }))
const { planUsage } = await import('./planUsage')

const today = { left: { 'topic-validator': 9, claude: 27, 'literature-map': 20, workspace: 26, 'workspace-fix': 60, reviewer: 8 }, defences: 2 }
const card = (features, counts = {}, used = today) => Object.fromEntries(planUsage(features, counts, used).map(r => [r.key, r.value]))

describe('the plan card', () => {
  it('shows what is left today on the Defence Plan', () => {
    const rows = card(['defense_pack'])
    expect(rows.topic_validator).toBe('9 of 10 left today')
    expect(rows.chapter_architect).toBe('27 of 30 left today')
    expect(rows.chapter_check).toBe('26 of 40 left today')
    expect(rows.project_slides).toBe('26 of 40 left today')
    expect(rows.defense_simulator).toBe('2 of 5 left today')
    expect(Object.values(rows).join()).not.toContain('No limit')
  })

  it('gives the daily maximum when the count could not be read', () => {
    const rows = card(['defense_pack'], {}, null)
    expect(rows.chapter_architect).toBe('Up to 30 a day')
    expect(rows.defense_simulator).toBe('5 a day')
  })

  it('keeps the plan total where the plan has one', () => {
    expect(card(['student_pack'], { chapter_draft: 3 }).chapter_draft).toBe('37 of 40 left')
    expect(card([], { chapter_architect: 1 }).chapter_architect).toBe('2 of 3 left')
  })
})
