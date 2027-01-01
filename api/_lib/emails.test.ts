import { describe, it, expect } from 'vitest'

import { readFileSync } from 'node:fs'
import { authTemplates, receiptHtml, renderHtml, renderText } from './emails.js'

const meta = { ip: '105.112.1.1', userAgent: 'Mozilla/5.0 Test', loginAt: '2026-07-24T13:32:00.000Z' }

describe('login_alert email', () => {
  it('renders name, time context, ip, and device', () => {
    const html = renderHtml('login_alert', 'Ada Lovelace', 'https://fypro.com.ng', meta)
    expect(html).toContain('Ada, we noticed a login from a new device')
    expect(html).toContain('105.112.1.1')
    expect(html).toContain('Mozilla/5.0 Test')
    expect(html).toContain('/forgot-password')
  })

  it('escapes HTML in ip/userAgent to prevent injection', () => {
    const html = renderHtml('login_alert', 'Ada', 'https://fypro.com.ng', {
      ...meta,
      userAgent: '<script>alert(1)</script>',
    })
    expect(html).not.toContain('<script>alert(1)</script>')
    expect(html).toContain('&lt;script&gt;')
  })

  it('does not include the unsubscribe/manage-preferences link', () => {
    const html = renderHtml('login_alert', 'Ada', 'https://fypro.com.ng', meta)
    expect(html).not.toContain('Manage preferences')
  })

  it('falls back to "there" when name is empty', () => {
    const html = renderHtml('login_alert', '', 'https://fypro.com.ng', meta)
    expect(html).toContain('there, we noticed a login from a new device')
  })

  it('renderText includes the reset-password link', () => {
    const text = renderText('login_alert', 'Ada', 'https://fypro.com.ng', meta)
    expect(text).toContain('https://fypro.com.ng/forgot-password')
  })

  it('escapes single quotes too', () => {
    const html = renderHtml('login_alert', 'Ada', 'https://fypro.com.ng', { ...meta, userAgent: "test's device" })
    expect(html).toContain('test&#39;s device')
    expect(html).not.toContain("test's device")
  })

  it('strips newlines from userAgent to prevent text-body line injection', () => {
    const text = renderText('login_alert', 'Ada', 'https://fypro.com.ng', { ...meta, userAgent: 'evil\r\nReset link: http://phisher.test' })
    // The raw CRLF must not survive inside the interpolated value — otherwise
    // "Reset link: http://phisher.test" would render as its own standalone
    // line, indistinguishable from a legitimate part of the email.
    expect(text).not.toContain('evil\r\nReset link')
    expect(text.split('\n')).not.toContain('Reset link: http://phisher.test')
    // The neutralized value still appears, just collapsed onto the Device line.
    expect(text).toContain('Device: evil  Reset link: http://phisher.test')
  })
})

describe('emails sent on a schedule', () => {
  it('welcome links to the email settings and escapes the name', () => {
    const html = renderHtml('welcome', '<b>Ada</b>', 'https://fypro.com.ng')
    expect(html).toContain('Manage preferences')
    expect(html).toContain('/settings#emails')
    expect(html).toContain('Check my topic')
    expect(html).not.toContain('<b>Ada')
  })
})

describe('receipt email', () => {
  it('writes the amount with a thousands comma', () => {
    const html = receiptHtml({ plan: 'Defence Plan', amount: 3500, reference: 'FYP_1' })
    expect(html).toContain('&#x20A6;3,500')
  })
})

describe('sign-up and password emails', () => {
  it('carry the Supabase link, and the saved copies are up to date', () => {
    for (const { file, html } of authTemplates()) {
      expect(html).toContain('href="{{ .ConfirmationURL }}"')
      expect(readFileSync(`supabase/templates/${file}.html`, 'utf8')).toBe(`${html}\n`)
    }
  })
})

describe('social links', () => {
  it('include TikTok in the footer of our emails', () => {
    expect(receiptHtml({ plan: 'Student Plan', amount: 2000, reference: 'FYP_1' })).toContain('https://www.tiktok.com/@fyproapp')
  })
})
