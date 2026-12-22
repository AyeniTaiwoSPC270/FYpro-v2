import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { PANEL, examinerIndex, scoreBand } from '../../data/defence'

const day = iso => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

export default function PastSessions({ projectId }) {
  const [sessions, setSessions] = useState(null)
  const [failed, setFailed] = useState(false)
  const [openId, setOpenId] = useState(null)
  const [turns, setTurns] = useState({})

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('defense_sessions')
      .select('id, completed_at, total_score, turns_count, defense_certificates(certificate_number)')
      .eq('project_id', projectId)
      .eq('status', 'completed')
      .order('completed_at', { ascending: false })
    setFailed(!!error)
    if (!error) setSessions(data || [])
  }, [projectId])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request returns
  useEffect(() => { load() }, [load])

  async function toggle(id) {
    if (openId === id) { setOpenId(null); return }
    setOpenId(id)
    if (turns[id]) return
    const { data, error } = await supabase
      .from('defense_turns')
      .select('turn_number, examiner_question, student_answer, scores')
      .eq('session_id', id)
      .order('turn_number', { ascending: true })
    if (!error) setTurns(prev => ({ ...prev, [id]: data || [] }))
  }

  if (failed) {
    return <div className="fy-note fy-note--bad fy-error"><p>Your past defences did not load.</p><button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={load}>Try again</button></div>
  }
  if (!sessions) return <p className="st-hint">Loading…</p>
  if (sessions.length === 0) return <p>No finished defences yet.</p>

  return (
    <ul className="st-folds">
      {sessions.map(s => {
        const band = scoreBand(s.total_score ?? 0)
        const certificate = s.defense_certificates?.[0]?.certificate_number
        const open = openId === s.id
        return (
          <li key={s.id} className="st-fold">
            <button type="button" className="st-fold__top" aria-expanded={open} onClick={() => toggle(s.id)}>
              <span className="st-fold__num">{s.total_score ?? '?'}</span>
              <b>{day(s.completed_at)}</b>
              <small><span className={`st-tag st-tag--${band.tone}`}>{band.label}</span></small>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6l5 5 5-5" /></svg>
            </button>
            {open && (
              <div className="st-fold__body">
                {certificate && <p>Certificate {certificate}</p>}
                {!turns[s.id] ? <p>Loading…</p> : turns[s.id].length === 0 ? <p>The questions and answers were not saved for this one.</p> : (
                  <ol className="st-asks">
                    {turns[s.id].map(turn => (
                      <li key={turn.turn_number}>
                        <b>{turn.examiner_question}</b>
                        <div>
                          <p>{turn.student_answer}</p>
                          {(turn.scores || []).map((score, i) => (
                            <p key={i} className="st-hint"><strong>{PANEL[examinerIndex(score.examiner)].short}, {score.score ?? '?'}/10.</strong> {score.score_reasoning}</p>
                          ))}
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
