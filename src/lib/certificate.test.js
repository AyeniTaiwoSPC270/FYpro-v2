import { expect, it, vi } from 'vitest'
vi.mock('./supabase', () => ({ supabase: {} }))
import { earnedCertificates } from './certificate'

it('lists a defence that earned a certificate before it is downloaded, and never twice', () => {
  const made = { defense_session_id: 'a', score: 8, topic_title: 'Ash', issued_at: '2026-12-01', certificate_number: 'FYP-2026-000001' }
  const list = earnedCertificates([made], [
    { id: 'a', total_score: 8, completed_at: '2026-12-01', projects: { title: 'Ash' } },
    { id: 'b', total_score: 7, completed_at: '2026-12-26', projects: { title: 'Fibre' } },
  ])
  expect(list.map(c => [c.defense_session_id, c.topic_title, c.certificate_number])).toEqual([['b', 'Fibre', null], ['a', 'Ash', 'FYP-2026-000001']])
})
