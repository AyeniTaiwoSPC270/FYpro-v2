import PublicLayout from '../components/PublicLayout'

const SECTIONS = [
  {
    heading: '1. What Are Cookies?',
    paras: [
      'Cookies are small text files placed on your device when you visit a website. They help the website remember information about your visit — such as your login session or preferences — so you do not have to re-enter it on your next visit.',
    ],
  },
  {
    heading: '2. What Cookies FYPro Uses',
    paras: [
      'FYPro uses a minimal set of cookies. We do not use advertising cookies or sell your data to third parties.',
    ],
    table: [
      { name: 'Supabase auth session', purpose: 'Keeps you logged in', duration: 'Session / 1 week', type: 'Essential' },
      { name: 'PostHog analytics', purpose: 'Understands how students use FYPro so we can improve it', duration: 'Up to 1 year', type: 'Analytics' },
      { name: 'cookie_consent', purpose: 'Remembers your cookie preference so we do not ask again', duration: 'Indefinite (localStorage)', type: 'Functional' },
      { name: 'fy_device', purpose: 'Recognises a browser you have logged in on, so we only warn you about a new one', duration: '1 year', type: 'Essential' },
      { name: 'fypro_helper_code', purpose: 'Remembers the code of the person who told you about FYPro, so you do not have to type it when you pay', duration: '30 days (localStorage)', type: 'Functional' },
    ],
  },
  {
    heading: '3. Analytics Cookies (PostHog)',
    paras: [
      'We use PostHog to understand how students navigate FYPro — which features are used, where students drop off, and how the product can be improved. PostHog collects anonymous usage data such as page views, click events, and session duration.',
      'PostHog does not collect your name, email address, or research content. Your account is shown to it only as a random ID, with the plan you are on. PostHog stores this data in the United States.',
    ],
  },
  {
    heading: '4. Your Choices',
    paras: [
      'When you first visit FYPro, you are shown a cookie consent banner. You can accept or decline analytics cookies at that point.',
      'If you decline, PostHog analytics will not capture any data from your session. Essential cookies (Supabase session) are still required for the service to function.',
      'To change your preference at any time, clear your browser\'s localStorage for www.fypro.com.ng and reload the page — the consent banner will reappear.',
    ],
  },
  {
    heading: '5. Your Rights Under the NDPA 2023',
    paras: [
      'Under the Nigeria Data Protection Act 2023, you have the right to withdraw consent for non-essential cookies at any time. To exercise this right, follow the steps in Section 4 above, or contact us at hello@fypro.com.ng.',
    ],
  },
  {
    heading: '6. Contact',
    paras: [
      'Questions about how we use cookies? Email us at hello@fypro.com.ng. We respond within 5 business days.',
    ],
  },
]

export default function CookiePolicy() {
  return (
    <PublicLayout>
      <article className="fy-wrap fy-wrap--text fy-prose" style={{ paddingBlock: '64px 88px' }}>
        <h1 className="fy-h1">Cookie Policy</h1>
        <p className="fy-small" style={{ margin: '12px 0 22px' }}>Last updated: December 27, 2026</p>
        <p>FYPro uses a small number of cookies. This policy explains what they are, why we use them, and how you can control them, in compliance with the Nigeria Data Protection Act 2023.</p>
        {SECTIONS.map(({ heading, paras, table }) => (
          <section key={heading}>
            <h2>{heading}</h2>
            {paras?.map(p => <p key={p}>{p}</p>)}
            {table && (
              <div style={{ overflowX: 'auto', marginTop: 16 }}>
                <table className="fy-table">
                  <thead><tr>{['Cookie', 'Purpose', 'Duration', 'Type'].map(h => <th key={h}>{h}</th>)}</tr></thead>
                  <tbody>
                    {table.map(row => (
                      <tr key={row.name}><td>{row.name}</td><td>{row.purpose}</td><td>{row.duration}</td><td>{row.type}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ))}
      </article>
    </PublicLayout>
  )
}
