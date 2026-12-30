import { Resend } from 'resend'
import { Sentry } from './_lib/sentry-server.js'
import { supabaseAdmin } from './_lib/supabase-admin.js'
import { sendTelegramAlert } from './_lib/telegram.js'
import { STUDENT_EMAIL_SUBJECTS, renderHtml, renderText } from './_lib/emails.js'

const BASE_URL    = 'https://www.fypro.com.ng'
const FROM        = 'FYPro <hello@fypro.com.ng>'
const LIST_UNSUB  = '<mailto:unsubscribe@fypro.com.ng>, <https://www.fypro.com.ng/settings#emails>'

type EmailType = 'welcome' | 'defense_nudge' | 'urgency_reminder' | 'login_alert'

export default async function handler(req: any, res: any) {
  try {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const auth = (req.headers['authorization'] as string) ?? ''
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  const { userId, emailType, email, name, ip, userAgent, loginAt } = req.body as {
    userId:     string
    emailType:  EmailType
    email:      string
    name:       string
    ip?:        string
    userAgent?: string
    loginAt?:   string
  }

  if (!userId || !emailType || !email) {
    return res.status(400).json({ error: 'Missing required fields: userId, emailType, email' })
  }

  const resend = new Resend(process.env.RESEND_API_KEY)

  let resendId: string | null = null
  let status: 'sent' | 'failed' = 'sent'

  try {
    const html = renderHtml(emailType, name ?? '', BASE_URL, { ip, userAgent, loginAt })

    const text = renderText(emailType, name ?? '', BASE_URL, { ip, userAgent, loginAt })

    const { data, error } = await resend.emails.send({
      from:    FROM,
      to:      email,
      subject: STUDENT_EMAIL_SUBJECTS[emailType],
      html,
      text,
      ...(emailType === 'login_alert' ? {} : {
        headers: {
          'List-Unsubscribe':      LIST_UNSUB
        },
      }),
    })

    if (error) throw new Error(error.message)
    resendId = data?.id ?? null
  } catch (err) {
    status = 'failed'
    console.error('[send-nurture-email] Resend failed', {
      userId,
      emailType,
      message: (err as Error).message,
    })
    sendTelegramAlert(`🔴 Nurture email failed: ${emailType} for user:${userId} — ${(err as Error).message}`).catch(() => null)
  }

  // login_alert fires on every login by design, so it's exempt from the
  // one-time dedup below — email_log has UNIQUE(user_id, email_type), which
  // would only let the first login per user log cleanly.
  if (emailType !== 'login_alert') {
    // Supabase hands a refusal back rather than throwing it.
    const { error: dbErr } = await supabaseAdmin.from('email_log').insert({
      user_id:    userId,
      email_type: emailType,
      resend_id:  resendId,
      status,
    })
    if (dbErr?.code === '23505') return res.status(200).json({ ok: true, alreadySent: true })
    if (dbErr) console.error('[send-nurture-email] email_log insert failed', { userId, emailType })
  }

  return res.status(200).json({ ok: status === 'sent', resendId, alreadySent: false })
  } catch (err: any) {
    Sentry.captureException(err)
    console.error('[api/send-nurture-email] unhandled error:', err)
    if (!res.headersSent) return res.status(500).json({ error: 'Internal server error' })
  }
}
