// Draws the picture people see when a FYPro link is shared, one for each public page.
// Run `npm run share-images` after changing a headline here or a price in plans.js, then commit public/og.
import { mkdirSync, readFileSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'
import puppeteer from 'puppeteer'
import { SHIELD, STAR, WORD } from '../api/_lib/pdf-brand.js'
import { PLANS } from '../src/data/plans.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'public', 'og')
const font = weight => `url(data:font/ttf;base64,${readFileSync(join(root, `public/fonts/Onest-${weight}.ttf`), 'base64')})`

// Our font files have no naira sign, so it is an N with two bars drawn across it.
const NAIRA = '<i class="naira">N</i>'

const note = (tone, title, text) => `<div class="note ${tone}"><b><i></i>${title}</b>${text}</div>`
const page = (title, body) => `<div class="card"><div class="top"><b>${title}</b></div><div class="body">${body}</div></div>`
const rows = items => `<div class="card list">${items.map(([a, b]) => `<div><b>${a}</b>${b ? `<span>${b}</span>` : ''}</div>`).join('')}</div>`

// name is the file name: 'home', the page's path, or the guide's slug.
const PICTURES = [
  { name: 'home', url: 'fypro.com.ng', head: 'Stuck on your final year project?', lead: 'Your first draft review is free.',
    art: page('Chapter One', '<p>Traders in Mushin market handle cash every day, yet <mark class="amber">many of them do not save regularly</mark>.</p>') + note('amber', 'Needs a source', '“Many of them” is a claim. How many?') },
  { name: 'pricing', url: 'fypro.com.ng/pricing', head: 'Pay once. Finish the project.', lead: 'Start free. No subscription.',
    art: rows(PLANS.map(plan => [plan.name, plan.price.replace('₦', NAIRA)])) },
  { name: 'about', url: 'fypro.com.ng/about', head: 'Every student should have a supervisor who answers', lead: 'Built at the University of Lagos.', small: true,
    art: note('green', 'Strong point', 'This is your research gap. Say it again at the end of Chapter Two.') + note('blue', 'Your panel will ask', 'Why a questionnaire and not interviews?') },
  { name: 'contact', url: 'fypro.com.ng/contact', head: 'Need help? Send us a message', lead: 'hello@fypro.com.ng',
    art: rows([['I am stuck'], ['I was charged wrongly'], ['I found a bug']]) },
  { name: 'guides', url: 'fypro.com.ng/guides', head: 'Free guides for your final year project', lead: 'Read them without an account.',
    art: rows([['Defence questions'], ['Statement of the problem'], ['Sample size'], ['Chapter Three']]) },
  { name: 'defence-questions', url: 'fypro.com.ng/guides', head: 'Defence questions and how to answer them', lead: 'Free guide', small: true,
    art: `<div class="ask"><small>The panel asks</small>What gap does your work fill?</div>` + note('blue', 'What they are checking', 'That you read earlier studies.') },
  { name: 'statement-of-the-problem', url: 'fypro.com.ng/guides', head: 'How to write a statement of the problem', lead: 'Free guide, with examples', small: true,
    art: page('Statement of the Problem', '<p>Earlier studies looked at why traders start to use mobile money. <mark class="green">They say little about what happens to savings afterwards.</mark></p>') + note('green', 'This is the gap', 'Your study exists to fill it.') },
  { name: 'sample-size-yamane', url: 'fypro.com.ng/guides', head: 'How to calculate your sample size', lead: 'Free guide to the Yamane formula',
    art: `<div class="card sum"><small>800 traders, 5% margin of error</small><p>n = 800 ÷ (1 + 800 × 0.0025)</p><strong>267</strong><span>people to survey</span></div>` },
  { name: 'chapter-three-methodology', url: 'fypro.com.ng/guides', head: 'How to write Chapter Three', lead: 'Free guide to research methodology',
    art: rows([['Research design', 'Why does it fit?'], ['Population', 'How many are there?'], ['Sampling', 'How did you choose?'], ['Instrument', 'Does it work?']]) },
  { name: 'supervisor-corrections', url: 'fypro.com.ng/guides', head: 'How to answer your supervisor’s corrections', lead: 'Free guide', small: true,
    art: note('red', '“Why 150 respondents?”', 'Changing the number is not an answer.') + note('green', 'Show where it came from', 'The register lists 240 traders, so the Yamane formula gives 150.') },
  { name: 'choosing-a-topic', url: 'fypro.com.ng/guides', head: 'How to choose your project topic', lead: 'Free guide',
    art: rows([['Problem', 'Who has it?'], ['Access', 'Can you reach them?'], ['Measure', 'What will you count?'], ['Gap', 'What is new?']]) },
  { name: 'how-to-start', url: 'fypro.com.ng/guides', head: 'How to start your final year project', lead: 'Free guide: plan, proposal, supervisor', small: true,
    art: rows([['1. Rules and dates'], ['2. Topic'], ['3. Proposal'], ['4. Data'], ['5. Writing up']]) },
  { name: 'chapter-two-literature-review', url: 'fypro.com.ng/guides', head: 'How to write your literature review', lead: 'Free guide to Chapter Two', small: true,
    art: note('red', 'Listing', 'A studied this. B studied this. C studied this.') + note('green', 'Comparing', 'A and B agree. C does not, and here is the likely reason.') },
  { name: 'chapter-four-results', url: 'fypro.com.ng/guides', head: 'How to write Chapter Four', lead: 'Free guide to results and discussion',
    art: rows([['Daily', '24.0%'], ['Weekly', '47.2%'], ['Monthly', '18.0%'], ['Never', '10.9%']]) + note('blue', 'Now say what it shows', 'Do not read the table back.') },
  { name: 'chapter-five-conclusion', url: 'fypro.com.ng/guides', head: 'How to write Chapter Five', lead: 'Free guide, with examples',
    art: note('blue', 'Summary', 'What did you do and find?') + note('green', 'Conclusion', 'So what is the answer?') + note('amber', 'Recommendations', 'Who should do what?') },
  { name: 'how-to-write-an-abstract', url: 'fypro.com.ng/guides', head: 'How to write your abstract', lead: 'Free guide, with a full example',
    art: rows([['1. Problem'], ['2. Aim'], ['3. Method'], ['4. Results'], ['5. Conclusion']]) },
  { name: 'using-ai', url: 'fypro.com.ng/guides', head: 'Can you use AI for your final year project?', lead: 'Free guide for Nigerian students', small: true,
    art: note('green', 'Often allowed', 'Finding weak points in your own draft.') + note('red', 'Never', 'Making up data or results.') + note('blue', 'Always', 'Ask your department first.') },
  { name: 'education', url: 'fypro.com.ng/guides', head: 'Your education final year project', lead: 'Free guide, topic to conclusion', small: true,
    art: `<div class="ask"><small>The panel asks</small>How did you validate your instrument?</div>` + note('blue', 'Decide early', 'A survey, or a test of a teaching method?') },
  { name: 'health-sciences', url: 'fypro.com.ng/guides', head: 'Your nursing or health sciences project', lead: 'Free guide, topic to conclusion', small: true,
    art: `<div class="ask"><small>The panel asks</small>Who approved your study?</div>` + note('blue', 'Before any data', 'Ethics approval and consent.') },
  { name: 'agriculture', url: 'fypro.com.ng/guides', head: 'Your agriculture final year project', lead: 'Free guide, topic to conclusion', small: true,
    art: `<div class="ask"><small>The panel asks</small>How did you randomise your plots?</div>` + note('blue', 'Say it in Chapter Three', 'Design, treatments and replicates.') },
  { name: 'arts-and-humanities', url: 'fypro.com.ng/guides', head: 'Your arts or humanities final year project', lead: 'Free guide, topic to conclusion', small: true,
    art: `<div class="ask"><small>The panel asks</small>Why these texts and not others?</div>` + note('blue', 'Start with a question', 'Then argue it with evidence.') },
  { name: 'social-and-management-sciences', url: 'fypro.com.ng/guides', head: 'Your project in social and management sciences', lead: 'Free guide, topic to conclusion', small: true,
    art: page('Choosing the topic', '<p>“Effect of <mark class="blue">X</mark> on <mark class="blue">Y</mark> among <mark class="blue">Z</mark>” is enough for one project.</p>') + note('blue', 'Check first', 'Can you measure both X and Y?') },
  { name: 'computing', url: 'fypro.com.ng/guides', head: 'Your computer science final year project', lead: 'Free guide, topic to conclusion', small: true,
    art: `<div class="ask"><small>The panel asks</small>95% accurate. How much fraud did it catch?</div>` + note('blue', 'Report these too', 'Precision, recall and the confusion matrix.') },
  { name: 'science-and-engineering', url: 'fypro.com.ng/guides', head: 'Your science or engineering final year project', lead: 'Free guide, topic to conclusion', small: true,
    art: `<div class="card sum"><small>Three cubes: 24.1, 25.3, 24.6 N/mm²</small><strong>24.7 ± 0.6</strong><span>N/mm² (n = 3)</span></div>` + note('red', 'Do not write 24.6667', 'The machine does not read that finely.') },
]

const css = `
@font-face{font-family:Onest;font-weight:400;src:${font('Regular')}}
@font-face{font-family:Onest;font-weight:700;src:${font('Bold')}}
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;overflow:hidden;position:relative;background:#1556FF;color:#0A1433;font:400 26px/1.4 Onest}
.back{position:absolute;right:-90px;top:-70px;height:790px}
.left{position:absolute;left:64px;top:56px;bottom:56px;width:540px;color:#fff;display:flex;flex-direction:column}
.logo{height:52px;align-self:flex-start}
h1{font-size:68px;line-height:1.06;letter-spacing:-.03em;margin:auto 0 22px;text-wrap:balance}
.small h1{font-size:58px}
.lead{font-size:28px;margin-bottom:auto}
.url{font-weight:700;font-size:24px}
.art{position:absolute;left:660px;width:484px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;gap:20px}
.card,.note,.ask{border-radius:22px;background:#fff;box-shadow:0 30px 60px -28px rgba(4,16,63,.7)}
.top{padding:18px 28px;border-bottom:1px solid #E1E7F5;font-size:23px}
.body{padding:26px 28px 30px;font-size:27px;line-height:1.5}
mark{color:inherit;padding:2px 5px;border-radius:5px;-webkit-box-decoration-break:clone}
mark.amber{background:#FFE7C2}mark.green{background:#CDF3E1}mark.blue{background:#D5E2FF;font-weight:700}
.note{padding:24px 28px;color:#3A4568}
.note b{display:flex;align-items:center;gap:12px;color:#0A1433;font-size:28px;margin-bottom:6px}
.note i{width:15px;height:15px;border-radius:50%;background:#1556FF;flex:none}
.note.amber i{background:#F08A00}.note.green i{background:#0BA36A}.note.red i{background:#D0283A}
.list{padding:10px 30px}
.list div{display:flex;justify-content:space-between;align-items:baseline;gap:16px;padding:25px 0;font-size:29px}
.list div+div{border-top:1px solid #E1E7F5}
.list span{color:#3A4568;font-size:23px;white-space:nowrap}
.pricing .list span{color:#1556FF;font-size:38px;font-weight:700}
.ask{background:#0A1433;color:#fff;padding:30px 32px 34px;font-size:36px;font-weight:700;line-height:1.25;letter-spacing:-.01em}
.ask small,.sum small{display:block;font-size:22px;font-weight:400;letter-spacing:0;margin-bottom:10px}
.ask small{color:#B5C0E4}
.sum{padding:32px;color:#3A4568}.sum p{font-size:28px;color:#0A1433}
.sum strong{display:block;font-size:92px;line-height:1.1;letter-spacing:-.04em;color:#1556FF;white-space:nowrap}
.science-and-engineering .sum strong{font-size:76px}
.naira{font-style:normal;position:relative;margin-right:3px}
.naira:after{content:"";position:absolute;left:-3px;right:-3px;top:.5em;height:.2em;border:solid #1556FF;border-width:.06em 0}`

const html = p => `<!doctype html><meta charset="utf-8"><style>${css}</style><body class="${p.name}${p.small ? ' small' : ''}">
<svg class="back" viewBox="1.8 3.6 21.4 25.6"><path d="${SHIELD}" fill="#0E41CC"/></svg>
<div class="left"><svg class="logo" viewBox="1.8 3.6 93 25.6"><path d="${SHIELD}" fill="#fff"/><path d="${STAR}" fill="#1556FF"/><path d="${WORD}" fill="#fff"/></svg>
<h1>${p.head}</h1><p class="lead">${p.lead}</p><p class="url">${p.url}</p></div><div class="art">${p.art}</div>`

mkdirSync(outDir, { recursive: true })
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] })
const tab = await browser.newPage()
await tab.setViewport({ width: 1200, height: 630 })
for (const picture of PICTURES) {
  await tab.setContent(html(picture))
  await tab.evaluate(() => document.fonts.ready)
  const spills = await tab.evaluate(() => [...document.querySelectorAll('.left, .art, .art > *, .art > * *')].filter(el => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline' || (el.matches('.left, .art') && el.scrollHeight > el.clientHeight + 1)).map(el => el.className || el.tagName))
  if (spills.length) throw new Error(`${picture.name}: text does not fit in ${spills.join(', ')}`)
  await tab.screenshot({ path: join(outDir, `${picture.name}.png`) })
  console.log(`public/og/${picture.name}.png`)
}
await browser.close()
