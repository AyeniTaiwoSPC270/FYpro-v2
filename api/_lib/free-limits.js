// Canonical free-tier per-step run limits — single source of truth.
//
// The SERVER enforces these in api/ai.js (the authoritative gate). The CLIENT
// mirrors them in src/hooks/useRunLimit.js purely to show the "X runs left" UI.
// Keeping them in one place removes the drift risk of the two copies disagreeing.
//
// Keys are snake_case to match the user_entitlements.run_counts JSON column and
// the client step keys. The /api/ai request contract uses kebab-case step ids
// (topic-validator), which the server normalises to snake_case before lookup.
//
// This file must stay dependency-free so it is safe to import from both the
// Vercel serverless function and the Vite client bundle.
export const FREE_STEP_LIMITS = {
  topic_validator:     3,
  chapter_architect:   3,
  methodology_advisor: 3,
};

// The AI tools for the editor and the slides, per plan. The server enforces these in
// api/_lib/workspace-ai.js. A plan that is missing here has no lifetime limit,
// only the daily one.
export const WORKSPACE_LIMITS = {
  chapter_check: { free: 3, student_pack: 40 },
  chapter_draft: { free: 3, student_pack: 40 },
  comment_fix:   { free: 5, student_pack: 100 },
  project_slides: { free: 1, student_pack: 10 },
  supervisor_corrections: { free: 2, student_pack: 20 },
};

// Full Project Reviewer reviews, per plan. Enforced in api/project-reviewer.js. The Defence Plan has only the daily limit.
export const REVIEW_LIMITS = { free: 1, student_pack: 10 };

// Requests a day for each counter, per student. Some tools share a counter. The server enforces
// these and the plan card shows what is left of them.
export const DAILY_LIMITS = {
  'topic-validator': 10,
  'literature-map':  20,
  claude:            30, // Chapter Architect and Methodology Advisor
  workspace:         40, // chapter checks, section drafts, slides and supervisor corrections
  'workspace-fix':   60,
  reviewer:          10,
};

export const DEFENCES_A_DAY = 5;
