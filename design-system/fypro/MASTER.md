# FYPro design system

Version 3, December 2026. One light theme. The tokens are in `src/styles/theme.css`
and the shared pieces are in `src/styles/site.css`. Those two files win if this page
is ever out of date.

## The look

A clean, modern app: white, bright blue, navy text, and the student's own work shown
large. It should feel quick and clear on a phone with a slow connection.

- The student's project is the biggest thing on the page. Interface around it stays quiet.
- One main action per screen, in blue. Everything else is an outlined button or a link.
- Solid blue is for one block per page: the project card, a result, the top of a login page.
- Navy is only for the defence. It should feel like a different room.

## Colours

| Token | Use |
|---|---|
| `--surface` | Cards, header, sidebar |
| `--ground`, `--ground-deep` | Page background, quiet fills |
| `--ink`, `--ink-2`, `--ink-3` | Headings, body, small print |
| `--rule`, `--rule-strong` | Dividers, field borders |
| `--blue`, `--blue-dark`, `--blue-wash` | Main action, hover, selected |
| `--green`, `--green-wash` | Done, a good answer |
| `--amber`, `--amber-wash` | Needs work |
| `--red`, `--red-wash` | Failed, delete |
| `--mark-amber`, `--mark-green`, `--mark-blue` | Highlights on draft text |
| `--navy`, `--navy-2`, `--navy-text`, `--blue-on-navy` | Defence room |

Use the variables in CSS. Plain hex is only allowed where variables don't work: emails,
PDFs, certificates, charts (`write/chart.js`, because they become pictures) and the
PowerPoint file (`slides/toSlides.js`).

## Type

Onest for everything. Headings 700 with tight spacing, labels and buttons 600, body 400.
Body text is 16px or more. Small print is 14px or more. No all-caps labels.

`fy-h1`, `fy-h2`, `fy-h3`, `fy-lead`, `fy-muted`, `fy-small`.

## Pieces

| Class | What it is |
|---|---|
| `fy-btn` with `--blue`, `--line`, `--white`, `--quiet`, `--danger`, `--small`, `--large`, `--wide` | Buttons |
| `fy-card` | Card |
| `fy-field`, `fy-label`, `fy-input` | Form fields |
| `fy-choices`, `fy-choice` | Pick one |
| `fy-note`, `--good`, `--bad` | Message inside a page |
| `Dialog.jsx` (`fy-dialog`) | Every pop-up window |
| `AuthLayout.jsx` (`fy-auth`) | Login, setup and one-card pages |
| `PublicLayout.jsx`, `AccountLayout.jsx`, `AppShell.jsx` | Page frames |

## CSS files

One prefix per file. Never use a prefix outside its own area.

| File | Prefix | Area |
|---|---|---|
| `site.css` | `fy-` | Shared |
| `landing.css` | `lp-` | Landing and prices |
| `home.css` | `hm-` | Dashboard |
| `workspace.css` | `ws-` | Sidebar and frame around the steps |
| `steps.css` | `st-` | The five steps |
| `write.css` | `wr-` | The writing editor at /write. The page itself is set in the student's document font |
| `slides.css` | `sl-` | Defence slides |
| `guides.css` | `gd-` | Project guides |
| `defence-room.css` | `dr-` | Defence Simulator |
| `account.css` | `ac-`, `av-` | Profile, settings, certificates |
| `admin.css` | `ad-` | Admin. Loaded by the admin page only |

## Motion

Only `transform` and `opacity`, under 300ms, and only to show that something changed.
`prefers-reduced-motion` switches it off.

## Words

- Say what the student gets, in words they would use. "Check my topic", not "Validate".
- British spelling: defence, practise (verb), organise.
- Never make up numbers, reviews or promises. If we can't do it today, it isn't on the page.
- When something fails, say what happened to their work and what to do next.
- No long dashes, no emojis, no exclamation marks.

## Before you finish

1. Look at the page at 1280px and 390px wide. Nothing scrolls sideways.
2. Every button is at least 44px tall on a phone, except small secondary ones in a row.
3. Tab through it. You can always see where you are.
4. Check the empty, loading and failed versions, not only the full one.
