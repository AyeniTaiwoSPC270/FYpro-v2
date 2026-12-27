import { useEffect, useRef, useState } from 'react'
import PublicLayout from '../components/PublicLayout'
import TopicStart from '../components/TopicStart'
import Faq from '../components/Faq'
import { saveReviewFirst } from '../lib/draftTopic'
import { PLANS } from '../data/plans'
import student from '../assets/hero-student.webp'

const STAGES = [
  { title: 'You write or bring your draft', text: 'Type it in FYPro, or import the Word file you already have.' },
  { title: 'The weak lines get marked',    text: 'Each comment says what is wrong and why your supervisor will care.' },
  { title: 'You fix them',                 text: 'Change it right there, or ask for a first draft to work from.' },
  { title: 'Then the panel asks about it', text: 'The Defence Simulator turns the same weak spots into questions.' },
]

const EXAMINERS = [
  { name: 'The Methodologist',     line: 'How did you arrive at your sample size?' },
  { name: 'The Subject Expert',    line: 'Which theory explains why traders save this way?' },
  { name: 'The External Examiner', line: 'What do we know now that we did not know before?' },
]

const QUESTIONS = [
  { q: 'How is this different from ChatGPT?',        a: 'You set up your project once: department, topic, chapters and method. Every review and every examiner question then uses it. You also get a fixed path from topic to defence instead of an empty chat box.' },
  { q: 'Will my supervisor have a problem with it?', a: 'Ask your department what it allows. FYPro is there to find weak points and explain them. You are responsible for what you submit, so check everything before you use it.' },
  { q: 'Which universities does it work for?',       a: 'Any Nigerian university. The setup form lists faculties and departments for the most common ones, and you can type yours if it is missing.' },
  { q: 'How do I pay?',                              a: 'By card, bank transfer or USSD through Paystack. You pay once. There is no subscription.' },
  { q: 'Can I use it on my phone?',                  a: 'Yes. Every step works on a phone. Long writing is easier on a laptop.' },
  { q: 'I already started in Word. Do I start again?', a: 'No. Import the Word file and each chapter goes to its place. You can download everything as Word again at any time, free.' },
  { q: 'Does it make up references?',                 a: 'You cite papers you found through the paper search or typed in yourself. AI drafts can only cite papers from that search. Open each one and check that it says what you are citing it for.' },
  { q: 'What if my topic changes?',                  a: 'Start a new project for free. The old one stays in your account.' },
]

// Only the links: the guides' text is too much for the home page to download.
const GUIDE_LINKS = [
  ['choosing-a-topic', 'How to choose a topic'],
  ['chapter-two-literature-review', 'How to write a literature review'],
  ['sample-size-yamane', 'How to work out your sample size'],
  ['chapter-four-results', 'How to write Chapter Four'],
  ['defence-questions', 'Defence questions and answers'],
  ['using-ai', 'Can you use AI for your project?'],
]

const STUDENT_PRICE = PLANS.find(plan => plan.id === 'student_pack').price

const WAVE = [8, 14, 22, 30, 18, 26, 34, 20, 12, 24, 32, 16, 10, 22, 28, 14, 8, 18, 26, 12, 20, 30, 16, 10]

function HeroDraft() {
  return (
    <figure className="lp-win" aria-label="Example of a reviewed chapter">
      <div className="lp-win__top"><b>Chapter One</b><span>Example draft</span><span className="lp-win__count">3 comments</span></div>
      <div className="lp-win__body">
        <div className="lp-text">
          <h2>1.2 Statement of the Problem</h2>
          <p>Traders in Mushin market handle cash every day, yet <mark className="is-amber">many of them do not save regularly</mark>. Mobile money was expected to change this by making it easier to put small amounts aside.</p>
          <p>Earlier studies in Lagos looked at how traders adopt mobile money. <mark className="is-green">Few have asked what happens to their savings afterwards.</mark> This study fills that gap by comparing the savings habits of traders who use mobile money with those who do not.</p>
          <p><mark className="is-blue">The study will use a questionnaire.</mark> It will cover registered traders in the market between January and April.</p>
        </div>
        <ul className="lp-notes">
          <li className="is-amber"><b>Needs a source</b>“Many of them” is a claim. How many? Find a figure and cite it here.</li>
          <li className="is-green"><b>Strong point</b>This is your research gap. Say it again at the end of Chapter Two.</li>
          <li className="is-blue"><b>Your panel will ask</b>Why a questionnaire and not interviews? Add one sentence now.</li>
        </ul>
      </div>
    </figure>
  )
}

// The page's one big scroll moment: a weak paragraph is marked, fixed and then
// questioned. The section is taller than the screen and the stage sticks, so
// scrolling moves through the four states. All the text is in the page either way.
function DraftStory() {
  const ref = useRef(null)
  const [stage, setStage] = useState(0)

  useEffect(() => {
    let frame = 0
    const measure = () => {
      frame = 0
      const box = ref.current?.getBoundingClientRect()
      if (!box) return
      const travel = box.height - window.innerHeight
      const progress = travel > 0 ? Math.min(1, Math.max(0, -box.top / travel)) : 0
      setStage(Math.min(STAGES.length - 1, Math.floor(progress * STAGES.length)))
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(measure) }
    measure()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])

  return (
    <section className="lp-story" id="how-it-works" ref={ref}>
      <div className="lp-story__pin">
        <div className="fy-wrap lp-story__grid">
          <div>
            <h2 className="fy-h2">What happens to one weak paragraph</h2>
            <ol className="lp-story__steps">
              {STAGES.map(({ title, text }, i) => (
                <li key={title} className={i === stage ? 'is-on' : i < stage ? 'is-past' : ''}>
                  <b>{title}</b><p>{text}</p>
                </li>
              ))}
            </ol>
          </div>
          <div className={`lp-stage at-${stage}`}>
            <div className="lp-stage__sheet lp-text">
              <h3>3.2 Sample</h3>
              <div className="lp-stage__texts">
                <p className="lp-stage__before">The study will survey <mark className="is-amber">some traders</mark> in Mushin market. <mark className="is-red">50 questionnaires</mark> will be shared because of limited time.</p>
                <p className="lp-stage__after">The study will survey <ins>registered traders</ins> in Mushin market. <ins>The sample size was worked out from the market association’s register</ins>, and respondents were chosen from every section of the market.</p>
              </div>
            </div>
            <div className="lp-stage__chip lp-stage__chip--file">
              <svg width="28" height="34" viewBox="0 0 28 34" aria-hidden="true"><path d="M4 0h14l10 10v20a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4V4a4 4 0 0 1 4-4z" fill="var(--mark-blue)" /><path d="M18 0l10 10H20a2 2 0 0 1-2-2z" fill="var(--blue)" /></svg>
              <span>chapter-three.docx<small>Imported, being read now</small></span>
            </div>
            <div className="lp-stage__chip lp-stage__chip--done">
              <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="16" fill="var(--green)" /><path d="M9 16.5l5 5 9-10" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
              <span>Both comments fixed<small>Check it again any time</small></span>
            </div>
            <ul className="lp-notes lp-stage__notes">
              <li className="is-amber"><b>Too vague</b>Which traders? Name the group you can count.</li>
              <li className="is-red"><b>Your panel will stop here</b>Show how you got 50. Limited time is not a reason.</li>
            </ul>
            <div className="lp-stage__ask">
              <small>The Methodologist</small>
              “You used the association’s register. What about traders who are not on it?”
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

export default function LandingPage() {
  return (
    <PublicLayout>
      <section className="lp-hero">
        <div className="fy-wrap">
          <div className="lp-hero__head">
            <div>
              <h1 className="fy-h1">Stuck on your final year project?</h1>
              <p className="fy-lead"><b>Get your next section drafted today, with real sources.</b> See what to fix before your supervisor does, and practise your defence before the real one.</p>
            </div>
            <div className="lp-hero__start">
              <a href="/signup" className="fy-btn fy-btn--blue fy-btn--large">Start free</a>
              <span><b>Your first draft review is free.</b> No card needed.</span>
              <span>Student Plan {STUDENT_PRICE}, one payment.</span>
            </div>
          </div>
          <div className="lp-hero__desk">
            <HeroDraft />
            <picture>
              {/* Not shown on phones, so they get an empty picture instead of downloading it */}
              <source media="(max-width: 959px)" srcSet="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" />
              <img className="lp-hero__student" src={student} width="1040" height="1008" alt="" />
            </picture>
          </div>
        </div>
      </section>

      <DraftStory />

      <section className="lp-try">
        <div className="fy-wrap lp-try__row">
          <div>
            <h2 className="fy-h2">Try it on your own chapter</h2>
            <p>Upload what you have. You get a likely grade, what to fix first and five questions your panel could ask.</p>
          </div>
          <div className="lp-try__start">
            <a href="/signup" className="fy-btn fy-btn--blue fy-btn--large" onClick={saveReviewFirst}>Review my chapter free</a>
            <span>One free review, no card needed</span>
          </div>
        </div>
      </section>

      <section className="lp-section" id="inside">
        <div className="fy-wrap">
          <h2 className="fy-h2 lp-section__title">Everything between “I need a topic” and “any questions?”</h2>
          <div className="lp-tiles">
            <div className="lp-tile">
              <h3>Know if your topic will work</h3>
              <p>Find out if it is too broad, overdone or hard to collect data for, before you submit it.</p>
              <div className="lp-topic">
                <div><small>You typed</small>Social media and small businesses</div>
                <div className="is-better"><small>Narrower, and you can measure it</small>Effect of Instagram marketing on the sales of fashion shops in Yaba</div>
              </div>
            </div>
            <div className="lp-tile">
              <h3>A plan for every chapter</h3>
              <p>An outline made for your topic, the method that fits it, and a map of real papers to read.</p>
              <ol className="lp-outline">
                {['Introduction', 'Literature Review', 'Methodology', 'Results', 'Conclusion'].map((name, i) => <li key={name} style={{ '--w': `${[62, 100, 74, 82, 46][i]}%` }}><span>{name}</span></li>)}
              </ol>
            </div>
            <div className="lp-tile">
              <h3>References in the right style</h3>
              <p>Search for a paper and cite it. The reference list builds itself in APA, Harvard or IEEE.</p>
              <div className="lp-cite">
                <p>The easier a tool looks, the more likely people are to use it <mark className="is-blue">(Davis, 1989)</mark>.</p>
                <div><small>References</small>Davis, F. D. (1989). Perceived usefulness, perceived ease of use, and user acceptance of information technology. <i>MIS Quarterly, 13</i>(3), 319–340.</div>
              </div>
            </div>
            <div className="lp-tile">
              <h3>Your numbers as charts, your chapters as slides</h3>
              <p>Paste your survey answers and get the table and chart. When you finish, your chapters become a PowerPoint with notes on what to say.</p>
              <figure className="lp-slide" aria-label="Example of a defence slide">
                <b>Most traders save weekly</b>
                <ul><li>62 of 100 save every week</li><li>Few save every month</li></ul>
                <div aria-hidden="true">{[['Daily', 24], ['Weekly', 62], ['Monthly', 14]].map(([label, n]) => <span key={label} style={{ '--h': `${n}%` }}><em>{n}</em><i />{label}</span>)}</div>
              </figure>
            </div>
            <div className="lp-tile lp-tile--navy">
              <div>
                <h3>Practise the defence until it feels normal</h3>
                <p>Three examiners who know your topic and method take turns to question you, and follow up when an answer is weak. Score 7 out of 10 and you get a certificate.</p>
                <a href="/signup" className="fy-btn fy-btn--white">Try one free</a>
              </div>
              <div>
                <ul className="lp-panel">
                  {EXAMINERS.map(({ name, line }) => <li key={name}><small>{name}</small>“{line}”</li>)}
                </ul>
                <div className="lp-wave" aria-hidden="true">{WAVE.map((h, i) => <i key={i} style={{ height: h }} />)}</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="lp-section lp-section--tint" id="pricing">
        <div className="fy-wrap">
          <h2 className="fy-h2 lp-section__title">Pay once, only when you need more</h2>
          <div className="lp-plans">
            {PLANS.map(plan => (
              <div key={plan.id} className={`lp-plan${plan.id === 'student_pack' ? ' lp-plan--main' : ''}`}>
                <h3 className="fy-h3">{plan.name}</h3>
                <p className="lp-plan__price">{plan.price}</p>
                <p className="lp-plan__note">{plan.note}</p>
                <ul>{plan.includes.map(line => <li key={line}>{line}</li>)}</ul>
                <a href={plan.id === 'free' ? '/signup' : '/pricing'} className={`fy-btn ${plan.id === 'student_pack' ? 'fy-btn--white' : 'fy-btn--line'}`}>
                  {plan.id === 'free' ? 'Start free' : `See the ${plan.name}`}
                </a>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-section" id="faq">
        <div className="fy-wrap lp-faq">
          <h2 className="fy-h2">Questions students ask</h2>
          <Faq items={QUESTIONS} />
        </div>
      </section>

      <section className="lp-section lp-section--tint">
        <div className="fy-wrap lp-faq">
          <div>
            <h2 className="fy-h2">Free guides, no account needed</h2>
            <p className="lp-guides__more"><a className="fy-link" href="/guides">See every guide</a></p>
          </div>
          <ul className="lp-guides">
            {GUIDE_LINKS.map(([slug, name]) => <li key={slug}><a href={`/guides/${slug}`}>{name}</a></li>)}
          </ul>
        </div>
      </section>

      <section className="lp-close">
        <div className="fy-wrap">
          <h2 className="fy-h1">Start with the topic you have now.</h2>
          <TopicStart />
        </div>
      </section>
    </PublicLayout>
  )
}
