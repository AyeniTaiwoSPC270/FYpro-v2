import { describe, it, expect } from 'vitest'
import { computeProfileStats, formatLastActive } from './profileStats'

const older = { id: 'old', updated_at: '2026-07-10T10:00:00Z' }
const latest = { id: 'new', updated_at: '2026-07-12T10:00:00Z' }
const step = (project_id, step_type) => ({ project_id, step_type })

describe('computeProfileStats', () => {
  it('reports progress on the most recently updated project only', () => {
    const stats = computeProfileStats(
      [older, latest],
      [step('old', 'topic_validator'), step('old', 'chapter_architect'), step('new', 'topic_validator')]
    )
    expect(stats).toEqual({
      projectCount: 2,
      lastActiveAt: latest.updated_at,
      progress: { completed: 1, total: 5 },
    })
  })

  it('counts a re-run step once and ignores steps that no longer exist', () => {
    const stats = computeProfileStats(
      [latest],
      [step('new', 'topic_validator'), step('new', 'topic_validator'), step('new', 'writing_planner'), step('new', 'defense_brief')]
    )
    expect(stats.progress).toEqual({ completed: 1, total: 5 })
  })

  it('handles a user with no projects', () => {
    expect(computeProfileStats([], [])).toEqual({
      projectCount: 0,
      lastActiveAt: null,
      progress: { completed: 0, total: 5 },
    })
  })
})

describe('formatLastActive', () => {
  const now = new Date(2026, 6, 13, 9, 0) // 13 July 2026, local

  it('says Today for activity earlier the same day', () => {
    expect(formatLastActive(new Date(2026, 6, 13, 1, 0).toISOString(), now)).toBe('Today')
  })

  it('says Yesterday for the previous calendar day', () => {
    expect(formatLastActive(new Date(2026, 6, 12, 23, 0).toISOString(), now)).toBe('Yesterday')
  })

  it('counts days within the last week', () => {
    expect(formatLastActive(new Date(2026, 6, 10, 12, 0).toISOString(), now)).toBe('3 days ago')
  })

  it('falls back to a date beyond a week', () => {
    expect(formatLastActive(new Date(2026, 5, 20, 12, 0).toISOString(), now)).toBe('20 Jun')
  })

  it('renders a dash when there is no activity', () => {
    expect(formatLastActive(null, now)).toBe('—')
  })
})
