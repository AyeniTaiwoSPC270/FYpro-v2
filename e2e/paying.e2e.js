import { expect, test, TOPIC } from './helpers.js'

const plansOf = async (server, id) => (await server('sql', { sql: 'SELECT paid_features FROM user_entitlements WHERE user_id = $1', values: [id] }))[0].paid_features
const paymentOf = async (server, id) => (await server('sql', { sql: 'SELECT paystack_reference AS reference, amount_kobo AS amount, status FROM payments WHERE user_id = $1', values: [id] }))[0]

async function openPaystack(page, plan) {
  await page.goto('/pricing')
  await page.locator('.lp-plan').filter({ has: page.getByRole('heading', { name: plan, exact: true }) }).getByRole('button').click()
  await page.waitForFunction(() => window.paybox)
  return page.evaluate(() => ({ amount: window.paybox.amount, reference: window.paybox.ref }))
}
const finish = (page, reference) => page.evaluate(ref => { window.paybox.onSuccess({ reference: ref }) }, reference)

test('a student pays for the Student Plan and gets it', async ({ page, server, student }) => {
  const { id, email } = await student({ topic: TOPIC })
  const { amount, reference } = await openPaystack(page, 'Student Plan')
  expect(amount).toBe(200000)
  await server('paystack', { reference, status: 'success', amount })
  await finish(page, reference)
  await expect(page.getByRole('heading', { name: 'Payment received' })).toBeVisible()

  expect(await plansOf(server, id)).toEqual(['student_pack'])
  expect((await paymentOf(server, id)).status).toBe('success')
  await expect(async () => expect((await server('outbox')).emails.filter(e => e.to === email && /receipt|payment/i.test(e.subject))).toHaveLength(1)).toPass()
})

test('paying too little gives nothing', async ({ page, server, student }) => {
  const { id } = await student({ topic: TOPIC })
  const { reference } = await openPaystack(page, 'Defence Plan')
  await server('paystack', { reference, status: 'success', amount: 100 })
  await finish(page, reference)
  await expect(page).toHaveURL(/\/pricing/)
  await expect(page.getByRole('alert').or(page.getByRole('status')).filter({ hasText: /pay/i }).first()).toBeVisible()
  expect(await plansOf(server, id)).toEqual([])
})

test('a student who closes the page still gets the plan when Paystack tells us, and only once', async ({ page, server, student }) => {
  const { id } = await student({ topic: TOPIC })
  const { amount, reference } = await openPaystack(page, 'Defence Plan')
  expect(amount).toBe(350000)
  await page.goto('about:blank')
  const event = { event: 'charge.success', data: { reference, amount, status: 'success', currency: 'NGN' } }

  expect((await server('webhook', { event, secret: 'someone else' })).status).toBeGreaterThanOrEqual(400)
  expect(await plansOf(server, id)).toEqual([])

  expect((await server('webhook', { event })).status).toBe(200)
  expect((await server('webhook', { event })).status).toBe(200)
  expect(await plansOf(server, id)).toEqual(['defense_pack'])
  const [{ total }] = await server('sql', { sql: 'SELECT total_lifetime_paid_ngn AS total FROM user_entitlements WHERE user_id = $1', values: [id] })
  expect(Number(total)).toBe(3500)
})
