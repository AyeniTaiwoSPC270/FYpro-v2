<p align="center">
  <a href="https://www.fypro.com.ng"><img src="docs/images/banner.png" alt="FYPro. Your final year project, from topic to defence." width="100%"></a>
</p>

<p align="center">
  <a href="https://github.com/AyeniTaiwoSPC270/FYpro-v2/actions/workflows/ci.yml"><img src="https://github.com/AyeniTaiwoSPC270/FYpro-v2/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
  <img src="https://img.shields.io/badge/React-19-1556FF" alt="React 19">
  <img src="https://img.shields.io/badge/Vite-8-1556FF" alt="Vite 8">
  <img src="https://img.shields.io/badge/Supabase-Postgres-1556FF" alt="Supabase Postgres">
  <img src="https://img.shields.io/badge/Vercel-hosted-1556FF" alt="Hosted on Vercel">
</p>

<p align="center">
  <a href="https://www.fypro.com.ng"><b>Open FYPro</b></a> ·
  <a href="https://www.fypro.com.ng/guides">Free project guides</a> ·
  <a href="https://www.fypro.com.ng/pricing">Pricing</a> ·
  <a href="#run-it-on-your-computer">Run it yourself</a>
</p>

FYPro helps Nigerian university students finish their final year project. It checks the topic, plans the chapters, helps with the writing, reviews the draft and lets the student practise their defence with AI examiners.

## Contents

- [How it works](#how-it-works)
- [What it looks like](#what-it-looks-like)
- [How the AI is kept honest](#how-the-ai-is-kept-honest)
- [Built with](#built-with)
- [Run it on your computer](#run-it-on-your-computer)
- [Project structure](#project-structure)
- [Security](#security)
- [More documents](#more-documents)

## How it works

| Step | What the student gets |
|---|---|
| **1. Topic Validator** | A check on whether the topic is clear and small enough, using real papers |
| **2. Chapter Architect** | An outline for every chapter, and a Literature Map of papers to read |
| **3. Methodology Advisor** | A method that fits the topic, with reasons they can defend |
| **Write** | An editor with an AI Supervisor, section drafts, references, tables and charts. It opens and saves Word files |
| **4. Project Reviewer** | A likely grade, what to fix first and questions the panel could ask |
| **Slides** | PowerPoint slides made from their own chapters, with notes on what to say |
| **5. Defence Simulator** | Three AI examiners who ask questions based on the project and the student's answers |

Students who already have a topic, chapters or a method can skip those steps. A score of 7 out of 10 or more in the Defence Simulator earns a certificate that anyone can check online.

## What it looks like

These are real screens, filled with sample data.

### Write with a supervisor beside you

The AI Supervisor marks the exact sentence it is talking about. The student decides what to change.

<img src="docs/images/supervisor.png" alt="The FYPro editor with comments from the AI Supervisor beside a chapter" width="100%">

<table>
  <tr>
    <td width="50%"><img src="docs/images/dashboard.png" alt="The project page showing the five steps and what is left on the plan"></td>
    <td width="50%"><img src="docs/images/defence.png" alt="The Defence Simulator asking why the student used a questionnaire"></td>
  </tr>
  <tr>
    <td><b>One clear next step.</b> The project page shows what is done and what to do next.</td>
    <td><b>Practise the defence.</b> Answer by typing or speaking, and get a score.</td>
  </tr>
</table>

### Turn a real supervisor's corrections into a checklist

Paste what the supervisor wrote. FYPro explains each correction and shows where it goes in the chapter.

<img src="docs/images/corrections.png" alt="A supervisor's corrections turned into a checklist beside the chapter" width="100%">

## How the AI is kept honest

- **Drafts cite papers that were found by search.** They come from Semantic Scholar, OpenAlex and Crossref.
- **It reads free copies of papers when it can.** The rest are read from their summaries, and the student is told which is which.
- **Claims without support are searched for again, then cut.** The student sees a list of what was left out.
- **Results use the student's own figures.** A number that is not in their work or in a cited paper becomes a gap to fill in.
- **Drafts stay marked** until the student says they have checked them.

AI can still make mistakes, so students are asked to check every draft and source before they use it.

## Built with

| Part | Tools |
|---|---|
| Website and app | React 19, Vite, React Router, plain CSS with shared design tokens |
| Editor | TipTap, docx, mammoth, PptxGenJS |
| Server | Vercel serverless functions |
| Accounts and data | Supabase (Postgres, with Row Level Security on every table) |
| AI | Anthropic Claude, called only from the server |
| Voices | ElevenLabs |
| Payments | Paystack |
| Limits and caching | Upstash Redis |
| Email | Resend |
| Errors and usage | Sentry and PostHog |

```mermaid
flowchart LR
  A[Student's browser] -->|own rows only| B[(Supabase)]
  A --> C[Vercel functions]
  C --> B
  C --> D[Claude]
  C --> E[Paper search]
  C --> F[ElevenLabs]
  C --> G[Paystack]
  C --> H[(Upstash Redis)]
```

## Run it on your computer

You need **Node.js 24** and npm.

```bash
git clone https://github.com/AyeniTaiwoSPC270/FYpro-v2.git
cd FYpro-v2
npm install
cp .env.example .env.local   # then fill in your own keys
npm run dev
```

`npm run dev` starts the website only. To run the server functions in `api/` as well, use the Vercel CLI:

```bash
npx vercel dev
```

Every key is listed in [`.env.example`](.env.example). Names that start with `VITE_` can be seen by anyone who opens the site. All the others must stay on the server and never go in `src/`. Use test keys and a separate Supabase project, not the live ones.

### Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the website for development |
| `npm run build` | Builds the site |
| `npm run preview` | Opens the built site |
| `npm run test` | Runs the tests |
| `npm run e2e` | Goes through the whole site in a browser, like a student would ([how it works](e2e/README.md)) |
| `npm run typecheck` | Checks the types |
| `npm run lint` | Checks the code style |
| `npm run share-images` | Redraws the pictures shown when a link is shared |

Run the tests, the type check and lint before you open a pull request. The same checks run on every pull request, and changes reach `main` only when they pass.

## Project structure

```text
src/
  pages/          One file for each page
  features/       The five steps, the editor, slides, guides and defence
  components/     Shared parts
  hooks/ context/ lib/ services/ data/
  styles/         CSS, with the colours and sizes in theme.css
api/              Server functions (the plan allows 12)
  _lib/           Code they share
migrations/       Database changes, run in the Supabase SQL editor
scripts/          Development scripts, not deployed
design-system/    How FYPro should look
docs/             Plans, architecture and policies
marketing/        Logos, profile pictures and wallpapers
public/           Icons, fonts and share pictures
```

## Security

- Row Level Security is on for every table, so students can only reach their own rows.
- Secret keys are kept on the server.
- Paystack messages are checked with a signature before any plan is given.
- AI requests are limited per person and per connection, with a daily spending cap.
- Names and emails are removed before errors are sent to Sentry.

If you find a security problem, please email [hello@fypro.com.ng](mailto:hello@fypro.com.ng) and don't open a public issue.

## More documents

- [`CLAUDE.md`](CLAUDE.md): how the whole project works and the rules for changing it
- [`design-system/fypro/MASTER.md`](design-system/fypro/MASTER.md): colours, type and writing style
- [`docs/security-policies.md`](docs/security-policies.md): security rules in full
- [`CHANGELOG.md`](CHANGELOG.md): earlier versions

## Licence

No open source licence has been chosen, so please ask before you reuse this code. Email [hello@fypro.com.ng](mailto:hello@fypro.com.ng).
