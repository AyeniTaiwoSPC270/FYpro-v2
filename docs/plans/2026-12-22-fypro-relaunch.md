# FYPro rebuild plan (v2.1)

**Core launch:** Thursday 7 January 2027. **Goal:** 50 paying users before 1 March 2027.
**Your time:** about 1 hour a day building with Claude Code, plus 30 minutes reviewing.
**Rule:** no new features beyond this list.

## The student's flow (proposed, correct it)

1. Signs up because they want help with their research, writing and reports.
2. Tells us school, department, and whether they have a topic or a draft.
3. **Topic:** Topic Validator finds or sharpens it.
4. **Plan:** Chapter Architect and Methodology Advisor lay out the chapters inside the editor.
5. **Write:** the AI drafts sections on request and the AI Supervisor flags problems.
   Sidebar: literature map, citations, charts, research guides.
   A student with a draft imports it here.
6. **Present:** slide generator and editor.
7. **Defend:** Defence Simulator, then certificate.

## What goes and what stays

| Remove from the code | Keep |
|---|---|
| Writing Planner, Abstract Generator, Instrument Builder | Topic Validator (reworked) |
| Supervisor meeting prep and supervisor email | Chapter Architect, Methodology Advisor, Literature Map |
| Ranks, achievements, momentum ring, celebrations, share cards | Project Reviewer (becomes the AI Supervisor) |
| Express Defence product and Defence Brief | Defence Simulator and certificates |
| Rating popup, push notifications, roadmap, changelog, Project Reset, referrals | Login, payments, admin |

Database tables and data stay. Git history keeps the removed code.

## Daily tasks

`You` is your part of the hour. Claude writes the code.

| Date | Claude | You | Done when |
|---|---|---|---|
| 23 Dec | Fix is ready; apply the log-table migration | Approve both, merge, try the live site | A topic check works live |
| 24 Dec | Switch to Haiku 5.5 | Compare answers on 3 real projects | You accept the quality |
| 25–26 Dec | Remove everything in the left column | Click through the preview | Nothing removed is reachable, tests pass |
| 27–28 Dec | Draft 2–3 design directions | Pick one | New design system written down |
| 29–31 Dec | New landing page and app layout | Review on your phone | You approve screenshots |
| 1–2 Jan | Editor: five chapters, formatting, Word import and export, autosave | Type and import a real chapter | Nothing lost after refresh |
| 3–4 Jan | AI drafting and AI Supervisor in the sidebar | Test on your own project | Feedback is specific and useful |
| 5 Jan | Connect topic, chapter plan, methodology, literature map | Walk the whole flow | One project carries through |
| 6 Jan | Price and paywall | Decide price and what is free; pay once yourself | Real payment unlocks access |
| 7 Jan | Fix what broke | Give it to 3 students | They finish a chapter review |

## After 7 January (selling starts at the same time)

| By | Feature | Note |
|---|---|---|
| 12 Jan | Citations (APA, IEEE, Harvard) | Built 22 December |
| 16 Jan | Charts from the student's own data | Built 22 December |
| 20 Jan | Research guides for 2–3 faculties | Built 22 December. You check the content is accurate |
| 31 Jan | Slide generator, editor and .pptx export | Built 22 December |

## Still open

- Price and free tier (needed by 6 January).

## Decided 22 December

- Look: a calm writing desk. Quiet, paper-like, the document at the centre. Light theme only.
- Name: FYPro stays.
- Each phase is its own branch and pull request, merged in order by you.

## Rules while building

- Each step goes to a preview first. The live site changes only when you approve.
- AI drafts should be marked in the editor so students check them before submitting.
- Research papers cited by the AI must come from the paper search, never invented.
- Vercel's Hobby plan is for non-commercial use: upgrade or move before taking payments.

## Haiku switch notes

- Target `claude-haiku-5-5` (now `claude-sonnet-4-6`): $0.10 / $0.50 per million tokens, up to 100K-token prompts.
- Remove `temperature: 0` in `api/_lib/anthropic-proxy.js`, `api/research.js`, `api/project-reviewer.js`.
- Send `thinking: { type: 'disabled' }`, so `content[0].text` keeps working.
- Add the model to `api/_lib/usage-tracker.js` pricing and the allowed lists in `api/ai.js` and `api/project-reviewer.js`.
- Handle `stop_reason: 'refusal'` with a clear message.
