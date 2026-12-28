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

const p = (html) => `<p style="${FONT}font-size:16px;line-height:1.6;color:${INK_2};margin:0 0 16px;">${html}</p>`
const list = (items) => `<ul style="${FONT}font-size:16px;line-height:1.6;color:${INK_2};margin:0 0 18px;padding-left:22px;">${items.map(i => `<li style="margin-bottom:6px;">${i}</li>`).join('')}</ul>`
const button = (href, label) => `<a href="${href}" style="${FONT}display:inline-block;background:${BLUE};color:#FFFFFF;border-radius:12px;padding:14px 24px;margin:6px 0 4px;font-size:16px;font-weight:600;text-decoration:none;">${label}</a>`
const rows = (pairs) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">${pairs.map(([k, v]) => `<tr><td style="${FONT}font-size:15px;color:${INK_3};padding:10px 16px 10px 0;border-top:1px solid ${RULE};white-space:nowrap;vertical-align:top;">${k}</td><td style="${FONT}font-size:15px;color:${INK};font-weight:600;padding:10px 0;border-top:1px solid ${RULE};word-break:break-word;">${v}</td></tr>`).join('')}</table>`

function layout({ preview = '', title, body, footer }) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head><body style="margin:0;padding:0;background:#F3F6FE;"><div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${preview}${'&nbsp;&zwnj;'.repeat(14)}</div><div style="max-width:560px;margin:0 auto;padding:28px 16px;"><img src="${SITE}/email-logo.png" width="98" height="32" alt="FYPro" style="display:block;border:0;margin:0 0 20px;"><div style="background:#FFFFFF;border:1px solid ${RULE};border-radius:16px;padding:28px 26px;"><h1 style="${FONT}font-size:24px;line-height:1.25;font-weight:700;color:${INK};margin:0 0 16px;">${title}</h1>${body}</div><p style="${FONT}font-size:13px;line-height:1.6;color:${INK_3};margin:18px 4px 0;">${footer}</p></div></body></html>`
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
      title: `${who}, we noticed a login from a new device`,
      facts: [['Time', time], ['IP address', ip], ['Device', device]],
      paragraphs: ["If this was you, there is nothing to do. If it wasn't, reset your password now."],
      cta: ['Reset my password', `${baseUrl}/forgot-password`],
    }
  }
  if (type === 'defense_nudge') {
    return {
      preview: 'Three AI examiners, five questions, a score at the end.',
      title: `${who}, practise your defence early`,
      paragraphs: [
        'It is easier to hear a hard question for the first time at home than in front of the panel.',
        'In the Defence Simulator, three AI examiners ask about your own project and score each answer. Your first practice is free.',
      ],
      cta: ['Practise my defence', `${baseUrl}/dashboard`],
    }
  }
  if (type === 'urgency_reminder') {
    return {
      preview: 'Four things to have ready before you face the panel.',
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
    title: `${who}, welcome to FYPro`,
    paragraphs: [
      'Start with your topic. Type it the way you would say it, and FYPro will tell you if it is too wide, too thin or ready to take to your supervisor.',
      'After that you can plan your chapters, choose your method, get comments on your draft and practise your defence.',
    ],
    cta: ['Check my topic', `${baseUrl}/dashboard`],
  }
}

export function renderHtml(type, name, baseUrl = SITE, meta = {}) {
  const e = studentEmail(type, name, baseUrl, meta)
  const body = [
    e.facts ? rows(e.facts.map(([k, v]) => [k, escapeHtml(v)])) : '',
    ...e.paragraphs.map(text => p(escapeHtml(text))),
    e.points ? list(e.points.map(escapeHtml)) : '',
    button(e.cta[1], e.cta[0]),
  ].join('')
  return layout({
    preview: e.preview,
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
    title: 'Your payment went through',
    body: rows([['Plan', escapeHtml(plan)], ['Amount paid', `&#x20A6;${escapeHtml(Number(amount).toLocaleString('en-NG'))}`], ['Reference', escapeHtml(reference)]])
      + p('Your plan is ready to use. If something looks locked, reload the page once.')
      + button(`${SITE}/dashboard`, 'Open my project'),
    footer: `Keep this email as your receipt. Questions? <a href="mailto:hello@fypro.com.ng" style="color:${INK_3};">hello@fypro.com.ng</a><br>FYPro, Lagos, Nigeria`,
  })
}

export function announcementHtml(message) {
  return layout({
    title: 'A message from FYPro',
    body: p(escapeHtml(message).replace(/\n/g, '<br>')),
    footer: preferencesFooter(SITE),
  })
}

// ─── Messages to us ──────────────────────────────────────────────────────────

export function inboxHtml({ title, facts, message, footer }) {
  return layout({
    title: escapeHtml(title),
    body: rows(facts.filter(([, v]) => v).map(([k, v]) => [k, escapeHtml(v)]))
      + `<p style="${FONT}font-size:16px;line-height:1.6;color:${INK};margin:0;white-space:pre-wrap;">${escapeHtml(message || '(no message)')}</p>`,
    footer,
  })
}
