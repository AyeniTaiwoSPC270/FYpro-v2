import PublicLayout from '../components/PublicLayout'

const SECTIONS = [
  {
    heading: '1. Acceptance of Terms',
    blocks: [
      { type: 'p', text: 'By accessing or using FYPro, you confirm that you are at least 16 years old and agree to these Terms of Service. If you do not agree, do not use FYPro.' },
    ],
  },
  {
    heading: '2. What FYPro Does',
    blocks: [
      { type: 'p', text: 'FYPro is an AI-powered academic guidance tool. It helps you plan, write and check your final year project. It can draft a section for you to work from, but it does not do your project for you. Every output is a suggestion that you must check and make your own. You are responsible for the academic integrity of your own work.' },
    ],
  },
  {
    heading: '3. Your Account',
    blocks: [
      { type: 'p', text: 'You are responsible for maintaining the security of your account and password. You must not share your account with others. You must provide accurate information when creating your account.' },
    ],
  },
  {
    heading: '4. Acceptable Use',
    blocks: [
      { type: 'p', text: 'You agree not to:' },
      { type: 'list', items: [
        'Use FYPro to produce work you submit as entirely your own without meaningful contribution',
        'Attempt to reverse engineer, hack, or abuse the FYPro platform',
        'Use FYPro for any unlawful purpose',
        'Share your account credentials with other users',
        'Attempt to bypass or circumvent any usage limits or paywalls',
      ] },
    ],
  },
  {
    heading: '5. Payments',
    blocks: [
      { type: 'p', text: 'All payments are processed securely by Paystack. Prices are displayed in Nigerian Naira (₦). All purchases are one-time and non-recurring unless stated otherwise.' },
    ],
  },
  {
    heading: '6. Refunds',
    blocks: [
      { type: 'p', text: 'FYPro offers refunds only in the following circumstances:' },
      { type: 'list', items: [
        'A verified technical failure on our end prevented you from accessing a feature you paid for',
        'You contact us within 48 hours of purchase at hello@fypro.com.ng',
      ] },
      { type: 'p', text: 'Refunds are not issued for:' },
      { type: 'list', items: [
        'Change of mind after purchase',
        'Defence Simulator sessions that have already been used — these are consumable and the AI compute is spent at the point of use',
        'Dissatisfaction with AI-generated responses or guidance quality',
        'Academic outcomes — FYPro does not guarantee your project will be approved, your defense will be passed, or your supervisor will accept any suggestion made by the tool',
      ] },
      { type: 'p', text: 'To request a refund, email hello@fypro.com.ng with your payment reference.' },
    ],
  },
  {
    heading: '7. AI-Generated Content',
    blocks: [
      { type: 'p', text: 'FYPro uses Claude, an AI developed by Anthropic, to generate academic guidance. AI responses may occasionally be inaccurate or incomplete. Always verify important information with your supervisor or institution. FYPro is a thinking partner, not a replacement for academic judgment.' },
      { type: 'p', text: "FYPro's Defence Simulator is designed to help you identify knowledge gaps before your defense. It does not replicate the exact conditions, pressure, or questions of your actual defense. Using the Defence Simulator does not guarantee any particular outcome in your real defense." },
    ],
  },
  {
    heading: '8. Limitation of Liability',
    blocks: [
      { type: 'p', text: 'To the maximum extent permitted by Nigerian law, FYPro and its operator (Taiwo Ayeni) shall not be liable for:' },
      { type: 'list', items: [
        'Any academic outcome, including project rejection, failed defenses, or supervisor disputes',
        'Any indirect, incidental, or consequential loss arising from your use of FYPro',
        'Any loss resulting from reliance on AI-generated content',
        'Service interruptions, downtime, or temporary unavailability',
      ] },
      { type: 'p', text: "FYPro's total liability to you for any claim shall not exceed the amount you paid for the specific purchase related to that claim." },
    ],
  },
  {
    heading: '9. Service Availability',
    blocks: [
      { type: 'p', text: 'FYPro is provided on an "as available" basis. We do not guarantee uninterrupted access. We may perform maintenance, updates, or changes to features at any time. We will make reasonable efforts to notify users of significant changes.' },
    ],
  },
  {
    heading: '10. Intellectual Property',
    blocks: [
      { type: 'p', text: "FYPro's platform, design, and underlying systems are the property of Taiwo Ayeni. You retain ownership of the project content you input into FYPro. By using FYPro, you grant us permission to process your content solely to provide the service to you. We do not use your research content to train AI models." },
    ],
  },
  {
    heading: '11. Changes to These Terms',
    blocks: [
      { type: 'p', text: 'We may update these terms from time to time. We will notify you by email if changes are significant. Continued use of FYPro after changes constitutes acceptance of the updated terms.' },
    ],
  },
  {
    heading: '12. Termination',
    blocks: [
      { type: 'p', text: 'We reserve the right to suspend or terminate accounts that violate these terms. You may delete your account at any time from your profile settings.' },
    ],
  },
  {
    heading: '13. Governing Law',
    blocks: [
      { type: 'p', text: 'These terms are governed by the laws of the Federal Republic of Nigeria. Any disputes shall be subject to the jurisdiction of Nigerian courts.' },
    ],
  },
]

export default function Terms() {
  return (
    <PublicLayout>
      <article className="fy-wrap fy-wrap--text fy-prose" style={{ paddingBlock: '64px 88px' }}>
        <h1 className="fy-h1">Terms of Service</h1>
        <p className="fy-small" style={{ margin: '12px 0 22px' }}>Last updated: June 12, 2026</p>
        <p>Please read these terms carefully before using FYPro. By creating an account, you agree to be bound by these terms.</p>
        {SECTIONS.map(({ heading, blocks }) => (
          <section key={heading}>
            <h2>{heading}</h2>
            {blocks.map((block, i) => block.type === 'list'
              ? <ul key={i}>{block.items.map(item => <li key={item}>{item}</li>)}</ul>
              : <p key={i}>{block.text}</p>
            )}
          </section>
        ))}
      </article>
    </PublicLayout>
  )
}
