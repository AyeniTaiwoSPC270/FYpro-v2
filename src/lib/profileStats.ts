// Account-level stats for /profile.
//
// The project state provider only ever holds ONE project even when the user has
// several, so we read the user's projects and steps straight from Supabase (RLS
// scopes them to the signed-in user) and derive everything in one pass.
//
// Pure derivation only — the query lives in db.ts, so this module stays importable
// without a Supabase client (and therefore unit-testable).

export const STEP_TYPES = [
  'topic_validator',
  'chapter_architect',
  'methodology_advisor',
  'project_reviewer',
  'defense_prep',
] as const

export interface ProfileStats {
  projectCount: number
  lastActiveAt: string | null
  progress: { completed: number; total: number }
}

export interface ProjectRow {
  id: string
  updated_at: string | null
}

export interface StepRow {
  project_id: string
  step_type: string
}

export function computeProfileStats(projects: ProjectRow[], steps: StepRow[]): ProfileStats {
  // Most recently updated project — the one the dashboard opens into.
  const latest = [...projects].sort((a, b) =>
    (b.updated_at ?? '').localeCompare(a.updated_at ?? '')
  )[0]

  // Distinct step types — a step re-run writes another row and must not count twice.
  const done = new Set(
    steps
      .filter((s) => s.project_id === latest?.id && (STEP_TYPES as readonly string[]).includes(s.step_type))
      .map((s) => s.step_type)
  )

  return {
    projectCount: projects.length,
    lastActiveAt: latest?.updated_at ?? null,
    progress: { completed: done.size, total: STEP_TYPES.length },
  }
}

export function formatLastActive(iso: string | null, now: Date = new Date()): string {
  if (!iso) return '—'
  const then = new Date(iso)
  if (Number.isNaN(then.getTime())) return '—'

  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((startOfDay(now) - startOfDay(then)) / 86_400_000)

  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  return then.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}
