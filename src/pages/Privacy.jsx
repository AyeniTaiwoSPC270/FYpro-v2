import PublicLayout from '../components/PublicLayout'

const SECTIONS = [
  {
    heading: '1. Who We Are',
    paras: [
      'FYPro is an AI-powered final year project companion built for Nigerian university students. FYPro is operated by Taiwo Ayeni, based in Lagos, Nigeria. For data protection enquiries, contact us at: hello@fypro.com.ng',
    ],
  },
  {
    heading: '2. What Data We Collect',
    paras: [
      'When you create an account and use FYPro, we collect the following personal data:',
    ],
    list: [
      'Full name and email address (provided at signup)',
      'University, faculty, department, and academic level (provided during onboarding)',
      'Research topic and project content, including the chapters you write or import',
      'Payment information (processed by Paystack — we do not store card details)',
      'The code of the person who told you about FYPro, if you enter one when you pay or open their link',
      'Usage data (pages visited, features used, session duration)',
      'Device and browser information for security purposes',
    ],
  },
  {
    heading: '3. Why We Collect Your Data',
    paras: ['We collect your data to:'],
    list: [
      'Provide and personalise the FYPro service',
      'Process payments for paid plans via Paystack',
      'Send important account and service notifications',
      'Improve FYPro based on how students use it',
      'Comply with our legal obligations under Nigerian law',
    ],
  },
  {
    heading: '4. Third Party Services',
    paras: [
      'FYPro uses the following third-party services that may process your data:',
    ],
    list: [
      'Anthropic (Claude API): powers all AI features. Your research content is sent to Anthropic\'s API to generate responses. Anthropic\'s privacy policy applies.',
      'ElevenLabs: powers the AI examiner voices in the Defence Simulator. Voice synthesis requests are processed by ElevenLabs. ElevenLabs\' privacy policy applies.',
      'Supabase: stores your account and project data securely.',
      'Cloudflare Turnstile: checks that our forms are filled in by people, not bots.',
      'Paystack: processes all payments. Paystack\'s privacy policy applies.',
      'Vercel: hosts the FYPro application.',
      'Cloudflare: protects the website and keeps a locked backup of our database each night. Each backup is deleted after 28 days.',
    ],
    footer: 'We have data processing agreements in place with each of these providers.',
  },
  {
    heading: '5. Your Rights Under the NDPA',
    paras: ['Under the Nigeria Data Protection Act 2023, you have the right to:'],
    list: [
      'Access the personal data we hold about you',
      'Request correction of inaccurate data',
      'Request deletion of your data (right to erasure)',
      'Withdraw consent at any time',
      'Lodge a complaint with the Nigeria Data Protection Commission (NDPC)',
    ],
    footer: 'To exercise any of these rights, email us at: hello@fypro.com.ng',
  },
  {
    heading: '6. Data Retention',
    paras: [
      'We retain your account data for as long as your account is active. If you delete your account, we will delete your personal data within 30 days, except where we are required by law to retain it longer.',
    ],
  },
  {
    heading: '7. Data Security',
    paras: [
      'We protect your data using industry-standard security measures including encrypted connections (HTTPS), secure cloud storage, and access controls. In the event of a data breach that affects your rights, we will notify you and the NDPC within 72 hours of becoming aware of it.',
    ],
  },
  {
    heading: '8. Cookies',
    paras: [
      'FYPro uses essential cookies to keep you logged in and remember your session. We do not use advertising or tracking cookies. By continuing to use FYPro, you consent to our use of essential cookies.',
    ],
  },
  {
    heading: '9. Children',
    paras: [
      'FYPro is intended for university students aged 16 and above. We do not knowingly collect data from persons under 16.',
    ],
  },
  {
    heading: '10. Changes to This Policy',
    paras: [
      'We may update this policy from time to time. We will notify you by email of any significant changes. Continued use of FYPro after changes constitutes acceptance of the updated policy.',
    ],
  },
  {
    heading: '11. Contact Us',
    paras: [
      'For any privacy concerns or data requests:',
    ],
    list: [
      'Email: hello@fypro.com.ng',
      'Response time: within 5 business days',
    ],
  },
]

export default function Privacy() {
  return (
    <PublicLayout>
      <article className="fy-wrap fy-wrap--text fy-prose" style={{ paddingBlock: '64px 88px' }}>
        <h1 className="fy-h1">Privacy Policy</h1>
        <p className="fy-small" style={{ margin: '12px 0 22px' }}>Last updated: December 27, 2026</p>
        <p>FYPro is committed to protecting your personal data in accordance with the Nigeria Data Protection Act 2023 (NDPA) and the General Application and Implementation Directive (GAID) 2025.</p>
        {SECTIONS.map(({ heading, paras, list, footer }) => (
          <section key={heading}>
            <h2>{heading}</h2>
            {paras?.map(p => <p key={p}>{p}</p>)}
            {list && <ul>{list.map(item => <li key={item}>{item}</li>)}</ul>}
            {footer && <p>{footer}</p>}
          </section>
        ))}
      </article>
    </PublicLayout>
  )
}
