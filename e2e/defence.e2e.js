import { expect, openStep, test, TOPIC } from './helpers.js'

const GOOD = 'I chose traders in Mushin because the market is large, open every day and close enough to visit twice a week.'
const BAD = "I don't know why I chose them, I just picked a place and hoped that nobody on the panel would ask me."

async function defend(page, answer) {
  await page.getByRole('button', { name: 'Start the defence' }).click()
  const room = page.getByRole('dialog', { name: 'Defence Simulator' })
  for (let n = 1; n <= 5; n++) {
    await expect(room.getByText(`Question ${n}: why did you choose traders in Mushin?`)).toBeVisible()
    await room.getByLabel('Your answer').fill(answer)
    await room.getByRole('button', { name: 'Send answer' }).click()
    if (n === 3 && answer === BAD) break
  }
}
const sessionOf = async (server, id) => (await server('sql', { sql: 'SELECT status, total_score AS score FROM defense_sessions WHERE user_id = $1', values: [id] }))[0]

test('a student defends, scores 8 and gets a certificate anyone can check', async ({ page, server, student }) => {
  const { id } = await student({ topic: TOPIC, plan: ['defense_pack'] })
  await openStep(page, /Defence Simulator/)
  await page.getByRole('button', { name: 'Find my weak spots first' }).click()
  await expect(page.getByText('No reason for the sample')).toBeVisible()
  await defend(page, GOOD)
  await expect(page.getByRole('heading', { name: 'Merit' })).toBeVisible()
  expect(await sessionOf(server, id)).toEqual({ status: 'completed', score: 8 })

  await page.getByRole('button', { name: 'Download certificate' }).click()
  const file = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: /Download/ }).click()
  expect((await file).suggestedFilename()).toMatch(/\.pdf$/)

  const [{ number }] = await server('sql', { sql: 'SELECT certificate_number AS number FROM defense_certificates WHERE user_id = $1', values: [id] })
  await page.goto(`/verify/${number}`)
  await expect(page.getByRole('heading', { name: 'This certificate is real' })).toBeVisible()
  await expect(page.getByText(TOPIC)).toBeVisible()
})

test('a free student gets one defence, and three weak answers end it with no certificate', async ({ page, server, student }) => {
  const { id } = await student({ topic: TOPIC })
  await openStep(page, /Defence Simulator/)
  await defend(page, BAD)
  await expect(page.getByRole('heading', { name: 'Fail' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download certificate' })).toHaveCount(0)
  expect(await sessionOf(server, id)).toEqual({ status: 'completed', score: 2 })

  await openStep(page, /Defence Simulator/)
  await expect(page.getByRole('button', { name: 'Get the Defence Plan' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start the defence' })).toHaveCount(0)
})
