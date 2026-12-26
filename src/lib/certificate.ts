import { supabase } from './supabase'

export interface Certificate {
  id:                 string
  user_id:            string
  defense_session_id: string
  score:              number
  topic_title:        string
  recipient_name:     string
  issued_at:          string
  certificate_number: string
}

/**
 * POST /api/certificate with the defense session ID, trigger a PDF download.
 * Throws 'NAME_REQUIRED' (as error.message) when the user has no full_name set.
 */
export async function downloadCertificate(
  defenseSessionId: string,
  style:       'prestige' | 'modern' | 'dark' = 'modern',
  orientation: 'portrait' | 'landscape'       = 'portrait',
): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.access_token) throw new Error('Not authenticated')

  const res = await fetch('/api/certificate', {
    method: 'POST',
    headers: {
      'Content-Type':  'application/json',
      'Authorization': `Bearer ${session.access_token}`,
    },
    body: JSON.stringify({ defense_session_id: defenseSessionId, style, orientation }),
  })

  if (!res.ok) {
    let data: { error?: string; message?: string } = {}
    try { data = await res.json() } catch { /* ignore */ }
    throw new Error(data.error || data.message || 'Failed to generate certificate')
  }

  const blob = await res.blob()
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement('a')
  const disposition = res.headers.get('Content-Disposition') || ''
  const match = disposition.match(/filename="([^"]+)"/)
  a.download = match?.[1] || 'FYPro-Certificate.pdf'
  a.href = url
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

/** A certificate the student earned. It gets its number the first time it is downloaded. */
export type EarnedCertificate = Pick<Certificate, 'defense_session_id' | 'score' | 'topic_title' | 'issued_at'> & { certificate_number: string | null }

interface PassedDefence {
  id:           string
  total_score:  number
  completed_at: string
  projects:     { title: string | null } | { title: string | null }[] | null
}

/** Certificates already made, plus defences that earned one nobody has downloaded yet. Newest first. */
export function earnedCertificates(certs: Certificate[], passed: PassedDefence[]): EarnedCertificate[] {
  const made = new Set(certs.map(c => c.defense_session_id))
  const waiting = passed.filter(s => !made.has(s.id)).map(s => ({
    defense_session_id: s.id,
    score:              s.total_score,
    topic_title:        [s.projects].flat()[0]?.title?.trim() || 'Final Year Research Project',
    issued_at:          s.completed_at,
    certificate_number: null,
  }))
  return [...certs, ...waiting].sort((a, b) => Date.parse(b.issued_at) - Date.parse(a.issued_at))
}

/** Every certificate the signed-in user has earned. */
export async function fetchMyCertificates(): Promise<EarnedCertificate[]> {
  const [certs, passed] = await Promise.all([
    supabase.from('defense_certificates').select('*'),
    supabase.from('defense_sessions').select('id, total_score, completed_at, projects(title)').eq('status', 'completed').gte('total_score', 7),
  ])
  const error = certs.error || passed.error
  if (error) throw new Error(error.message)
  return earnedCertificates(certs.data ?? [], (passed.data ?? []) as PassedDefence[])
}
