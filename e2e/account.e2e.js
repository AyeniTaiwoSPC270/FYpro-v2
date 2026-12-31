import { emailedLink, expect, logIn, PASSWORD, test, TOPIC } from './helpers.js'

test('a new student signs up, confirms their email, sets up and gets a topic', async ({ page, server }) => {
  const email = 'new.student@example.com'
  await page.goto('/signup')
  await page.getByLabel('Full name').fill('Bola New')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('checkbox', { name: /I agree/ }).check()
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()

  await page.goto(await emailedLink(server, email, 'Confirm your email'))
  await expect(page.getByRole('heading', { name: 'Set up your project' })).toBeVisible()
  await page.getByLabel('School').selectOption({ index: 1 })
  await page.getByLabel('Faculty').selectOption({ index: 1 })
  await page.getByLabel('Department').selectOption({ index: 1 })
  await page.getByText('400', { exact: true }).click()
  await page.getByLabel(/Your topic so far/).fill('mobile money and savings in Mushin')
  await page.getByRole('button', { name: 'Continue' }).click()

  await expect(page.getByLabel('Your topic')).toHaveValue('mobile money and savings in Mushin')
  await page.getByRole('button', { name: 'Check my topic' }).click()
  await expect(page.getByRole('heading', { name: 'This topic works' })).toBeVisible()
  await expect(page.getByText(TOPIC)).toBeVisible()
  await page.getByRole('button', { name: 'Use this topic' }).click()

  await expect(async () => {
    const [project] = await server('sql', { sql: 'SELECT title FROM projects p JOIN users u ON u.id = p.user_id WHERE u.email = $1', values: [email] })
    expect(project?.title).toBe(TOPIC)
  }).toPass()
  await page.goto('/dashboard')
  await expect(page.getByRole('heading', { name: TOPIC })).toBeVisible()
})

test('a wrong password is refused, and an address that is not confirmed cannot get in', async ({ page, request }) => {
  await request.post('/api/auth?action=signup', { data: { email: 'not.confirmed@example.com', password: PASSWORD, full_name: 'Not Confirmed' } })
  await page.goto('/login')
  await page.getByLabel('Email').fill('not.confirmed@example.com')
  for (const password of ['something else', PASSWORD]) {
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByRole('button', { name: 'Log in', exact: true }).click()
    await expect(page.getByRole('alert')).toBeVisible()
    await expect(page).toHaveURL(/\/login/)
  }
})

test('a forgotten password can be changed, and the old one stops working', async ({ page, server, student }) => {
  const { email } = await student()
  await page.evaluate(() => localStorage.clear())
  await page.goto('/forgot-password')
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Send reset link' }).click()
  await expect(async () => { await emailedLink(server, email, 'Reset your password') }).toPass()

  await page.goto(await emailedLink(server, email, 'Reset your password'))
  await page.getByLabel('New password', { exact: true }).fill('a brand new password')
  await page.getByLabel('Type it again').fill('a brand new password')
  await page.getByRole('button', { name: 'Save new password' }).click()
  await expect(page.getByRole('heading', { name: 'Password changed' })).toBeVisible()

  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Log in', exact: true }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await logIn(page, email, 'a brand new password')
})
