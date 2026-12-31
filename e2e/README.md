# Student journeys

`npm run e2e` opens a real browser on a phone-sized screen and goes through FYPro like a student: signing up, checking a
topic, writing, paying, defending. It takes about a minute, and runs on every pull request.

What is real: the built pages, every file in `api/`, `middleware.js`, the rules in `vercel.json` (security headers
included), and a database made from `scripts/staging-schema.sql` and every file in `migrations/`, with its access rules.

What is pretend: Supabase's web address, Claude, Paystack, ElevenLabs, Telegram, Resend, Redis and the paper searches.
No keys are used and nothing leaves the computer. So these tests can't tell you that a real service has changed, that a
live setting is wrong, or how good the AI's answers are. Google login isn't covered either.

| File | What it checks |
|---|---|
| `account.e2e.js` | Signing up, confirming the email, setting up, the first topic, logging in, a forgotten password |
| `writing.e2e.js` | Writing is saved, the AI Supervisor, the free limit |
| `paying.e2e.js` | Paying, paying too little, Paystack's message arriving twice or from someone else |
| `defence.e2e.js` | A pass with a certificate, a fail, the one free defence |
| `private.e2e.js` | A student can't reach another student's work or give themselves a plan, and the admin page |

## Adding one

- Name the file `something.e2e.js` and take `test` from `helpers.js`. `student({ topic, plan })` gives you someone who is logged in.
- `server('sql', …)` looks in the database, `server('outbox')` shows the emails and alerts that would have been sent.
- A test also fails when the page has an error, our security headers stop something, or anything asks for the internet.
- A new AI prompt needs an answer in `server/claude.js`, and a new outside service needs one in `server/outside.js`. The run says which one is missing.
- Break the thing you are testing once, to see the test fail.

One journey: `npm run e2e -- paying`. To skip the build when only tests changed: `E2E_KEEP_BUILD=1 npm run e2e`.
