import { useState } from 'react'
import { useNavigate, Navigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { UNIVERSITIES, getFaculties, getDepartments } from '../data/universities'
import { updateUserProfile } from '../lib/db'
import { supabase } from '../lib/supabase'
import { saveOnboardingAnswers, markWalkthroughSeen } from '../lib/onboarding'
import { readDraftTopic, clearDraftTopic } from '../lib/draftTopic'
import AuthLayout from '../components/AuthLayout'

const LEVELS = ['400', '500', 'HND 2']
const OTHER = 'other'
const SOURCES = ['Friend or colleague', 'WhatsApp', 'Lecturer', 'Google Search', 'TikTok', 'Instagram', 'Twitter / X', 'Other']

// One list plus "not on the list": shows a text box when the school, faculty
// or department is missing, so nobody gets stuck at sign-up.
function PickOrType({ id, label, options, value, onChange, disabled }) {
  const [typing, setTyping] = useState(false)
  if (typing || options.length === 0) {
    return (
      <div className="fy-field">
        <label htmlFor={id}>{label}</label>
        <input id={id} className="fy-input" type="text" maxLength={120} disabled={disabled} required value={value} onChange={(e) => onChange(e.target.value)} />
      </div>
    )
  }
  return (
    <div className="fy-field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id} className="fy-input" disabled={disabled} required value={value}
        onChange={(e) => {
          if (e.target.value === OTHER) { setTyping(true); onChange('') } else onChange(e.target.value)
        }}
      >
        <option value="">Choose…</option>
        {options.map(o => <option key={o} value={o}>{o}</option>)}
        <option value={OTHER}>Not on this list</option>
      </select>
    </div>
  )
}

export default function SplashOnboarding() {
  const navigate = useNavigate()
  const { set, state, isOnboarded } = useApp()

  const [university, setUniversity] = useState(state.university || '')
  const [faculty, setFaculty]       = useState(state.faculty || '')
  const [department, setDepartment] = useState(state.department || '')
  const [level, setLevel]           = useState(state.level || '')
  const [topic, setTopic]           = useState(() => state.roughTopic || readDraftTopic())
  const [source, setSource]         = useState('')
  const [submitError, setSubmitError]   = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const canSubmit = university.trim() && faculty.trim() && department.trim() && level && !isSubmitting

  async function handleSubmit(e) {
    e.preventDefault()
    if (!canSubmit) return
    setSubmitError(null)
    setIsSubmitting(true)

    const profile = { faculty: faculty.trim(), department: department.trim(), level }
    try {
      await updateUserProfile(profile)
    } catch (err) {
      console.error('[onboarding] profile update failed:', err)
      setSubmitError('Your details were not saved. Check your connection and try again.')
      setIsSubmitting(false)
      return
    }

    // Kept in user_metadata so another device or a private window skips setup.
    const { data, error } = await supabase.auth.updateUser({ data: { onboarding_completed: true, university: university.trim() } })
    if (error) {
      console.error('[onboarding] user_metadata update failed:', error)
      setSubmitError('Your details were not saved. Check your connection and try again.')
      setIsSubmitting(false)
      return
    }

    const userId = data?.user?.id
    if (userId) {
      // Neither of these may hold the student up.
      if (source) saveOnboardingAnswers(userId, { referral_source: source })
      markWalkthroughSeen(userId)
    }

    sessionStorage.setItem('intentional_app_entry', 'true')
    set({ university: university.trim(), ...profile, roughTopic: topic.trim() })
    clearDraftTopic()
    navigate('/app')
  }

  if (isOnboarded && !isSubmitting) return <Navigate to="/dashboard" replace />

  return (
    <AuthLayout wide title="Set up your project" intro="Every step uses these details, so you only enter them once.">
      <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 18 }}>
        <PickOrType
          id="setup-university" label="School" options={Object.keys(UNIVERSITIES)} value={university}
          onChange={(v) => { setUniversity(v); setFaculty(''); setDepartment('') }}
        />
        <PickOrType
          key={`f-${university}`} id="setup-faculty" label="Faculty" options={getFaculties(university)} value={faculty}
          disabled={!university.trim()} onChange={(v) => { setFaculty(v); setDepartment('') }}
        />
        <PickOrType
          key={`d-${university}-${getFaculties(university).includes(faculty) ? faculty : ''}`}
          id="setup-department" label="Department" options={getDepartments(university, faculty)} value={department}
          disabled={!faculty.trim()} onChange={setDepartment}
        />
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="fy-label" style={{ marginBottom: 8 }}>Level</legend>
          <div className="fy-choices">
            {LEVELS.map(l => (
              <label key={l} className="fy-choice">
                <input type="radio" name="level" value={l} checked={level === l} onChange={() => setLevel(l)} />
                <span>{l}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="fy-field">
          <label htmlFor="setup-topic">Your topic so far <span className="fy-muted" style={{ fontWeight: 400 }}>(optional)</span></label>
          <textarea
            id="setup-topic" className="fy-input" style={{ minHeight: 84 }} maxLength={400}
            placeholder="For example: mobile banking and small traders in Lagos"
            value={topic} onChange={(e) => setTopic(e.target.value)}
          />
          <span className="fy-small fy-muted">A rough idea is enough. Leave it empty if you have none yet.</span>
        </div>
        <div className="fy-field">
          <label htmlFor="setup-source">How did you hear about FYPro? <span className="fy-muted" style={{ fontWeight: 400 }}>(optional)</span></label>
          <select id="setup-source" className="fy-input" value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">Choose…</option>
            {SOURCES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        {submitError && <p className="fy-note fy-note--bad" role="alert">{submitError}</p>}
        <button type="submit" className="fy-btn fy-btn--blue fy-btn--wide" disabled={!canSubmit}>{isSubmitting ? 'Saving…' : 'Continue'}</button>
      </form>
    </AuthLayout>
  )
}
