import { randomUUID } from 'node:crypto'
import { test as base, expect } from '@playwright/test'
import { TOPIC } from './server/claude.js'

export { expect }
export const PASSWORD = 'correct horse battery'

const PAYSTACK = `window.PaystackPop = { setup: options => ({ openIframe() { window.paybox = options } }) }`

const url = request => new URL(request.url())

let address = 0
export const test = base.extend({
  // Everyone gets their own network address, or the sign-up and login limits would count all tests as one person.
  extraHTTPHeaders: async ({}, give, info) => { // eslint-disable-line no-empty-pattern
    await give({ 'x-forwarded-for': `10.${info.workerIndex % 250}.${Math.floor(++address / 250)}.${address % 250}` })
  },

  /** Asks the test server for something: outbox, sql, paystack or webhook (e2e/server/start.js). */
  server: async ({ request }, give) => {
    await give(async (what, data = {}) => {
      const reply = await request.post(`/__test/${what}`, { data })
      if (!reply.ok()) throw new Error(`/__test/${what} failed. The server's own message is above.`)
      return reply.json()
    })
  },

  // A test also fails when the page breaks, something is stopped by our security rules, or anything reaches for the internet.
  // The same for our server is checked at the end of the run (e2e/finish.js).
  page: async ({ page }, give) => {
    const broken = []
    page.on('pageerror', err => broken.push(err.message))
    page.on('console', message => { if (/Content Security Policy/.test(message.text())) broken.push(message.text()) })
    await page.route(to => to.hostname !== 'localhost' && to.protocol.startsWith('http'), (route, request) => {
      if (request.url() === 'https://js.paystack.co/v1/inline.js') return route.fulfill({ contentType: 'text/javascript', body: PAYSTACK })
      if (url(request).hostname === 'fonts.googleapis.com') return route.fulfill({ contentType: 'text/css', body: '' })
      broken.push(`The page asked for ${request.url()}`)
      return route.abort()
    })
    await page.addInitScript(() => { if (location.hostname === 'localhost') localStorage.setItem('cookie_consent', 'declined') })
    await give(page)
    expect(broken).toEqual([])
  },

  /** A student who has signed up and is logged in. `student({ topic })` has a topic, `plan` is what they paid for. */
  student: async ({ page, server }, give) => {
    await give(async ({ topic = null, plan = [], onto = '/dashboard' } = {}) => {
      const email = `${randomUUID().slice(0, 8)}@example.com`
      const profile = { full_name: 'Ada Student', university: 'University of Lagos (UNILAG)', faculty: 'Social Sciences', department: 'Economics', level: '400' }
      const [{ id }] = await server('sql', {
        sql: "INSERT INTO auth.users (email, password, email_confirmed_at, raw_user_meta_data) VALUES ($1, crypt($2, gen_salt('bf', 4)), now(), $3) RETURNING id",
        values: [email, PASSWORD, { full_name: profile.full_name, onboarding_completed: true }],
      })
      await server('sql', { sql: 'UPDATE users SET full_name = $2, university = $3, faculty = $4, department = $5, level = $6 WHERE id = $1', values: [id, ...Object.values(profile)] })
      await server('sql', { sql: 'UPDATE user_entitlements SET paid_features = $2 WHERE user_id = $1', values: [id, plan] })
      let project = null
      if (topic) {
        [{ id: project }] = await server('sql', {
          sql: "INSERT INTO projects (user_id, title, status, current_step, faculty, department, level) VALUES ($1, $2, 'active', 'chapter_architect', $3, $4, $5) RETURNING id",
          values: [id, topic, profile.faculty, profile.department, profile.level],
        })
        await server('sql', { sql: "INSERT INTO project_steps (project_id, user_id, step_type, result_json) VALUES ($1, $2, 'topic_validator', $3)", values: [project, id, { verdict: 'Researchable', refined_topic: topic }] })
      }
      await logIn(page, email, PASSWORD, onto)
      return { id, email, project }
    })
  },
})

/** Opens a step from the project page, by its name. */
export async function openStep(page, name) {
  await page.goto('/dashboard')
  await page.getByRole('button', { name }).click()
}

export async function logIn(page, email, password, onto = '/dashboard') {
  await page.goto(`/login?returnUrl=${encodeURIComponent(onto)}`)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Log in', exact: true }).click()
  await expect(page).toHaveURL(url => url.pathname === onto.split('?')[0])
}

/** The link in the last email sent to this person with that subject. */
export async function emailedLink(server, to, subject) {
  const mail = (await server('outbox')).emails.findLast(e => e.to === to && e.subject === subject)
  if (!mail?.link) throw new Error(`No "${subject}" email was sent to ${to}`)
  return mail.link
}

export { TOPIC }
