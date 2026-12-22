import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import PublicLayout from '../components/PublicLayout'

export default function About() {
  const [founderPhotoUrl, setFounderPhotoUrl] = useState(null)

  useEffect(() => {
    supabase
      .from('app_config')
      .select('value')
      .eq('key', 'founder_photo')
      .maybeSingle()
      .then(({ data }) => { if (data?.value) setFounderPhotoUrl(data.value) })
  }, [])

  return (
    <PublicLayout>
      <article className="fy-wrap fy-wrap--text fy-prose" style={{ paddingBlock: '64px 88px' }}>
        <h1 className="fy-h1" style={{ marginBottom: 26 }}>Every student should have a supervisor who answers</h1>
        <p>
          In Nigeria, the gap between a student with an excellent supervisor and one with none is enormous. Some supervisors meet their students twice a semester, some never. Both students still face the same panel on defence day.
        </p>
        <p>
          FYPro started as a hackathon project at the University of Lagos. Taiwo Ayeni built it in two weeks after watching senior colleagues struggle through their final year projects alone.
        </p>
        <p>
          The idea is simple: give every student someone to ask at 2am who knows their topic, their chapters and their method, and who tells them plainly what is weak before the panel does.
        </p>

        <h2>Who builds it</h2>
        <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start', marginTop: 14 }}>
          {founderPhotoUrl && (
            <img src={founderPhotoUrl} alt="Taiwo Ayeni" width="84" height="84" style={{ width: 84, height: 84, objectFit: 'cover', borderRadius: 3, flexShrink: 0 }} />
          )}
          <div>
            <p><strong style={{ color: 'var(--ink)' }}>Taiwo Ayeni</strong>, Metallurgical and Materials Engineering, University of Lagos.</p>
            <p>
              Questions? <a className="fy-link" href="https://wa.me/2348029061967" target="_blank" rel="noopener noreferrer">WhatsApp +234 802 906 1967</a> or <a className="fy-link" href="/contact">send a message</a>.
            </p>
          </div>
        </div>

        <a href="/signup" className="fy-btn fy-btn--blue" style={{ marginTop: 40 }}>Start free</a>
      </article>
    </PublicLayout>
  )
}
