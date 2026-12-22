import PublicLayout from '../components/PublicLayout'
import Faq from '../components/Faq'
import { PLANS } from '../data/plans'

const CONTENTS = [
  { title: 'Topic Validator',     plan: 'Free',         text: 'Paste a rough topic. Find out if it is too broad, already overdone, or fine to take to your supervisor.' },
  { title: 'Chapter Architect',   plan: 'Free',         text: 'A chapter outline with sections and word counts for your topic, plus a map of real papers to read.' },
  { title: 'Methodology Advisor', plan: 'Free',         text: 'The design that fits your question, and how to defend the choice in Chapter 3.' },
  { title: 'Project Reviewer',    plan: 'Student Plan', text: 'Upload a chapter or the whole draft. Get the weak points, why they matter and what to change.' },
  { title: 'Defence Simulator',   plan: '1 free try',   text: 'Three examiners question you about your own project and follow up on weak answers.' },
]

const EXAMINERS = [
  { name: 'The Methodologist',     line: 'You call this exploratory, but your objectives test a hypothesis. Which is it?' },
  { name: 'The Subject Expert',    line: 'You used one adoption model. Why does it fit market traders who share a phone?' },
  { name: 'The External Examiner', line: 'What does a reader know after your project that they did not know before?' },
]

const QUESTIONS = [
  { q: 'How is this different from ChatGPT?',        a: 'You set up your project once: department, topic, chapters and method. Every review and every examiner question then uses it. You also get a fixed path from topic to defence instead of an empty chat box.' },
  { q: 'Will my supervisor have a problem with it?', a: 'Ask your department what it allows. FYPro is there to find weak points and explain them. You are responsible for what you submit, so check everything before you use it.' },
  { q: 'Which universities does it work for?',       a: 'Any Nigerian university. The setup form lists faculties and departments for the most common ones.' },
  { q: 'How do I pay?',                              a: 'By card, bank transfer or USSD through Paystack. You pay once. There is no subscription.' },
  { q: 'Can I use it on my phone?',                  a: 'Yes. Every step works on a phone. Long writing is easier on a laptop.' },
  { q: 'What if my topic changes?',                  a: 'Start a new project for free. The old one stays in your account.' },
]

function MarkedUpDraft() {
  return (
    <figure className="fy-sheet lp-draft">
      <div className="lp-draft__cap">
        <span>Example: Chapter 3, first draft</span>
        <span>3 comments</span>
      </div>
      <p className="lp-draft__title">3.2 Sample and sampling technique</p>
      <div className="lp-draft__row">
        <p className="lp-draft__text">The population of this study is <u>all traders in Lagos</u> who use mobile banking.</p>
        <p className="lp-draft__note">How many is that? Cite a figure, or limit it to one market you can count.</p>
      </div>
      <div className="lp-draft__row">
        <p className="lp-draft__text">A sample of <u>50 respondents</u> was selected by convenience sampling because of limited time.</p>
        <p className="lp-draft__note">Show how you got 50. Your panel will ask for the formula.</p>
      </div>
      <div className="lp-draft__row">
        <p className="lp-draft__text">The findings will be generalised to <u>all traders in Nigeria</u>.</p>
        <p className="lp-draft__note">A convenience sample cannot support this. Narrow the claim or change the method.</p>
      </div>
    </figure>
  )
}

export default function LandingPage() {
  return (
    <PublicLayout>
      <section className="lp-hero">
        <div className="fy-wrap lp-hero__grid">
          <div>
            <h1 className="fy-h1">Get your project marked before your supervisor sees it</h1>
            <p className="fy-lead" style={{ marginTop: 20 }}>
              FYPro helps Nigerian final year students choose a topic, plan the chapters, fix the draft and practise the defence.
            </p>
            <div className="lp-hero__actions">
              <a href="/signup" className="fy-btn fy-btn--pen">Start free</a>
              <a href="#inside" className="fy-btn fy-btn--line">See what's inside</a>
            </div>
          </div>
          <MarkedUpDraft />
        </div>
      </section>

      <section className="lp-section" id="inside">
        <div className="fy-wrap">
          <div className="lp-section__intro">
            <h2 className="fy-h2">Contents</h2>
            <p>Follow the steps in order, or go straight to the one you need. If your draft is ready, start at 4.</p>
          </div>
          <ol className="fy-toc fy-sheet lp-contents">
            {CONTENTS.map(({ title, plan, text }, i) => (
              <li key={title}>
                <div className="fy-toc__row">
                  <span className="lp-contents__num">{i + 1}</span>
                  <h3 className="fy-h3">{title}</h3>
                  <span className="fy-toc__leader" aria-hidden="true" />
                  <span className="lp-contents__plan">{plan}</span>
                </div>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="lp-section">
        <div className="fy-wrap lp-panel">
          <div>
            <h2 className="fy-h2">Hear the hard questions at home first</h2>
            <p className="fy-lead" style={{ marginTop: 14 }}>
              The Defence Simulator reads your topic and method, then three examiners take turns. You get a score, the gaps they found, and a certificate if you reach 7 out of 10.
            </p>
            <a href="/signup" className="fy-btn fy-btn--line" style={{ marginTop: 24 }}>Try one session free</a>
          </div>
          <dl>
            {EXAMINERS.map(({ name, line }) => (
              <div key={name}><dt>{name}</dt><dd>“{line}”</dd></div>
            ))}
          </dl>
        </div>
      </section>

      <section className="lp-section" id="pricing">
        <div className="fy-wrap">
          <div className="lp-section__intro">
            <h2 className="fy-h2">Pay once, when you need more</h2>
            <p>Start free. Upgrade for reviews of your draft or full defence practice.</p>
          </div>
          <div className="lp-plans">
            {PLANS.map(plan => (
              <div key={plan.id} className="lp-plan">
                <h3 className="fy-h3">{plan.name}</h3>
                <p className="lp-plan__price">{plan.price}</p>
                <p className="fy-small fy-muted">{plan.note}</p>
                <ul>{plan.includes.map(line => <li key={line}>{line}</li>)}</ul>
                <a href={plan.id === 'free' ? '/signup' : '/pricing'} className={`fy-btn ${plan.id === 'free' ? 'fy-btn--pen' : 'fy-btn--line'}`}>
                  {plan.id === 'free' ? 'Start free' : `See the ${plan.name}`}
                </a>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-section" id="faq">
        <div className="fy-wrap fy-wrap--text" style={{ maxWidth: 820 }}>
          <h2 className="fy-h2" style={{ marginBottom: 28 }}>Questions students ask</h2>
          <Faq items={QUESTIONS} />
        </div>
      </section>

      <section className="lp-close">
        <div className="fy-wrap">
          <h2 className="fy-h2">Start with the topic you have now</h2>
          <p className="fy-lead" style={{ margin: '12px 0 24px' }}>It can be rough. The first check takes about two minutes.</p>
          <a href="/signup" className="fy-btn fy-btn--pen">Check my topic</a>
        </div>
      </section>
    </PublicLayout>
  )
}
