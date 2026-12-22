# FYPro relaunch: task plan

**Build deadline:** Thursday 7 January 2027. **Sales goal:** 50 paying users before 1 March 2027.

**The product in one line:** defence preparation for final-year students, with a free topic check as the way in.
Flow: Project Reviewer → Defence Brief → Defence Simulator.

**Owner:** `Claude` = done in a session and reviewed by you. `You` = needs your judgment, accounts or face.

## Phase 1: Make it work (22–27 December)

| # | Task | Owner | Done when |
|---|---|---|---|
| 1 | Fix the `.catch` crash in the AI cost log | Claude | **Done** on the branch, not yet deployed |
| 2 | Apply `migrations/0043_ai_call_log.sql` to the live database | Claude, after your yes | Table exists |
| 3 | Merge and deploy the fix | You approve | A live topic check returns a result |
| 4 | Switch AI calls to Haiku 5.5 (notes below) | Claude | Tests pass |
| 5 | Compare Sonnet and Haiku answers on 3 real projects (topic check, review, defence) | Claude runs, you judge | You accept the Haiku quality, or keep Sonnet where you don't |
| 6 | Test every kept feature, then one real payment end to end | Claude and you | Each works on a phone |

## Phase 2: Cut and reskin (28 December – 4 January)

| # | Task | Owner | Done when |
|---|---|---|---|
| 7 | Approve the keep/hide list below | You | Ticked |
| 8 | Hide the cut features (no code or data deleted) | Claude | Not reachable from any screen |
| 9 | Pick the name and look: keep "FYPro" or not, colours, font | You | One-page decision |
| 10 | New landing page and app shell in that look | Claude | You approve screenshots |
| 11 | Remove testimonials that aren't from real students | You confirm, Claude removes | Only real quotes remain |
| 12 | Shorten signup to reach the first result quickly | Claude | Signup to result in under 3 minutes |

## Phase 3: Ready to sell (5–7 January)

| # | Task | Owner | Done when |
|---|---|---|---|
| 13 | Count the funnel: signup, first result, paywall, paid | Claude | One query shows all four |
| 14 | Check hosting terms: Vercel's Hobby plan is for non-commercial use | You | Upgraded or moved |
| 15 | Ask 10 UNILAG final-year students: when is your defence, what worries you, would you pay ₦2,000? | You | 10 answers written down |
| 16 | Write the WhatsApp message, class-rep pitch and 3 short video scripts | Claude | You approve |

## After 7 January: selling

50 payers in the 7 weeks to 28 February is about 7 a week. If 10–20% of students who try it pay
(an assumption to check in the first fortnight), that needs 250–500 students trying it.

Each week: message 5 class reps, post twice, speak to 5 users, check the funnel, fix the biggest drop.
**Checkpoint, 24 January:** fewer than 10 payers means changing the offer or channel before building more.

## Keep or hide (task 7)

| Keep | Hide |
|---|---|
| Topic check (free) | Writing Planner |
| Project Reviewer | Literature Map, Abstract Generator, Instrument Builder |
| Defence Brief | Supervisor email and meeting prep |
| Defence Simulator and certificate | Ranks, achievements, momentum ring, celebrations |
| Chapter Architect and Methodology (inside the app, not advertised) | Rating popup, push notifications |
| Referrals | Roadmap, changelog, Project Reset |

Evidence (successful AI calls by accounts that aren't yours): Reviewer 5 users, Simulator 2, most others 0 or 1.
The numbers are very small, so task 15 matters more than they do.

## Haiku switch notes (task 4)

- The app runs `claude-sonnet-4-6` today. Target: `claude-haiku-5-5`.
- Price per million tokens, input / output: $3 / $15 now, $0.10 / $0.50 on Haiku 5.5 (prompts up to 100K tokens).
- Remove `temperature: 0` in `api/_lib/anthropic-proxy.js`, `api/research.js` and `api/project-reviewer.js`. Haiku 5.5 rejects it.
- Thinking is on by default and breaks code that reads `content[0].text`. Send `thinking: { type: 'disabled' }`.
- Add Haiku 5.5 to the price table and the allowed-model lists (`api/_lib/usage-tracker.js`, `api/ai.js`, `api/project-reviewer.js`).
- Haiku 5.5 can decline a request with no automatic fallback. Show a clear message when `stop_reason` is `refusal`.

## Budget ($20 of API credit)

Recent Sonnet days averaged up to about $0.40 per request. Haiku 5.5 is about 30 times cheaper per token,
so $20 should cover testing and well over 50 users. Keep `DAILY_CAP_USD` low (for example $2).
