import { supabase } from './supabase'

export interface OnboardingAnswers {
  referral_source?: string | null
  expected_defence_band?: string | null
  primary_goal?: string | null
  notify_email?: boolean | null
  notify_push?: boolean | null
}

/**
 * Upserts onboarding question answers for the user.
 * All fields are optional — only non-undefined keys are written.
 * Returns true on success, false on any error (caller should not block on failure).
 */
export async function saveOnboardingAnswers(
  userId: string,
  answers: OnboardingAnswers
): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('user_onboarding')
      .upsert({ user_id: userId, ...answers }, { onConflict: 'user_id' })

    if (error) {
      console.error('[onboarding] saveOnboardingAnswers failed:', error.message)
      return false
    }
    return true
  } catch (err) {
    console.error('[onboarding] saveOnboardingAnswers unexpected error:', err)
    return false
  }
}

/**
 * Records that the user has seen (or dismissed) the walkthrough card.
 * Prevents the walkthrough from reappearing on future logins.
 */
export async function markWalkthroughSeen(userId: string): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('user_onboarding')
      .upsert(
        { user_id: userId, walkthrough_seen_at: new Date().toISOString() },
        { onConflict: 'user_id' }
      )

    if (error) {
      console.error('[onboarding] markWalkthroughSeen failed:', error.message)
      return false
    }
    return true
  } catch (err) {
    console.error('[onboarding] markWalkthroughSeen unexpected error:', err)
    return false
  }
}
