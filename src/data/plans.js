// What each plan includes, as shown on the landing and pricing pages.
// Amounts charged live in api/_lib/pricing.js — keep the two in step.
export const PLANS = [
  {
    id: 'free',
    name: 'Free',
    price: '₦0',
    note: 'No card needed',
    includes: ['Writing editor with references, charts and Word download', '3 AI Supervisor checks, 5 fixes, 3 section drafts and 1 set of slides', 'Topic Validator, Chapter Architect and Methodology Advisor, 3 runs each', 'One Project Reviewer review', 'One practice defence'],
  },
  {
    id: 'student_pack',
    name: 'Student Plan',
    price: '₦2,000',
    note: 'One payment, no subscription',
    includes: ['40 AI Supervisor checks, 100 fixes, 40 section drafts and 10 sets of slides', 'Topic Validator, 20 runs', 'Chapter Architect and Methodology Advisor, 10 runs each', 'Literature Map, 10 runs', 'Project Reviewer, 10 reviews', 'One practice defence'],
  },
  {
    id: 'defense_pack',
    name: 'Defence Plan',
    price: '₦3,500',
    upgradePrice: '₦1,500',
    note: 'One payment, no subscription',
    includes: ['Everything in the Student Plan', 'Defence Simulator, up to 5 sessions a day', 'Examiners who speak their questions', 'Certificate when you score 7 out of 10 or more'],
  },
]
