// Every email FYPro sends to a student is built here, so they all look the same
// and the words only live in one place. Plain hex on purpose: email apps don't
// support CSS variables, web fonts or SVG.

const SITE = 'https://www.fypro.com.ng'

const FONT  = "font-family:'Onest',-apple-system,'Segoe UI',Roboto,Arial,sans-serif;"
const INK   = '#0A1433'
const INK_2 = '#3A4568'
const INK_3 = '#5A6484'
const RULE  = '#E1E7F5'
const BLUE  = '#1556FF'
const NAVY  = '#0A1433'   // the defence only, as on the website
const WASH  = '#EEF3FF'
const PAGE  = '#F3F6FE'

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// The name is whatever was typed at sign-up, so only a name gets in here, never a web address.
const firstNameOf = (name) => {
  const first = String(name ?? '').trim().split(/\s+/)[0]
  return /^[\p{L}\p{M}'’-]{1,30}$/u.test(first) ? first : 'there'
}
const oneLine = (value, max = 80) => String(value).replace(/[\r\n]/g, ' ').slice(0, max)

const p = (html) => `<p style="${FONT}font-size:16px;line-height:1.65;color:${INK_2};margin:0 0 16px;">${html}</p>`
const table = (inner, style = '') => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"${style ? ` style="${style}"` : ''}>${inner}</table>`
const button = (href, label, color = BLUE) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 4px;"><tr><td bgcolor="${color}" style="border-radius:12px;"><a href="${href}" style="${FONT}display:inline-block;color:#FFFFFF;padding:15px 30px;font-size:16px;font-weight:600;text-decoration:none;">${label}</a></td></tr></table>`
const rows = (pairs) => table(pairs.map(([k, v]) => `<tr><td style="${FONT}font-size:15px;color:${INK_3};padding:11px 16px 11px 0;border-top:1px solid ${RULE};white-space:nowrap;vertical-align:top;">${k}</td><td style="${FONT}font-size:15px;color:${INK};font-weight:600;padding:11px 0;border-top:1px solid ${RULE};word-break:break-word;">${v}</td></tr>`).join(''), 'margin:0 0 20px;')

// A short list, one tinted row each. The mark is a number or a tick.
const cards = (items, numbered) => table(items.map((item, i) => `<tr><td style="padding:0 0 8px;">${table(`<tr><td width="30" valign="top" bgcolor="${WASH}" style="border-radius:12px 0 0 12px;padding:13px 0 13px 14px;${FONT}font-size:16px;font-weight:700;color:${BLUE};">${numbered ? i + 1 : '&#10003;'}</td><td bgcolor="${WASH}" style="border-radius:0 12px 12px 0;padding:13px 14px;${FONT}font-size:15px;line-height:1.5;color:${INK};">${item}</td></tr>`)}</td></tr>`).join(''), 'margin:2px 0 14px;')

const SOCIALS = [
  ['Instagram', 'https://www.instagram.com/fyproapp'],
  ['X', 'https://x.com/fypro_app'],
  ['TikTok', 'https://www.tiktok.com/@fyproapp'],
  ['WhatsApp channel', 'https://whatsapp.com/channel/0029VbCzsDVISTkPF0JrxO14'],
]
const socials = `<p style="${FONT}font-size:14px;line-height:1.6;margin:0 0 10px;">${SOCIALS.map(([name, href]) => `<a href="${href}" style="color:${BLUE};font-weight:600;text-decoration:none;">${name}</a>`).join(' &nbsp;&middot;&nbsp; ')}</p>`

// The logo, then a solid block that says what the email is about, then the detail on white.
function layout({ preview = '', kicker, title, body, footer, color = BLUE, social = true }) {
  const head = `<tr><td bgcolor="${color}" style="border-radius:18px 18px 0 0;padding:32px 26px 30px;">`
    + (kicker ? `<p style="${FONT}font-size:14px;font-weight:600;color:#D6E2FF;margin:0 0 10px;">${kicker}</p>` : '')
    + `<h1 style="${FONT}font-size:28px;line-height:1.2;letter-spacing:-0.4px;font-weight:700;color:#FFFFFF;margin:0;">${title}</h1></td></tr>`
  const main = `<tr><td bgcolor="#FFFFFF" style="border:1px solid ${RULE};border-top:0;border-radius:0 0 18px 18px;padding:26px 26px 28px;">${body}</td></tr>`
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head><body style="margin:0;padding:0;background:${PAGE};"><div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${preview}${'&nbsp;&zwnj;'.repeat(14)}</div><div style="max-width:560px;margin:0 auto;padding:26px 14px 34px;"><img src="${SITE}/email-logo.png" width="98" height="32" alt="FYPro" style="display:block;border:0;margin:0 0 18px 4px;">${table(head + main)}<div style="padding:20px 6px 0;">${social ? socials : ''}<p style="${FONT}font-size:13px;line-height:1.6;color:${INK_3};margin:0;">${footer}</p></div></div></body></html>`
}

const preferencesFooter = (baseUrl) =>
  `You get this because you have a FYPro account. <a href="${baseUrl}/settings#emails" style="color:${INK_3};">Manage preferences</a><br>FYPro, Lagos, Nigeria`

// ─── Emails sent on a schedule, and the login notice ─────────────────────────

export const STUDENT_EMAIL_SUBJECTS = {
  welcome:          'Welcome to FYPro. Start with your topic',
  defense_nudge:    'Practise your defence before the real one',
  urgency_reminder: 'Where is your project now?',
  login_alert:      'New login to your FYPro account',
}

function loginDetails(meta) {
  let time = 'just now'
  try {
    time = new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Lagos' })
      .format(new Date(meta.loginAt || Date.now())) + ' WAT'
  } catch { /* an unreadable date falls back to "just now" */ }
  return { time, ip: oneLine(meta.ip || 'unknown'), device: oneLine(meta.userAgent || 'unknown device') }
}

function studentEmail(type, name, baseUrl, meta) {
  const who = firstNameOf(name)
  if (type === 'login_alert') {
    const { time, ip, device } = loginDetails(meta)
    return {
      preview: 'If this was you, there is nothing to do.',
      kicker: 'Account security',
      title: `${who}, we noticed a login from a new device`,
      facts: [['Time', time], ['IP address', ip], ['Device', device]],
      paragraphs: ["If this was you, there is nothing to do. If it wasn't, reset your password now."],
      cta: ['Reset my password', `${baseUrl}/forgot-password`],
    }
  }
  if (type === 'defense_nudge') {
    return {
      preview: 'Three AI examiners, five questions, a score at the end.',
      kicker: 'Defence Simulator',
      color: NAVY,
      title: `${who}, practise your defence early`,
      paragraphs: [
        'It is easier to hear a hard question for the first time at home than in front of the panel.',
        'In the Defence Simulator, three AI examiners ask about your own project and score each answer. Your first practice is free.',
      ],
      points: ['The Methodologist', 'The Subject Expert', 'The External Examiner'],
      cta: ['Practise my defence', `${baseUrl}/dashboard`],
    }
  }
  if (type === 'urgency_reminder') {
    return {
      preview: 'Four things to have ready before you face the panel.',
      kicker: 'Before your defence',
      title: `${who}, where is your project now?`,
      paragraphs: ['Here is what to have ready before you face the panel:'],
      points: [
        'A topic your supervisor will accept',
        'A method you can explain and defend',
        'A draft someone has checked properly',
        'At least one practice defence with a score of 7 or more',
      ],
      cta: ['Open my project', `${baseUrl}/dashboard`],
    }
  }
  return {
    preview: 'Find out if your topic will hold up before your supervisor sees it.',
    kicker: 'Your Final Year Companion',
    title: `${who}, welcome to FYPro`,
    paragraphs: [
      'Start with your topic. Type it the way you would say it, and FYPro will tell you if it is too wide, too thin or ready to take to your supervisor.',
      'Here is the road from there:',
    ],
    numbered: true,
    points: ['Check your topic', 'Plan your chapters and choose your method', 'Write, and get comments on your draft', 'Practise your defence'],
    cta: ['Check my topic', `${baseUrl}/dashboard`],
  }
}

export function renderHtml(type, name, baseUrl = SITE, meta = {}) {
  const e = studentEmail(type, name, baseUrl, meta)
  const body = [
    e.facts ? rows(e.facts.map(([k, v]) => [k, escapeHtml(v)])) : '',
    ...e.paragraphs.map(text => p(escapeHtml(text))),
    e.points ? cards(e.points.map(escapeHtml), e.numbered) : '',
    button(e.cta[1], e.cta[0], e.color),
  ].join('')
  return layout({
    preview: e.preview,
    kicker: e.kicker,
    color: e.color,
    social: type !== 'login_alert',
    title: escapeHtml(e.title),
    body,
    footer: type === 'login_alert' ? 'We send this when your account is used on a new device.<br>FYPro, Lagos, Nigeria' : preferencesFooter(baseUrl),
  })
}

export function renderText(type, name, baseUrl = SITE, meta = {}) {
  const e = studentEmail(type, name, baseUrl, meta)
  return [
    e.title,
    e.facts?.map(([k, v]) => `${k}: ${v}`).join('\n'),
    ...e.paragraphs,
    e.points?.map(text => `- ${text}`).join('\n'),
    `${e.cta[0]}: ${e.cta[1]}`,
    type === 'login_alert' ? null : `Manage preferences: ${baseUrl}/settings#emails`,
  ].filter(Boolean).join('\n\n')
}

// ─── Receipt and announcements ───────────────────────────────────────────────

export function receiptHtml({ plan, amount, reference }) {
  return layout({
    preview: 'Your payment went through and your plan is ready.',
    kicker: 'Receipt',
    title: 'Your payment went through',
    body: p(`<span style="font-size:34px;font-weight:700;color:${INK};">&#x20A6;${escapeHtml(Number(amount).toLocaleString('en-NG'))}</span>`)
      + rows([['Plan', escapeHtml(plan)], ['Amount paid', `&#x20A6;${escapeHtml(Number(amount).toLocaleString('en-NG'))}`], ['Reference', escapeHtml(reference)]])
      + p('Your plan is ready to use. If something looks locked, reload the page once.')
      + button(`${SITE}/dashboard`, 'Open my project'),
    footer: `Keep this email as your receipt. Questions? <a href="mailto:hello@fypro.com.ng" style="color:${INK_3};">hello@fypro.com.ng</a><br>FYPro, Lagos, Nigeria`,
  })
}

export function announcementHtml(message) {
  return layout({
    kicker: 'News',
    title: 'A message from FYPro',
    body: p(escapeHtml(message).replace(/\n/g, '<br>')),
    footer: preferencesFooter(SITE),
  })
}

// One person, written by hand in the admin.
export function personalHtml(subject, message) {
  return layout({
    title: escapeHtml(subject),
    body: p(escapeHtml(message).replace(/\n/g, '<br>')),
    footer: `Reply to this email and it reaches us.<br>FYPro, Lagos, Nigeria`,
  })
}

// ─── Sign-up and password emails ─────────────────────────────────────────────
// Supabase sends these, not our code. `npm run emails:auth` writes them to
// supabase/templates/, to be pasted into Supabase > Authentication > Emails.

const LINK = '{{ .ConfirmationURL }}'   // Supabase puts the real link here

const AUTH = {
  'confirm-signup': {
    subject: 'Confirm your FYPro email',
    preview: 'One tap and your account is ready.',
    kicker: 'One step left',
    title: 'Confirm your email',
    text: 'Tap the button to confirm your email address and open your FYPro account.',
    cta: 'Confirm my email',
    ignore: "If you didn't create a FYPro account, you can ignore this email.",
  },
  'reset-password': {
    subject: 'Reset your FYPro password',
    preview: 'Choose a new password for your account.',
    kicker: 'Account security',
    title: 'Reset your password',
    text: 'Tap the button to choose a new password.',
    cta: 'Choose a new password',
    ignore: "If you didn't ask for this, you can ignore this email. Your password stays as it is.",
  },
}

export function authTemplates() {
  return Object.entries(AUTH).map(([file, e]) => ({
    file,
    subject: e.subject,
    html: layout({
      preview: e.preview, kicker: e.kicker, title: e.title, social: false,
      body: p(e.text) + button(LINK, e.cta)
        + `<p style="${FONT}font-size:13px;line-height:1.6;color:${INK_3};margin:18px 0 0;">Button not working? Copy this link into your browser:<br><a href="${LINK}" style="color:${BLUE};word-break:break-all;">${LINK}</a></p>`,
      footer: `${e.ignore}<br>FYPro, Lagos, Nigeria`,
    }),
  }))
}

// ─── Messages to us ──────────────────────────────────────────────────────────

export function inboxHtml({ title, facts, message, footer }) {
  return layout({
    title: escapeHtml(title),
    social: false,
    body: rows(facts.filter(([, v]) => v).map(([k, v]) => [k, escapeHtml(v)]))
      + `<p style="${FONT}font-size:16px;line-height:1.6;color:${INK};margin:0;white-space:pre-wrap;">${escapeHtml(message || '(no message)')}</p>`,
    footer,
  })
}
