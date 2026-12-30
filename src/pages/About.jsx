import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import PublicLayout from '../components/PublicLayout'
import { PLANS } from '../data/plans'

const price = id => PLANS.find(plan => plan.id === id).price

export default function About() {
  const [founderPhotoUrl, setFounderPhotoUrl] = useState('')

  useEffect(() => {
    supabase
      .from('app_config')
      .select('value')
      .eq('key', 'founder_photo')
      .maybeSingle()
      .then(({ data }) => setFounderPhotoUrl(data?.value || null))
  }, [])

  return (
    <PublicLayout>
      <article className="fy-wrap fy-wrap--text fy-prose" style={{ paddingBlock: '64px 88px' }}>
        <h1 className="fy-h1" style={{ marginBottom: 26 }}>Every student should have a supervisor who answers</h1>
        <p>
          In Nigeria, the gap between a student with an excellent supervisor and one with none is enormous. Some supervisors meet their students twice a semester, some never. Both students still face the same panel on defence day.
        </p>
        <p>
          The idea is simple: give every student someone to ask at 2am who knows their topic, their chapters and their method, and who tells them plainly what is weak before the panel does.
        </p>

        <section className="fy-founder" aria-labelledby="founder-name">
          {founderPhotoUrl !== null && (
            <div className="fy-founder__photo">
              {founderPhotoUrl && <img src={founderPhotoUrl} alt="Taiwo Ayeni" width="1080" height="1012" onError={() => setFounderPhotoUrl(null)} />}
            </div>
          )}
          <div>
            <h2 id="founder-name">Taiwo Ayeni</h2>
            <p className="fy-founder__role">Founder of FYPro</p>
            <p className="fy-founder__school">Metallurgical and Materials Engineering, University of Lagos</p>
            <p>
              Taiwo watched senior colleagues struggle through their final year projects alone, and built the first FYPro in two weeks for a hackathon.
            </p>
            <p>
              Questions? <a className="fy-link" href="https://wa.me/2348029061967" target="_blank" rel="noopener noreferrer">WhatsApp +234 802 906 1967</a> or <a className="fy-link" href="/contact">send a message</a>.
            </p>
          </div>
        </section>

        <h2>What FYPro is</h2>
        <p>
          FYPro is a web app that helps Nigerian university students with their final year project, from the first topic idea to defence day. It works in five steps: check the topic, plan the chapters, choose the method, get a draft reviewed, and practise the defence with three AI examiners. Between them there is a writing editor with real references, charts and Word download.
        </p>
        <ul>
          <li>It is for final year students at any Nigerian university.</li>
          <li>You can start free. The Student Plan is {price('student_pack')} and the Defence Plan is {price('defense_pack')}. Each is paid once.</li>
          <li>It is not a plagiarism checker, and it does not write your project for you. It can draft a section for you to work from, and marks it until you say that you have checked it.</li>
          <li>It is independent. No university runs it or has approved it, so follow your department’s rules on AI. We wrote <a className="fy-link" href="/guides/using-ai">a guide on that</a>.</li>
        </ul>

        <a href="/signup" className="fy-btn fy-btn--blue" style={{ marginTop: 40 }}>Start free</a>
      </article>
    </PublicLayout>
  )
}
