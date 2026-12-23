// The five steps, in order. Index = position in state.stepsCompleted / state.currentStep.
export const STEPS = [
  { key: 'topic_validator',     name: 'Topic Validator',     todo: 'Check that your topic will be accepted',       action: 'Check my topic' },
  { key: 'chapter_architect',   name: 'Chapter Architect',   todo: 'Get an outline and papers for every chapter',  action: 'Plan my chapters' },
  { key: 'methodology_advisor', name: 'Methodology Advisor', todo: 'Choose a method you can defend',               action: 'Choose my method' },
  { key: 'project_reviewer',    name: 'Project Reviewer',    todo: 'Upload a draft and get comments on it',        action: 'Review my draft' },
  { key: 'defense_prep',        name: 'Defence Simulator',   todo: 'Answer three examiners before the real panel', action: 'Practise my defence' },
]

// The planning steps open in order. The reviewer and the simulator are always open:
// students arrive with a finished draft, and each one runs its own trial or paywall check.
const FIRST_OPEN_STEP = 3

// Writing happens in the editor (/write), between planning and review. It isn't a
// numbered step because it is never "done", so it has no place in stepsCompleted.
export const WRITE_BEFORE_STEP = 3

// Slides (/slides) are made just before the practice defence, and aren't numbered either.
export const SLIDES_BEFORE_STEP = 4

export function canOpenStep(stepsCompleted, index) {
  return index <= stepsCompleted.lastIndexOf(true) + 1 || index >= FIRST_OPEN_STEP
}

export function nextStepIndex(stepsCompleted) {
  const next = stepsCompleted.findIndex(done => !done)
  return next === -1 ? STEPS.length - 1 : next
}

export function stepNumber(stepKey) {
  return Math.max(0, STEPS.findIndex(s => s.key === stepKey)) + 1
}
