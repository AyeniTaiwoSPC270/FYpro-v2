import { useState } from 'react'
import { useNavigate, Navigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { updateUserProfile } from '../lib/db'
import { supabase } from '../lib/supabase'
import { trackEvent } from '../lib/analytics'
import { saveOnboardingAnswers, markWalkthroughSeen } from '../lib/onboarding'
import { readDraftTopic, clearDraftTopic, takeReviewFirst } from '../lib/draftTopic'
import { STEPS } from '../data/steps'
import AuthLayout from '../components/AuthLayout'
import SchoolFields from '../components/SchoolFields'
import WhereNow from '../components/WhereNow'
import { useProjectState } from '../hooks/useProjectState'
import { stageReady, startFrom } from '../data/stages'

const SOURCES = ['Friend or colleague', 'WhatsApp', 'Lecturer', 'Google Search', 'TikTok', 'Instagram', 'Twitter / X', 'Other']

export default function SplashOnboarding() {
  const navigate = useNavigate()
  const { set, state, isOnboarded, navigateStep } = useApp()
  const { haveAlready, keepTopic } = useProjectState()

  const [school, setSchool] = useState({
    university: state.university || '', faculty: state.faculty || '', department: state.department || '', level: state.level || '',
  })
  const { university, faculty, department, level } = school
  const [now, setNow]               = useState(() => ({ stage: 'topic', topic: state.roughTopic || readDraftTopic(), method: '' }))
  const [source, setSource]         = useState('')
  const [submitError, setSubmitError]   = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const canSubmit = university.trim() && faculty.trim() && department.trim() && level && stageReady(now) && !isSubmitting

  async function handleSubmit(e) {
    e.preventDefault()
    if (!canSubmit) return
    setSubmitError(null)
    setIsSubmitting(true)

    const profile = { university: university.trim(), faculty: faculty.trim(), department: department.trim(), level }
    const start = startFrom(now)
    try {
      await updateUserProfile(profile)
      if (start.have.topic) await haveAlready(start.have, profile)
    } catch (err) {
      console.error('[onboarding] saving the details failed:', err)
      setSubmitError('Your details were not saved. Check your connection and try again.')
      setIsSubmitting(false)
      return
    }

    // Kept in user_metadata so another device or a private window skips setup.
    const { data, error } = await supabase.auth.updateUser({ data: { onboarding_completed: true, university: profile.university } })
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

    trackEvent('setup_finished', { stage: now.stage, heard_from: source || 'not said', level: String(level) })
    sessionStorage.setItem('intentional_app_entry', 'true')
    set(profile)
    keepTopic(now.topic.trim())
    clearDraftTopic()
    // They asked for the review on the landing page. Pasted corrections still go to the editor.
    const reviewFirst = takeReviewFirst() && now.stage !== 'corrections'
    navigateStep(reviewFirst ? STEPS.findIndex(step => step.key === 'project_reviewer') : start.step)
    navigate(reviewFirst ? '/app' : start.path)
  }

  if (isOnboarded && !isSubmitting) return <Navigate to="/dashboard" replace />

  return (
    <AuthLayout wide title="Set up your project" intro="Every step uses these details, so you only enter them once.">
      <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 18 }}>
        <SchoolFields value={school} onChange={setSchool} />
        <WhereNow value={now} onChange={setNow} />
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
