# CLAUDE.md — FYPro v2
# Read this file at the start of every Claude Code session.
# It is the single source of truth for what this project is,
# how it is structured, what you must never do, and what v3 requires.

---

## 1. WHAT IS FYPRO

FYPro is an AI-powered research companion for Nigerian final year university students.
Tagline: "Your Final Year Companion."

It is NOT a general study tool, NOT a plagiarism tool, NOT an essay writer.
It guides students through a structured five-step research project workflow —
from raw topic idea to walking into their defense ready.

Target user: ~500,000 Nigerian final year students annually.
Expansion planned: Ghana, Kenya, South Africa (v3+).

The five steps: Topic Validator → Chapter Architect (with the Literature Map) →
Methodology Advisor → Project Reviewer → Defense Simulator.
Between steps 3 and 4 students write in the editor at /write (v2.1), and before step 5 they can make
defence slides at /slides. Neither is a numbered step. Free project guides are public at /guides.

**Removed December 2026 (v2.1 rebuild, phase 3) — do not bring back:** Express Defence as a
separate product, Defence Brief, Writing Planner, Abstract Generator, Instrument Builder,
Supervisor Meeting Prep, Supervisor Email, achievements/ranks/badges/momentum ring, rating
pop-ups, web push, referrals, share cards, changelog, roadmap, onboarding tour, paid Project Reset.
Their database tables and rows were kept. Helper codes (section 7) are a different, smaller thing the owner asked for. The plan is docs/plans/2026-12-22-fypro-relaunch.md.

**Past buyers keep access.** `express_defense` is no longer sold, but accounts that hold it get
the Project Reviewer and Defense Simulator everywhere `defense_pack` does. Never drop it from an
access check.

The Defense Simulator:
Claude plays a hostile external examiner — three AI personas:
- The Methodologist
- The Subject Expert
- The External Examiner
Questions adapt based on answers. Gaps identified live. Students cannot walk in unprepared.
Scores 7/10+ unlock a downloadable defense certificate (FYP-2026-XXXXXX serial format).
ElevenLabs TTS voices assigned per examiner persona.
Free trial: 3 questions before paywall.

Related products (same founder, different problems):
- CourseMap — lecture/coursework companion
- Spectra — personal growth companion

---

## 2. TECH STACK

Frontend:    React (Vite) — NOT vanilla HTML/CSS/JS (v1 artifacts were removed from the repo May 2026)
Styling:     Plain CSS files in src/styles with variables from theme.css (Tailwind is still installed for its reset and `sr-only`)
Routing:     React Router v7 (upgraded from v6 June 2026 to patch a DoS vulnerability)
Hosting:     Vercel (Hobby plan — 12 serverless function limit, 1 cron job limit)
Auth:        Supabase (email/password with email confirmation required + Google OAuth)
Database:    Supabase (PostgreSQL with RLS enabled on all tables)
Payments:    Paystack LIVE keys active — one-time payments, not subscriptions
AI:          Anthropic Claude API — proxied through Vercel serverless functions
Voice:       ElevenLabs TTS (examiner voices in Defense Simulator)
Cache:       Upstash Redis (rate limiting + response caching)
Error:       Sentry (PII scrubbed via beforeSend hook — no email/username in logs)
Analytics:   PostHog (behavioural analytics — custom events incl. paywall_shown funnel)
Email:       Resend via hello@fypro.com.ng (Day 0/3/7 nurture, payment receipt, broadcast — all built in api/_lib/emails.js)
PWA:         vite-plugin-pwa + Workbox (injectManifest) — installable app, app-shell caching, offline snapshot, SW update toast
Validation:  Zod schemas on api/ai, api/auth, api/payments + request trace IDs (X-Trace-Id → Sentry tag)
Testing:     vitest (npm run test) + tsc typecheck (npm run typecheck) — coverage is partial, mainly lib/generateReport
             Journeys in a real browser (npm run e2e): e2e/README.md. Nothing in them reaches a real service or costs money
Monitoring:  Telegram bot (@fypro_admin_bot) — real-time alerts + admin commands; UptimeRobot pings /api/admin?action=ping; error-spike cron alert
Staging:     separate Vercel project with VITE_APP_ENV=staging (visible banner + Sentry environment tag)
DNS/CDN:     Cloudflare (nameservers active, email routing hello@fypro.com.ng → ayenit381@gmail.com)

---

## 3. FILE STRUCTURE

```
fypro-v2/
├── src/
│   ├── App.jsx                    # Routes. /, /pricing, /about, /contact are imported statically (prerendered)
│   │                              #   Guides and the legal pages are prerendered too, loaded first by lib/earlyPages.js. A new guide needs chapterGuides.js,
│   │                              #   its place in ORDER (guides.js), sitemap.xml, llms.txt and a share picture. A new app route must be added to
│   │                              #   vercel.json (rewrite and noindex header), or it is a 404 on the live site. scripts/routes.test.js checks
│   ├── main.jsx / index.css       # Entry. index.css only has @imports
│   ├── pages/                     # One file per route
│   │   ├── LandingPage, Pricing, About, Contact, Privacy, Terms, CookiePolicy
│   │   ├── Login, Signup, ForgotPassword, ResetPassword, VerifyEmail, auth/AuthConfirm
│   │   ├── SplashOnboarding.jsx   # /start: school, faculty, department, level, and where the student is now (WhereNow)
│   │   ├── Dashboard.jsx          # Current project first, older projects below
│   │   ├── Profile, Settings, account/MyCertificates
│   │   ├── Write.jsx              # /write: chapters, page, AI Supervisor / Draft / Plan panels
│   │   ├── Slides.jsx             # /slides: slide list, preview, words, PowerPoint download
│   │   ├── Guides.jsx             # /guides and /guides/:slug, public
│   │   ├── VerifyCertificate.jsx  # Public, /verify/:certNumber
│   │   ├── PaymentSuccess, MaintenancePage, NotFound
│   │   └── admin/Health.jsx       # Mission Control (/admin goes here). parts.jsx = shared pieces, format.js = names and dates,
│   │                              #   Visits.jsx = the Visits tab (PostHog), Helpers.jsx = helper codes, Mail.jsx = email one person,
│   │                              #   SecondStep.jsx = the authenticator code, TestAccounts.jsx = the owner ticks test accounts (app_config test_accounts, api/_lib/test-accounts.js).
│   │                              #   A new money, sign-up or project number must leave them out
│   │                              #   Same design as the rest. styles/admin.css loads with this page only
│   ├── features/
│   │   ├── shell/                 # AppShell (sidebar + frame), StepParts (shared parts of a step)
│   │   ├── topicValidator/ chapterArchitect/ literatureMap/ methodology/ projectReviewer/
│   │   ├── write/                 # Editor: store.js (saving), doc.js + sources.js + reading.js (pure),
│   │   │                          #   extensions.js (TipTap), toWord/fromWord, panels, useWritten (for other tools)
│   │   │                          #   chart.js (figure data + shapes), drawFigure.js (shapes to SVG/PNG), FigureDialog, SourcesPanel
│   │   │                          #   endMatter.js (pure: preliminary pages, references and appendices from an imported file)
│   │   │                          #   wordExtras.js + pictures.js: what mammoth drops on import (pictures, Word charts, equations,
│   │   │                          #   footnotes, centred text, colour, widths). Check survive.test.js when changing import or download
│   │   │                          #   A whole-project download has page numbers worked out by docx/layout (about 350 KB, loaded only then; close, not
│   │   │                          #   always exact, and Word recounts them) and blank certification, dedication and acknowledgements pages. A chart's
│   │   │                          #   numbers sit in the file's own properties (chart.js), never in the picture's description
│   │   │                          #   memory.js (pure: what a check remembers for the next one)
│   │   │                          #   splitChapter.js (pure: moves later chapters, references and appendices out of a chapter)
│   │   │                          #   Corrections (paste window) + corrections.js (pure: the real supervisor's list)
│   │   ├── slides/                # deck.js (pure: data + sizes), SlideView (preview), toSlides.js (PowerPoint, lazy)
│   │   ├── guides/                # guides.js + questions.js + chapterGuides.js (all the text), guideFor.js (department to guide; safe to import anywhere)
│   │   ├── defensePrep/           # DefensePrep (flow), DefenceRoom (full screen), DefenceResults,
│   │   │                          #   PastSessions, useExaminerVoice (speech + dictation)
│   │   ├── dashboard/             # DashTopBar, DashModals
│   │   └── account/               # AccountLayout, EmailSettings, DeleteCards
│   ├── components/                # Shared: Dialog, AuthLayout, PublicLayout, SchoolFields, WhereNow, PaidFeatureGate,
│   │                              #   NotificationPanel, ReportButton, Toast, FyproLogo, skeletons/, icons/ ...
│   ├── data/                      # steps.js, stages.js (where the student starts), plans.js, planUsage.js, defence.js, universities.js, support.js
│   ├── hooks/                     # useProjectState (project loading), usePaidFeatures, usePaystackCheckout, useRunLimit ...
│   ├── context/                   # AppContext (project state), AuthContext
│   ├── lib/                       # supabase, analytics, sentry, certificate, generateReport, db, offline-snapshot ...
│   ├── services/                  # api.js, prompts.js (defense + reviewer prompts live SERVER-side)
│   └── styles/                    # base, theme (tokens), site, landing, home, workspace, steps, defence-room, account, admin (not in index.css)
├── api/                           # Vercel serverless functions (12 max on Hobby plan)
│   ├── admin.js                   # Admin data + Sentry + Telegram commands + ping + error-check + maintenance toggle
│   │                              #   + data-tab (KPIs, 8 chart datasets, 29 table counts)
│   │                              #   + data-browse (paginated table viewer, search + sort)
│   │                              #   + submit-report (user issue reports → user_reports table + Telegram alert)
│   ├── ai.js                      # Claude proxy — workflow + defense
│   ├── auth.js                    # Login/signup/forgot-password + rate limiting + ban enforcement
│   │                              #   Per-IP (10/15min) + per-email (20/1hr, SHA-256 hashed) limiters on login
│   │                              #   isNewUser guard: users table update + Telegram alert + welcome notification
│   │                              #   only fire for genuine new signups. The welcome email waits until the address is confirmed
│   ├── certificate.js             # Certificate record creation/verification (score >= 7/10)
│   ├── notify.js                  # Telegram alerts + bot webhook + push subscribe/unsubscribe + send-nudges cron
│   │                              #   + submit-report handler + /data command (query any of 31 tables)
│   ├── payments.js                # Paystack initiate/verify/webhook/consume-reset (CAS guard)
│   ├── project-reviewer.js        # PDF upload + Claude review (1 free, 10 on Student, 4 MB cap)
│   ├── research.js                # Semantic Scholar + OpenAlex + Claude. action=cite: paper search for the editor,
│   │                              #   no AI, login needed, 100/user/day and 300/IP/day
│   ├── send-nurture-email.ts      # Welcome + Day 3 + Day 7 email sequences
│   ├── speak.js                   # ElevenLabs TTS proxy (gated on defense_pack). Only reads a line the panel just said to that student, once
│   │                              #   (allowVoice in voice.js). Otherwise it answers 409 and their phone reads the question
│   ├── _lib/                      # Shared utilities (not Vercel functions)
│   │   ├── cors.js                # setCorsHeaders() — used by every endpoint
│   │   ├── supabase-admin.js      # Service-role Supabase client
│   │   ├── telegram.js            # sendTelegramAlert(), sendTelegramAlertOnce(), broadcast helpers
│   │   ├── pricing.js             # Plan definitions and kobo amounts
│   │   ├── papers.js              # Semantic Scholar + OpenAlex fetch logic
│   │   ├── choose-papers.js       # Which papers a draft may use, decided before it is written
│   │   ├── paper-text.js          # Reads inside free copies of papers for drafts (PDF or Europe PMC XML)
│   │   ├── credit-user.js         # Grant entitlements after verified payment
│   │   ├── cache.js               # Upstash response caching
│   │   ├── rate-limit.js          # Upstash rate limiter helpers
│   │   ├── client-ip.js           # The visitor's own address behind Cloudflare. Every per-address limit uses it, never the raw header
│   │   ├── backup.js              # A locked copy of the database every night (with the daily report), kept 28 days in Cloudflare KV.
│   │   │                          #   Open one: scripts/open-backup.mjs. Pictures, uploaded files and passwords are not in it
│   │   ├── login-alert.js         # At most one login alert a day per address for one account
│   │   ├── defence-rules.js       # Questions, answers and words in a defence (shared with the browser)
│   │   ├── defence-talk.js        # The panel's prompts, and the seal that proves what was said was not changed
│   │   ├── usage-tracker.js       # Daily token/cost tracking
│   │   ├── emails.js              # Every email we send: layout, words, escaping
│   │   ├── human-check.js         # Turnstile for our own forms. For sign-in, api/auth.js passes `human` on and Supabase checks it. New form: useHumanCheck.jsx
│   │   ├── failure-policy.js      # W2: shared fail-open/fail-closed guardedCheck() — see docs/architecture decision table
│   │   ├── reliable-async.js      # W2: retry + dead-letter for fire-and-forget side effects (reliably())
│   │   ├── ai-cost-log.js         # W3: per-call Anthropic cost/token/cache/trace ledger (logAiCall)
│   │   ├── workspace-ai.js        # Editor AI: chapter checks, section drafts, slides (/api/ai?action=workspace)
│   │   ├── certificate-pdf.js     # Draws the certificate: 3 designs, upright or sideways
│   │   ├── pdf-brand.js           # Logo, colours, font and text clean-up for our PDFs (shared with the browser)
│   │   ├── ready.js               # When work is "Ready", must fix or could improve, and what the last check said (shared with the browser)
│   │   ├── exact-lines.js         # The paper's own words behind each citation in a draft or a fix
│   │   ├── read-twice.js          # Second reader for the first check of a chapter or draft
│   │   ├── founders.js            # Where well-known theories, formulas and scales come from, with checked references
│   │   ├── placeholders.js        # Finds "SAMPLE/2026/014", "XXX" and "insert name here", no AI (shared with the browser)
│   │   ├── sums.js                # Works out the sums behind an AI comment (shared with the browser)
│   │   ├── repeats.js             # Finds near-copy paragraphs, no AI (shared with the browser)
│   │   ├── names.js               # Author names written with the initials last (shared with the browser)
│   │   ├── quote.js               # Finds an AI comment's quote in the text (shared with the browser)
│   │   ├── ai-prompts.js          # SERVER-side system prompts (defense + reviewer — never trust client prompts)
│   │   ├── anthropic-proxy.js     # Shared Anthropic call wrapper
│   │   ├── validate.js            # Shared Zod validation schemas
│   │   ├── trace.js               # Request trace ID generator + prefixed logger
│   │   ├── posthog.js             # Visits and tools used, from PostHog: admin Visits tab, /visits in the bot, daily report
│   │   ├── maintenance.js         # Redis-backed maintenance mode kill switch
│   │   └── system-log.js
├── migrations/                    # SQL files — run in Supabase SQL Editor
│   └── 0002 through 0047_*.sql    # (0015 app_config, 0019 notifications, 0025 push_subscriptions,
│                                  #  0026 user_achievements,
│                                  #  0030 project_mode, 0031 achievements_project_scope,
│                                  #  0032 onboarding_questions,
│                                  #  0033 defense_certificates_faculty_department,
│                                  #  0034_add_defense_brief_step_type (adds 'defense_brief' to step_type CHECK),
│                                  #  0035_user_reports (user issue reports table + RLS),
│                                  #  0040_express_defense_tier (renumbered from 0029 2026-08-01 —
│                                  #    collided with a since-added 0029_dismissed_banners),
│                                  #  0041_user_ratings (renumbered from 0034 2026-08-01 — collided
│                                  #    with 0034_add_defense_brief_step_type; star ratings + RLS))
├── scripts/                       # Dev/ops scripts — NOT deployed
│   ├── open-backup.mjs           # Unlocks a nightly backup and writes restore.sql
│   ├── verify-rls-after-refactor.js  # RLS regression test
│   ├── flush-reviewer-rate-limits.js
│   ├── register-telegram-webhook.js
│   ├── staging-schema.sql         # Schema dump for the staging Supabase project
│   ├── load-env.js
│   ├── generate-pwa-icons.mjs / generate-pwa-screenshots.mjs
│   ├── make-share-images.mjs
│   ├── page-schema.mjs           # Structured data for each prerendered page. Only describe what is on the page
│   └── indexnow.mjs              # `npm run indexnow` after a release that changes public pages: tells Bing (ChatGPT search, Copilot)
├── supabase/
│   ├── config.toml                # Local dev config — additional_redirect_urls set to www.fypro.com.ng
│   └── migrations/                # Supabase-managed migrations
├── public/
│   ├── favicon.svg, favicon-*.png, icons/   # Current shield logo
│   ├── email-logo.png             # Logo in emails
│   ├── fypro-logo.png             # Logo for search engines
│   ├── fonts/                     # Onest as TTF, for the certificate and progress report PDFs
│   ├── og/                        # Picture shown when a link is shared, one per public page. Drawn by
│   │                              #   `npm run share-images`. A new guide needs one or the build stops
│   ├── manifest.json, screenshots/, robots.txt, sitemap.xml, llms.txt, pricing.md
├── docs/images/                   # Pictures in README.md (sample data only)
├── links/                         # Link in bio page, links.fypro.com.ng. Plain HTML, its own Vercel project (fypro-links)
├── marketing/                     # Logos, profile pictures and text, wallpapers. Nothing here is served
├── design-system/
│   └── fypro/
│       └── MASTER.md              # Design system — ALWAYS read before any UI work
├── .env.local                     # LOCAL ONLY — never committed
├── .env.example                   # Committed — required keys without values
├── vercel.json                    # CSP headers, function timeouts, SPA rewrite
├── tailwind.config.js
├── vite.config.js
├── tsconfig.json
└── CLAUDE.md                      # This file
```

---

## 4. ENVIRONMENT VARIABLES (see .env.example for the authoritative list)

### Frontend-safe (prefixed VITE_):
- VITE_SUPABASE_URL
- VITE_SUPABASE_ANON_KEY
- VITE_PAYSTACK_PUBLIC_KEY         ← LIVE key active
- VITE_POSTHOG_KEY
- VITE_ADMIN_EMAIL_HASH            ← SHA-256 hex of ADMIN_EMAIL; ProtectedRoute adminOnly convenience gate (no plaintext email in bundle)
- VITE_TURNSTILE_SITE_KEY          ← human check on our forms (public). Off until set
- VITE_SENTRY_DSN                  ← Sentry error reporting from frontend
- VITE_APP_ENV                     ← "staging" on the staging Vercel project ONLY; unset in production

### Server-only (NEVER in frontend code or src/ files):
- SUPABASE_URL
- SUPABASE_ANON_KEY
- SUPABASE_SERVICE_ROLE_KEY        ← bypasses ALL RLS — server only
- ANTHROPIC_API_KEY
- PAYSTACK_SECRET_KEY              ← LIVE key active
- PAYSTACK_PUBLIC_KEY              ← server-side reference (VITE_ version used in frontend)
- SENTRY_WEBHOOK_SECRET
- EL_API_KEY                       ← ElevenLabs TTS
- UPSTASH_REDIS_REST_URLco
- UPSTASH_REDIS_REST_TOKEN
- SENTRY_AUTH_TOKEN                ← for admin dashboard Sentry API queries
- SENTRY_ORG                       ← org slug: "fypro"
- SENTRY_PROJECT                   ← project slug
- RESEND_API_KEY
- POSTHOG_PERSONAL_API_KEY         ← read-only (endpoint:read). Without it the Visits tab and /visits say "not set up"
- DAILY_CAP_USD                    ← $10/day default
- ADMIN_EMAIL                      ← server-side admin checks in api/ endpoints
- CRON_SECRET                      ← gates send-nurture-email + daily-report + error-check crons
- TELEGRAM_BOT_TOKEN               ← @fypro_admin_bot token
- TELEGRAM_CHAT_ID                 ← Taiwo's personal Telegram chat ID
- TELEGRAM_WEBHOOK_SECRET          ← bot rejects ALL inbound updates if unset (fails closed)
- TURNSTILE_SECRET_KEY             ← same check, for the contact form. Supabase holds its own copy and checks logins, sign-ups and passwords
- OPENALEX_API_KEY, SEMANTIC_SCHOLAR_API_KEY ← free, optional. Without the first, OpenAlex allows about 100 searches a
  day and refuses several at once, so drafts find fewer papers
- BACKUP_PASSWORD, BACKUP_CF_ACCOUNT, BACKUP_CF_STORE, BACKUP_CF_TOKEN ← nightly backup. Nothing is saved until all four are set
- GMAIL_USER                       ← unused, kept for future use
- GMAIL_APP_PASSWORD               ← unused, kept for future use

### ADMIN GATE (resolved 2026-06-17): ProtectedRoute's adminOnly gate compares a
### SHA-256 hash of the signed-in email against VITE_ADMIN_EMAIL_HASH, so the admin
### email is NEVER shipped as plaintext in the JS bundle. The client gate is
### convenience only — real enforcement is server-side via a timing-safe ADMIN_EMAIL
### check on the verified JWT in api/admin.js. Never reintroduce a plaintext
### VITE_ADMIN_EMAIL.

### Rule: if you are ever putting a server-only key into a component, hook,
### or any file inside src/ — STOP. That is a critical security mistake.

---

## 5. DATABASE SCHEMA (current production state)

All tables have RLS enabled. Zero tables with rowsecurity=false (verified).

### users
- id (uuid, FK → auth.users)
- email, full_name, avatar_url
- faculty, department, level (300/400/500)
- university (text)
- institution_id (uuid, nullable — reserved for v3 B2B)
- created_at, updated_at

### user_entitlements (service-role writes only)
- user_id (FK → users)
- paid_features (jsonb, default '[]') — e.g. ["defense_pack", "project_reset"]
- total_lifetime_paid_ngn (integer)
- updated_at
- Users can SELECT their own row only. NO client INSERT/UPDATE/DELETE.
- Only serverless functions write here via service_role after HMAC verification.

### projects (supports multiple projects per user — no UNIQUE constraint on user_id)
- id (uuid)
- user_id (FK → users)
- title (text, nullable)
- status ('active' | 'archived' | 'draft' — constraint: projects_status_check)
- current_step (text, default 'topic_validator')
- faculty, department, level
- supervisor_id (uuid, nullable)
- institution_id (uuid, nullable)
- created_at, updated_at

### project_steps
- id (uuid)
- project_id (FK → projects)
- user_id (FK → users)
- step_type (text) — one row per project and step
- result_json (jsonb), input_summary (text, nullable)
- created_at, updated_at (auto-updated via trigger — added migration 0022)

### defense_sessions
- id (uuid)
- project_id (FK → projects)
- user_id (FK → users)
- turns (jsonb[])
- total_score (integer)
- completed_at

### defense_turns
- id (uuid)
- session_id (FK → defense_sessions)
- user_id (FK → users)
- turn_number (integer)
- examiner_question (text)
- student_answer (text)
- scores (added migration 0024 — powers Past Sessions transcripts)

### defense_certificates
- id (uuid)
- user_id (FK → users)
- session_id (FK → defense_sessions)
- certificate_number (text, unique — format: FYP-2026-XXXXXX, random letters and digits since migration 0046, never a counter)
- issued_at
- faculty (text, nullable — added migration 0033)
- department (text, nullable — added migration 0033)

### defense_credits
- id (uuid)
- user_id (FK → users)
- reason (text)
- source_referral_id (uuid)

### payments
- id (uuid)
- user_id (FK → users)
- paystack_reference (unique)
- amount_kobo (integer)
- tier ('student_pack' | 'defense_pack' | 'defense_pack_upgrade' | 'project_reset')
- status ('pending' | 'success' | 'failed' | 'refunded')
- webhook_verified_at (timestamptz, nullable)
- created_at
- Client can SELECT own rows only. NO client INSERT/UPDATE/DELETE.

### user_achievements (UNUSED since phase 3 — rows kept; migration 0026)
- id (uuid)
- user_id (FK → users, CASCADE)
- achievement_key (text)
- earned_at (timestamptz)
- defense_sessions scoring column is total_score — NOT final_score (a bug here once

### notifications (in-app bell — migration 0019)
- id (uuid)
- user_id (FK → users, CASCADE)
- type, title, message (text)
- read (boolean, default false)
- metadata (jsonb)
- created_at

### push_subscriptions (Web Push — migration 0025)
- id (uuid)
- user_id (FK → users, CASCADE)
- subscription (jsonb — the PushSubscription object)
- last_nudged_at (timestamptz)
- created_at

### app_config (key/value — migration 0015, used for maintenance mode etc.)
- key (text, PK)
- value (text)
- updated_at
- Browsers can only read `founder_photo` (migration 0050). Anything else goes through the server.
  `daily_report_enabled` — mutes only the daily 9PM WAT Telegram report (not other
  Telegram alerts), toggled via the bot's /alerts command; defaults to enabled when
  the row is absent.

### daily_usage
- date (date, unique)
- total_tokens_in, total_tokens_out (integer)
- total_cost_usd (numeric)
- request_count (integer)
- updated_at

### institutions (reference table — Nigerian universities)
- id (uuid)
- name, short_name (text)
- faculty (text)

### user_onboarding (extended — migration 0032)
New columns added June 2026 (all nullable — skipped question leaves column NULL):
- referral_source (text)
- expected_defence_band (text) — CHECK IN ('<1m','1-3m','3-6m','unsure')
- primary_goal (text) — CHECK IN ('validate_topic','build_chapters','plan_writing','defence_practice')
- notify_email (boolean)
- notify_push (boolean)
- walkthrough_seen_at (timestamptz)
No new RLS policies needed — existing own-row policies cover these columns.

### projects (extended — migration 0030)
- mode (text) — 'standard' | 'express' (project_mode migration 0030)
No longer read by the app: old express projects show in My Projects like any other.

### referrals, email_log, email_preferences, generation_failures,
### auth_attempts, payment_issues, feature_feedback,
### response_times, daily_usage (all exist — see Supabase dashboard for full schema)

### system_logs
- General server-side event log (27 rows in prod)

### What a browser may write (migrations 0046 and 0047)
- Students write to projects, project_steps, workspace_documents, notifications, users and a few more tables directly, so limits live in the
  database: rows a day, rows in all, row size, 50 MB of writing for one account, 20 waiting uploads. Errors use code 23514 (check_violation).
- role, email, institution_id, referral_code, supervisor_id and created_at are put back to what they were if a browser changes them.
- defense_turns, and any change to defense_sessions, are server only. New functions in public start closed: GRANT EXECUTE to who needs it.
- A new table needs its own policies, and its own limit_client_rows trigger if a browser can write to it.

### user_progress
- Tracks per-user workflow progress state (6 rows in prod)

### admin_users
- Admin role table — controls admin access gate (1 row in prod)

### user_ratings (UNUSED since phase 3 — rows kept; migration 0041, renumbered from 0034 2026-08-01)
- id (uuid)
- user_id (FK → auth.users, CASCADE)
- stars (smallint, CHECK 1–5)
- trigger_type (text, CHECK IN ('defense_simulator', 'steps_milestone'))
- feature (text)
- suggestion_feature (text, nullable)
- suggestion_ui (text, nullable)
- created_at

### user_reports (migration 0035)
- id (uuid)
- user_id (FK → auth.users, CASCADE)
- type (text, CHECK IN ('error', 'general'))
- description (text)
- context (jsonb, default '{}')
- status (text, CHECK IN ('open', 'acknowledged', 'resolved'), default 'open')
- created_at
- Users can SELECT own rows. NO client INSERT/UPDATE/DELETE — written and managed server-side.
- Submitted via ReportButton → /api/notify?action=submit-report. Fires Telegram alert on insert.

### dead_letter_queue (migration 0042)
- id (uuid)
- feature (text)
- payload (jsonb, nullable)
- error_message (text, nullable)
- created_at
- resolved_at (nullable)
- Service-role only: no client INSERT/SELECT/UPDATE/DELETE policies. Written by
  api/_lib/reliable-async.js when a retried side effect exhausts all attempts.

### workspace_documents (migration 0044)
- id, project_id (FK → projects, CASCADE), user_id (FK → users, CASCADE)
- section_key (text) — 'abstract', 'chapter-1'..'chapter-12', 'settings' (page and citation style; also { chapters: [{n,title}], removed } once the student edits the chapter list, number = position), 'sources' (cited papers),
  'titlepage', 'declaration', 'certification', 'dedication', 'acknowledgements', 'abbreviations', 'appendices', and 'front-1'..'front-99'
  (pages the student added; an empty title means removed). These are the pages around the chapters;
  never in sectionList, so no AI check or draft reads them),
  'slides' ({ minutes, items }), 'endmatter' (preliminary pages, reference list and appendices of an imported Word file, put back by the whole-project download)
- title, content (jsonb, TipTap JSON, 3 MB cap), comments (jsonb: Supervisor summary + items), words
- version (integer) — a save only lands if the row still has the version the browser started from
- UNIQUE (project_id, section_key). Own-row SELECT/INSERT/UPDATE/DELETE policies; the client writes it directly.
- Until the table exists the editor saves on the device only and says so.

### helpers and helper_sales (migration 0045)
- helpers: name, whatsapp, email, code (unique), active. helper_sales: one row per payment started with a code, with the
  20% worked out then (owed_kobo), confirmed_at once Paystack confirms, status 'owed' | 'paid' | 'cancelled'
- Service-role only, no client policies. The switch is app_config 'helpers_enabled' (no row means off)

### ai_call_log (migration 0043)
- id (uuid)
- user_id (uuid, nullable — FK auth.users)
- feature (text) — e.g. 'topic-validator', 'defense-simulator', 'project-reviewer'
- model (text)
- tokens_in, tokens_out (integer)
- cost_usd (numeric)
- cache_hit (boolean)
- trace_id (text, nullable)
- duration_ms (integer, nullable)
- created_at (timestamptz)
- Service-role only: no client INSERT/SELECT/UPDATE/DELETE policies. Written by
  api/_lib/ai-cost-log.js (logAiCall) from every Anthropic call site and cache-hit
  branch. Pruned to 90 days by api/admin.js action=prune-ai-cost-log.

---

## 6. RLS RULES — READ BEFORE TOUCHING DATABASE CODE

Row Level Security is enabled on every table.
Verified: `SELECT tablename FROM pg_tables WHERE schemaname='public' AND rowsecurity = false;`
Must return zero rows. Always check after any schema change.

Key policy patterns:
- users: SELECT/UPDATE own row only
- user_entitlements: SELECT own row, NO client writes (service_role only)
- projects: SELECT/INSERT/UPDATE/DELETE own rows only
- project_steps: SELECT/INSERT/UPDATE own rows only, inside own projects only
- payments: SELECT own rows only (service_role writes via webhook)
- institutions: readable by all authenticated users (reference data)
- defense_certificates: service role inserts only
- referrals/defense_credits: service role writes only
- defense_turns: SELECT own rows only. defense_sessions: SELECT, and INSERT of a new one in progress
- user_ratings, user_reports, payment_issues: no client INSERT (reports go through /api/notify)

The three mistakes this project has been designed to prevent:
1. Storing subscription status on a user-writable table (leads to free premium exploit)
2. Missing RLS on any table (leads to full data exposure)
3. Client-side enforcement only (always enforce server-side too)

---

## 7. PAYMENT ARCHITECTURE

Plans and prices (LIVE Paystack keys active — source of truth: api/_lib/pricing.js):
- student_pack:         ₦2,000 (200000 kobo)
- defense_pack:         ₦3,500 (350000 kobo)
- defense_pack_upgrade: ₦1,500 (150000 kobo) — upgrade path from Student Pack to Defense Pack
- express_defense:      ₦2,000 (200000 kobo) — no longer sold
- project_reset:        ₦1,500 (150000 kobo) — no longer sold

express_defense and project_reset are no longer sold (PaymentInitiateSchema rejects them); past
purchases still verify and credit.

Payment flow:
1. Frontend calls POST /api/payments?action=initiate
2. Server creates pending payment row, returns Paystack reference
3. Paystack inline popup opens
4. On success: poll /api/payments?action=check-payment-status every 3s
5. Webhook hits /api/payments (bodyParser: false — raw body for HMAC)
6. HMAC SHA512 verified before any processing
7. Amount verified against expected kobo amount
8. user_entitlements updated via service_role
9. Telegram alert sent

CRITICAL: bodyParser must be disabled in payments.js for raw body HMAC verification.
Idempotency: paystack_reference UNIQUE constraint + a status guard (pending or failed) prevents double-crediting. A payment marked failed can
still be credited, because a bank transfer can arrive after the student closes the pay box. If the plan can't be given, the payment goes back to
pending and Paystack tries again.
Race condition: Both verify and webhook paths are safe due to idempotency guard.
All payment actions are rate-limited.
Refunds and disputes (handleMoneyBack in payments.js): the event only says which payment. We ask Paystack, and only a payment it calls 'reversed'
loses its plan (takeBack in credit-user.js). A part refund or a new dispute only alerts the owner. Never take a plan away from the event alone.

Helper codes (api/_lib/helpers.js): a student can enter the code of whoever told them about FYPro, or arrive by
/?ref=CODE. It is optional, never changes the price and must never stop a payment, so nothing in it throws. A sale counts only
after Paystack confirms, and nobody earns on their own payment. The owner pays helpers by bank transfer and marks it in the
admin Helpers tab, which also has the switch for everyone and one for each helper.

Checkout UX: PaidFeatureGate opens the Paystack inline popup DIRECTLY (no navigation
to /pricing). PostHog paywall_shown event fires when the gate renders.

Starting a new project is free: the dashboard archives the current one and creates another.

Monitoring: daily Telegram report flags orphaned pending payments (>24h old).

---

## 8. CLAUDE API PROXY

All Claude API calls go through /api/ai (consolidated endpoint).
The ANTHROPIC_API_KEY is NEVER in the frontend.

Actions handled by /api/ai:
- general workflow (topic_validator, chapter_architect, etc.)
- defense (Defense Simulator turns; reads the student's chapters from the editor)
  The browser sends { stage, defenseContext, sessionId, said, seal, answer }, never a prompt, a message list, a turn number or a score. Each
  reply comes with a seal over everything said (defence-talk.js). A changed word, project or session breaks it and the server answers 409. The
  first mark for a question is the one that counts, and a final score needs 3 marked answers. A free account gets 14 panel replies in all.
- workspace (editor): mode 'review' = AI Supervisor comments, 'draft' = section draft, 'slides' = defence
  slides from the chapters. Drafts cite only
  papers from our own search, and stay marked in the editor until the student says they checked them.
  A draft reads inside the papers that have a free copy (paper-text.js, up to 8, about 5 usually open) and
  falls back to the summary for the rest. The panel says which. Links come from outside: only open them through
  paper-text.js, which refuses private addresses and checks every redirect.
  Papers are chosen before anything is written (choose-papers.js): the AI suggests short searches, then says which papers the
  section may cite, and code drops the rest. Fewer than 4 left means a shorter section and a note to the student.
  A claim with no source is searched for after the draft is written (fillGaps). It is cited only when a paper's own words,
  checked in code, back it up. Otherwise it is cut and listed under "Left out". If the search was refused, the gap stays.
  A sentence the next one points back at ("this sector") is never cut. It stays with its gap or highlight (leansBack).
  Claims that something "has not been studied" are cut too (dropNotStudied). Redrafting a section replaces it by default.
  Every draft is then read a second time only to find mistakes (secondRead): claims their paper doesn't make and
  conclusions that don't follow. Sure ones are corrected or cut, and code rejects a correction that adds a number or a
  paper. A fact nothing backs is cut and listed under "Left out". Doubts, and citations with no line in their paper, are highlighted
  in the text (the `doubt` mark), and the draft can't be marked as checked until each is kept, changed or removed. If there was no time, the student is told.
  The Supervisor runs a separate reasoning check beside the main one (REASONING_SYSTEM). In one prompt it was missed.
  Repeated paragraphs: near copies are found in the browser without AI (repeats.js), reworded ones by the Supervisor
  (kind 'repeat'). The student compares the two and picks. Nothing is removed without them.
  Beside the second read, exact-lines.js finds the paper's own words behind each citation. Code checks they are really in the
  paper and copies them from there. A citation with no line says so and never borrows one from a similar sentence. The words
  are kept on the citation itself (`lines` on the cite node), and clicking a citation opens them in the Sources panel.
  mode 'fix' = new wording for one Supervisor comment. The student sees old and new and accepts. No run is used when
  there is nothing to offer.
  A fix is shown the rest of its paragraph, and dropRestated() cuts any sentence that says it again. dropCopies() does the
  same for near-copy paragraphs in a draft. noBrief() keeps our own instructions out of comments.
  Removing a repeat: removalWarning() in doc.js says when a section would lose its opening.
  mode 'corrections' = what a real supervisor wrote, pasted in, turned into a checklist (comment kind 'supervisor').
  cleanCorrections() drops any correction that is not in the pasted words and adds any the AI missed. The list is kept
  with the chapter's comments and survives a new check and a new import (keepCorrections). Paste only, no photos.
  founders.js cites the original of a well-known theory, formula or scale (TAM, Yamane, Cronbach's alpha and about 30 more). The student
  is told FYPro has not read it. Check a new entry on Crossref before adding it.
  A draft leaves at most 3 gaps, a fix at most 2, and none inside brackets as a note to the student: those go to "Before you use it".
  A student's own heading goes where it belongs (draftPlace in doc.js): inside a review as a subheading, or before the closing sections.
  An abstract has no headings, so sectionOf() treats all of it as one section. It may not exist yet: keep the doc?.content guards.
  Results, conclusion and abstract drafts use the student's own figures. cleanNumbers() replaces any number that
  is in neither their work nor a paper cited in the same paragraph with a gap. Keep that check.
  Time budget: 18 s to find, choose and read papers, up to 41 s to write, and gaps and the second read share whatever is left of 55 s (Vercel stops at 60).

One bar for every tool (api/_lib/ready.js, and MUST_FIX in ai-prompts.js, shared by the Supervisor, Reviewer and drafts):
- A point is "must" (a real supervisor would send it back) or "could". A must has to name one of six rules, or code makes it a
  "could". No must left means "Ready". There is no fixed number of points: up to 10, and none is a fine answer.
- "Ready" means FYPro found nothing that must change, not that the supervisor will approve. The screens say so.
- The first check is read by two readers at once (read-twice.js), so more comes out at the start. After that the list is locked.
  On a later check only two things can block "Ready": a point still open, or a fault the student's own change caused. Code decides
  that by comparing sentences (changeFinder in ready.js), not the AI. Anything else new is marked `late`, shown under "We missed
  this last time" and doesn't block. A PDF scan has no text to compare, so there the AI's word is taken.
- A point only counts as fixed when the student changed something about it. The AI names the line in "by" and code checks it (reallyFixed).
  When part of it is fixed, "left" says what remains.
- A placeholder left in the work (placeholders.js) is always a must, on every check, whatever the AI said about it.
- On a first review, code also looks for a paragraph used twice across chapters (usedTwice).
- A review that ran out of room before its first point is asked for again by the page. It uses no review.
- The Reviewer's score can't go down unless the student's changes brought in a new "must". It climbs towards 68 as the musts are fixed
  (earnedScore in ready.js), because the AI only moved it by a mark or so. The AI is not shown its old grade.
- Any point that says a figure is wrong comes with its working. sums.js does the arithmetic and drops the point when the draft is right.
- Reviewer points carry a `quote`. "Fix this" opens that chapter in the editor with the point beside it and asks for new wording
  (withReviewPoint in memory.js). The student accepts or refuses. An uploaded file has to be imported into the editor first.
- A whole project can use up the review's room, because the thinking counts toward it. The reviewer has 180 s and about 23,000
  tokens (api/project-reviewer.js), and sends a line every 10 s so a slow connection isn't dropped. If it still runs out,
  rescueReview() keeps what was finished, so weaknesses must stay ahead of strengths and questions in REVIEW_SHAPE. Don't tell it to think less: it then invents faults and marks too low.
- The Supervisor and Reviewer are sent their last check. Fixed points are listed, open ones keep their words, and unchanged
  text only gets a new point if it is a must. The reasoning check can't hold back lines it passed before.
- The same text or file again gives the same answer, with no AI call and no run used. So does a topic FYPro suggested itself
  (topicValidator/lastCheck.js). A topic is a title: missing levels, mixes or sample sizes are not faults in it.
- When changing a prompt, check a sound chapter several times (it should be "Ready"), then the same one with a false claim added.

Citations the student typed (citations.js, code only, no AI): one with no entry in any reference list is a must. A listed one that
is in neither Crossref nor OpenAlex is a "could" that says we couldn't find it, never that it is fake: many Nigerian works aren't
listed. Papers added through FYPro and founders.js works are not questioned. When the lookup fails, it says nothing.
OpenAlex sometimes gives one article another's summary, so wrongSummary() in papers.js drops a summary that shares almost
nothing with its title. A chapter check has 90 s (Cloudflare gives up on a silent reply at about 100).

Defence marking (HOW TO SCORE in ai-prompts.js): an answer is marked only on the question that was asked. Before
December 2026 good answers lost marks for things nobody asked. When changing it, compare weak, wrong and bluffing
answers (should stay at 1 to 4) with strong ones (7 or more).
The panel works out any sum in "sums_check" before it marks, because it once told a student a correct figure was wrong. The
student never sees that field. Keep it first in the JSON, so it is written before the scores. "asked_check" comes next: what the
question asked for and whether each part was given. An answer that gives every part gets at least 7.
An examiner's reaction only comments. nextQuestion() in defence.js cuts any asking out of it, so nothing is asked twice.
Each examiner's final mark is the average of the marks they gave (withExaminerMarks), like the overall score on the server.
A workspace answer that comes back broken is asked for once more when there is time.

Hardening (June 2026):
- Defense + reviewer SYSTEM PROMPTS are resolved server-side from api/_lib/ai-prompts.js.
  The client sends an action/step identifier, never the prompt text.
- Request bodies validated with Zod (api/_lib/validate.js). Every request gets a trace ID
  (api/_lib/trace.js) returned as X-Trace-Id and attached as a Sentry tag on the frontend.
- Free-tier per-step run limits are enforced SERVER-side, with an atomic Redis
  reservation to close the concurrent-request race.
- Maintenance mode kill switch (api/_lib/maintenance.js, Redis-backed, toggled from the
  admin dashboard) blocks generation and shows MaintenancePage.
- User bans are enforced at the auth level, not just client-side.

Rate limits (enforced via Upstash Redis):
- General: 30 req/IP/hour, 30 req/user/day
- Defense: 5 sessions/user/day, counted on the server from first answers (defencesToday in api/ai.js), and 50 requests
- ipDay limits are several times userDay on purpose: a campus Wi-Fi or a mobile network is one address for many students
- Free-tier per-step run limits: Chapter Architect and Methodology Advisor allow 3 free runs
- Project Reviewer: 1 free review, 10 on the Student Plan, no total on the Defence Plan. Counted on the server only when it succeeds (REVIEW_LIMITS).
  10 requests a day for everyone. A failed try is given back (giveBackRequest, up to 10 a day), and the quick check on a text file is counted apart
- Editor: 3 free chapter checks, 3 free section drafts, 5 free fixes, 1 free set of slides and 2 free correction lists; 40, 40, 100, 10 and 20 on the Student Plan (WORKSPACE_LIMITS in api/_lib/free-limits.js)

Daily spend cap: DAILY_CAP_USD env var ($10 default).
Telegram alert fires at 80% and 100% of cap (deduplicated per UTC day via Redis).
Free students stop at 70% of the cap, so the rest is there for paying ones (checkUserCap, third argument). Pass it from any new AI endpoint.

Response caching (Upstash, TTL varies):
- Topic Validator: 24h
- Chapter Architect: 24h
- Methodology Advisor: 12h
- Defense Simulator: NOT cached (each turn is unique)
- Project Reviewer: NOT cached

Cache key = SHA-256 hash of (system prompt + user prompt + parameters).

---

## 9. REAL PAPER INTEGRATION

APIs used (all free, no key required):
- Semantic Scholar: api.semanticscholar.org (primary)
- OpenAlex: api.openalex.org (fallback when <3 results from Semantic Scholar)
- Crossref: api.crossref.org (metadata enrichment, and the backup when OpenAlex refuses; slow, 4 to 20 s)

Shared module: /api/_lib/papers.js

Long titles: OpenAlex needs every word to match, so searchQueries() cuts a long title to key words before
searching. The Sources panel still searches for exactly what was typed.
A title that studies several things ("... on the hardness, strength and corrosion of ...") gets one search each (topicParts).

Nigerian research quirk: Strip geographic modifiers like "in Nigeria" before OpenAlex
fallback — broadens search and returns more results. Sparse local literature is framed
as an originality opportunity in the UI, not a failure.

onTopic() leaves out papers that share only the topic's common words (never below 8). It is not used in the Sources panel.
The topic check also needs one word that says what the topic is about (sharingTopic). Sharing "app" and "students" is not enough.
A paper with no journal is looked up by title (sameWork). If that fails, the student is told to add the journal.

Used in:
- Topic Validator: fetch papers → pass as context to Claude
- Literature Map: fetch 20 papers → Claude clusters into themes

---

## 10. TELEGRAM BOT

Bot: @fypro_admin_bot
Webhook: POST https://www.fypro.com.ng/api/notify (registered with www subdomain — not bare domain, Telegram doesn't follow 307 redirects)
Webhook secret: TELEGRAM_WEBHOOK_SECRET must match the secret_token set at registration
(scripts/register-telegram-webhook.js). If unset, the bot rejects ALL inbound updates — fails closed.

Outbound alerts (fire automatically):
- 👤 New signup
- 💰 Payment received
- ❌ Payment failed
- ⚠️ Spend cap hit (deduplicated per day)
- 🔶 80% spend warning (deduplicated per day)
- 🔴 Generation failed
- 🎓 Defense completed
- 📁 New project created
- 🚨 Payment issue reported
- 📝 User report submitted (via ReportButton)
- ⚠️ Account targeted by credential stuffing (per-email rate limit hit)

Inbound commands (tap buttons or type):
- /start or /help → shows inline keyboard with all commands
- /visits [1|7|30|90] → visits, page views, sources, pages and tools used, from PostHog
- /stats, /revenue, /users, /spend, /errors, /payments, /health
- /broadcast <message> → email all users; /broadcast_paid <message> → email paid users only
- /alerts [on|off] → mute/unmute the daily 9PM WAT report (tappable toggle button; state
  stored in app_config key daily_report_enabled, default enabled)
- /data <table> → query any of 31 tables (rows shown in HTML-escaped format, row count in footer)
  ALLOWED tables: admin_users, ai_call_log, app_config, auth_attempts, daily_usage, defense_certificates,
  defense_credits, defense_sessions, defense_turns, email_log, email_preferences,
  feature_feedback, generation_failures, institutions, notifications, payment_issues,
  payments, project_steps, projects, push_subscriptions, referrals, response_times,
  system_logs, user_achievements, user_entitlements, user_onboarding, user_progress,
  user_ratings, user_reports, users, workspace_documents

Daily report: cron-job.org fires daily at 20:00 UTC (9PM WAT) hitting
GET /api/admin?action=daily-report&secret=CRON_SECRET
The report includes orphaned pending payments (>24h) when any exist.

Error spikes: cron-job.org also hits the error-check action periodically — fires a
Telegram alert when Sentry errors spike (deduplicated via Redis).

Uptime: UptimeRobot (free plan, HEAD requests) pings GET/HEAD /api/admin?action=ping.

Test all alerts: GET /api/admin?action=test-all-alerts (admin only)

---

## 11. MULTI-PROJECT DASHBOARD

Route: /dashboard — shows project grid (standard users)
Route: /dashboard?project=PROJECT_ID — shows individual project dashboard
Old /express*, /supervisor-prep, /changelog and /roadmap URLs redirect.

Dashboard flow:
- The current project is at the top with its next step. Older projects are listed below.
- Steps 1 to 3 can be skipped by a student who already has a topic, chapters or a method. The project_steps row then has
  result_json { skipped: true, ... }, the step says "You already have this" (state.stepsSkipped), it uses no run and it
  does not count as done. Their topic is kept word for word, and checking it later never changes it.
- A suggestion the student has not chosen yet is saved with result_json { not_chosen: true }. It shows again after a reload and does
  not count as done. Don't call that field "suggested": topic results already have a `suggested` list of papers.
- "New project" is free. It asks where the student is now. It archives the current project and starts another.
- /account/email-preferences redirects to /settings#emails (old emails link to it).

Defence flow: paid students can run the weak-spot scan first. Free students go straight in,
because the server refuses the scan without a plan. The free try counts as used once a
completed defense_sessions row exists. Three answers give a score, 7/10 gives a certificate.

selectProject(pid) in useProjectState.ts hydrates AppContext with the selected project's data.

DashTopBar behaviour:
- Plan names come from src/data/planUsage.js and plans.js

---

## 12. VERCEL CONSTRAINTS (Hobby Plan)

12 serverless function limit:
admin, ai, auth, certificate, notify, payments, project-reviewer,
research, send-nurture-email, speak (10 of 12)

1 cron job limit — used by Vercel for heartbeat (actual cron via cron-job.org).
cron-job.org handles: daily-report at 20:00 UTC, nurture emails every 5 minutes,
and the error-spike check.
UptimeRobot handles uptime pings (/api/admin?action=ping, accepts HEAD).

If adding a new endpoint: must merge an existing one first.

One front door: middleware.js sends the Vercel address to www, and refuses live visits that didn't come through Cloudflare.
Previews and staging are left alone. If Cloudflare is down, turn its proxy off, set CLOUDFLARE_OFF=1 in Vercel and redeploy.

Build script: `build:site`, set as buildCommand in vercel.json. Never name a script `vercel-build`: Vercel runs a script with
that name again for every function, which made each build take 9 minutes instead of about 2.
Safe merge candidates: supervisor-prep already merged into ai.js, notify.js handles both outbound alerts and inbound webhook.

---

## 13. CSP (Content Security Policy) — vercel.json

Current connect-src includes:
- https://api.anthropic.com
- https://*.supabase.co
- wss://*.supabase.co
- https://api.elevenlabs.io
- https://api.paystack.co
- https://*.ingest.sentry.io
- https://us.i.posthog.com
- https://us-assets.i.posthog.com

Current script-src includes:
- https://challenges.cloudflare.com (also in frame-src)
- https://js.paystack.co
- https://us-assets.i.posthog.com
- https://static.cloudflareinsights.com

Current style-src includes:
- https://fonts.googleapis.com
- https://paystack.com

Also base-uri 'self' and frame-ancestors 'none' (nobody can put FYPro inside their own page).

If adding a new third-party service, update vercel.json CSP before deploying.

---

## 14. DESIGN SYSTEM

Read design-system/fypro/MASTER.md before any UI work. In short:
- One light theme: white, bright blue (--blue), navy text (--ink). No dark mode.
- Font: Onest everywhere.
- Colours come from src/styles/theme.css. Hex only in emails, PDFs, certificates and charts that become pictures.
- Reuse the fy- classes, Dialog.jsx and the layouts before writing new CSS.
- Plain words, British spelling, no long dashes, no made-up numbers or reviews.
- Flyers, posts and other marketing: read .claude/skills/fypro-brand/SKILL.md. Every flyer carries the social accounts,
  the logo and fypro.com.ng. Flyer templates, captions and the posting schedule stay out of this public repo.

---

## 15. SECURITY — NON-NEGOTIABLE RULES

1. RLS on every table. Zero tolerance.
   Verify: SELECT tablename FROM pg_tables WHERE schemaname='public' AND rowsecurity = false;

2. API keys in Vercel env vars only. Never in src/. Service role NEVER in frontend.

3. Paystack webhooks: HMAC SHA512 verified before processing. bodyParser: false required.

4. Rate limiting: every Claude endpoint rate-limited per IP and per user via Upstash.

5. All user input is untrusted. No dangerouslySetInnerHTML. PDFs validated by magic-byte + size check.

6. CORS: all API endpoints use setCorsHeaders() restricting to production origin only.
   No wildcard CORS anywhere. Verified: grep -rn "Allow-Origin.*\*" api/ → zero matches.

7. Sentry: beforeSend hook deletes email, username, and any PII before sending to Sentry.

8. Admin route: /admin/health client-gated via ProtectedRoute adminOnly; real enforcement
   is server-side (ADMIN_EMAIL checks in api/ endpoints). Bans enforced at auth level.
   It also needs a code from an authenticator app: SecondStep.jsx asks, and verifyAdmin() and is_admin() refuse a sign-in
   without it (aal2). Lost the phone: delete the factor under Supabase → Authentication → Users, and the page sets up a new one.

9. AI system prompts (defense + reviewer) resolved
   server-side from api/_lib/ai-prompts.js — never accept prompt text from the client.

10. Secrets scanning: gitleaks runs in CI. npm audit kept clean.

10. Auth: login rate-limited per-IP (10/15min) AND per-email (20/1hr). Email hashed with
    SHA-256 before use as Redis key — no plaintext emails in Redis. isNewUser guard (identities
    array check) prevents re-signup attempts from triggering false new-user side effects
    (Telegram alert, welcome notification, nurture email, users table overwrite).

Security audit completed May 2026 — 30 checks, all passed or manually verified.
Full-stack bug hunt June 10 2026 — 9 bugs found and fixed (commits e12aa40..c549bdf):
bans at auth level, server-side prompts, atomic run-limit reservation, consume-reset CAS,
scoped CORS preview regex, TTS gated on defense_pack + bodyParser fix, token auto-refresh
re-enabled, reviewer 4 MB upload cap, achievements total_score column.
Auth hardening June 21 2026 — 3 fixes: per-email rate limit, isNewUser guard on users
table update, isNewUser guard on signup side effects (commits be84760..1b222de).

---

## 16. WHAT IS LIVE

The five steps, the writing editor (Word import and export, AI Supervisor, AI drafts,
citations in APA/Harvard/IEEE, charts and frequency tables), defence slides, project guides, Literature Map, Project Reviewer (PDF/DOCX/TXT, 4 MB cap), Defense Simulator with
ElevenLabs voices, Past Sessions, certificates with a public verify page, multi-project dashboard,
PDF progress report, in-app notifications, user reports, PWA install and offline snapshot,
Paystack (Student Pack, Defense Pack, Defense Pack Upgrade), nurture and receipt emails, the
Telegram bot, Mission Control (/admin/health), PostHog, Sentry, cookie banner, maintenance mode.

---

## 17. WORKING RULES FOR CLAUDE CODE

Start of every session:
1. Read CLAUDE.md (this file)
2. Read design-system/fypro/MASTER.md if doing UI work
3. Check function count in api/ before adding new endpoints (limit: 12)

File discipline:
- Name exact files in every instruction
- Never commit .env.local or any file containing real keys
- Never put service_role key in src/ files

Session discipline:
- Use /clear before every new task
- One task per session
- Verify visually in browser after every session
- Run RLS check after any schema change
- Run `npm run typecheck` (tsc, strictNullChecks + noImplicitAny on) and
  `npm run test` (vitest) before committing non-trivial changes
- Commit one fix per commit during bug-fix sessions (established pattern)
- `npm run lint` is a real CI/deploy gate (ESLint 9 bulk-suppressions,
  `eslint-suppressions.json` baseline — see §19). Fixing a baselined lint error
  requires `npm run lint:prune` (regenerates the baseline) and committing the
  updated `eslint-suppressions.json`, or the fix itself will fail CI with a
  confusing "suppressions left that do not occur anymore" error instead of a
  normal lint error.

CSS naming prefixes (one per file, never mix):
fy- site.css (shared) · lp- landing.css · hm- home.css · ws- workspace.css · st- steps.css ·
wr- write.css · sl- slides.css · gd- guides.css · dr- defence-room.css · ac- and av- account.css · adm- admin.css (imported by Health.jsx, so students never download it; never `ad-`, ad blockers hide it)

index.css MUST keep its @imports as CSS, not JS imports (Tailwind v3 puts variants at the end
of the stylesheet).

Page weight matters, students are on mobile data:
- The offline list in vite.config.js is downloaded by every visitor. Don't widen it.
- The editor (TipTap), docx, mammoth, pptxgenjs and the progress report (jsPDF) load only when used. Never import src/features/write/extensions.js
  or the editor components from another page; doc.js, reading.js and useWritten.js are light and fine to share.
- Import from src/lib/sentry.ts, never `import *` or `import('@sentry/react')`. Either one puts
  about 380 KB back in the main file for everyone.
- Analytics loads only after a visitor accepts cookies. Never send PostHog an email or name.
  Page visits are counted, and every event goes through src/lib/cleanUrls.js, which strips sign-in and reset codes
  from addresses and keeps only utm_ tags. Keep that step. It also drops automatic clicks outside the public pages,
  because PostHog saves the words that were clicked and those can be a student's topic. Never send research text.
- Every event carries app_version, plan and visitor ('team' on a device that has opened /admin, left out of the numbers).
  payment_completed is sent by trackPayment() on the payment success page, once per payment.
- The admin and bot numbers come from the PostHog endpoint site_numbers (project 417184). Its query is kept in
  docs/posthog/site_numbers.sql. Change both, then raise VERSION in api/_lib/posthog.js. A new event needs adding there too.

---

## 18. LIVE URLS AND SERVICES

Production:       https://www.fypro.com.ng
Supabase project: ayvunikgfwpylfrkpalj
GitHub repo:      AyeniTaiwoSPC270/FYpro-v2
Telegram bot:     @fypro_admin_bot
Support email:    hello@fypro.com.ng (forwards to ayenit381@gmail.com via Cloudflare)
Admin dashboard:  https://www.fypro.com.ng/admin/health
Launched:         June 2026 (live and accepting payments)
v3 target:        December 2026

---

## 19. KNOWN TECH DEBT

### ESLint suppression baseline (added 2026-08-01)

`eslint-suppressions.json` freezes **70 pre-existing lint errors across 25 files** (December 2026) as a
baseline via ESLint 9's bulk-suppressions feature, so `npm run lint` is a real CI/deploy
gate against *new* violations without blocking on an unbounded cleanup. The largest share
is in `src/pages/admin/Health.jsx`.

Fixing one: run `npm run lint:prune` after the fix and commit the updated
`eslint-suppressions.json` (see §17). The baseline can only shrink — a file with fewer
violations than its recorded count fails CI until pruned, which is deliberate (it forces
the baseline to stay honest) but reads as a confusing error the first time you hit it.

---

*End of CLAUDE.md. Read it. Follow it. Build fast and build secure.*
