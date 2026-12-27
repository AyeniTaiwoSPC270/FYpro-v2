import { describe, it, expect, vi } from 'vitest'

vi.mock('../lib/supabase', () => ({ supabase: { auth: { onAuthStateChange: () => ({ data: { subscription: {} } }) } } }))

const { hydrateSteps } = await import('./useProjectState')

describe('hydrateSteps', () => {
  it('gives an empty project a clean start', () => {
    expect(hydrateSteps([])).toEqual({ stepsCompleted: [false, false, false, false, false], stepsSkipped: [false, false, false, false, false], currentStep: 0 })
  })

  it('restores the method the student chose, not only the advice', () => {
    const advice = { recommended: 'Quantitative', chosen_methodology: 'Mixed Methods' }
    const fields = hydrateSteps([{ step_type: 'methodology_advisor', result_json: advice }])
    expect(fields.chosenMethodology).toBe('Mixed Methods')
    expect(fields.methodology).toEqual(advice)
    expect(fields.currentStep).toBe(3)
  })

  it('shows a suggestion again without counting the step as done', () => {
    const fields = hydrateSteps([
      { step_type: 'topic_validator', result_json: { refined_topic: 'My topic', suggested: [{ title: 'A paper' }] } },
      { step_type: 'chapter_architect', result_json: { chapters: [], not_chosen: true } },
    ])
    expect(fields.chapterStructure).toBeTruthy()
    expect(fields.stepsCompleted).toEqual([true, false, false, false, false])
    expect(fields.currentStep).toBe(1)
  })

  it('opens the next step for work they already had, without a made-up result', () => {
    const fields = hydrateSteps([
      { step_type: 'topic_validator', result_json: { skipped: true, refined_topic: 'My topic' } },
      { step_type: 'methodology_advisor', result_json: { skipped: true, chosen_methodology: 'Qualitative' } },
    ])
    expect(fields).toMatchObject({ topicValidation: null, methodology: null, chosenMethodology: 'Qualitative', stepsSkipped: [true, false, true, false, false] })
    expect(fields.currentStep).toBe(3)
  })

  it('stays on the last step once it is done, and ignores removed step types', () => {
    const fields = hydrateSteps([{ step_type: 'defense_prep', result_json: {} }, { step_type: 'writing_planner', result_json: {} }])
    expect(fields.stepsCompleted).toEqual([false, false, false, false, true])
    expect(fields.currentStep).toBe(4)
  })
})
